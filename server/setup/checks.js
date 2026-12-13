// Stand der Abhängigkeiten für die Einstellungen: was fürs Freistellen und
// für die lokale KI da ist und was fehlt. Alles läuft über ein Test-Double-
// fähiges „sys“ (Programme starten, Dateien prüfen, Ollama fragen), damit
// nichts davon im Test echt passiert.

export const PACKAGE_IDS = ['freistellen', 'lokale-ki'];
export const OLLAMA_MODEL = 'qwen2.5vl:7b';
export const OLLAMA_URL = 'http://127.0.0.1:11434';

// Liest die Pakete der eigenen Umgebung und prüft, dass sie sich laden lassen.
const VENV_PROBE = [
  'import json, platform, importlib.metadata as m',
  "out = {'python': platform.python_version()}",
  "for name in ('onnxruntime-gpu', 'numpy', 'pillow', 'nvidia-cudnn-cu13', 'nvidia-cuda-runtime'):",
  '    try:',
  '        out[name] = m.version(name)',
  '    except m.PackageNotFoundError:',
  '        out[name] = None',
  'import onnxruntime, numpy, PIL',
  'print(json.dumps(out))',
].join('\n');

const usableMinor = (minor) => minor >= 12 && minor <= 14;

// Ausgabe von „py -0p“: eine Zeile pro Python, etwa „ -V:3.14 *  C:\…\python.exe“.
export function parsePyList(text) {
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/-V:(\d+)\.(\d+)\S*\s+\*?\s*(\S.*\.exe)\s*$/i);
    if (m) out.push({ major: Number(m[1]), minor: Number(m[2]), path: m[3].trim() });
  }
  return out;
}

export function usablePythons(list) {
  return list.filter((p) => p.major === 3 && usableMinor(p.minor)).sort((a, b) => b.minor - a.minor);
}

export function createSetupChecks(sys) {
  const { run, exists, statSize, getJson, findCudaToolkit, venvPython, modelPath, modelSize, ollamaExe } = sys;

  async function probeVenv() {
    try {
      const r = await run(venvPython, ['-I', '-c', VENV_PROBE], { timeoutMs: 60_000 });
      if (r.code !== 0) return null;
      return JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop());
    } catch {
      return null;
    }
  }

  async function pythons() {
    try {
      const r = await run('py', ['-0p'], { timeoutMs: 10_000 });
      return r.code === 0 ? parsePyList(r.stdout) : [];
    } catch {
      return [];
    }
  }

  async function graphicsCard() {
    try {
      const r = await run('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader'], { timeoutMs: 10_000 });
      const line = String(r.stdout).trim().split(/\r?\n/)[0];
      return r.code === 0 && line ? line : null;
    } catch {
      return null;
    }
  }

  async function ollamaState() {
    let running = false;
    let models = [];
    try {
      await getJson(`${OLLAMA_URL}/api/version`, { timeoutMs: 1500 });
      running = true;
      const tags = await getJson(`${OLLAMA_URL}/api/tags`, { timeoutMs: 4000 });
      models = (tags?.models ?? []).map((m) => m.name);
    } catch { /* läuft nicht */ }
    return { installed: running || exists(ollamaExe), running, models };
  }

  async function status() {
    const [venv, pys, card, ollama] = await Promise.all([probeVenv(), pythons(), graphicsCard(), ollamaState()]);
    const usable = usablePythons(pys);
    const toolkit = findCudaToolkit();
    const size = statSize(modelPath);
    const venvOk = Boolean(venv?.['onnxruntime-gpu'] && venv.numpy && venv.pillow);
    const pipRuntime = Boolean(venv?.['nvidia-cudnn-cu13'] && venv?.['nvidia-cuda-runtime']);
    const modelOk = size === modelSize;

    const cutout = [
      {
        id: 'python',
        label: 'Python 3.12 bis 3.14',
        state: venvOk || usable.length ? 'ok' : 'missing',
        detail: venvOk ? `${venv.python} in der Umgebung` : usable.length ? `${usable[0].major}.${usable[0].minor} gefunden` : 'kommt über winget',
      },
      {
        id: 'venv',
        label: 'Eigene Umgebung mit Paketen',
        state: venvOk ? 'ok' : 'missing',
        detail: venvOk ? `ONNX Runtime ${venv['onnxruntime-gpu']}` : 'onnxruntime-gpu, numpy, pillow',
      },
      {
        id: 'gpu-runtime',
        label: 'GPU-Laufzeit (CUDA, cuDNN)',
        state: !card ? 'info' : toolkit || pipRuntime ? 'ok' : 'missing',
        detail: !card ? 'ohne NVIDIA-Grafikkarte nicht nötig' : toolkit ? 'CUDA-Toolkit gefunden' : pipRuntime ? 'über pip in der Umgebung' : 'rund 1,5 GB über pip, ohne Toolkit',
      },
      {
        id: 'model',
        label: 'Modell BiRefNet (973 MB)',
        state: modelOk ? 'ok' : 'missing',
        detail: modelOk ? 'vorhanden' : size ? 'unvollständig, wird neu geladen' : 'kommt von GitHub, mit Prüfsumme',
      },
      {
        id: 'driver',
        label: 'NVIDIA-Treiber',
        state: 'info',
        detail: card ? card.replace(/^NVIDIA\s+(GeForce\s+)?/i, '') : 'nicht gefunden: Freistellen rechnet dann auf der CPU, deutlich langsamer',
      },
    ];

    const local = [
      {
        id: 'ollama',
        label: 'Ollama',
        state: ollama.installed ? 'ok' : 'missing',
        detail: ollama.running ? 'läuft' : ollama.installed ? 'installiert, startet bei Bedarf' : 'kommt über winget',
      },
      {
        id: 'ollama-model',
        label: `Lesemodell ${OLLAMA_MODEL} (rund 6 GB)`,
        state: ollama.models.includes(OLLAMA_MODEL) ? 'ok' : 'missing',
        detail: ollama.models.includes(OLLAMA_MODEL) ? 'vorhanden' : 'kommt über Ollama',
      },
    ];

    return {
      packages: [
        { id: 'freistellen', label: 'Freistellen', items: cutout },
        { id: 'lokale-ki', label: 'Lokale KI', items: local },
      ],
    };
  }

  return { status };
}
