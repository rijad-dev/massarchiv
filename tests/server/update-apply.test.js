import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createUpdateSource } from '../../server/update/source.js';
import { applyUpdate } from '../../server/update/apply.js';
import { createSystem } from '../../server/update/system.js';
import { createProgressServer } from '../../server/update/progress.js';
import { newJob } from '../../server/update/job.js';
import { run } from '../../server/setup/system.js';
import { commit, createRepos, git } from './update-git.js';
import { rawRequest } from './helpers.js';

let repos;
let source;
let calls;
let system;
beforeEach(() => {
  repos = createRepos();
  source = createUpdateSource({ root: repos.root, run, url: repos.remote });
  calls = [];
  const note = (name) => async () => { calls.push(name); };
  system = Object.fromEntries(['npmInstall', 'build', 'swapDist', 'restoreDist', 'dropOldDist', 'snapshotDb', 'restoreDb', 'dropSnapshot', 'startServer', 'stopServer'].map((n) => [n, note(n)]));
});
afterEach(() => repos.cleanup());

const appText = () => fs.readFileSync(path.join(repos.root, 'app.js'), 'utf8');

async function apply(overrides = {}) {
  const { latest, installed } = await source.check();
  const job = newJob({ from: installed.commit, to: latest.commit });
  await applyUpdate({ job, source, system: { ...system, ...overrides }, report: () => {} });
  return job;
}
const states = (job) => Object.fromEntries(job.steps.map((s) => [s.id, s.state]));

describe('Einspielen', () => {
  it('spielt ein, baut neu und startet, ohne unnötig Pakete zu installieren', async () => {
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    const job = await apply();
    expect(job).toMatchObject({ state: 'fertig', error: null });
    expect(appText()).toBe('zwei\n');
    expect(calls).toEqual(['build', 'swapDist', 'snapshotDb', 'startServer', 'dropOldDist', 'dropSnapshot']);
    expect(git(repos.root, 'branch', '--show-current')).toBe('main');
  });

  it('installiert Pakete, wenn sie sich geändert haben, trotz umgeschriebener package-lock.json', async () => {
    commit(repos.remote, 'Paket', { 'package.json': '{"a":1}\n', 'package-lock.json': '{"a":1}\n' });
    fs.writeFileSync(path.join(repos.root, 'package-lock.json'), '{"npm":1}\n');
    const job = await apply();
    expect(job.state).toBe('fertig');
    expect(calls[0]).toBe('npmInstall');
    expect(fs.readFileSync(path.join(repos.root, 'package-lock.json'), 'utf8')).toBe('{"a":1}\n');
  });

  it('nimmt bei einem Fehler beim Bauen alles zurück und startet die alte Version', async () => {
    commit(repos.remote, 'Kaputt', { 'app.js': 'zwei\n', 'package.json': '{"a":1}\n' });
    const job = await apply({ build: async () => { throw new Error('Baufehler'); } });
    expect(job.state).toBe('fehler');
    expect(job.error).toContain('Baufehler');
    expect(states(job)).toMatchObject({ oberflaeche: 'fehler', neustart: 'wartet' });
    expect(appText()).toBe('eins\n');
    expect(git(repos.root, 'rev-parse', 'HEAD')).toBe(repos.first);
    expect(calls).toEqual(['npmInstall', 'npmInstall', 'startServer']);
  });

  it('holt Code, Oberfläche und Datenbank zurück, wenn die neue Version nicht startet', async () => {
    commit(repos.remote, 'Startet nicht', { 'app.js': 'zwei\n' });
    let starts = 0;
    const job = await apply({ startServer: async () => { calls.push('startServer'); starts += 1; if (starts === 1) throw new Error('antwortet nicht'); } });
    expect(job.error).toContain('antwortet nicht');
    expect(appText()).toBe('eins\n');
    expect(calls).toEqual(['build', 'swapDist', 'snapshotDb', 'startServer', 'stopServer', 'restoreDb', 'restoreDist', 'startServer', 'dropSnapshot']);
  });

  it('rührt nichts an, wenn inzwischen eigene Änderungen da sind', async () => {
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    const { latest, installed } = await source.check();
    fs.writeFileSync(path.join(repos.root, 'app.js'), 'eigenes\n');
    const job = newJob({ from: installed.commit, to: latest.commit });
    await applyUpdate({ job, source, system, report: () => {} });
    expect(job.state).toBe('fehler');
    expect(appText()).toBe('eigenes\n');
    expect(calls).toEqual(['startServer']);
  });

  it('startet die alte Version auch, wenn das Zurücksetzen selbst scheitert, und sagt es', async () => {
    commit(repos.remote, 'Kaputt', { 'app.js': 'zwei\n', 'package.json': '{"a":1}\n' });
    const job = await apply({ npmInstall: async () => { throw new Error('kein Netz'); } });
    expect(job.error).toMatch(/kein Netz.*nicht vollständig/);
    expect(appText()).toBe('eins\n');
    expect(calls).toEqual(['startServer']);
  });
});

describe('Dateien beim Einspielen', () => {
  const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
  const read = (p) => fs.readFileSync(p, 'utf8');

  it('tauscht die Oberfläche und holt sie zurück', async () => {
    const distDir = path.join(repos.tmp, 'dist');
    const sys = createSystem({ root: repos.root, distDir, dbPath: path.join(repos.tmp, 'w.db'), port: 1, run });
    write(path.join(distDir, 'index.html'), 'alt');
    write(path.join(`${distDir}-neu`, 'index.html'), 'neu');
    await sys.swapDist();
    expect(read(path.join(distDir, 'index.html'))).toBe('neu');
    await sys.restoreDist();
    expect(read(path.join(distDir, 'index.html'))).toBe('alt');
    expect(fs.existsSync(`${distDir}-alt`)).toBe(false);
  });

  it('stellt die Datenbank samt WAL genau wieder her', async () => {
    const dbPath = path.join(repos.tmp, 'wardrobe.db');
    const sys = createSystem({ root: repos.root, distDir: path.join(repos.tmp, 'dist'), dbPath, port: 1, run });
    write(dbPath, 'alt');
    await sys.snapshotDb();
    write(dbPath, 'umgebaut');
    write(`${dbPath}-wal`, 'rest');
    await sys.restoreDb();
    expect(read(dbPath)).toBe('alt');
    expect(fs.existsSync(`${dbPath}-wal`)).toBe(false);
    await sys.dropSnapshot();
    expect(fs.readdirSync(repos.tmp).filter((f) => f.startsWith('wardrobe.db'))).toEqual(['wardrobe.db']);
  });
});

describe('Fortschritt während des Neustarts', () => {
  it('beantwortet nur den Stand, sperrt den Rest und fremde Hosts', async () => {
    const job = newJob({ from: 'a', to: 'b' });
    const progress = createProgressServer({ port: 0, getJob: () => job });
    const port = await progress.open();
    try {
      expect((await rawRequest(port, { url: '/api/update/job' })).json.id).toBe(job.id);
      expect((await rawRequest(port, { url: '/api/health' })).status).toBe(503);
      const page = await rawRequest(port, { url: '/' });
      expect(page.status).toBe(503);
      expect(page.text).toContain('wird aktualisiert');
      expect((await rawRequest(port, { url: '/api/update/job', host: 'boese.example' })).status).toBe(403);
    } finally {
      await progress.close();
    }
    await expect(rawRequest(port, { url: '/' })).rejects.toThrow();
  });
});
