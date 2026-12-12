// Serverstart: Datenbank öffnen, WAL zusammenführen, bei Bedarf migrieren,
// App starten, regelmäßige Aufgaben planen, sauber herunterfahren.

import fs from 'node:fs';
import { loadConfig } from './config.js';
import { openStore } from './db.js';
import { createApp } from './app.js';
import { migrateIfNeeded } from './migrate.js';
import { createBackups } from './backup.js';
import { llmRouter } from './routes/llm.js';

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
const app = createApp({ config, store, getPort: () => port, extraRouters: [llmRouter({ store })] });
const { dailyBackup } = createBackups({ store, dir: config.backupsDir });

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

// Nur an Loopback binden: private Körperdaten, reine Lokal-App.
const server = app.listen(config.port, '127.0.0.1', () => {
  port = server.address().port;
  console.log('==================================================');
  console.log(` Maßarchiv läuft auf http://localhost:${port}`);
  console.log(` Daten: ${config.dataDir}`);
  console.log('==================================================');
  if (!fs.existsSync(`${config.distDir}/index.html`)) console.warn(' Hinweis: dist/index.html fehlt, bitte "npm run build" ausführen.');
  housekeeping();
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => {
    await store.checkpoint().catch(() => {});
    await store.close().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, shutdown);
