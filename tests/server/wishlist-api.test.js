import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { wishlistRouter } from '../../server/routes/wishlist.js';
import { ImportError } from '../../server/wishlist/importer.js';

let t;
let calls;
// Der echte Auftrag ist in importer.test.js geprüft; hier zählt nur die Route.
const importer = {
  async startFromAlbum(url) {
    calls.push(['start', url]);
    if (!url.includes('/albums/')) throw new ImportError('Das ist kein Yupoo-Album.', 400);
    return { id: 'neu1', import: { state: 'laedt' } };
  },
  async startFromLink(text) {
    calls.push(['link', text]);
    if (text.includes('taobao')) throw new ImportError('Taobao lässt nur deinen Browser hinein.', 422, { needsBrowser: true, shop: 'taobao', openUrl: text });
    if (!text.includes('weidian')) throw new ImportError('Diesen Link kenne ich nicht.', 400);
    return { entry: { id: 'neu2', import: { state: 'laedt' } }, existing: false };
  },
  async retry(id) { calls.push(['retry', id]); return { id }; },
  async readChart(id, index) { calls.push(['chart', id, index]); return { id, chart: { sizes: ['M'] } }; },
};
beforeEach(async () => {
  calls = [];
  t = await startTestApp({ extraRouters: () => [wishlistRouter({ importer })] });
});
afterEach(async () => { await t.close(); });

const entry = (id, over = {}) => ({ id, date: '2026-12-12T10:00:00.000Z', category: 'T-Shirt', brand: 'Marke', name: `Teil ${id}`, ...over });

describe('Wunschliste über die API', () => {
  it('löscht nie automatisch, auch nicht über 200 Einträge', async () => {
    for (let i = 0; i < 200; i++) await t.store.saveHistoryEntry(entry(`w${i}`));
    const r = await t.request({ method: 'POST', url: '/api/history', body: entry('neu') });
    expect(r.status).toBe(200);
    expect((await t.request({ url: '/api/history' })).json).toHaveLength(201);
  });

  it('setzt beim Speichern updatedAt', async () => {
    const r = await t.request({ method: 'POST', url: '/api/history', body: entry('a') });
    expect(r.json.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('speichert den Status aussortiert mit Gründen', async () => {
    const body = entry('b', { status: 'aussortiert', dismissed: { at: '2026-12-12T11:00:00.000Z', reasons: ['zu-lang'], note: '' } });
    expect((await t.request({ method: 'POST', url: '/api/history', body })).status).toBe(200);
    const [saved] = (await t.request({ url: '/api/history' })).json;
    expect(saved.status).toBe('aussortiert');
    expect(saved.dismissed.reasons).toEqual(['zu-lang']);
  });
});

describe('Stern-Routen', () => {
  it('startet das Auslesen und meldet Unbrauchbares', async () => {
    const ok = await t.request({ method: 'POST', url: '/api/wishlist/from-album', body: { url: 'https://nordlicht.x.yupoo.com/albums/1?uid=1' } });
    expect(ok.status).toBe(200);
    expect(ok.json.id).toBe('neu1');
    expect((await t.request({ method: 'POST', url: '/api/wishlist/from-album', body: { url: 'https://nordlicht.x.yupoo.com/' } })).status).toBe(400);
    expect((await t.request({ method: 'POST', url: '/api/wishlist/from-album', body: {} })).status).toBe(400);
  });

  it('nimmt eingefügte Links an und meldet, was nur der Browser kann', async () => {
    const ok = await t.request({ method: 'POST', url: '/api/wishlist/from-link', body: { url: 'Schau: https://weidian.com/item.html?itemID=1234567890' } });
    expect(ok.status).toBe(200);
    expect(ok.json).toEqual({ entry: { id: 'neu2', import: { state: 'laedt' } }, existing: false });
    const tb = await t.request({ method: 'POST', url: '/api/wishlist/from-link', body: { url: 'https://item.taobao.com/item.htm?id=987654321012' } });
    expect(tb.status).toBe(422);
    expect(tb.json).toMatchObject({ needsBrowser: true, shop: 'taobao', openUrl: 'https://item.taobao.com/item.htm?id=987654321012' });
    expect((await t.request({ method: 'POST', url: '/api/wishlist/from-link', body: { url: 'hallo' } })).status).toBe(400);
    expect((await t.request({ method: 'POST', url: '/api/wishlist/from-link', body: { url: 'x'.repeat(4001) } })).status).toBe(400);
    expect((await t.request({ method: 'POST', url: '/api/wishlist/from-link', body: { url: 42 } })).status).toBe(400);
    expect(calls.filter((c) => c[0] === 'link')).toHaveLength(3);
  });

  it('wiederholt und liest ein Foto als Tabelle', async () => {
    expect((await t.request({ method: 'POST', url: '/api/wishlist/abc/retry' })).status).toBe(200);
    expect((await t.request({ method: 'POST', url: '/api/wishlist/abc/read-chart', body: { index: 2 } })).json.chart.sizes).toEqual(['M']);
    expect((await t.request({ method: 'POST', url: '/api/wishlist/abc/read-chart', body: { index: -1 } })).status).toBe(400);
    expect(calls).toEqual([['retry', 'abc'], ['chart', 'abc', 2]]);
  });

  it('schützt Einträge, die gerade ausgelesen werden, vor dem Überschreiben', async () => {
    await t.store.saveHistoryEntry(entry('busy', { import: { state: 'bilder' } }));
    const r = await t.request({ method: 'POST', url: '/api/history', body: entry('busy', { name: 'überschrieben' }) });
    expect(r.status).toBe(409);
    const [stored] = (await t.request({ url: '/api/history' })).json;
    expect(stored.name).toBe('Teil busy');
  });
});
