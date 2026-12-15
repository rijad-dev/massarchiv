import { describe, it, expect } from 'vitest';
import { nameKey, hamming, findDuplicateHash, lastPostPerson, pickPromi, poolStats } from '../../shared/tiktok/promi.js';

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const person = (id, over = {}) => ({ id, name: `Person ${id.toUpperCase()}`, ...over });
const promi = (id, personId, over = {}) => ({ id, personId, state: 'fertig', usedAt: null, rejectedAt: null, removedAt: null, ...over });
const post = (number, personId, finishedAt, over = {}) => ({ id: `p${number}`, number, status: 'fertig', finishedAt, cover: { promi: { personId } }, ...over });

describe('Namen und Fingerabdrücke', () => {
  it('behandelt Groß- und Kleinschreibung, Akzente und Leerzeichen gleich', () => {
    expect(nameKey('  Person   Ä ')).toBe(nameKey('person a'));
    expect(nameKey('Zoë Ñame')).toBe('zoe name');
    expect(nameKey('A')).not.toBe(nameKey('B'));
  });

  it('zählt unterschiedliche Bits zweier 64-Bit-Fingerabdrücke', () => {
    expect(hamming('0000000000000000', '0000000000000000')).toBe(0);
    expect(hamming('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hamming('0000000000000001', '0000000000000000')).toBe(1);
    expect(hamming('xyz', '0000000000000000')).toBe(Infinity);
  });

  it('findet ein fast gleiches Foto im Pool, auch ein benutztes oder gelöschtes', () => {
    const pool = [promi('a', 'x', { hash: 'ffff0000ffff0000', usedAt: '2026-12-01T00:00:00Z', removedAt: '2026-12-02T00:00:00Z' })];
    expect(findDuplicateHash('ffff0000ffff003f', pool)?.id).toBe('a');
    expect(findDuplicateHash('ffff0000ffff00ff', pool)).toBeNull();
    expect(findDuplicateHash(null, pool)).toBeNull();
  });
});

describe('Letzter Post', () => {
  it('nimmt den zuletzt fertigen Post, nachgetragene zählen mit, Entwürfe nicht', () => {
    const posts = [
      post(1, 'a', '2026-12-01T10:00:00Z'),
      post(2, 'b', '2026-12-03T10:00:00Z', { imported: true }),
      { id: 'd', status: 'entwurf', cover: { promi: { personId: 'c' } } },
    ];
    expect(lastPostPerson(posts)).toBe('b');
    expect(lastPostPerson([])).toBeNull();
  });
});

describe('Promi für den nächsten Post', () => {
  const persons = [person('a'), person('b'), person('c')];

  it('verlangt mindestens zwei Personen', () => {
    const r = pickPromi({ persons: [person('a')], promis: [promi('1', 'a')], posts: [] });
    expect(r.kind).toBe('fehler');
    expect(r.message).toMatch(/zwei/);
  });

  it('nimmt nie die Person des letzten Posts', () => {
    const promis = [promi('1', 'a'), promi('2', 'b')];
    for (let s = 0; s < 20; s++) {
      const r = pickPromi({ persons: persons.slice(0, 2), promis, posts: [post(1, 'a', '2026-12-01T00:00:00Z')], random: seeded(s) });
      expect(r.kind).toBe('pool');
      expect(r.person.id).toBe('b');
    }
  });

  it('bevorzugt Personen, die noch nie oder am längsten nicht dran waren', () => {
    const promis = [promi('1', 'a'), promi('2', 'b'), promi('3', 'c')];
    const posts = [post(1, 'b', '2026-11-01T00:00:00Z'), post(2, 'a', '2026-12-01T00:00:00Z')];
    expect(pickPromi({ persons, promis, posts, random: seeded(1) }).person.id).toBe('c');
    const posts2 = [post(1, 'c', '2026-10-01T00:00:00Z'), post(2, 'b', '2026-11-01T00:00:00Z'), post(3, 'a', '2026-12-01T00:00:00Z')];
    expect(pickPromi({ persons, promis, posts: posts2, random: seeded(1) }).person.id).toBe('c');
  });

  it('nimmt nur fertige, unbenutzte, nicht verworfene und nicht gelöschte Fotos', () => {
    const promis = [
      promi('1', 'a', { usedAt: '2026-12-01T00:00:00Z' }),
      promi('2', 'a', { rejectedAt: '2026-12-01T00:00:00Z' }),
      promi('3', 'a', { removedAt: '2026-12-01T00:00:00Z' }),
      promi('4', 'a', { state: 'freistellen' }),
      promi('5', 'a', { state: 'fehler' }),
      promi('6', 'a'),
    ];
    const r = pickPromi({ persons: persons.slice(0, 2), promis, posts: [], random: seeded(2) });
    expect(r.kind).toBe('pool');
    expect(r.promi.id).toBe('6');
  });

  it('nimmt den Pool, solange irgendeine wählbare Person ein Foto hat', () => {
    const promis = [promi('1', 'c')];
    const r = pickPromi({ persons, promis, posts: [], random: seeded(3) });
    expect(r.kind).toBe('pool');
    expect(r.person.id).toBe('c');
  });

  it('schickt zu Wikimedia, wenn der Pool nichts hergibt, mit Personen in Reihenfolge', () => {
    const promis = [promi('1', 'a')];
    const posts = [post(1, 'b', '2026-11-01T00:00:00Z'), post(2, 'a', '2026-12-01T00:00:00Z')];
    const r = pickPromi({ persons, promis, posts, random: seeded(4) });
    expect(r.kind).toBe('wikimedia');
    expect(r.persons.map((p) => p.id)).toEqual(['c', 'b']);
  });

  it('schließt beim Würfeln das gezeigte Foto und möglichst die gezeigte Person aus', () => {
    const promis = [promi('1', 'a'), promi('2', 'a'), promi('3', 'b')];
    const r = pickPromi({ persons: persons.slice(0, 2), promis, posts: [], excludePromis: ['3'], excludePersons: ['b'], random: seeded(5) });
    expect(r.person.id).toBe('a');
    const only = pickPromi({ persons: persons.slice(0, 2), promis: [promi('1', 'a'), promi('2', 'a')], posts: [post(1, 'b', '2026-12-01T00:00:00Z')], excludePromis: ['1'], excludePersons: ['a'], random: seeded(5) });
    expect(only.kind).toBe('pool');
    expect(only.promi.id).toBe('2');
  });

  it('ignoriert gelöschte Personen', () => {
    const promis = [promi('1', 'a'), promi('2', 'b')];
    const r = pickPromi({ persons: [person('a'), person('b', { removedAt: '2026-12-01T00:00:00Z' }), person('c')], promis, posts: [], random: seeded(6) });
    expect(r.person.id).toBe('a');
  });

  it('nutzt über 50 Posts kein Foto doppelt und nie dieselbe Person zweimal hintereinander', () => {
    const random = seeded(11);
    const promis = [];
    for (const p of ['a', 'b', 'c']) for (let i = 0; i < 20; i++) promis.push(promi(`${p}${i}`, p));
    const posts = [];
    const usedIds = new Set();
    for (let n = 1; n <= 50; n++) {
      const r = pickPromi({ persons, promis, posts, random });
      expect(r.kind).toBe('pool');
      expect(usedIds.has(r.promi.id)).toBe(false);
      if (posts.length) expect(r.person.id).not.toBe(posts.at(-1).cover.promi.personId);
      usedIds.add(r.promi.id);
      r.promi.usedAt = `2026-12-${String(n).padStart(2, '0')}T00:00:00Z`;
      posts.push(post(n, r.person.id, new Date(Date.UTC(2026, 0, n)).toISOString()));
    }
  });
});

describe('Kennzahlen des Pools', () => {
  it('zählt freie und benutzte Fotos und warnt unter fünf freien', () => {
    const promis = [promi('1', 'a'), promi('2', 'a', { usedAt: 'x' }), promi('3', 'b', { removedAt: 'x' }), promi('4', 'b', { state: 'freistellen' })];
    expect(poolStats(promis)).toEqual({ free: 1, used: 1, pending: 1, warn: true });
  });
});
