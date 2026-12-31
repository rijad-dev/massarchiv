// Echte Anbindung ans System für Stand und Installation: Programme ohne Shell
// starten, das CUDA-Toolkit finden, Ollama fragen, feste Pfade. Pfade kommen
// nur aus der Umgebung (LOCALAPPDATA, Benutzerordner), nie aus dem Code.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const MODEL_URL = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx';
export const MODEL_SIZE = 972_666_916;
export const MODEL_SHA256 = '58f621f00f5d756097615970a88a791584600dcf7c45b18a0a6267535a1ebd3c';
const MODEL_FILE = 'birefnet-general.onnx';
const MAX_OUTPUT = 1024 * 1024;

// Programm starten, Ausgabe sammeln (gekappt), Zeilen auf Wunsch einzeln
// melden. Wirft nur, wenn das Programm nicht startet (etwa ENOENT).
export function run(cmd, args, { timeoutMs = 60_000, onLine, cwd, env } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, shell: false, cwd, env });
    } catch (error) {
      reject(error);
      return;
    }
    let stdout = '';
    let stderr = '';
    let pending = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    const take = (chunk, target) => {
      const text = String(chunk);
      if (target === 'out' && stdout.length < MAX_OUTPUT) stdout += text;
      if (target === 'err' && stderr.length < MAX_OUTPUT) stderr += text;
      if (!onLine) return;
      pending += text;
      const lines = pending.split(/\r?\n|\r/);
      pending = lines.pop();
      for (const line of lines) if (line.trim()) onLine(line.trim());
    };
    child.stdout.on('data', (c) => take(c, 'out'));
    child.stderr.on('data', (c) => take(c, 'err'));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export function findCudaToolkit(root = 'C:\\Program Files\\NVIDIA GPU Computing Toolkit\\CUDA') {
  let versions = [];
  try {
    versions = fs.readdirSync(root).filter((d) => /^v\d+\.\d+$/.test(d));
  } catch {
    return null;
  }
  const num = (v) => v.slice(1).split('.').map(Number);
  versions.sort((a, b) => num(b)[0] - num(a)[0] || num(b)[1] - num(a)[1]);
  for (const v of versions) {
    for (const sub of [path.join(root, v, 'bin', 'x64'), path.join(root, v, 'bin')]) {
      try {
        if (fs.readdirSync(sub).some((f) => /^cudart64_\d+\.dll$/i.test(f))) return sub;
      } catch { /* weiter */ }
    }
  }
  return null;
}

export async function getJson(url, { timeoutMs = 5000 } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function systemDeps({ env = process.env, homedir = os.homedir() } = {}) {
  const localAppData = env.LOCALAPPDATA || path.join(homedir, 'AppData', 'Local');
  const venvDir = path.join(localAppData, 'Massarchiv', 'cutout-venv');
  const modelCandidates = [
    env.MASSARCHIV_CUTOUT_MODEL,
    path.join(homedir, '.rembg', 'models', 'birefnet-general', MODEL_FILE),
    path.join(homedir, '.rembg', 'models', MODEL_FILE),
    path.join(homedir, '.u2net', MODEL_FILE),
  ].filter(Boolean);
  return {
    localAppData,
    venvDir,
    venvPython: path.join(venvDir, 'Scripts', 'python.exe'),
    modelPath: modelCandidates.find((p) => fs.existsSync(p)) ?? modelCandidates[0],
    modelSize: MODEL_SIZE,
    ollamaExe: path.join(localAppData, 'Programs', 'Ollama', 'ollama.exe'),
    run,
    exists: fs.existsSync,
    statSize: (p) => {
      try {
        return fs.statSync(p).size;
      } catch {
        return null;
      }
    },
    getJson,
    findCudaToolkit: () => findCudaToolkit(),
  };
}
