// Helfer für „Aktualisierung“ in den Einstellungen. Der Server startet ihn
// losgelöst und beendet sich dann; unter Windows lassen sich gesperrte Dateien
// (SQLite) erst danach ersetzen. Alle Module werden vor dem Einspielen geladen,
// der Austausch der Dateien trifft den laufenden Helfer also nicht.

import { loadConfig } from '../server/config.js';
import { run } from '../server/setup/system.js';
import { applyUpdate } from '../server/update/apply.js';
import { createJobFile, finishJob } from '../server/update/job.js';
import { createProgressServer } from '../server/update/progress.js';
import { createUpdateSource } from '../server/update/source.js';
import { createSystem } from '../server/update/system.js';

const [port, serverPid] = process.argv.slice(2).map(Number);
const config = loadConfig();
const jobFile = createJobFile(config.dataDir);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const job = { ...jobFile.read(), pid: process.pid };
const report = (j) => {
  try {
    jobFile.write(j);
  } catch (error) {
    console.error('Stand nicht gespeichert:', error.message);
  }
};

const running = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

if (job.state !== 'läuft' || !job.to || !port || !serverPid) {
  console.error('Keine laufende Aktualisierung gefunden.');
  process.exit(1);
}
report(job);
process.send?.('bereit');
if (process.connected) process.disconnect();

for (let i = 0; i < 100 && running(serverPid); i++) await wait(200);
if (running(serverPid)) {
  finishJob(job, 'Maßarchiv ließ sich nicht beenden. Es wurde nichts geändert.');
  report(job);
  process.exit(1);
}

const progress = createProgressServer({ port, getJob: () => job });
await progress.open().catch((error) => console.error('Fortschritt nicht verfügbar:', error.message));
const system = createSystem({ root: config.root, distDir: config.distDir, dbPath: config.dbPath, port, run, progress, logFd: 'inherit' });

await applyUpdate({ job, source: createUpdateSource({ root: config.root, run }), system, report });
console.log(job.state === 'fertig' ? 'Aktualisierung fertig.' : `Aktualisierung fehlgeschlagen: ${job.error}`);
await progress.close();
process.exit(0);
