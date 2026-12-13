// Eine Feder mit Masse, Steifigkeit und Dämpfung, Schritt für Schritt
// gerechnet (semi-implizites Euler-Verfahren). Liefert Wert und Tempo pro
// Bild; das Tempo treibt die Biegung. Große Zeitsprünge (Tab im Hintergrund)
// werden in kleine Schritte zerlegt.

const MAX_STEP = 1 / 120;

export function createSpring({ from = 0, to = 1, velocity = 0, stiffness = 170, damping = 20, mass = 1, restDelta = 0.0005, restSpeed = 0.005 } = {}) {
  let x = from;
  let v = velocity;
  let target = to;

  const isDone = () => Math.abs(x - target) < restDelta && Math.abs(v) < restSpeed;

  function step(dt) {
    let left = Math.min(Math.max(dt, 0), 0.25);
    while (left > 0) {
      const h = Math.min(left, MAX_STEP);
      const force = -stiffness * (x - target) - damping * v;
      v += (force / mass) * h;
      x += v * h;
      left -= h;
    }
    const done = isDone();
    if (done) {
      x = target;
      v = 0;
    }
    return { value: x, velocity: v, done };
  }

  return {
    step,
    retarget(next) { target = next; },
    set(value, speed = 0) { x = value; v = speed; },
    get value() { return x; },
    get velocity() { return v; },
    get target() { return target; },
  };
}
