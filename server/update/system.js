// Die Handgriffe beim Einspielen: Pakete, Oberfläche, Datenbank-Schnappschuss,
// Server starten und beenden. Feste Befehle mit festen Argumenten.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { tail } from './source.js';

const NPM_ARGS = ['install', '--no-save', '--include=dev', '--no-audit', '--no-fund'];
const DB_FILES = ['', '-wal', '-shm'];
const START_TIMEOUT = 90_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Unter Windows hält der Virenscanner frische Ordner gern kurz fest.
async function rename(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (attempt >= 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await wait(300);
    }
  }
}

export function createSystem({ root, distDir, dbPath, port, run, progress = null, logFd = 'ignore', platform = process.platform, startTimeout = START_TIMEOUT }) {
  const distNew = `${distDir}-neu`;
  const distOld = `${distDir}-alt`;
  const snapshot = `${dbPath}.vor-update`;
  const remove = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  let child = null;

  async function mustRun(cmd, args, { timeoutMs, onLine, what }) {
    const r = await run(cmd, args, { cwd: root, timeoutMs, onLine });
    if (r.code !== 0) throw new Error(`${what} ist fehlgeschlagen: ${tail(r.stderr) || tail(r.stdout) || `Code ${r.code}`}`);
  }

  async function healthy() {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
      return res.ok;
    } catch {
      return false;
    }
  }

  return {
    // npm ist unter Windows eine .cmd-Datei und startet nur über cmd.exe.
    async npmInstall(onLine) {
      const [cmd, args] = platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', 'npm', ...NPM_ARGS]] : ['npm', NPM_ARGS];
      await mustRun(cmd, args, { timeoutMs: 15 * 60_000, onLine, what: 'Die Installation der Pakete' });
    },

    // Neben die laufende Oberfläche bauen, damit ein Fehler sie nicht trifft.
    async build(onLine) {
      const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
      await mustRun(process.execPath, [vite, 'build', '--outDir', distNew, '--emptyOutDir'], { timeoutMs: 10 * 60_000, onLine, what: 'Das Bauen der Oberfläche' });
      if (!fs.existsSync(path.join(distNew, 'index.html'))) throw new Error('Das Bauen der Oberfläche ist fehlgeschlagen: index.html fehlt.');
    },

    async swapDist() {
      remove(distOld);
      if (fs.existsSync(distDir)) await rename(distDir, distOld);
      await rename(distNew, distDir);
    },

    async restoreDist() {
      if (!fs.existsSync(distOld)) return;
      remove(distDir);
      await rename(distOld, distDir);
    },

    async dropOldDist() {
      remove(distOld);
    },

    // Genaue Kopie bei beendetem Server, nur für den Rückweg. Die normale
    // Sicherung in backups/ hat der Server vorher schon angelegt.
    async snapshotDb() {
      for (const ext of DB_FILES) {
        remove(snapshot + ext);
        if (fs.existsSync(dbPath + ext)) fs.copyFileSync(dbPath + ext, snapshot + ext);
      }
    },

    async restoreDb() {
      if (!fs.existsSync(snapshot)) return;
      for (const ext of DB_FILES) {
        if (fs.existsSync(snapshot + ext)) fs.copyFileSync(snapshot + ext, dbPath + ext);
        else remove(dbPath + ext);
      }
    },

    async dropSnapshot() {
      for (const ext of DB_FILES) remove(snapshot + ext);
    },

    // Startet losgelöst, damit der Server den Helfer überlebt, und wartet, bis
    // er antwortet. Er bekommt denselben Port wie vorher.
    async startServer() {
      await progress?.close();
      const proc = spawn(process.execPath, ['server.js'], {
        cwd: root,
        env: { ...process.env, MASSARCHIV_PORT: String(port) },
        detached: true,
        windowsHide: true,
        stdio: ['ignore', logFd, logFd],
      });
      child = proc;
      let exited = false;
      proc.once('exit', () => { exited = true; });
      proc.once('error', () => { exited = true; });
      proc.unref();
      const deadline = Date.now() + startTimeout;
      while (Date.now() < deadline) {
        if (await healthy()) return;
        if (exited) throw new Error('Maßarchiv ist beim Start abgebrochen (Einzelheiten in update.log)');
        await wait(300);
      }
      throw new Error('Maßarchiv antwortet nach dem Start nicht (Einzelheiten in update.log)');
    },

    async stopServer() {
      const proc = child;
      child = null;
      if (proc?.pid && proc.exitCode === null && proc.signalCode === null) {
        const gone = new Promise((resolve) => proc.once('exit', resolve));
        proc.kill();
        const hard = setTimeout(() => proc.kill('SIGKILL'), 5000);
        await gone;
        clearTimeout(hard);
      }
      await progress?.open().catch(() => {});
    },
  };
}
