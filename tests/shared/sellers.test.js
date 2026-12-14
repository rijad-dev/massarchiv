import { describe, it, expect } from 'vitest';
import {
  parseSellerLinks, newSeller, mergeSellers, MAX_FAVORITES, favoriteCount, filterSellers, tagCounts, normalizeTags,
} from '../../shared/sellers.js';
import { validateSeller } from '../../shared/schema.js';

const NOW = '2026-12-12T12:00:00.000Z';

describe('Seller-Links aus Text', () => {
  it('erkennt Yupoo-Seller, andere Links und Ungültiges in einem Rutsch', () => {
    const text = `Meine Seller:
      https://nordlicht.x.yupoo.com/albums?tab=gallery
      kranich-studio.x.yupoo.com/categories/77 , https://x.yupoo.com/photos/feldweg/albums
      Doppelt: https://NORDLICHT.x.yupoo.com/albums/12?uid=1
      Shop: https://weidian.com/?userid=12345
      kaputt: x.yupoo.com
      Notiz ohne Link`;
    const r = parseSellerLinks(text);
    expect(r.sellers.map((s) => s.seller)).toEqual(['nordlicht', 'kranich-studio', 'feldweg']);
    expect(r.sellers[0].url).toBe('https://nordlicht.x.yupoo.com/');
    expect(r.links.map((l) => l.url)).toEqual(['https://weidian.com/?userid=12345']);
    expect(r.invalid).toEqual(['x.yupoo.com']);
  });

  it('legt neue Seller mit Namen aus der Adresse an', () => {
    const [p] = parseSellerLinks('https://kranich-studio.x.yupoo.com/').sellers;
    const s = newSeller(p, NOW);
    expect(s).toMatchObject({ url: 'https://kranich-studio.x.yupoo.com/', host: 'kranich-studio.x.yupoo.com', kind: 'yupoo', name: 'kranich-studio', tags: [], note: '', favorite: false, createdAt: NOW });
    expect(s.id).toMatch(/^[A-Za-z0-9_-]{6,64}$/);
    expect(validateSeller(s)).toEqual({ ok: true, errors: [] });
  });

  it('fügt nur Neues hinzu und zählt Doppelte', () => {
    const existing = [newSeller(parseSellerLinks('nordlicht.x.yupoo.com').sellers[0], NOW)];
    const parsed = parseSellerLinks('https://nordlicht.x.yupoo.com/albums/1 https://feldweg.x.yupoo.com/ https://weidian.com/?userid=9');
    const r = mergeSellers(existing, parsed, NOW);
    expect(r.added.map((s) => s.name)).toEqual(['feldweg', 'weidian.com']);
    expect(r.added[1].kind).toBe('link');
    expect(r.skipped).toBe(1);
  });
});

describe('Favoriten, Suche und Filter', () => {
  const make = (name, over = {}) => ({ ...newSeller(parseSellerLinks(`${name}.x.yupoo.com`).sellers[0], NOW), ...over });
  const list = [
    make('nordlicht', { tags: ['Hosen', 'Jacken'], note: 'Gute Cargos', favorite: true, lastOpenedAt: '2026-12-10T10:00:00.000Z' }),
    make('kranich-studio', { tags: ['Schuhe'], note: '' }),
    make('feldweg', { tags: ['Hosen'], note: 'Strick', favorite: true, lastOpenedAt: '2026-12-11T10:00:00.000Z' }),
  ];

  it('erlaubt höchstens sechs Favoriten', () => {
    expect(MAX_FAVORITES).toBe(6);
    expect(favoriteCount(list)).toBe(2);
  });

  it('sucht über Name, Adresse, Schlagworte und Notiz, auch ohne Umlaute', () => {
    expect(filterSellers(list, { query: 'cargo' }).map((s) => s.name)).toEqual(['nordlicht']);
    expect(filterSellers(list, { query: 'hosen feld' }).map((s) => s.name)).toEqual(['feldweg']);
    expect(filterSellers([make('muenchen', { note: 'Größen fallen klein' })], { query: 'groessen' })).toHaveLength(1);
  });

  it('filtert nach Schlagwort und Favoriten, Favoriten stehen oben', () => {
    expect(filterSellers(list, { tag: 'Hosen' }).map((s) => s.name)).toEqual(['feldweg', 'nordlicht']);
    expect(filterSellers(list, { onlyFavorites: true }).map((s) => s.name)).toEqual(['feldweg', 'nordlicht']);
    expect(filterSellers(list, {}).map((s) => s.name)).toEqual(['feldweg', 'nordlicht', 'kranich-studio']);
    expect(filterSellers(list, { sort: 'geoeffnet' }).map((s) => s.name)).toEqual(['feldweg', 'nordlicht', 'kranich-studio']);
  });

  it('zählt Schlagworte und räumt sie auf', () => {
    expect([...tagCounts(list).entries()]).toEqual([['Hosen', 2], ['Jacken', 1], ['Schuhe', 1]]);
    expect(normalizeTags(' Hosen, jacken ,hosen,, ')).toEqual(['Hosen', 'jacken']);
  });
});

describe('Prüfung der Seller', () => {
  it('lehnt kaputte Seller ab', () => {
    const ok = newSeller(parseSellerLinks('nordlicht.x.yupoo.com').sellers[0], NOW);
    expect(validateSeller({ ...ok, url: 'javascript:alert(1)' }).ok).toBe(false);
    expect(validateSeller({ ...ok, kind: 'shop' }).ok).toBe(false);
    expect(validateSeller({ ...ok, tags: Array(13).fill('x') }).ok).toBe(false);
    expect(validateSeller({ ...ok, favorite: 'ja' }).ok).toBe(false);
  });
});
