"""Freistellen für Maßarchiv: entfernt den Hintergrund eines Fotos mit
BiRefNet (ONNX) und speichert das Motiv als WebP mit Transparenz, auf das
Motiv zugeschnitten.

Läuft als Arbeiter: lädt das Modell einmal, liest dann eine JSON-Zeile pro
Auftrag von stdin und schreibt eine Antwort pro Zeile nach stdout.

  Auftrag: {"id": 1, "input": "C:/.../foto.jpg", "output": "C:/.../frei.webp"}
  Antwort: {"id": 1, "ok": true, "provider": "cuda", "ms": 950, "width": 800, "height": 1000}

GPU: nutzt CUDA, wenn onnxruntime-gpu und das CUDA-Toolkit mit cuDNN 9 da
sind; den Toolkit-Ordner findet der Arbeiter selbst (MASSARCHIV_CUDA_BIN
überschreibt). Sonst rechnet die CPU. Nach jedem Lauf gibt er den
GPU-Speicher frei: Ohne das wächst der Speicher bei 8 GB VRAM über den Rand,
Windows lagert aus, und ein Bild dauert 60 s statt 1 s.

Modell: MASSARCHIV_CUTOUT_MODEL (setzt der Server).
"""

import glob
import json
import os
import re
import sys
import time

MEAN = (0.485, 0.456, 0.406)
STD = (0.229, 0.224, 0.225)
MAX_SIDE = 1600
CUDA_OPTIONS = {
    "arena_extend_strategy": "kSameAsRequested",
    "cudnn_conv_algo_search": "HEURISTIC",
    "cudnn_conv_use_max_workspace": "0",
}


def cuda_bin():
    explicit = os.environ.get("MASSARCHIV_CUDA_BIN")
    if explicit:
        return explicit if os.path.isdir(explicit) else None

    def version(path):
        m = re.search(r"v(\d+)\.(\d+)", path)
        return (int(m.group(1)), int(m.group(2))) if m else (0, 0)

    roots = sorted(glob.glob(r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v*"), key=version, reverse=True)
    for root in roots:
        for sub in (os.path.join(root, "bin", "x64"), os.path.join(root, "bin")):
            if glob.glob(os.path.join(sub, "cudart64_*.dll")):
                return sub
    return None


def make_session(ort, model):
    so = ort.SessionOptions()
    so.log_severity_level = 3
    directory = cuda_bin()
    if directory:
        try:
            os.add_dll_directory(directory)
        except (OSError, AttributeError):
            pass
        if hasattr(ort, "preload_dlls"):
            try:
                ort.preload_dlls(directory=directory)
            except Exception:
                pass
    elif hasattr(ort, "preload_dlls"):
        # Ohne Toolkit: CUDA und cuDNN aus den pip-Paketen der Umgebung
        # (onnxruntime-gpu[cuda,cudnn], vom Installer in den Einstellungen).
        try:
            ort.preload_dlls()
        except Exception:
            pass
    # Neuere ONNX Runtime bindet CUDA als Plugin über eine Geräteliste ein.
    devices = []
    library = os.path.join(os.path.dirname(ort.__file__), "capi", "onnxruntime_providers_cuda.dll")
    if os.path.exists(library) and hasattr(ort, "register_execution_provider_library"):
        try:
            ort.register_execution_provider_library("CUDA", library)
        except Exception:
            pass
        try:
            devices = [d for d in ort.get_ep_devices() if d.ep_name == "CUDAExecutionProvider"]
        except Exception:
            devices = []
    session = None
    if devices:
        try:
            so.add_provider_for_devices(devices, CUDA_OPTIONS)
            session = ort.InferenceSession(model, so)
        except Exception:
            session = None
            so = ort.SessionOptions()
            so.log_severity_level = 3
    if session is None and "CUDAExecutionProvider" in ort.get_available_providers():
        try:
            session = ort.InferenceSession(model, so, providers=[("CUDAExecutionProvider", CUDA_OPTIONS), "CPUExecutionProvider"])
        except Exception:
            session = None
    if session is None:
        session = ort.InferenceSession(model, so, providers=["CPUExecutionProvider"])
    provider = "cuda" if session.get_providers()[0] == "CUDAExecutionProvider" else "cpu"
    run_options = ort.RunOptions()
    if provider == "cuda":
        run_options.add_run_config_entry("memory.enable_memory_arena_shrinkage", "gpu:0")
    return session, run_options, provider


def cutout(np, Image, ImageOps, session, run_options, path_in, path_out):
    img = ImageOps.exif_transpose(Image.open(path_in)).convert("RGB")
    w, h = img.size
    inp = session.get_inputs()[0]
    side_h = inp.shape[2] if isinstance(inp.shape[2], int) else 1024
    side_w = inp.shape[3] if isinstance(inp.shape[3], int) else 1024
    x = np.asarray(img.resize((side_w, side_h), Image.BILINEAR), dtype=np.float32) / 255.0
    x = (x - np.array(MEAN, dtype=np.float32)) / np.array(STD, dtype=np.float32)
    x = np.ascontiguousarray(x.transpose(2, 0, 1)[None], dtype=np.float32)
    pred = session.run(None, {inp.name: x}, run_options)[0][0, 0]
    pred = 1.0 / (1.0 + np.exp(-pred))
    lo, hi = float(pred.min()), float(pred.max())
    pred = (pred - lo) / max(hi - lo, 1e-6)
    mask = Image.fromarray((pred * 255).astype(np.uint8), mode="L").resize((w, h), Image.BILINEAR)
    m = np.asarray(mask)
    solid = m > 128
    if solid.mean() < 0.005:
        raise ValueError("Kein Motiv erkannt.")
    ys, xs = np.where(m > 16)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    pad = int(0.03 * max(x1 - x0, y1 - y0))
    box = (max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad + 1), min(h, y1 + pad + 1))
    rgba = img.copy()
    rgba.putalpha(mask)
    rgba = rgba.crop(box)
    rgba.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    tmp = f"{path_out}.part"
    rgba.save(tmp, "WEBP", quality=90, method=4)
    os.replace(tmp, path_out)
    return rgba.size


def say(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def main():
    model = os.environ.get("MASSARCHIV_CUTOUT_MODEL", "")
    try:
        if not model or not os.path.exists(model):
            raise FileNotFoundError("Modell nicht gefunden.")
        import numpy as np
        import onnxruntime as ort
        from PIL import Image, ImageOps

        session, run_options, provider = make_session(ort, model)
    except Exception as error:  # noqa: BLE001 – Meldung an den Server
        say({"ready": False, "error": str(error)[:300]})
        return 1
    say({"ready": True, "provider": provider})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            job = json.loads(line)
        except json.JSONDecodeError:
            continue
        started = time.time()
        try:
            width, height = cutout(np, Image, ImageOps, session, run_options, job["input"], job["output"])
            say({"id": job.get("id"), "ok": True, "provider": provider, "ms": round((time.time() - started) * 1000), "width": width, "height": height})
        except Exception as error:  # noqa: BLE001 – Fehler gehören zum Auftrag
            say({"id": job.get("id"), "ok": False, "error": str(error)[:300]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
