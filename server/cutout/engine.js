// Freistellen: Ein Python-Arbeiter (scripts/cutout_worker.py) entfernt den
// Hintergrund eines Fotos mit BiRefNet über ONNX Runtime, auf der GPU (CUDA),
// sonst auf der CPU. Der Arbeiter lädt das Modell einmal und bleibt offen,
// bis er eine Weile nichts zu tun hatte. Gesprochen wird über eine JSON-Zeile
// pro Auftrag auf stdin und stdout.
//
// Gefunden wird die Einrichtung ohne persönliche Pfade im Code:
//   Python: MASSARCHIV_CUTOUT_PYTHON, sonst die eigene Umgebung unter
//           %LOCALAPPDATA%\Massarchiv\cutout-venv
//   Modell: MASSARCHIV_CUTOUT_MODEL, sonst BiRefNet-general unter ~/.rembg
//           oder ~/.u2net (wie rembg es ablegt)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const MODEL_FILE = 'birefnet-general.onnx';

export class CutoutError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

export function resolveCutoutSetup(env = process.env, { exists = fs.existsSync, homedir = os.homedir() } = {}) {
  const pythonCandidates = [env.MASSARCHIV_CUTOUT_PYTHON, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Massarchiv', 'cutout-venv', 'Scripts', 'python.exe')].filter(Boolean);
  const modelCandidates = [
    env.MASSARCHIV_CUTOUT_MODEL,
    path.join(homedir, '.rembg', 'models', 'birefnet-general', MODEL_FILE),
    path.join(homedir, '.rembg', 'models', MODEL_FILE),
    path.join(homedir, '.u2net', MODEL_FILE),
  ].filter(Boolean);
  const python = pythonCandidates.find((p) => exists(p)) ?? null;
  const model = modelCandidates.find((p) => exists(p)) ?? null;
  let reason = null;
  if (!python) reason = 'Die Python-Umgebung fürs Freistellen fehlt (siehe README, Abschnitt Freistellen).';
  else if (!model) reason = `Das Modell ${MODEL_FILE} wurde nicht gefunden.`;
  return { python, model, reason };
}

const usable = (s) => Boolean(s?.python && s?.model && !s.reason);

export function createCutoutEngine({ setup: initialSetup, script, spawnImpl = spawn, idleMs = 5 * 60_000, readyTimeoutMs = 180_000, jobTimeoutMs = 120_000, log = () => {} }) {
  let setup = initialSetup;
  let available = usable(setup);
  let child = null;
  let ready = null;
  let provider = null;
  let lastError = null;
  let nextId = 1;
  let idleTimer = null;
  const jobs = new Map();

  function failAll(error) {
    for (const job of jobs.values()) {
      clearTimeout(job.timer);
      job.reject(error);
    }
    jobs.clear();
  }

  function start() {
    if (ready) return ready;
    ready = new Promise((resolve, reject) => {
      let proc;
      try {
        proc = spawnImpl(setup.python, ['-I', script], {
          env: { ...process.env, MASSARCHIV_CUTOUT_MODEL: setup.model, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        });
      } catch (error) {
        ready = null;
        reject(new CutoutError(`Freistellen startet nicht: ${error.message}`, 503));
        return;
      }
      child = proc;
      const timer = setTimeout(() => {
        reject(new CutoutError('Das Modell fürs Freistellen lädt zu lange.', 504));
        proc.kill();
      }, readyTimeoutMs);
      let buf = '';
      proc.stdout.setEncoding?.('utf8');
      proc.stdout.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          let msg;
          try {
            msg = JSON.parse(line);
          } catch {
            continue;
          }
          if ('ready' in msg) {
            clearTimeout(timer);
            if (msg.ready) {
              provider = msg.provider ?? null;
              resolve(proc);
            } else {
              lastError = String(msg.error ?? 'unbekannt');
              reject(new CutoutError(`Freistellen nicht bereit: ${lastError}`, 503));
              proc.kill();
            }
            continue;
          }
          const job = jobs.get(msg.id);
          if (!job) continue;
          jobs.delete(msg.id);
          clearTimeout(job.timer);
          if (msg.ok) job.resolve({ provider: msg.provider ?? provider, ms: msg.ms, width: msg.width, height: msg.height });
          else job.reject(new CutoutError(String(msg.error ?? 'Freistellen fehlgeschlagen.'), 422));
        }
      });
      proc.stderr?.on('data', (d) => log(String(d).trim()));
      proc.on('exit', () => {
        clearTimeout(timer);
        if (child === proc) {
          child = null;
          ready = null;
        }
        reject(new CutoutError('Freistellen wurde beendet, bevor es bereit war.', 503));
        failAll(new CutoutError('Freistellen wurde beendet.', 503));
      });
      proc.on('error', (error) => {
        lastError = error.message;
        proc.emit('exit', 1, null);
      });
    });
    ready.catch(() => { ready = null; });
    return ready;
  }

  function touch() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!jobs.size) stop(); }, idleMs);
    idleTimer.unref?.();
  }

  async function run(input, output) {
    if (!available) throw new CutoutError(setup?.reason ?? 'Freistellen ist nicht eingerichtet.', 503);
    const proc = await start();
    touch();
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        jobs.delete(id);
        reject(new CutoutError('Freistellen dauert zu lange.', 504));
      }, jobTimeoutMs);
      jobs.set(id, { resolve, reject, timer });
      proc.stdin.write(`${JSON.stringify({ id, input, output })}\n`);
    }).finally(touch);
  }

  function stop() {
    clearTimeout(idleTimer);
    const proc = child;
    child = null;
    ready = null;
    if (proc) proc.kill();
  }

  function status() {
    return { available, provider, reason: setup?.reason ?? (lastError ? `Letzter Fehler: ${lastError}` : null), model: setup?.model ? path.basename(setup.model) : null };
  }

  // Nach einer Installation: neue Einrichtung übernehmen, laufenden Arbeiter
  // beenden; das nächste Bild startet frisch.
  function refresh(next) {
    stop();
    setup = next;
    available = usable(setup);
    provider = null;
    lastError = null;
  }

  return { run, stop, status, refresh };
}
