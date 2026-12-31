// Stand einer Aktualisierung. Er liegt als Datei im Datenordner, weil ihn drei
// Prozesse nacheinander brauchen: der alte Server, der Helfer, der neue Server.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const JOB_FILE = 'update.local.json';
const MAX_AGE = 60 * 60_000;

const STEPS = [
  ['holen', 'Neue Version holen'],
  ['sichern', 'Datenbank sichern'],
  ['einspielen', 'Neue Version einspielen'],
  ['pakete', 'Pakete abgleichen'],
  ['oberflaeche', 'Oberfläche bauen'],
  ['neustart', 'Neu starten'],
];

export function newJob({ from, to } = {}) {
  return {
    id: crypto.randomUUID(),
    state: 'läuft',
    steps: STEPS.map(([id, label]) => ({ id, label, state: 'wartet' })),
    message: '',
    error: null,
    from: from ?? null,
    to: to ?? null,
    pid: process.pid,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
}

// Einen Schritt ausführen und seinen Stand melden. Fehler gehen weiter.
export async function runStep(job, id, report, fn) {
  const step = job.steps.find((s) => s.id === id);
  step.state = 'läuft';
  job.message = '';
  report(job);
  try {
    const result = await fn((line) => {
      job.message = String(line).slice(0, 160);
      report(job);
    });
    step.state = 'fertig';
    return result;
  } catch (error) {
    step.state = 'fehler';
    throw error;
  } finally {
    job.message = '';
    report(job);
  }
}

export function finishJob(job, error = null) {
  job.state = error ? 'fehler' : 'fertig';
  job.error = error ? String(error?.message ?? error).slice(0, 600) : null;
  job.message = '';
  job.finishedAt = new Date().toISOString();
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

export function createJobFile(dir) {
  const file = path.join(dir, JOB_FILE);
  return {
    file,
    // Über eine Zwischendatei, damit niemand einen halben Stand liest.
    write(job) {
      const part = `${file}.part`;
      const text = JSON.stringify(job, null, 2);
      fs.writeFileSync(part, text);
      try {
        fs.renameSync(part, file);
      } catch {
        // Windows verweigert das Umbenennen, solange jemand die Datei liest.
        fs.writeFileSync(file, text);
        fs.rmSync(part, { force: true });
      }
    },
    // Läuft laut Datei etwas, dessen Prozess weg ist, wurde es unterbrochen.
    read() {
      let job;
      try {
        job = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        return null;
      }
      if (job?.state !== 'läuft') return job;
      const fresh = Date.now() - Date.parse(job.startedAt) < MAX_AGE;
      if (fresh && alive(job.pid)) return job;
      finishJob(job, 'Die Aktualisierung wurde unterbrochen. Bitte erneut versuchen.');
      return job;
    },
  };
}
