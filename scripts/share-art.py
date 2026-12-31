"""Zeichnet die farbigen Ordnerflächen der geteilten HTML-Seiten.

Aufruf: python scripts/share-art.py   (braucht numpy und Pillow mit WebP)
Schreibt src/assets/share/<name>.webp und das unscharfe <name>-glow.webp, das
auf der Vorderseite des Ordners wie Milchglas wirkt.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'src' / 'assets' / 'share'
W, H = 510, 408

# Name, Art, Farbverlauf
ART = [
    ('rot-blau', 'streifen', ['#1d2747', '#c8413c', '#f3ece2', '#c24a44', '#6f9cc9', '#23406b']),
    ('glut', 'marmor', ['#16282c', '#4b6b6c', '#e2452b', '#ff8a5c', '#a92316']),
    ('violett', 'marmor', ['#1c1030', '#5b3a8c', '#d9a05b', '#2a1846', '#a98ad6']),
    ('gruen', 'streifen', ['#12352a', '#3f8f63', '#eef0dc', '#a9c96a', '#1d5a48']),
    ('blau', 'marmor', ['#0a0560', '#10079f', '#7f8dff', '#dfe4ff', '#2a35c8']),
    ('rose', 'streifen', ['#7d1f45', '#e8719a', '#fde9e6', '#f3a27f', '#b03a6b']),
    ('tuerkis', 'marmor', ['#06343d', '#12808a', '#9fe3d6', '#f2efe0', '#0d5660']),
    ('sand', 'streifen', ['#4b2f1d', '#c98d4f', '#f6ead4', '#a7653a', '#e3bd86']),
    ('nacht', 'marmor', ['#08090d', '#2b3446', '#8fa3bf', '#12151d', '#51607a']),
    ('gelb', 'streifen', ['#7a3f00', '#ffb81c', '#fff3cf', '#f08a24', '#c95f12']),
]


def noise(rng, cells, w, h):
    """Weiches Rauschen von 0 bis 1."""
    small = rng.random((max(2, round(cells * h / w)) + 2, cells + 2))
    img = Image.fromarray((small * 65535).astype(np.uint16)).convert('F')
    out = np.asarray(img.resize((w, h), Image.BICUBIC), dtype=float)
    return (out - out.min()) / (out.max() - out.min() + 1e-9)


def ramp(t, colors):
    rgb = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in colors], dtype=float)
    pos = np.linspace(0, 1, len(colors))
    return np.stack([np.interp(t, pos, rgb[:, i]) for i in range(3)], axis=-1)


def draw(kind, colors, seed):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:H, 0:W] / W
    if kind == 'streifen':
        across = (x * 0.74 - y * 0.9) + 0.02 * noise(rng, 4, W, H)
        lines = np.interp(across.ravel(), np.linspace(-0.8, 0.9, 220), rng.random(220)).reshape(H, W)
        broad = (across - across.min()) / (across.max() - across.min())
        t = np.clip(broad + (lines - 0.5) * 0.2, 0, 1)
        shade = 0.9 + 0.2 * lines
    else:
        a, b = noise(rng, 4, W, H), noise(rng, 5, W, H)
        flow = np.sin((x * 3.2 + a * 5.5 + np.sin(y * 5 + b * 6) * 0.7) * 2.1)
        t = np.clip((flow + 1) / 2 * 0.85 + noise(rng, 7, W, H) * 0.15, 0, 1)
        shade = 0.9 + 0.22 * np.abs(np.sin(flow * 5 + b * 3))
    return Image.fromarray(np.clip(ramp(t, colors) * shade[..., None], 0, 255).astype(np.uint8))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (name, kind, colors) in enumerate(ART):
        img = draw(kind, colors, 11 + i)
        img.save(OUT / f'{name}.webp', quality=68, method=6)
        glow = img.filter(ImageFilter.GaussianBlur(38)).resize((40, 32), Image.LANCZOS)
        glow.save(OUT / f'{name}-glow.webp', quality=80, method=6)


if __name__ == '__main__':
    main()
