import { describe, it, expect } from 'vitest';
import { withCutout } from '../../src/lib/cutout.js';

const ORIGINAL = { url: '/uploads/aaaaaaaaaaaaaaaa.jpg', kind: 'produkt' };
const CUT = { url: '/uploads/bbbbbbbbbbbbbbbb.webp', kind: 'freigestellt', group: 'galerie', from: ORIGINAL.url };
const saved = { id: 'g1', name: 'Alt', images: [CUT, ORIGINAL], thumbnail: CUT.url };

describe('Freisteller in ungespeicherte Änderungen übernehmen', () => {
  it('setzt den Freisteller vorn ein und macht ihn zum Titelbild', () => {
    const local = { id: 'g1', name: 'Gerade getippt', images: [ORIGINAL], thumbnail: ORIGINAL.url };
    expect(withCutout(local, saved)).toEqual({ images: [CUT, ORIGINAL], thumbnail: CUT.url });
  });

  it('tut nichts, wenn der Freisteller schon da ist', () => {
    expect(withCutout({ ...saved, name: 'Neu' }, saved)).toBeNull();
  });

  it('holt einen schon bekannten, bewusst entfernten Freisteller nicht zurück', () => {
    const local = { id: 'g1', images: [ORIGINAL], thumbnail: null };
    expect(withCutout(local, saved, saved)).toBeNull();
    expect(withCutout(local, saved, { ...saved, images: [ORIGINAL], thumbnail: ORIGINAL.url })).not.toBeNull();
  });

  it('tut nichts, wenn das Original inzwischen entfernt wurde', () => {
    expect(withCutout({ id: 'g1', images: [], thumbnail: null }, saved)).toBeNull();
  });

  it('tut nichts ohne Freisteller in der Antwort', () => {
    expect(withCutout({ id: 'g1', images: [ORIGINAL] }, { ...saved, thumbnail: ORIGINAL.url })).toBeNull();
    expect(withCutout({ id: 'g1', images: [ORIGINAL] }, null)).toBeNull();
  });

  it('bleibt bei höchstens 40 Bildern', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ url: `/uploads/${String(i).padStart(16, 'c')}.jpg`, kind: 'sonstiges' }));
    const local = { id: 'g1', images: [ORIGINAL, ...many.slice(1)], thumbnail: ORIGINAL.url };
    const next = withCutout(local, saved);
    expect(next.images).toHaveLength(40);
    expect(next.images[0]).toEqual(CUT);
  });
});
