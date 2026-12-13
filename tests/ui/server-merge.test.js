import { describe, it, expect } from 'vitest';
import { mergeServerChanges } from '../../src/app/merge.js';

const AT = '2026-12-13T10:00:00.000Z';
const ORIGINAL = { url: '/uploads/aaaaaaaaaaaaaaaa.jpg', kind: 'produkt' };
const OTHER = { url: '/uploads/cccccccccccccccc.jpg', kind: 'sonstiges' };
const CUT = { url: '/uploads/bbbbbbbbbbbbbbbb.webp', kind: 'freigestellt', group: 'galerie', from: ORIGINAL.url };
const previous = { id: 'w1', name: 'Zip', productNote: '', images: [ORIGINAL, OTHER], thumbnail: ORIGINAL.url, updatedAt: '2026-12-13T09:00:00.000Z' };

describe('Server-Änderungen in ungespeicherte Eingaben übernehmen', () => {
  it('übernimmt, was nur der Server geändert hat, und behält die eigenen Eingaben', () => {
    const local = { ...previous, productNote: 'gerade getippt' };
    const external = { ...previous, price: { cny: 229, source: 'weidian', at: AT }, haul: { at: AT }, updatedAt: AT };
    expect(mergeServerChanges(local, external, previous)).toEqual({ price: external.price, haul: external.haul, updatedAt: AT });
  });

  it('lässt bei einem Konflikt die eigene Eingabe gewinnen', () => {
    const local = { ...previous, name: 'Mein Name' };
    const external = { ...previous, name: 'Name vom Server', updatedAt: AT };
    expect(mergeServerChanges(local, external, previous)).toEqual({ updatedAt: AT });
  });

  it('übernimmt einen Freisteller auch, wenn lokal an den Bildern gearbeitet wurde', () => {
    const local = { ...previous, images: [ORIGINAL] };
    const external = { ...previous, images: [CUT, ORIGINAL, OTHER], thumbnail: CUT.url, updatedAt: AT };
    expect(mergeServerChanges(local, external, previous)).toEqual({ images: [CUT, ORIGINAL], thumbnail: CUT.url, updatedAt: AT });
  });

  it('meldet nichts, wenn der Server nichts Neues hat', () => {
    expect(mergeServerChanges({ ...previous, name: 'x' }, previous, previous)).toBeNull();
  });

  it('nimmt ohne bekannten Stand nur einen Freisteller', () => {
    const external = { ...previous, images: [CUT, ORIGINAL, OTHER], thumbnail: CUT.url, name: 'anders' };
    expect(mergeServerChanges(previous, external, null)).toEqual({ images: [CUT, ORIGINAL, OTHER], thumbnail: CUT.url });
  });
});
