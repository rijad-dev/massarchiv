import { describe, it, expect } from 'vitest';
import { formatYuan, formatEuro } from '../../src/lib/format.js';
import { priceText } from '../../src/features/wishlist/wish.js';

const NBSP = ' ';
const RATE = { cnyPerEur: 7.1896, date: '2026-12-15', source: 'ezb' };

describe('Geldbeträge', () => {
  it('formatiert Yuan mit Tausenderpunkt und Komma', () => {
    expect(formatYuan(229)).toBe('¥229');
    expect(formatYuan(1234.5)).toBe('¥1.234,5');
    expect(formatYuan(Number.NaN)).toBe('');
  });

  it('formatiert Euro als Währung', () => {
    expect(formatEuro(31.85)).toBe(`31,85${NBSP}€`);
    expect(formatEuro(1234)).toBe(`1.234,00${NBSP}€`);
    expect(formatEuro(undefined)).toBe('');
  });
});

describe('Preis auf der Wunschliste', () => {
  const fromTitle = { source: { title: '￥229 Cargo K1042' } };

  it('zeigt Yuan und Euro zum Kurs', () => {
    expect(priceText(fromTitle, RATE)).toBe(`¥229 ≈ 31,85${NBSP}€`);
  });

  it('nimmt wie der Haul den Preis von Hand vor dem Albumtitel', () => {
    const entry = { ...fromTitle, price: { cny: 199, source: 'hand', at: '2026-12-15T10:00:00.000Z' } };
    expect(priceText(entry, RATE)).toBe(`¥199 ≈ 27,68${NBSP}€`);
  });

  it('bleibt ohne Kurs bei Yuan und ohne Preis leer', () => {
    expect(priceText(fromTitle, null)).toBe('¥229');
    expect(priceText({ source: { title: 'Cargo ohne Preis' } }, RATE)).toBe('');
  });
});
