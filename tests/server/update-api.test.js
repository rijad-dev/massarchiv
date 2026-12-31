import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createUpdateSource } from '../../server/update/source.js';
import { createUpdater } from '../../server/update/updater.js';
import { createJobFile, finishJob, newJob } from '../../server/update/job.js';
import { updateRouter } from '../../server/routes/update.js';
import { run } from '../../server/setup/system.js';
import { startTestApp } from './helpers.js';
import { commit, createRepos } from './update-git.js';

let repos;
let app;
let updater;
let events;
let options;

async function start(overrides = {}) {
  events = [];
  options = {
    url: repos.remote,
    backup: async (reason) => { events.push(`backup ${reason}`); },
    spawnHelper: async () => { events.push('helfer'); },
    stopServer: () => { events.push('stopp'); },
    isBusy: () => false,
    ...overrides,
  };
  app = await startTestApp({
    extraRouters: ({ config }) => {
      updater = createUpdater({ source: createUpdateSource({ root: repos.root, run, url: options.url }), jobFile: createJobFile(config.dataDir), ...options });
      return [updateRouter({ updater })];
    },
  });
}
beforeEach(() => { repos = createRepos(); });
afterEach(async () => {
  await app?.close();
  repos.cleanup();
});

const get = (url) => app.request({ url });
const post = (url) => app.request({ method: 'POST', url, body: {} });

describe('Aktualisierung über die API', () => {
  it('prüft, holt, sichert, startet den Helfer und beendet erst dann den Server', async () => {
    await start();
    const last = commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    expect((await post('/api/update/check')).json).toMatchObject({ state: 'neu', count: 1 });
    const r = await post('/api/update/start');
    expect(r.status).toBe(202);
    expect(r.json.state).toBe('läuft');
    await updater.finished();
    expect(events).toEqual(['backup vor-update', 'helfer', 'stopp']);
    expect((await get('/api/update/job')).json).toMatchObject({ id: r.json.id, state: 'läuft', from: repos.first, to: last });
  });

  it('lässt nur eine Aktualisierung gleichzeitig zu', async () => {
    await start();
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    const both = await Promise.all([post('/api/update/start'), post('/api/update/start')]);
    expect(both.map((r) => r.status).sort()).toEqual([202, 409]);
    await updater.finished();
    expect((await post('/api/update/start')).status).toBe(409);
    expect(events.filter((e) => e === 'helfer')).toHaveLength(1);
  });

  it('lehnt ab, solange Abhängigkeiten installiert werden', async () => {
    await start({ isBusy: () => true });
    const r = await post('/api/update/start');
    expect(r.status).toBe(409);
    expect(r.json.error).toMatch(/Installation/);
  });

  it('bricht ohne Neuerung oder mit eigenen Änderungen ab, der Server läuft weiter', async () => {
    await start();
    await post('/api/update/start');
    await updater.finished();
    expect((await get('/api/update/job')).json).toMatchObject({ state: 'fehler', error: expect.stringMatching(/neueste/) });
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    fs.writeFileSync(path.join(repos.root, 'app.js'), 'eigenes\n');
    await post('/api/update/start');
    await updater.finished();
    expect((await get('/api/update/job')).json.error).toContain('app.js');
    expect(events).toEqual([]);
  });

  it('beendet den Server nicht, wenn der Helfer nicht startet', async () => {
    await start({ spawnHelper: async () => { throw new Error('Helfer startet nicht'); } });
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    await post('/api/update/start');
    await updater.finished();
    expect((await get('/api/update/job')).json).toMatchObject({ state: 'fehler', error: 'Helfer startet nicht' });
    expect(events).not.toContain('stopp');
  });

  it('meldet offline den Fehler und zeigt trotzdem den installierten Stand', async () => {
    await start({ url: path.join(repos.tmp, 'gibtsnicht') });
    const r = await post('/api/update/check');
    expect(r.status).toBe(502);
    expect(r.json.error).toMatch(/GitHub ist nicht erreichbar/);
    expect((await get('/api/update/status')).json.installed.commit).toBe(repos.first);
  });

  it('hält eine Aktualisierung, deren Prozess weg ist, nicht für laufend', async () => {
    await start();
    const file = createJobFile(app.config.dataDir);
    file.write({ ...newJob({ from: 'a', to: 'b' }), pid: 2 ** 30 });
    expect((await get('/api/update/job')).json).toMatchObject({ state: 'fehler', error: expect.stringMatching(/unterbrochen/) });
    const done = newJob({ from: 'a', to: 'b' });
    finishJob(done);
    file.write(done);
    expect((await get('/api/update/job')).json.state).toBe('fertig');
  });

  it('nimmt keinen Start von fremden Seiten an', async () => {
    await start();
    expect((await app.request({ method: 'POST', url: '/api/update/start', origin: 'https://boese.example', body: {} })).status).toBe(403);
  });
});
