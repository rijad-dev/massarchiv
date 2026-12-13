import { describe, it, expect } from 'vitest';
import { WEIGHT_ESTIMATES, DEFAULT_PACKAGING_G, itemWeight, priceOf, haulTotals, cnyToEur, inHaul, formatWeight } from '../../shared/haul.js';
import { validateHistoryEntry, validateGarment, validateAppSettings } from '../../shared/schema.js';

const entry = (over = {}) => ({ id: 'w1', category: 'Hoodie / Pullover', haul: { at: '2026-12-13T10:00:00.000Z' }, ...over });

describe('Haul: Gewicht', () => {
  it('schätzt nach Kategorie, wie vorgegeben', () => {
    expect(WEIGHT_ESTIMATES['Hoodie / Pullover']).toBe(850);
    expect(WEIGHT_ESTIMATES['T-Shirt']).toBe(280);
    expect(WEIGHT_ESTIMATES['Hose / Jeans']).toBe(750);
    expect(itemWeight(entry())).toEqual({ grams: 850, estimated: true });
  });

  it('nimmt ein eingetragenes Gewicht und ignoriert Unsinn', () => {
    expect(itemWeight(entry({ weightG: 920 }))).toEqual({ grams: 920, estimated: false });
    expect(itemWeight(entry({ weightG: -5 }))).toEqual({ grams: 850, estimated: true });
    expect(itemWeight(entry({ weightG: 'viel' }))).toEqual({ grams: 850, estimated: true });
    expect(itemWeight(entry({ category: 'Unbekannt' })).grams).toBe(WEIGHT_ESTIMATES.Sonstiges);
  });

  it('schreibt Gewichte lesbar', () => {
    expect(formatWeight(850)).toBe('850 g');
    expect(formatWeight(1240)).toBe('1,24 kg');
    expect(formatWeight(3200)).toBe('3,2 kg');
  });
});

describe('Haul: Preis', () => {
  it('nimmt von Hand vor Weidian vor Albumtitel', () => {
    const title = { source: { kind: 'yupoo', url: 'https://x', title: '￥229 Hoodie' } };
    expect(priceOf(entry(title))).toEqual({ cny: 229, source: 'yupoo' });
    expect(priceOf(entry({ ...title, price: { cny: 118, source: 'weidian', at: '2026-12-13T10:00:00.000Z' } }))).toMatchObject({ cny: 118, source: 'weidian' });
    expect(priceOf(entry({ ...title, price: { cny: 99.5, source: 'hand' } }))).toMatchObject({ cny: 99.5, source: 'hand' });
    expect(priceOf(entry())).toBeNull();
  });

  it('rechnet in Euro mit Cent-Rundung', () => {
    expect(cnyToEur(722.84, 7.2284)).toBe(100);
    expect(cnyToEur(100, 7.2284)).toBe(13.83);
    expect(cnyToEur(100, 0)).toBeNull();
    expect(cnyToEur(100, null)).toBeNull();
  });
});

describe('Haul: Summen', () => {
  it('zählt nur Teile im Haul und rechnet Verpackung dazu', () => {
    const items = [
      entry({ id: 'a', weightG: 900, price: { cny: 200, source: 'hand' } }),
      entry({ id: 'b', category: 'T-Shirt', source: { kind: 'yupoo', url: 'https://x', title: '¥ 89 Tee' } }),
      entry({ id: 'c', category: 'Hose / Jeans' }),
      entry({ id: 'd', haul: null, weightG: 5000 }),
    ];
    const t = haulTotals(items, { packagingG: 400 });
    expect(t).toEqual({ count: 3, goodsG: 900 + 280 + 750, packagingG: 400, totalG: 2330, estimated: 2, cny: 289, priced: 2, unpriced: 1 });
    expect(haulTotals([], {}).packagingG).toBe(DEFAULT_PACKAGING_G);
  });

  it('erkennt Teile im Haul', () => {
    expect(inHaul(entry())).toBe(true);
    expect(inHaul(entry({ haul: null }))).toBe(false);
    expect(inHaul(undefined)).toBe(false);
  });
});

describe('Haul: Prüfung an der Grenze', () => {
  const wish = { id: 'w1', date: '2026-12-12T10:00:00.000Z', category: 'Hoodie / Pullover', name: 'Zip' };
  const garment = { id: 'g1', category: 'Hoodie / Pullover' };
  const AT = '2026-12-13T09:00:00.000Z';

  it('nimmt Haul, Gewicht und Preis an', () => {
    const ok = validateHistoryEntry({ ...wish, haul: { at: AT, size: 'L' }, weightG: 820, price: { cny: 229.5, source: 'weidian', at: AT, sku: 'L' } });
    expect(ok.errors).toEqual([]);
    expect(validateHistoryEntry({ ...wish, haul: null, weightG: null, price: null }).ok).toBe(true);
    expect(validateHistoryEntry({ ...wish, price: { cny: 99, source: 'hand', at: AT } }).ok).toBe(true);
    expect(validateGarment({ ...garment, weightG: 1 }).ok).toBe(true);
  });

  it('lehnt kaputte Gewichte ab, im Wunsch wie in der Garderobe', () => {
    for (const weightG of [0, -5, 1.5, 20_001, '300', Number.NaN]) {
      expect(validateHistoryEntry({ ...wish, weightG }).ok).toBe(false);
      expect(validateGarment({ ...garment, weightG }).ok).toBe(false);
    }
  });

  it('lehnt kaputte Preise und Haul-Angaben ab', () => {
    const bad = [
      { price: { cny: 0, source: 'hand', at: AT } },
      { price: { cny: 100_001, source: 'hand', at: AT } },
      { price: { cny: 50, source: 'taobao', at: AT } },
      { price: { cny: 50, source: 'hand', at: 'gestern' } },
      { price: { cny: 50, source: 'weidian', at: AT, sku: 'x'.repeat(81) } },
      { price: 'teuer' },
      { haul: true },
      { haul: { at: 'bald' } },
      { haul: { at: AT, size: 'x'.repeat(41) } },
    ];
    for (const extra of bad) expect(validateHistoryEntry({ ...wish, ...extra }).ok, JSON.stringify(extra)).toBe(false);
  });

  it('prüft Verpackung und Kurs in den Einstellungen', () => {
    expect(validateAppSettings({ haul: { packagingG: 400, rate: { cnyPerEur: 7.2284, date: '2026-12-11', source: 'ezb' } } }).ok).toBe(true);
    expect(validateAppSettings({ haul: { packagingG: 0, rate: { cnyPerEur: 7.9, date: '2026-12-13', source: 'hand' } } }).ok).toBe(true);
    for (const haul of [
      'ja',
      { packagingG: -1 },
      { packagingG: 5001 },
      { packagingG: 12.5 },
      { rate: { cnyPerEur: 0.5, date: '2026-12-11', source: 'ezb' } },
      { rate: { cnyPerEur: 25, date: '2026-12-11', source: 'ezb' } },
      { rate: { cnyPerEur: 7.2, date: '11.12.2026', source: 'ezb' } },
      { rate: { cnyPerEur: 7.2, date: '2026-12-11', source: 'bank' } },
    ]) expect(validateAppSettings({ haul }).ok, JSON.stringify(haul)).toBe(false);
  });
});
