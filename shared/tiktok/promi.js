// Promi fürs Cover: Regeln der Auswahl, rein rechnend.
//
// - Nie dasselbe Foto: benutzte, verworfene und gelöschte Fotos sind raus.
// - Nie zweimal hintereinander dieselbe Person (gezählt wird der zuletzt
//   fertige Post, nachgetragene eingeschlossen).
// - Pool zuerst: Hat irgendeine wählbare Person ein freies Foto, kommt es aus
//   dem Pool. Sonst nennt die Auswahl die Personen für Wikimedia, in derselben
//   Reihenfolge: wer noch nie oder am längsten nicht dran war, zuerst.
// - Würfeln schließt das gezeigte Foto aus und, wenn möglich, die Person.

const HASH = /^[0-9a-f]{16}$/i;
const BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function nameKey(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function hamming(a, b) {
  if (!HASH.test(String(a ?? '')) || !HASH.test(String(b ?? ''))) return Infinity;
  let n = 0;
  for (let i = 0; i < 16; i++) n += BITS[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return n;
}

// Ein fast gleiches Foto im Pool (auch benutzt oder gelöscht), sonst null.
export function findDuplicateHash(hash, promis, max = 6) {
  if (!HASH.test(String(hash ?? ''))) return null;
  return (promis ?? []).find((p) => hamming(hash, p.hash) <= max) ?? null;
}

const finished = (posts) => (posts ?? []).filter((p) => p?.status === 'fertig');
const time = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? t : 0;
};

export function lastPostPerson(posts) {
  const list = finished(posts).sort((x, y) => time(y.finishedAt) - time(x.finishedAt) || (y.number ?? 0) - (x.number ?? 0));
  return list[0]?.cover?.promi?.personId ?? null;
}

export const isUsable = (p) => p?.state === 'fertig' && !p.usedAt && !p.rejectedAt && !p.removedAt;

function lastUse(posts) {
  const map = new Map();
  for (const p of finished(posts)) {
    const id = p.cover?.promi?.personId;
    if (id) map.set(id, Math.max(map.get(id) ?? -1, time(p.finishedAt)));
  }
  return map;
}

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Wer noch nie oder am längsten nicht dran war, zuerst; Gleichstand zufällig.
function ordered(list, uses, random) {
  return shuffle(list, random).sort((x, y) => (uses.get(x.id) ?? -2) - (uses.get(y.id) ?? -2));
}

export function pickPromi({ persons = [], promis = [], posts = [], excludePromis = [], excludePersons = [], random = Math.random } = {}) {
  const active = persons.filter((p) => p && !p.removedAt);
  if (active.length < 2) {
    return { kind: 'fehler', reason: 'zu-wenige', message: 'Mindestens zwei Promis nötig, damit nie zweimal hintereinander dieselbe Person kommt.' };
  }
  const last = lastPostPerson(posts);
  const eligible = active.filter((p) => p.id !== last);
  const narrowed = eligible.filter((p) => !excludePersons.includes(p.id));
  const uses = lastUse(posts);
  const free = promis.filter((p) => isUsable(p) && !excludePromis.includes(p.id));

  const fromPool = (list) => {
    for (const person of ordered(list, uses, random)) {
      const photos = free.filter((p) => p.personId === person.id);
      if (photos.length) return { kind: 'pool', person, promi: photos[Math.floor(random() * photos.length)] };
    }
    return null;
  };

  const hit = (narrowed.length ? fromPool(narrowed) : null) ?? fromPool(eligible);
  if (hit) return hit;
  const rest = eligible.filter((p) => !narrowed.includes(p));
  return { kind: 'wikimedia', persons: [...ordered(narrowed, uses, random), ...ordered(rest, uses, random)] };
}

export function poolStats(promis) {
  const live = (promis ?? []).filter((p) => !p.removedAt);
  const free = live.filter(isUsable).length;
  return {
    free,
    used: live.filter((p) => p.usedAt).length,
    pending: live.filter((p) => p.state === 'freistellen').length,
    warn: free < 5,
  };
}
