// Pfade und Port aus der Umgebung. Standard: alles im Projektordner wie bisher.
// MASSARCHIV_DATA_DIR trennt Entwicklungs- und Testdaten sauber von den echten
// Daten (eigene DB, eigene Uploads, eigene Sicherungen).

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig(env = process.env) {
  const dataDir = path.resolve(env.MASSARCHIV_DATA_DIR || ROOT);
  const port = Number(env.MASSARCHIV_PORT ?? env.PORT ?? 4215);
  return {
    root: ROOT,
    dataDir,
    port: Number.isInteger(port) && port >= 0 ? port : 4215,
    dbPath: path.join(dataDir, 'wardrobe.db'),
    uploadsDir: path.join(dataDir, 'uploads'),
    uploadsTrashDir: path.join(dataDir, 'uploads-trash'),
    backupsDir: path.join(dataDir, 'backups'),
    distDir: path.join(ROOT, 'dist'),
    labelsPath: env.MASSARCHIV_LABELS || path.join(dataDir, 'feedback-confirmed.local.json'),
  };
}
