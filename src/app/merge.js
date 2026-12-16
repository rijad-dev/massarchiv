// Server-Änderungen in ungespeicherte Eingaben eines Panels übernehmen, und
// zwar dreiseitig: Was seit dem zuletzt bekannten Stand nur der Server
// geändert hat (Preis geholt, in den Haul gelegt, ausgelesen), kommt hinzu;
// was beide geändert haben, bleibt wie eingegeben. Ein Freisteller kommt auch
// dann dazu, wenn lokal gerade an den Bildern gearbeitet wurde.

import { withCutout } from '../lib/cutout.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Bildanzahlen von doppel.fit, die die Erweiterung aus einem Browser-Tab
// gemeldet hat, in die geladene Wunschliste übernehmen. Das Feld führt nur der
// Server; alles andere bleibt, wie es ist. Ohne Änderung kommt dieselbe Liste
// zurück, damit nichts neu rendert.
export function mergeDoppelCounts(list, server) {
  const fresh = new Map((server ?? []).filter((h) => h?.doppel).map((h) => [h.id, h.doppel]));
  let changed = false;
  const next = list.map((h) => {
    const doppel = fresh.get(h.id);
    if (!doppel || same(doppel, h.doppel)) return h;
    changed = true;
    return { ...h, doppel };
  });
  return changed ? next : list;
}

export function mergeServerChanges(local, external, previous) {
  const changes = {};
  if (previous) {
    for (const key of new Set([...Object.keys(external ?? {}), ...Object.keys(previous)])) {
      if (!same(external?.[key], previous[key]) && same(local?.[key], previous[key])) changes[key] = external?.[key];
    }
  }
  const cut = withCutout({ ...local, ...changes }, external, previous);
  if (cut) Object.assign(changes, cut);
  return Object.keys(changes).length ? changes : null;
}
