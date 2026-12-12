// Doppelt erfasste Teile erkennen. Ein Duplikat würde sonst doppelt so stark
// in jedes Fenster eingehen wie jedes andere Teil.

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

function signature(g) {
  const values = (g?.chart?.values ?? []).map((row) => (row ?? []).map((v) => norm(v)));
  return [norm(g?.brand), norm(g?.name), g?.category ?? '', norm(g?.ownedSize), JSON.stringify(values)].join('|');
}

const time = (g) => {
  const t = Date.parse(g?.createdAt ?? '');
  return Number.isFinite(t) ? t : Infinity;
};

// Liefert id → id des ältesten gleichen Teils. Das älteste ist selbst nicht enthalten.
export function findDuplicates(garments) {
  const groups = new Map();
  (Array.isArray(garments) ? garments : []).forEach((g, index) => {
    if (!g?.id) return;
    const key = signature(g);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ g, index });
  });
  const out = new Map();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => time(a.g) - time(b.g) || a.index - b.index);
    const primary = sorted[0].g.id;
    sorted.slice(1).forEach(({ g }) => out.set(g.id, primary));
  }
  return out;
}
