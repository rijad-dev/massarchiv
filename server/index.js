// Serverstart: Datenbank öffnen, WAL zusammenführen, bei Bedarf migrieren,
// App starten, regelmäßige Aufgaben planen, sauber herunterfahren.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadConfig } from './config.js';
import { openStore } from './db.js';
import { createApp } from './app.js';
import { migrateIfNeeded } from './migrate.js';
import { createBackups } from './backup.js';
import { llmRouter } from './routes/llm.js';
import { sellersRouter } from './routes/sellers.js';
import { calcRouter } from './routes/calc.js';
import { createYupooClient } from './yupoo/client.js';
import { createDiskCache } from './yupoo/cache.js';
import { createWebApp } from './web/app.js';
import { createImporter } from './wishlist/importer.js';
import { extRouter } from './routes/ext.js';
import { resolveCutoutSetup, createCutoutEngine } from './cutout/engine.js';
import { cutoutRouter } from './routes/cutout.js';
import { haulRouter } from './routes/haul.js';
import { createFx } from './prices/fx.js';
import { shippingRouter } from './routes/shipping.js';
import { createSetupChecks } from './setup/checks.js';
import { createInstaller } from './setup/installer.js';
import { createSetupActions } from './setup/actions.js';
import { run, systemDeps } from './setup/system.js';
import { setupRouter } from './routes/setup.js';
import { createUpdateSource } from './update/source.js';
import { createJobFile } from './update/job.js';
import { createUpdater, createHelperSpawner } from './update/updater.js';
import { updateRouter } from './routes/update.js';
import { wishlistRouter } from './routes/wishlist.js';
import { createDropWatcher } from './drops/watcher.js';
import { dropsRouter } from './routes/drops.js';
import { loadPrivate } from './private.js';
import express from 'express';

const SIX_HOURS = 6 * 60 * 60 * 1000;
const CHECKPOINT_EVERY = 60 * 1000;
const CLEANUP_DELAY = 30 * 1000;

const config = loadConfig();
fs.mkdirSync(config.dataDir, { recursive: true });
const store = await openStore(config.dbPath);

// Alles, was seit dem letzten sauberen Ende nur in der WAL lag, zurück in die Datei.
await store.checkpoint().catch((e) => console.error('Checkpoint beim Start fehlgeschlagen:', e.message));
await migrateIfNeeded({ store, config });

let port = config.port;
let webPort = config.webPort;
const yupoo = createYupooClient({
  diskCache: createDiskCache({
    dir: path.join(config.cacheDir, 'yupoo'),
    maxBytes: config.cacheMaxBytes,
    onError: (error) => console.error('Yupoo-Cache auf der Platte nicht nutzbar:', error.message),
  }),
});
// Freistellen über den Python-Arbeiter (GPU, sonst CPU). Er startet erst beim
// ersten Bild und beendet sich nach Leerlauf. Meldungen von ONNX Runtime auf
// stderr nur, wenn es wirklich klemmt.
const cutoutEngine = createCutoutEngine({
  setup: resolveCutoutSetup(),
  script: path.join(config.root, 'scripts', 'cutout_worker.py'),
  log: (line) => { if (/error|traceback|fehler/i.test(line)) console.warn('Freistellen:', line.slice(0, 300)); },
});
// Abhängigkeiten in den Einstellungen: Stand prüfen und Fehlendes installieren.
// Danach übernimmt das Freistellen die neue Einrichtung.
const setupSystem = systemDeps();
const setupChecks = createSetupChecks(setupSystem);
const installer = createInstaller({
  checks: setupChecks,
  actions: createSetupActions({ sys: setupSystem, root: config.root }),
  onDone: () => cutoutEngine.refresh(resolveCutoutSetup()),
});
const { backup, dailyBackup } = createBackups({ store, dir: config.backupsDir });
// Neueste Version von GitHub: Ein losgelöster Helfer spielt sie ein, sobald
// sich dieser Server beendet hat, und startet ihn neu.
const updater = createUpdater({
  source: createUpdateSource({ root: config.root, run }),
  jobFile: createJobFile(config.dataDir),
  backup,
  spawnHelper: createHelperSpawner({ root: config.root, dataDir: config.dataDir, getPort: () => port }),
  stopServer: () => shutdown(),
  isBusy: () => installer.job().running,
});
const appVersion = JSON.parse(fs.readFileSync(path.join(config.root, 'package.json'), 'utf8')).version;
const importer = createImporter({ store, yupoo, uploadsDir: config.uploadsDir, cutout: cutoutEngine });
const watcher = createDropWatcher({ store, yupoo });

// Eigene Zusatzseiten aus private/ (gitignored), falls vorhanden.
const extras = await loadPrivate(path.join(config.root, 'private'), { store, config, cutout: cutoutEngine });

// Herkünfte, die die Leinwand einbetten dürfen: die App selbst und der Vite-Dev-Server.
const appOrigins = () => [
  ...['localhost', '127.0.0.1', '[::1]'].map((h) => `http://${h}:${port}`),
  ...[5173, 5174].flatMap((p) => [`http://localhost:${p}`, `http://127.0.0.1:${p}`]),
];
// Schlüssel der Leinwand, neu bei jedem Start. Nur die App kennt ihn (die
// API ist gegen fremde Herkünfte geschützt), fremde Seiten bekommen von der
// Leinwand ohne ihn nichts.
const webKey = crypto.randomBytes(16).toString('hex');
const webInfo = express.Router();
webInfo.get('/web-origin', (req, res) => res.set('Cache-Control', 'no-store').json({ origin: `http://127.0.0.1:${webPort}`, key: webKey }));

const app = createApp({ config, store, getPort: () => port, extraRouters: [
  llmRouter({ store }),
  sellersRouter({ store, onFavorite: (seller) => watcher.onFavorite(seller) }),
  calcRouter({ store }),
  dropsRouter({ store, watcher }),
  wishlistRouter({ importer }),
  cutoutRouter({ store, engine: cutoutEngine, uploadsDir: config.uploadsDir }),
  haulRouter({ store, fx: createFx() }),
  shippingRouter(),
  setupRouter({ checks: setupChecks, installer }),
  updateRouter({ updater }),
  extRouter({ importer, store, root: config.root, version: appVersion }),
  ...extras.map((x) => x.router),
  webInfo,
] });

async function housekeeping() {
  try {
    const trash = await store.pruneTrash(30);
    const chats = await store.pruneChats(30);
    if (trash.deleted) console.log(` Papierkorb: ${trash.deleted} abgelaufene Einträge entfernt.`);
    if (chats.deleted) console.log(` Chats: ${chats.deleted} abgelaufene Chats entfernt.`);
    await app.locals.uploads.cleanupOrphans();
    await dailyBackup();
  } catch (error) {
    console.error('Aufräumen fehlgeschlagen:', error.message);
  }
}

let dirty = false;
let cleanupTimer = null;
store.onChange(() => {
  dirty = true;
  clearTimeout(cleanupTimer);
  cleanupTimer = setTimeout(() => app.locals.uploads.cleanupOrphans(), CLEANUP_DELAY);
  cleanupTimer.unref();
});
setInterval(async () => {
  if (!dirty) return;
  dirty = false;
  await store.checkpoint().catch(() => { dirty = true; });
}, CHECKPOINT_EVERY).unref();
setInterval(housekeeping, SIX_HOURS).unref();

// Leinwand-Server: eigener Port, nur Loopback. Ist der Port belegt, nimmt er
// einen freien; die App fragt die Adresse über /api/web-origin ab.
const webApp = createWebApp({ client: yupoo, getWebPort: () => webPort, getAppOrigins: appOrigins, key: webKey });
function listenWeb(p) {
  const s = webApp.listen(p, '127.0.0.1', () => { webPort = s.address().port; });
  s.on('error', (error) => {
    if (error.code === 'EADDRINUSE' && p !== 0) {
      console.warn(` Port ${p} für die Seller-Ansicht ist belegt, nehme einen freien.`);
      webServer = listenWeb(0);
    } else {
      console.error('Seller-Ansicht konnte nicht starten:', error.message);
    }
  });
  return s;
}
let webServer = listenWeb(config.webPort);

// Nur an Loopback binden: private Körperdaten, reine Lokal-App.
const server = app.listen(config.port, '127.0.0.1', () => {
  port = server.address().port;
  console.log('==================================================');
  console.log(` Maßarchiv läuft auf http://localhost:${port}`);
  console.log(` Daten: ${config.dataDir}`);
  console.log(` Seller-Ansicht: http://127.0.0.1:${webPort}`);
  console.log('==================================================');
  if (!fs.existsSync(`${config.distDir}/index.html`)) console.warn(' Hinweis: dist/index.html fehlt, bitte "npm run build" ausführen.');
  housekeeping();
  // Auslesen, das ein Neustart unterbrochen hat, dort fortsetzen, wo es stand.
  importer.resumeAll().catch((e) => console.error('Fortsetzen des Auslesens fehlgeschlagen:', e.message));
  for (const x of extras) Promise.resolve(x.start?.()).catch((e) => console.error(`Zusatzseite ${x.name}:`, e.message));
  // Drops der Favoriten: alle 20 Minuten, die erste Prüfung kurz nach dem Start.
  watcher.start();
  setTimeout(() => watcher.checkStale().catch(() => {}), 15_000).unref();
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  cutoutEngine.stop();
  webServer.close();
  server.close(async () => {
    await store.checkpoint().catch(() => {});
    await store.close().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, shutdown);
