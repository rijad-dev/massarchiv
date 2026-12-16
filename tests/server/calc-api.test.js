import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { calcRouter, CALC_LIMIT } from '../../server/routes/calc.js';
import { evaluate, formatExpr, formatNumber, MAX_EXPR, MAX_FORMATTED_EXPR } from '../../shared/calc.js';

let t;
beforeEach(async () => { t = await startTestApp({ extraRouters: ({ store }) => [calcRouter({ store })] }); });
afterEach(async () => { await t.close(); });

const at = (i) => new Date(Date.UTC(2026, 11, 15, 10, 0, i)).toISOString();
const entry = (id, over = {}) => ({ id, kind: 'rechnung', expr: '12 × 3,5 + 4', result: '46', value: 46, at: at(0), favorite: false, ...over });
const post = (body) => t.request({ method: 'POST', url: '/api/calc', body });
const list = async () => (await t.request({ url: '/api/calc' })).json;

describe('Verlauf des Rechners über die API', () => {
  it('speichert Einträge, neueste zuerst, und nimmt nur bekannte Felder', async () => {
    expect((await post(entry('a', { at: at(1) }))).status).toBe(200);
    expect((await post({ ...entry('b', { at: at(2), kind: 'cny-eur', expr: '¥229', result: '31,85 €', value: 31.85, rate: 7.1896 }), extra: 'weg' })).status).toBe(200);
    const items = await list();
    expect(items.map((e) => e.id)).toEqual(['b', 'a']);
    expect(items[0]).toEqual({ id: 'b', kind: 'cny-eur', expr: '¥229', result: '31,85 €', value: 31.85, rate: 7.1896, at: at(2), favorite: false });
  });

  it('setzt den Stern und löscht einzeln', async () => {
    await post(entry('a'));
    await post(entry('a', { favorite: true }));
    expect((await list())[0].favorite).toBe(true);
    expect((await t.request({ method: 'DELETE', url: '/api/calc/a' })).status).toBe(200);
    expect(await list()).toEqual([]);
  });

  it('leert den Verlauf, Favoriten bleiben', async () => {
    await post(entry('a', { at: at(1) }));
    await post(entry('b', { at: at(2), favorite: true }));
    const r = await t.request({ method: 'DELETE', url: '/api/calc' });
    expect(r.json).toEqual({ deleted: 1 });
    expect((await list()).map((e) => e.id)).toEqual(['b']);
  });

  it(`behält ohne Stern höchstens ${CALC_LIMIT} Einträge, Favoriten zählen nicht mit`, async () => {
    await post(entry('fav', { at: at(0), favorite: true }));
    for (let i = 0; i < CALC_LIMIT + 3; i += 1) {
      await t.store.saveCalc(entry(`e${i}`, { at: new Date(Date.UTC(2026, 11, 15, 11, 0, 0, i)).toISOString() }));
    }
    await post(entry('neu', { at: at(59) }));
    const items = await list();
    expect(items.filter((e) => !e.favorite)).toHaveLength(CALC_LIMIT);
    expect(items.some((e) => e.id === 'fav')).toBe(true);
    expect(items.some((e) => e.id === 'e0')).toBe(false);
  });

  it('lehnt ungültige Einträge ab', async () => {
    for (const bad of [
      entry('x', { kind: 'unbekannt' }),
      entry('x', { expr: '' }),
      entry('x', { expr: '1'.repeat(MAX_FORMATTED_EXPR + 1) }),
      entry('x', { value: '46' }),
      entry('x', { rate: 99 }),
      entry('x', { at: 'gestern' }),
      entry('x y'),
    ]) {
      const r = await post(bad);
      expect(r.status).toBe(400);
      expect(r.json.error).toBe('Ungültiger Eintrag im Verlauf.');
    }
    expect(await list()).toEqual([]);
  });

  it('speichert auch die längste Rechnung mit riesigem Ergebnis', async () => {
    const raw = `${'9×'.repeat(MAX_EXPR / 2 - 1)}9`;
    const r = evaluate(raw);
    expect(r.ok).toBe(true);
    const expr = formatExpr(raw);
    expect(expr.length).toBeGreaterThan(MAX_EXPR);
    expect(expr.length).toBeLessThanOrEqual(MAX_FORMATTED_EXPR);
    expect((await post(entry('lang', { expr, result: formatNumber(r.value), value: r.value }))).status).toBe(200);
    expect((await list())[0]).toMatchObject({ id: 'lang', result: '2,65613988876E95' });
  });
});
