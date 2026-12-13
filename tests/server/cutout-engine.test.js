import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { resolveCutoutSetup, createCutoutEngine } from '../../server/cutout/engine.js';

const HOME = path.join('C:', 'Users', 'nutzer');
const LOCAL = path.join(HOME, 'AppData', 'Local');
const VENV_PY = path.join(LOCAL, 'Massarchiv', 'cutout-venv', 'Scripts', 'python.exe');
const MODEL = path.join(HOME, '.rembg', 'models', 'birefnet-general', 'birefnet-general.onnx');

describe('Freistellen: Einrichtung finden', () => {
  it('nimmt die eigene Umgebung und das Modell aus ~/.rembg', () => {
    const exists = (p) => [VENV_PY, MODEL].includes(p);
    expect(resolveCutoutSetup({ LOCALAPPDATA: LOCAL }, { exists, homedir: HOME })).toEqual({ python: VENV_PY, model: MODEL, reason: null });
  });

  it('lässt sich über die Umgebung umstellen', () => {
    const exists = () => true;
    const s = resolveCutoutSetup({ MASSARCHIV_CUTOUT_PYTHON: 'D:/py/python.exe', MASSARCHIV_CUTOUT_MODEL: 'D:/m/model.onnx' }, { exists, homedir: HOME });
    expect(s).toEqual({ python: 'D:/py/python.exe', model: 'D:/m/model.onnx', reason: null });
  });

  it('sagt, was fehlt', () => {
    expect(resolveCutoutSetup({ LOCALAPPDATA: LOCAL }, { exists: (p) => p === MODEL, homedir: HOME }).reason).toMatch(/Python-Umgebung/);
    expect(resolveCutoutSetup({ LOCALAPPDATA: LOCAL }, { exists: (p) => p === VENV_PY, homedir: HOME }).reason).toMatch(/Modell/);
  });
});

// Ein Arbeiter zum Testen: antwortet wie der Python-Arbeiter, Zeile für Zeile.
function fakeSpawn({ provider = 'cuda', failJob = false, crashOnJob = false } = {}) {
  const spawned = [];
  const impl = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.killed = false;
    child.kill = () => { child.killed = true; child.emit('exit', null, 'SIGTERM'); };
    spawned.push({ cmd, args, env: opts?.env, child });
    setTimeout(() => child.stdout.write(`${JSON.stringify({ ready: true, provider })}\n`), 5);
    let buf = '';
    child.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const job = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (crashOnJob) { child.emit('exit', 1, null); return; }
        const reply = failJob ? { id: job.id, ok: false, error: 'Kein Motiv erkannt.' } : { id: job.id, ok: true, provider, ms: 950, width: 800, height: 1000 };
        setTimeout(() => child.stdout.write(`${JSON.stringify(reply)}\n`), 5);
      }
    });
    return child;
  };
  return { impl, spawned };
}

const SETUP = { python: 'py.exe', model: 'model.onnx', reason: null };

describe('Freistellen: Arbeiter', () => {
  it('startet bei Bedarf, meldet die GPU und stellt Bild für Bild frei', async () => {
    const f = fakeSpawn();
    const engine = createCutoutEngine({ setup: SETUP, script: 'worker.py', spawnImpl: f.impl });
    expect(engine.status()).toMatchObject({ available: true, provider: null });
    const [a, b] = await Promise.all([engine.run('in-a.jpg', 'out-a.webp'), engine.run('in-b.jpg', 'out-b.webp')]);
    expect(a).toMatchObject({ provider: 'cuda', ms: 950 });
    expect(b.width).toBe(800);
    expect(f.spawned).toHaveLength(1);
    expect(f.spawned[0].args).toEqual(['-I', 'worker.py']);
    expect(f.spawned[0].env.MASSARCHIV_CUTOUT_MODEL).toBe('model.onnx');
    expect(engine.status().provider).toBe('cuda');
    engine.stop();
  });

  it('reicht Fehler eines Bildes weiter, ohne den Arbeiter zu verlieren', async () => {
    const f = fakeSpawn({ failJob: true });
    const engine = createCutoutEngine({ setup: SETUP, script: 'worker.py', spawnImpl: f.impl });
    await expect(engine.run('in.jpg', 'out.webp')).rejects.toThrow(/Kein Motiv/);
    expect(f.spawned[0].child.killed).toBe(false);
    engine.stop();
  });

  it('startet nach einem Absturz beim nächsten Bild neu', async () => {
    const f = fakeSpawn({ crashOnJob: true });
    const engine = createCutoutEngine({ setup: SETUP, script: 'worker.py', spawnImpl: f.impl });
    await expect(engine.run('in.jpg', 'out.webp')).rejects.toThrow(/beendet/);
    await expect(engine.run('in.jpg', 'out.webp')).rejects.toThrow(/beendet/);
    expect(f.spawned).toHaveLength(2);
    engine.stop();
  });

  it('meldet fehlende Einrichtung, ohne etwas zu starten', async () => {
    const f = fakeSpawn();
    const engine = createCutoutEngine({ setup: { python: null, model: null, reason: 'Python-Umgebung fehlt.' }, script: 'worker.py', spawnImpl: f.impl });
    expect(engine.status()).toMatchObject({ available: false, reason: 'Python-Umgebung fehlt.' });
    await expect(engine.run('in.jpg', 'out.webp')).rejects.toMatchObject({ status: 503 });
    expect(f.spawned).toHaveLength(0);
  });

  it('übernimmt nach einer Installation die neue Einrichtung und startet frisch', async () => {
    const f = fakeSpawn();
    const engine = createCutoutEngine({ setup: { python: null, model: null, reason: 'Python-Umgebung fehlt.' }, script: 'worker.py', spawnImpl: f.impl });
    expect(engine.status().available).toBe(false);
    engine.refresh(SETUP);
    expect(engine.status()).toMatchObject({ available: true, reason: null, model: 'model.onnx' });
    await engine.run('in.jpg', 'out.webp');
    engine.refresh({ ...SETUP, model: 'neu.onnx' });
    expect(f.spawned[0].child.killed).toBe(true);
    await engine.run('in.jpg', 'out.webp');
    expect(f.spawned[1].env.MASSARCHIV_CUTOUT_MODEL).toBe('neu.onnx');
    engine.stop();
  });

  it('beendet den Arbeiter nach Leerlauf', async () => {
    const f = fakeSpawn();
    const engine = createCutoutEngine({ setup: SETUP, script: 'worker.py', spawnImpl: f.impl, idleMs: 30 });
    await engine.run('in.jpg', 'out.webp');
    await new Promise((r) => setTimeout(r, 80));
    expect(f.spawned[0].child.killed).toBe(true);
    engine.stop();
  });
});
