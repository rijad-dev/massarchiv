// Sicherungen der Datenbank per VACUUM INTO (enthält auch die WAL-Inhalte).
// Automatische Sicherungen: höchstens eine pro Tag, die letzten 7 bleiben.
// Sicherungen vor Migration oder Import werden nie automatisch entfernt.

import fs from 'node:fs';
import path from 'node:path';

const AUTO_PREFIX = 'wardrobe-auto-';
const DAY_MS = 24 * 60 * 60 * 1000;

export function createBackups({ store, dir, keep = 7 }) {
  function list(prefix) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.startsWith(prefix)).sort();
  }

  async function backup(reason = 'auto') {
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `wardrobe-${reason}-${stamp}.db`);
    await store.backupTo(file);
    if (reason === 'auto') {
      const autos = list(AUTO_PREFIX);
      autos.slice(0, Math.max(0, autos.length - keep)).forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));
    }
    return file;
  }

  // Legt eine automatische Sicherung an, wenn die letzte älter als ein Tag ist.
  async function dailyBackup() {
    const last = list(AUTO_PREFIX).pop();
    if (last) {
      const age = Date.now() - fs.statSync(path.join(dir, last)).mtimeMs;
      if (age < DAY_MS) return null;
    }
    return backup('auto');
  }

  return { backup, dailyBackup };
}
