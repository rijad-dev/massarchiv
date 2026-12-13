import { describe, it, expect, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { haulRouter } from '../../server/routes/haul.js';
import { PriceError } from '../../server/prices/weidian.js';

let app;
afterEach(async () => { await app?.close(); app = null; });

const WD = 'https://weidian.com/item.html?itemID=1234567890';
const entry = (over = {}) => ({
  id: 'w1', date: '2026-12-10T10:00:00.000Z', category: 'Hoodie / Pullover', status: 'wunsch',
  links: ['https://nordlicht.x.yupoo.com/albums/812345670?uid=1', WD], haul: { at: '2026-12-13T10:00:00.000Z', size: 'M' }, ...over,
});

async function start({ fetchPrice, fx } = {}) {
  const calls = [];
  const fake = fetchPrice ?? (async (id, opts) => { calls.push({ id, ...opts }); return { cny: 172, sku: 'M', title: 'Testjacke' }; });
  app = await startTestApp({ extraRouters: ({ store }) => [haulRouter({ store, fx: fx ?? { get: async () => ({ cnyPerEur: 7.5, date: '2026-12-11', source: 'ezb' }) }, fetchPrice: fake, now: () => '2026-12-13T12:00:00.000Z' })] });
  return calls;
}

describe('Haul: Preis holen', () => {
  it('holt den Weidian-Preis für die Größe im Haul und speichert ihn mit Quelle', async () => {
    const calls = await start();
    await app.store.saveHistoryEntry(entry());
    const r = await app.request({ method: 'POST', url: '/api/haul/w1/price', body: {} });
    expect(r.status).toBe(200);
    expect(r.json.price).toEqual({ cny: 172, source: 'weidian', at: '2026-12-13T12:00:00.000Z', sku: 'M' });
    expect(calls).toEqual([{ id: '1234567890', size: 'M' }]);
    expect((await app.store.getHistoryEntry('w1')).price.cny).toBe(172);
  });

  it('nimmt eine mitgeschickte Größe und packt Agenten-Links aus', async () => {
    const calls = await start();
    await app.store.saveHistoryEntry(entry({ links: [`https://www.kakobuy.com/item/details?url=${encodeURIComponent(WD)}`] }));
    await app.request({ method: 'POST', url: '/api/haul/w1/price', body: { size: 'XL' } });
    expect(calls[0]).toEqual({ id: '1234567890', size: 'XL' });
  });

  it('sagt klar, wenn der Shop keine Preise hergibt', async () => {
    await start();
    await app.store.saveHistoryEntry(entry({ id: 't1', links: ['https://item.taobao.com/item.htm?id=987654321012'] }));
    await app.store.saveHistoryEntry(entry({ id: 'n1', links: [] }));
    const tb = await app.request({ method: 'POST', url: '/api/haul/t1/price', body: {} });
    expect(tb.status).toBe(422);
    expect(tb.json.error).toMatch(/Taobao/);
    expect((await app.request({ method: 'POST', url: '/api/haul/n1/price', body: {} })).status).toBe(422);
  });

  it('prüft id, Existenz und laufendes Auslesen', async () => {
    await start();
    await app.store.saveHistoryEntry(entry({ id: 'busy', import: { state: 'bilder' } }));
    expect((await app.request({ method: 'POST', url: '/api/haul/x%20y/price', body: {} })).status).toBe(400);
    expect((await app.request({ method: 'POST', url: '/api/haul/fehlt/price', body: {} })).status).toBe(404);
    expect((await app.request({ method: 'POST', url: '/api/haul/busy/price', body: {} })).status).toBe(409);
  });

  it('reicht Fehler von Weidian verständlich weiter', async () => {
    await start({ fetchPrice: async () => { throw new PriceError('Weidian kennt den Artikel nicht (mehr).', 404); } });
    await app.store.saveHistoryEntry(entry());
    const r = await app.request({ method: 'POST', url: '/api/haul/w1/price', body: {} });
    expect(r.status).toBe(404);
    expect(r.json.error).toMatch(/Weidian/);
  });
});

describe('Haul: Wechselkurs', () => {
  it('liefert den EZB-Kurs und merkt ihn sich in den Einstellungen', async () => {
    await start();
    const r = await app.request({ url: '/api/fx' });
    expect(r.status).toBe(200);
    expect(r.json.rate).toEqual({ cnyPerEur: 7.5, date: '2026-12-11', source: 'ezb' });
    expect((await app.store.getAppSettings()).haul.rate).toEqual({ cnyPerEur: 7.5, date: '2026-12-11', source: 'ezb' });
  });

  it('lässt einen Kurs von Hand stehen', async () => {
    await start();
    await app.store.saveAppSettings({ haul: { rate: { cnyPerEur: 7.9, date: '2026-12-12', source: 'hand' } } });
    const r = await app.request({ url: '/api/fx' });
    expect(r.json.rate).toMatchObject({ cnyPerEur: 7.9, source: 'hand' });
    expect(r.json.ezb).toMatchObject({ cnyPerEur: 7.5 });
    expect((await app.store.getAppSettings()).haul.rate.source).toBe('hand');
  });

  it('nimmt offline den gemerkten Kurs und meldet sonst einen Fehler', async () => {
    await start({ fx: { get: async () => null } });
    expect((await app.request({ url: '/api/fx' })).status).toBe(503);
    await app.store.saveAppSettings({ haul: { rate: { cnyPerEur: 7.4, date: '2026-12-01', source: 'ezb' } } });
    const r = await app.request({ url: '/api/fx' });
    expect(r.status).toBe(200);
    expect(r.json.rate).toMatchObject({ cnyPerEur: 7.4, stale: true });
  });
});
