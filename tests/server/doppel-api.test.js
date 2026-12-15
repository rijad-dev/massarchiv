import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';

let t;
beforeEach(async () => { t = await startTestApp(); });
afterEach(async () => { await t.close(); });

const entry = (id, over = {}) => ({ id, date: '2026-12-15T10:00:00.000Z', category: 'Hoodie / Pullover', brand: 'Marke', name: `Teil ${id}`, links: ['https://item.taobao.com/item.htm?id=700012345678'], ...over });
const setCount = (id, count) => t.request({ method: 'POST', url: `/api/history/${id}/doppel`, body: { count } });

describe('Bildanzahl von doppel.fit', () => {
  it('speichert die abgelesene Anzahl mit Zeitpunkt', async () => {
    await t.store.saveHistoryEntry(entry('a'));
    const r = await setCount('a', 994);
    expect(r.status).toBe(200);
    expect(r.json.doppel).toEqual({ count: 994, at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
    expect((await t.store.getHistoryEntry('a')).doppel.count).toBe(994);
  });

  it('behält die Anzahl, wenn die Oberfläche den Eintrag speichert, und nimmt keine fremde an', async () => {
    await t.store.saveHistoryEntry(entry('a'));
    await setCount('a', 994);
    const saved = await t.request({ method: 'POST', url: '/api/history', body: entry('a', { name: 'Neu benannt' }) });
    expect(saved.status).toBe(200);
    expect(saved.json).toMatchObject({ name: 'Neu benannt', doppel: { count: 994 } });
    const forged = await t.request({ method: 'POST', url: '/api/history', body: entry('a', { doppel: { count: 5, at: '2026-12-15T11:00:00.000Z' } }) });
    expect(forged.json.doppel.count).toBe(994);
    const fresh = await t.request({ method: 'POST', url: '/api/history', body: entry('b', { doppel: { count: 5, at: '2026-12-15T11:00:00.000Z' } }) });
    expect(fresh.json.doppel).toBeUndefined();
  });

  it('lehnt ungültige Anzahlen und unbekannte Einträge ab', async () => {
    await t.store.saveHistoryEntry(entry('a'));
    for (const bad of [-1, 2.5, '994', 1_000_001, null]) expect((await setCount('a', bad)).status).toBe(400);
    expect((await setCount('fehlt', 3)).status).toBe(404);
    expect((await t.request({ method: 'POST', url: '/api/history/x%20y/doppel', body: { count: 1 } })).status).toBe(400);
  });
});
