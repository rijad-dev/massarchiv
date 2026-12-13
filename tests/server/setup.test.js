import { describe, it, expect, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSetupChecks, PACKAGE_IDS, parsePyList } from '../../server/setup/checks.js';
import { pickPython, parseOllamaLine } from '../../server/setup/actions.js';
import { run, findCudaToolkit } from '../../server/setup/system.js';
import { createInstaller } from '../../server/setup/installer.js';
import { downloadFile } from '../../server/setup/download.js';
import { setupRouter } from '../../server/routes/setup.js';
import { startTestApp } from './helpers.js';

const VENV_PY = 'C:/venv/Scripts/python.exe';
const MODEL = 'C:/home/.rembg/models/birefnet-general/birefnet-general.onnx';
const OLLAMA = 'C:/Programs/Ollama/ollama.exe';

// Ein ganzer Rechner als Test-Double: was es gibt, bestimmt world.
function system(world) {
  return {
    venvPython: VENV_PY,
    modelPath: MODEL,
    modelSize: 1000,
    ollamaExe: OLLAMA,
    async run(cmd, args) {
      if (cmd === 'py' && args[0] === '-0p') {
        if (!world.py) throw Object.assign(new Error('spawn py ENOENT'), { code: 'ENOENT' });
        return { code: 0, stdout: world.py, stderr: '' };
      }
      if (cmd === VENV_PY) {
        if (!world.venv) throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
        return { code: 0, stdout: JSON.stringify(world.venv), stderr: '' };
      }
      if (cmd === 'nvidia-smi') {
        if (!world.gpu) throw Object.assign(new Error('spawn nvidia-smi ENOENT'), { code: 'ENOENT' });
        return { code: 0, stdout: `${world.gpu}\n`, stderr: '' };
      }
      throw new Error(`unerwartet: ${cmd}`);
    },
    exists: (p) => (p === OLLAMA ? Boolean(world.ollama) : false),
    statSize: (p) => (p === MODEL ? world.modelSize ?? null : null),
    findCudaToolkit: () => world.toolkit ?? null,
    async getJson(url) {
      if (!world.ollamaRunning) throw new Error('ECONNREFUSED');
      if (url.endsWith('/api/tags')) return { models: (world.ollamaModels ?? []).map((name) => ({ name })) };
      return { version: '0.13.0' };
    },
  };
}

const states = (status) => Object.fromEntries(status.packages.flatMap((p) => p.items.map((i) => [i.id, i.state])));

const FULL = {
  py: ' -V:3.14 *        C:\\Python314\\python.exe\n -V:3.13          C:\\Python313\\python.exe\n',
  venv: { python: '3.14.5', 'onnxruntime-gpu': '1.32.0', numpy: '2.5.5', pillow: '13.0.0', 'nvidia-cudnn-cu13': null, 'nvidia-cuda-runtime': null },
  gpu: 'NVIDIA GeForce RTX 4060, 610.88',
  toolkit: 'C:/CUDA/v13.0/bin/x64',
  modelSize: 1000,
  ollama: true,
  ollamaRunning: true,
  ollamaModels: ['qwen2.5vl:7b'],
};

describe('Abhängigkeiten: Stand prüfen', () => {
  it('meldet alles als installiert, wenn alles da ist', async () => {
    const status = await createSetupChecks(system(FULL)).status();
    expect(status.packages.map((p) => p.id)).toEqual(PACKAGE_IDS);
    expect(states(status)).toEqual({ python: 'ok', venv: 'ok', 'gpu-runtime': 'ok', model: 'ok', driver: 'info', ollama: 'ok', 'ollama-model': 'ok' });
  });

  it('meldet, was fehlt, und rechnet ohne NVIDIA-Treiber mit der CPU', async () => {
    const status = await createSetupChecks(system({})).status();
    expect(states(status)).toEqual({ python: 'missing', venv: 'missing', 'gpu-runtime': 'info', model: 'missing', driver: 'info', ollama: 'missing', 'ollama-model': 'missing' });
    const driver = status.packages[0].items.find((i) => i.id === 'driver');
    expect(driver.detail).toMatch(/CPU/);
  });

  it('erkennt die GPU-Laufzeit auch ohne Toolkit über die pip-Pakete und ein halbes Modell als fehlend', async () => {
    const world = { ...FULL, toolkit: null, venv: { ...FULL.venv, 'nvidia-cudnn-cu13': '9.14.0', 'nvidia-cuda-runtime': '13.0.96' }, modelSize: 400 };
    const status = await createSetupChecks(system(world)).status();
    expect(states(status)['gpu-runtime']).toBe('ok');
    expect(states(status).model).toBe('missing');
    const noRuntime = await createSetupChecks(system({ ...FULL, toolkit: null })).status();
    expect(states(noRuntime)['gpu-runtime']).toBe('missing');
  });

  it('zählt Python als vorhanden, wenn nur eine passende Version über py da ist', async () => {
    const status = await createSetupChecks(system({ py: ' -V:3.11 *  C:\\Python311\\python.exe\n -V:3.12  C:\\Python312\\python.exe\n' })).status();
    expect(states(status).python).toBe('ok');
    const old = await createSetupChecks(system({ py: ' -V:3.10 *  C:\\Python310\\python.exe\n' })).status();
    expect(states(old).python).toBe('missing');
  });
});

describe('Abhängigkeiten: Installieren', () => {
  const missingWorld = () => ({ ...FULL, venv: null, modelSize: null, ollamaModels: [] });

  it('installiert nur, was im gewählten Paket fehlt, in fester Reihenfolge', async () => {
    const world = missingWorld();
    const done = [];
    const actions = {
      venv: async ({ progress }) => { progress(null, 'Pakete …'); done.push('venv'); world.venv = FULL.venv; },
      model: async ({ progress }) => { progress(0.5, '500 von 1000'); done.push('model'); world.modelSize = 1000; },
      'ollama-model': async () => { done.push('ollama-model'); },
    };
    let refreshed = 0;
    const installer = createInstaller({ checks: createSetupChecks(system(world)), actions, onDone: () => { refreshed += 1; } });
    const started = await installer.install(['freistellen']);
    expect(started.running).toBe(true);
    expect(started.steps.map((s) => s.id)).toEqual(['venv', 'model']);
    await installer.finished();
    expect(done).toEqual(['venv', 'model']);
    const job = installer.job();
    expect(job).toMatchObject({ running: false, error: null });
    expect(job.steps.map((s) => s.state)).toEqual(['fertig', 'fertig']);
    expect(refreshed).toBe(1);
  });

  it('bricht nach einem Fehler ab und meldet ihn', async () => {
    const world = missingWorld();
    const actions = {
      venv: async () => { throw new Error('pip: keine Verbindung'); },
      model: async () => { throw new Error('darf nicht laufen'); },
    };
    const installer = createInstaller({ checks: createSetupChecks(system(world)), actions });
    await installer.install(['freistellen']);
    await installer.finished();
    const job = installer.job();
    expect(job.error).toBe('pip: keine Verbindung');
    expect(job.steps.map((s) => s.state)).toEqual(['fehler', 'wartet']);
  });

  it('lässt immer nur eine Installation gleichzeitig laufen', async () => {
    let release;
    const actions = { venv: () => new Promise((r) => { release = r; }) };
    const installer = createInstaller({ checks: createSetupChecks(system(missingWorld())), actions });
    await installer.install(['freistellen']);
    await expect(installer.install(['lokale-ki'])).rejects.toMatchObject({ status: 409 });
    release();
    await installer.finished();
  });
});

describe('Abhängigkeiten: Download mit Prüfung', () => {
  let dir;
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
  const bytes = Buffer.from('modell-daten '.repeat(100));
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  const fetchOf = (body) => async () => new Response(body, { status: 200, headers: { 'content-length': String(body.length) } });

  it('lädt über eine .part-Datei, meldet Fortschritt und prüft Größe und Prüfsumme', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-dl-'));
    const dest = path.join(dir, 'modelle', 'm.onnx');
    const seen = [];
    await downloadFile({ url: 'https://example.invalid/m.onnx', dest, size: bytes.length, sha256: sha, fetchImpl: fetchOf(bytes), onProgress: (done, total) => seen.push([done, total]) });
    expect(fs.readFileSync(dest).equals(bytes)).toBe(true);
    expect(fs.existsSync(`${dest}.part`)).toBe(false);
    expect(seen.at(-1)).toEqual([bytes.length, bytes.length]);
  });

  it('verwirft eine falsche Datei und lässt nichts liegen', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-dl-'));
    const dest = path.join(dir, 'm.onnx');
    const wrong = Buffer.from('x'.repeat(bytes.length));
    await expect(downloadFile({ url: 'https://example.invalid/m.onnx', dest, size: bytes.length, sha256: sha, fetchImpl: fetchOf(wrong) })).rejects.toThrow(/Prüfsumme/);
    await expect(downloadFile({ url: 'https://example.invalid/m.onnx', dest, size: bytes.length + 5, sha256: sha, fetchImpl: fetchOf(bytes) })).rejects.toThrow(/Größe|unvollständig/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});

describe('Abhängigkeiten: Routen', () => {
  let app;
  afterEach(async () => { await app?.close(); app = null; });

  it('liefert den Stand, startet eine Installation und zeigt den Fortschritt', async () => {
    const world = { ...FULL, ollamaModels: [] };
    const actions = { 'ollama-model': async ({ progress }) => { progress(0.25, 'pulling'); } };
    const checks = createSetupChecks(system(world));
    const installer = createInstaller({ checks, actions });
    app = await startTestApp({ extraRouters: () => [setupRouter({ checks, installer })] });
    const status = await app.request({ url: '/api/setup/status' });
    expect(states(status.json)['ollama-model']).toBe('missing');
    expect((await app.request({ method: 'POST', url: '/api/setup/install', body: { packages: ['gibtsnicht'] } })).status).toBe(400);
    expect((await app.request({ method: 'POST', url: '/api/setup/install', body: {} })).status).toBe(400);
    const r = await app.request({ method: 'POST', url: '/api/setup/install', body: { packages: ['lokale-ki'] } });
    expect(r.status).toBe(202);
    await installer.finished();
    const job = await app.request({ url: '/api/setup/job' });
    expect(job.json).toMatchObject({ running: false, error: null });
    expect(job.json.steps.map((s) => s.id)).toEqual(['ollama-model']);
  });
});

describe('Abhängigkeiten: Helfer', () => {
  it('liest die Python-Liste und nimmt das neueste passende Python', () => {
    const list = parsePyList(' -V:3.14 *        C:\\Python314\\python.exe\r\n -V:3.10   C:\\Python310\\python.exe\n -V:Astral/CPython3.14.5 C:\\uv\\python.exe\n');
    expect(list.map((p) => `${p.major}.${p.minor}`)).toEqual(['3.14', '3.10']);
    expect(pickPython(list, { localAppData: 'C:/L', exists: () => false })).toBe('C:\\Python314\\python.exe');
    const fresh = path.join('C:/L', 'Programs', 'Python', 'Python313', 'python.exe');
    expect(pickPython([], { localAppData: 'C:/L', exists: (p) => p === fresh })).toBe(fresh);
    expect(pickPython([], { localAppData: 'C:/L', exists: () => false })).toBeNull();
  });

  it('liest Ollamas Fortschritt Zeile für Zeile', () => {
    expect(parseOllamaLine('{"status":"pulling 3a4b","total":200,"completed":50}')).toEqual({ fraction: 0.25, message: 'pulling 3a4b' });
    expect(parseOllamaLine('{"status":"success"}')).toEqual({ fraction: null, message: 'success' });
    expect(parseOllamaLine('{"error":"pull model manifest: file does not exist"}')).toEqual({ error: 'pull model manifest: file does not exist' });
    expect(parseOllamaLine('kein json')).toBeNull();
  });

  it('startet Programme ohne Shell und meldet Zeilen einzeln', async () => {
    const lines = [];
    const r = await run(process.execPath, ['-e', 'console.log("eins"); console.error("zwei"); process.exit(3)'], { onLine: (l) => lines.push(l) });
    expect(r.code).toBe(3);
    expect(r.stdout.trim()).toBe('eins');
    expect(lines.sort()).toEqual(['eins', 'zwei']);
    await expect(run('gibt-es-sicher-nicht-123', [])).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('findet das neueste CUDA-Toolkit mit Laufzeit-DLL', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-cuda-'));
    try {
      for (const [v, sub, file] of [['v12.4', 'bin', 'cudart64_12.dll'], ['v13.0', path.join('bin', 'x64'), 'cudart64_13.dll'], ['v13.1', 'bin', 'leer.txt']]) {
        fs.mkdirSync(path.join(root, v, sub), { recursive: true });
        fs.writeFileSync(path.join(root, v, sub, file), '');
      }
      expect(findCudaToolkit(root)).toBe(path.join(root, 'v13.0', 'bin', 'x64'));
      expect(findCudaToolkit(path.join(root, 'fehlt'))).toBeNull();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
