// Aktualisierung aus Sicht des laufenden Servers: neuen Stand holen, Datenbank
// sichern, Helfer starten und sich beenden. Den Rest macht scripts/update.js.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { finishJob, newJob, runStep } from './job.js';

const conflict = (message) => Object.assign(new Error(message), { status: 409 });

export function createUpdater({ source, jobFile, backup, spawnHelper, stopServer, isBusy = () => false }) {
  let active = null;
  let done = Promise.resolve();
  let checking = null;

  const job = () => active ?? jobFile.read();

  // Mehrere Fenster fragen gleichzeitig: ein Abruf bei GitHub reicht.
  function check() {
    checking ??= source.check().finally(() => { checking = null; });
    return checking;
  }

  function start() {
    if (job()?.state === 'läuft') throw conflict('Es läuft schon eine Aktualisierung.');
    if (isBusy()) throw conflict('Es läuft noch eine Installation unter „Abhängigkeiten“. Bitte erst abwarten.');
    active = newJob();
    const current = active;
    const report = (j) => jobFile.write(j);

    done = (async () => {
      try {
        report(current);
        await runStep(current, 'holen', report, async () => {
          const s = await source.check();
          if (s.blocker) throw new Error(s.blocker);
          if (s.state !== 'neu') throw new Error(s.kind === 'zip' ? 'Dieser Ordner stammt aus einem ZIP und lässt sich nicht selbst aktualisieren.' : 'Du hast schon den neuesten Stand.');
          current.from = s.installed.commit;
          current.to = s.latest.commit;
        });
        await runStep(current, 'sichern', report, () => backup('vor-update'));
        await spawnHelper();
        // Ab hier führt der Helfer die Datei.
        active = null;
        stopServer();
      } catch (error) {
        finishJob(current, error);
        try {
          report(current);
          active = null;
        } catch { /* Datei nicht schreibbar: der Stand bleibt im Speicher */ }
      }
    })();
    return structuredClone(current);
  }

  return { status: source.status, check, start, job, finished: () => done };
}

// Helfer losgelöst starten und warten, bis er sich meldet. Erst dann darf sich
// der Server beenden.
export function createHelperSpawner({ root, dataDir, getPort, timeoutMs = 20_000 }) {
  return () => new Promise((resolve, reject) => {
    const log = fs.openSync(path.join(dataDir, 'update.log'), 'w');
    const child = spawn(process.execPath, [path.join(root, 'scripts', 'update.js'), String(getPort()), String(process.pid)], {
      cwd: root,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', log, log, 'ipc'],
    });
    fs.closeSync(log);
    const settle = (fn, value) => {
      clearTimeout(timer);
      child.removeAllListeners();
      child.on('error', () => {});
      fn(value);
    };
    const fail = () => {
      child.kill();
      settle(reject, new Error('Die Aktualisierung konnte nicht starten (Einzelheiten in update.log). Es wurde nichts geändert.'));
    };
    const timer = setTimeout(fail, timeoutMs);
    child.once('error', fail);
    child.once('exit', fail);
    child.once('message', () => {
      child.unref();
      settle(resolve);
    });
  });
}
