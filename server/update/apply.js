// Neue Version einspielen, während der Server beendet ist. Scheitert etwas,
// geht es Schritt für Schritt zurück, und die alte Version startet wieder.
// Alles, was Dateien oder Prozesse außerhalb von Git anfasst, steckt in
// system (siehe system.js) und ist im Test ein Double.

import { finishJob, runStep } from './job.js';
import { LOCK_FILE } from './source.js';

const PACKAGE_FILES = ['package.json', LOCK_FILE];
const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);

export async function applyUpdate({ job, source, system, report }) {
  const { git, dirtyFiles } = source;
  const touched = { code: false, packages: false, dist: false, db: false, server: false };
  const step = (id, fn) => runStep(job, id, report, fn);

  try {
    await step('einspielen', async () => {
      const dirty = await dirtyFiles();
      if (dirty.some((f) => f !== LOCK_FILE)) throw new Error('Am Code gibt es inzwischen eigene Änderungen.');
      if (dirty.length) await git(['checkout', 'HEAD', '--', LOCK_FILE]);
      await git(['merge', '--ff-only', '--quiet', job.to]);
      touched.code = true;
    });

    await step('pakete', async (progress) => {
      if (!(await git(['diff', '--name-only', job.from, job.to, '--', ...PACKAGE_FILES]))) return;
      touched.packages = true;
      await system.npmInstall(progress);
    });

    await step('oberflaeche', async (progress) => {
      await system.build(progress);
      touched.dist = true;
      await system.swapDist();
    });

    await step('neustart', async () => {
      await system.snapshotDb();
      touched.db = true;
      touched.server = true;
      await system.startServer();
    });
    finishJob(job);
  } catch (error) {
    job.message = 'Die vorherige Version wird wiederhergestellt …';
    report(job);
    const problems = await rollBack({ job, git, system, touched });
    finishJob(job, problems.length
      ? `${sentence(error.message)} Das Zurücksetzen war nicht vollständig: ${problems.map(sentence).join(' ')}`
      : `${sentence(error.message)} Die vorherige Version läuft wieder.`);
    report(job);
    // Den Schnappschuss nur wegräumen, wenn er sicher nicht mehr gebraucht wird.
    if (touched.db && !problems.length) await system.dropSnapshot().catch(() => {});
    return;
  }

  report(job);
  await system.dropOldDist().catch(() => {});
  await system.dropSnapshot().catch(() => {});
}

// Jeder Schritt läuft, auch wenn einer davor scheitert. Pakete erst nach dem
// Code, damit npm die alte package.json sieht.
async function rollBack({ job, git, system, touched }) {
  const steps = [
    touched.server && (() => system.stopServer()),
    touched.db && (() => system.restoreDb()),
    touched.dist && (() => system.restoreDist()),
    // --keep statt --hard: überschreibt keine Änderung, die gerade dazukam.
    touched.code && (() => git(['reset', '--keep', '--quiet', job.from])),
    touched.packages && (() => system.npmInstall()),
    () => system.startServer(),
  ].filter(Boolean);
  const problems = [];
  for (const fn of steps) {
    try {
      await fn();
    } catch (error) {
      problems.push(error.message);
    }
  }
  return problems;
}
