// Die einzelnen Installationsschritte. Nur feste Befehle (winget, Python, pip,
// Ollama) mit festen Argumenten, ohne Shell; Downloads nur von festen Adressen
// und mit Prüfsumme. Jeder Schritt meldet Fortschritt über progress().

import path from 'node:path';
import { spawn } from 'node:child_process';
import { downloadFile } from './download.js';
import { OLLAMA_MODEL, OLLAMA_URL, parsePyList, usablePythons } from './checks.js';
import { MODEL_URL, MODEL_SIZE, MODEL_SHA256 } from './system.js';

const WINGET = ['--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'];
const tail = (text) => String(text ?? '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 240);

// Bestes vorhandenes Python für die Umgebung: über py, sonst die üblichen
// Orte einer Installation nur für den Benutzer (nach winget ist PATH dieses
// Prozesses noch alt).
export function pickPython(pyList, { localAppData, exists }) {
  const best = usablePythons(pyList)[0];
  if (best) return best.path;
  for (const minor of [14, 13, 12]) {
    const p = path.join(localAppData, 'Programs', 'Python', `Python3${minor}`, 'python.exe');
    if (exists(p)) return p;
  }
  return null;
}

// Eine Zeile aus Ollamas Pull-Strom: Status und, wenn bekannt, Anteil.
export function parseOllamaLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return null;
  }
  if (msg.error) return { error: String(msg.error) };
  const fraction = msg.total > 0 && Number.isFinite(msg.completed) ? msg.completed / msg.total : null;
  return { fraction, message: String(msg.status ?? '') };
}

export function createSetupActions({ sys, root, fetchImpl = fetch, spawnImpl = spawn }) {
  const { run, venvDir, venvPython, modelPath, ollamaExe, localAppData, exists, getJson } = sys;

  async function mustRun(cmd, args, { timeoutMs, progress, what }) {
    const r = await run(cmd, args, { timeoutMs, onLine: (line) => progress?.(null, line.slice(0, 160)) });
    if (r.code !== 0) throw new Error(`${what} ist fehlgeschlagen: ${tail(r.stderr) || tail(r.stdout) || `Code ${r.code}`}`);
    return r;
  }

  async function ollamaRunning() {
    try {
      await getJson(`${OLLAMA_URL}/api/version`, { timeoutMs: 1500 });
      return true;
    } catch {
      return false;
    }
  }

  async function ensureOllama(progress) {
    if (await ollamaRunning()) return;
    progress(null, 'Ollama wird gestartet …');
    const child = spawnImpl(ollamaExe, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on?.('error', () => {});
    child.unref?.();
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (await ollamaRunning()) return;
    }
    throw new Error('Ollama startet nicht. Bitte Ollama einmal selbst öffnen und erneut versuchen.');
  }

  return {
    async python({ progress }) {
      progress(null, 'Python wird über winget installiert …');
      await mustRun('winget', ['install', '-e', '--id', 'Python.Python.3.13', '--scope', 'user', ...WINGET], { timeoutMs: 20 * 60_000, progress, what: 'Die Installation von Python' });
    },

    async venv({ progress }) {
      let list = [];
      try {
        list = parsePyList((await run('py', ['-0p'], { timeoutMs: 10_000 })).stdout);
      } catch { /* kein py */ }
      const python = pickPython(list, { localAppData, exists });
      if (!python) throw new Error('Kein passendes Python gefunden (3.12 bis 3.14). Nach der Installation Maßarchiv bitte neu starten.');
      progress(null, 'Umgebung wird angelegt …');
      await mustRun(python, ['-m', 'venv', venvDir], { timeoutMs: 5 * 60_000, progress, what: 'Das Anlegen der Umgebung' });
      progress(null, 'Pakete werden installiert …');
      await mustRun(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '-r', path.join(root, 'scripts', 'cutout-requirements.txt')], { timeoutMs: 30 * 60_000, progress, what: 'Die Installation der Pakete' });
    },

    async 'gpu-runtime'({ progress }) {
      progress(null, 'CUDA und cuDNN werden über pip installiert (rund 1,5 GB) …');
      await mustRun(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', 'onnxruntime-gpu[cuda,cudnn]==1.32.0'], { timeoutMs: 60 * 60_000, progress, what: 'Die Installation der GPU-Laufzeit' });
    },

    async model({ progress }) {
      const mb = (n) => Math.round(n / 1024 / 1024);
      progress(0, 'Modell wird geladen …');
      await downloadFile({
        url: MODEL_URL,
        dest: modelPath,
        size: MODEL_SIZE,
        sha256: MODEL_SHA256,
        fetchImpl,
        onProgress: (done, total) => progress(total ? done / total : null, `${mb(done)} von ${mb(total)} MB`),
      });
    },

    async ollama({ progress }) {
      progress(null, 'Ollama wird über winget installiert …');
      await mustRun('winget', ['install', '-e', '--id', 'Ollama.Ollama', ...WINGET], { timeoutMs: 20 * 60_000, progress, what: 'Die Installation von Ollama' });
    },

    async 'ollama-model'({ progress }) {
      await ensureOllama(progress);
      progress(0, `${OLLAMA_MODEL} wird geladen …`);
      const res = await fetchImpl(`${OLLAMA_URL}/api/pull`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: OLLAMA_MODEL, stream: true }) });
      if (!res.ok || !res.body) throw new Error(`Ollama lädt das Modell nicht (HTTP ${res.status}).`);
      const decoder = new TextDecoder();
      let pending = '';
      for await (const chunk of res.body) {
        pending += decoder.decode(chunk, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) {
          const p = parseOllamaLine(line);
          if (!p) continue;
          if (p.error) throw new Error(`Ollama: ${p.error}`);
          progress(p.fraction, p.message);
        }
      }
    },
  };
}
