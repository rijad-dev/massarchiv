// Pfade und Port aus der Umgebung. Standard: alles im Projektordner wie bisher.
// MASSARCHIV_DATA_DIR trennt Entwicklungs- und Testdaten sauber von den echten
// Daten (eigene DB, eigene Uploads, eigene Sicherungen). MASSARCHIV_DIST_DIR
// erlaubt einen eigenen Frontend-Build, ohne laufende Instanzen zu stören.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Die Seller-Ansicht läuft auf einem eigenen Port (eigene Herkunft, kein
// Zugriff auf die Daten der App). Standard: App-Port + 1, bei Port 0 frei.
function webPortOf(env, port) {
  const explicit = Number(env.MASSARCHIV_WEB_PORT);
  if (env.MASSARCHIV_WEB_PORT !== undefined && Number.isInteger(explicit) && explicit >= 0) return explicit;
  return port === 0 ? 0 : port + 1;
}

// Obergrenze des Yupoo-Caches in MB, zwischen 20 MB und 20 GB.
function cacheMaxBytesOf(env) {
  const raw = String(env.MASSARCHIV_CACHE_MB ?? '').trim();
  const mb = raw ? Number(raw) : NaN;
  const clamped = Number.isFinite(mb) ? Math.min(20_000, Math.max(20, Math.round(mb))) : 400;
  return clamped * 1024 * 1024;
}

export function loadConfig(env = process.env) {
  const dataDir = path.resolve(env.MASSARCHIV_DATA_DIR || ROOT);
  const parsed = Number(env.MASSARCHIV_PORT ?? env.PORT ?? 4215);
  const port = Number.isInteger(parsed) && parsed >= 0 ? parsed : 4215;
  return {
    root: ROOT,
    dataDir,
    port,
    webPort: webPortOf(env, port),
    cacheDir: path.join(dataDir, 'cache'),
    cacheMaxBytes: cacheMaxBytesOf(env),
    dbPath: path.join(dataDir, 'wardrobe.db'),
    uploadsDir: path.join(dataDir, 'uploads'),
    uploadsTrashDir: path.join(dataDir, 'uploads-trash'),
    backupsDir: path.join(dataDir, 'backups'),
    distDir: env.MASSARCHIV_DIST_DIR ? path.resolve(env.MASSARCHIV_DIST_DIR) : path.join(ROOT, 'dist'),
    labelsPath: env.MASSARCHIV_LABELS || path.join(dataDir, 'feedback-confirmed.local.json'),
  };
}
