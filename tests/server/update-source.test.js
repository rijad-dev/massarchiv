import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createUpdateSource, ZIP_URL } from '../../server/update/source.js';
import { run } from '../../server/setup/system.js';
import { commit, createRepos, git } from './update-git.js';

let repos;
let source;
beforeEach(() => {
  repos = createRepos();
  source = createUpdateSource({ root: repos.root, run, url: repos.remote });
});
afterEach(() => repos.cleanup());

describe('Stand der Aktualisierung', () => {
  it('meldet neue Änderungen mit Titel, die neueste zuerst', async () => {
    commit(repos.remote, 'Rechner: größer', { 'app.js': 'zwei\n' });
    const last = commit(repos.remote, 'Teilen: Liste', { 'app.js': 'drei\n' });
    const s = await source.check();
    expect(s).toMatchObject({ kind: 'git', state: 'neu', count: 2, blocker: null });
    expect(s.changes.map((c) => c.title)).toEqual(['Teilen: Liste', 'Rechner: größer']);
    expect(s.latest.commit).toBe(last);
    expect(s.installed.commit).toBe(repos.first);
    expect(Number.isNaN(Date.parse(s.installed.date))).toBe(false);
  });

  it('ist aktuell bei gleichem Stand, und vor dem ersten Prüfen ohne „latest“', async () => {
    expect((await source.status()).latest).toBeNull();
    expect(await source.check()).toMatchObject({ state: 'aktuell', count: 0, changes: [] });
  });

  it('ist aktuell, wenn der Ordner GitHub voraus ist', async () => {
    commit(repos.root, 'Eigenes', { 'neu.js': 'x\n' });
    expect(await source.check()).toMatchObject({ state: 'aktuell', blocker: null });
  });

  it('blockiert bei geänderten Dateien und nennt sie', async () => {
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    fs.writeFileSync(path.join(repos.root, 'app.js'), 'eigenes\n');
    const s = await source.check();
    expect(s.state).toBe('blockiert');
    expect(s.blocker).toContain('app.js');
  });

  it('lässt sich von package-lock.json und fremden neuen Dateien nicht aufhalten', async () => {
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    fs.writeFileSync(path.join(repos.root, 'package-lock.json'), '{"npm":1}\n');
    fs.writeFileSync(path.join(repos.root, 'notiz.txt'), 'x');
    expect((await source.check()).state).toBe('neu');
    expect(await source.dirtyFiles()).toEqual(['package-lock.json']);
  });

  it('blockiert bei eigenen Commits neben neuen Änderungen', async () => {
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    commit(repos.root, 'Eigenes', { 'neu.js': 'x\n' });
    const s = await source.check();
    expect(s.state).toBe('blockiert');
    expect(s.blocker).toMatch(/eigene Commits/);
  });

  it('nennt beim entpackten ZIP den Download-Link', async () => {
    fs.rmSync(path.join(repos.root, '.git'), { recursive: true });
    expect(await source.check()).toMatchObject({ kind: 'zip', state: 'zip', zipUrl: ZIP_URL });
  });

  it('meldet verständlich, wenn GitHub oder Git fehlt', async () => {
    const offline = createUpdateSource({ root: repos.root, run, url: path.join(repos.tmp, 'gibtsnicht') });
    await expect(offline.check()).rejects.toThrow(/GitHub ist nicht erreichbar/);
    expect((await offline.status()).installed.commit).toBe(repos.first);
    const ohneGit = createUpdateSource({ root: repos.root, run: async () => { throw Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' }); } });
    await expect(ohneGit.status()).rejects.toThrow(/Git wurde nicht gefunden/);
  });

  it('verändert beim Prüfen weder Dateien noch Zweige', async () => {
    commit(repos.remote, 'Neu', { 'app.js': 'zwei\n' });
    await source.check();
    expect(git(repos.root, 'rev-parse', 'HEAD', 'origin/main')).toBe(`${repos.first}\n${repos.first}`);
    expect(fs.readFileSync(path.join(repos.root, 'app.js'), 'utf8')).toBe('eins\n');
  });
});
