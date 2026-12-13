// Server-Änderungen in ungespeicherte Eingaben eines Panels übernehmen, und
// zwar dreiseitig: Was seit dem zuletzt bekannten Stand nur der Server
// geändert hat (Preis geholt, in den Haul gelegt, ausgelesen), kommt hinzu;
// was beide geändert haben, bleibt wie eingegeben. Ein Freisteller kommt auch
// dann dazu, wenn lokal gerade an den Bildern gearbeitet wurde.

import { withCutout } from '../lib/cutout.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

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
