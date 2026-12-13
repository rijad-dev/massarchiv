// Bewegt Bilder mit Feder und Biegung über die WebGL-Fläche: fly() von einem
// Rechteck zum anderen (Öffnen, Schließen), slide() seitlich (Blättern).
// Die Biegung kommt aus dem Tempo der Bewegung, in Ruhe liegt alles flach.
// Ohne WebGL oder ohne freigegebene Textur bewegt sich stattdessen ein festes
// <img> (ghost) per CSS, mit Perspektive statt Wölbung.

import { createBendRenderer } from './renderer.js';
import { createSpring } from './spring.js';
import { lerpRect, bendFromVelocity } from './geometry.js';

export const OPEN_SPRING = { stiffness: 190, damping: 21 };
export const CLOSE_SPRING = { stiffness: 230, damping: 26 };
export const SLIDE_SPRING = { stiffness: 210, damping: 24 };

const FULL = { x: 0, y: 0, w: 1, h: 1 };
const FLAT = { bowH: 0, bowV: 0, tiltH: 0, tiltV: 0 };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, t) => a + (b - a) * t;
const mixCrop = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });

export function createStage({ canvas, ghost }) {
  const gl = createBendRenderer(canvas);
  let raf = 0;
  let pending = null;

  function resize() {
    gl?.resize(window.innerWidth, window.innerHeight);
  }
  resize();

  const textureOf = (img) => (gl ? gl.texture(img) : null);

  // CSS-Ersatz: ein festes Bild, geneigt statt gewölbt.
  function drawGhost(img, rect, bend, alpha, radius) {
    if (!ghost) return;
    if (ghost.src !== img.src) ghost.src = img.src;
    const tiltX = Math.atan2(bend.tiltV, Math.max(rect.h / 2, 1)) * (180 / Math.PI);
    const tiltY = Math.atan2(-bend.tiltH, Math.max(rect.w / 2, 1)) * (180 / Math.PI);
    Object.assign(ghost.style, {
      display: 'block',
      width: `${rect.w}px`,
      height: `${rect.h}px`,
      opacity: String(alpha),
      borderRadius: `${radius}px`,
      transform: `translate3d(${rect.x}px, ${rect.y}px, 0) perspective(1000px) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`,
    });
  }

  function clear() {
    gl?.clear();
    if (ghost) ghost.style.display = 'none';
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (pending) {
      const done = pending;
      pending = null;
      done();
    }
  }

  // Läuft eine Feder bis zur Ruhe; onFrame(value, velocity, done) zeichnet.
  function run(spring, onFrame) {
    stop();
    return new Promise((resolve) => {
      pending = resolve;
      let last = performance.now();
      const frame = (now) => {
        const dt = Math.min(Math.max((now - last) / 1000, 1 / 240), 1 / 20);
        last = now;
        const s = spring.step(dt);
        onFrame(s.value, s.velocity, s.done, dt);
        if (s.done) {
          raf = 0;
          pending = null;
          resolve();
          return;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
  }

  // Ein Bild von from nach to. crop: sichtbarer Ausschnitt am Start
  // (object-cover), am Ziel immer das ganze Bild, außer toCrop ist gesetzt.
  function fly({ img, from, to, fromCrop = FULL, toCrop = FULL, radius = [8, 14], alpha = [1, 1], spring = OPEN_SPRING }) {
    const tex = textureOf(img);
    const s = createSpring({ from: 0, to: 1, ...spring });
    let prev = null;
    return run(s, (p, _v, done, dt) => {
      const rect = lerpRect(from, to, p);
      const cx = rect.x + rect.w / 2;
      const cy = rect.y + rect.h / 2;
      const vx = prev ? (cx - prev.x) / dt : 0;
      const vy = prev ? (cy - prev.y) / dt : 0;
      prev = { x: cx, y: cy };
      const bend = done ? FLAT : bendFromVelocity(vx, vy, rect);
      const t = clamp01(p);
      const r = mix(radius[0], radius[1], t);
      const a = mix(alpha[0], alpha[1], t);
      if (tex) gl.draw([{ tex, rect, bend, radius: r, alpha: a, crop: mixCrop(fromCrop, toCrop, t) }]);
      else drawGhost(img, rect, bend, a, r);
    });
  }

  // Seitlich blättern: alle Flächen wandern um distance (px), mit Tempo und
  // Biegung. velocity: Anfangstempo in px/s (vom Wischen).
  function slide({ planes, distance, velocity = 0, spring = SLIDE_SPRING }) {
    const items = planes.map((p) => ({ ...p, tex: textureOf(p.img) }));
    if (items.some((p) => !p.tex)) return Promise.resolve(false);
    const s = createSpring({ from: 0, to: distance, velocity, ...spring });
    return run(s, (offset, v, done) => {
      const bend = done ? FLAT : bendFromVelocity(v, 0, items[0].rect);
      gl.draw(items.map((p) => ({ tex: p.tex, rect: { ...p.rect, x: p.rect.x + offset }, bend, radius: p.radius ?? 14 })));
    }).then(() => true);
  }

  function canBend(img) {
    return Boolean(textureOf(img));
  }

  function dispose() {
    stop();
    gl?.dispose();
  }

  return { fly, slide, clear, resize, stop, dispose, canBend, hasWebGL: Boolean(gl) };
}
