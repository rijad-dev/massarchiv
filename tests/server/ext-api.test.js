import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { extRouter } from '../../server/routes/ext.js';
import { EXTENSION_ID } from '../../shared/extension.js';

const EXT = `chrome-extension://${EXTENSION_ID}`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 1, 2, 3]).toString('base64');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
const PAGE = 'https://www.kakobuy.com/item/details?url=https%3A%2F%2Fitem.taobao.com%2Fitem.htm%3Fid%3D987654321012';

let t;
let calls;
const importer = {
  async startFromPage(page) {
    calls.push(['page', page]);
    return { entry: { id: 'seite1', import: { state: 'laedt' } }, existing: false };
  },
  async startFromLink(text) {
    calls.push(['link', text]);
    return { entry: { id: 'link1', import: { state: 'laedt' } }, existing: false };
  },
};

beforeEach(async () => {
  calls = [];
  t = await startTestApp({ extraRouters: ({ config, store }) => [extRouter({ importer, store, root: config.root, version: '2.1.0' })] });
});
afterEach(async () => { await t.close(); });

const post = (body, origin = EXT) => t.request({ method: 'POST', url: '/api/ext/page', origin, host: `127.0.0.1:${t.port}`, body });
const page = (over = {}) => ({ url: PAGE, title: 'Weiße Jeans', text: 'Size S M L', images: [{ data: JPEG, thumb: JPEG }, { data: PNG }], ...over });

describe('Schnittstelle der Browser-Erweiterung', () => {
  it('meldet sich beim Ping und merkt sich den Kontakt', async () => {
    expect((await t.request({ url: '/api/ext/status' })).json).toMatchObject({ lastSeen: null, extensionId: EXTENSION_ID });
    const ping = await t.request({ url: '/api/ext/ping', origin: EXT, host: `127.0.0.1:${t.port}` });
    expect(ping.json).toMatchObject({ ok: true, app: 'massarchiv', version: '2.1.0' });
    const status = (await t.request({ url: '/api/ext/status' })).json;
    expect(status.lastSeen).toMatch(/^\d{4}-/);
    expect(status.folder).toMatch(/extension$/);
  });

  it('übernimmt eine Seite mit Bildern', async () => {
    const r = await post(page());
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ entry: { id: 'seite1', import: { state: 'laedt' } }, existing: false });
    const [, got] = calls[0];
    expect(got.url).toBe(PAGE);
    expect(got.title).toBe('Weiße Jeans');
    expect(got.images).toHaveLength(2);
    expect(got.images[0].image.type).toBe('jpg');
    expect(got.images[0].thumb.type).toBe('jpg');
    expect(got.images[1].image.type).toBe('png');
    expect(got.images[1].thumb).toBeNull();
  });

  it('lässt Yupoo und Weidian den Server selbst lesen', async () => {
    await post({ url: 'https://weidian.com/item.html?itemID=1234567890', title: 'x', images: [] });
    expect(calls).toEqual([['link', 'https://weidian.com/item.html?itemID=1234567890']]);
  });

  it('lehnt fremde Herkunft, falsche Bilder und Übergrößen ab', async () => {
    expect((await post(page(), 'chrome-extension://abcdefghijklmnopabcdefghijklmnop')).status).toBe(403);
    expect((await post(page(), 'https://evil.example')).status).toBe(403);
    expect((await post(page({ images: [{ data: Buffer.from('<svg/>').toString('base64') }] }))).status).toBe(400);
    expect((await post(page({ images: Array.from({ length: 31 }, () => ({ data: JPEG })) }))).status).toBe(400);
    expect((await post(page({ images: [] }))).status).toBe(400);
    expect((await post(page({ url: 'javascript:alert(1)' }))).status).toBe(400);
    expect((await post(page({ title: 'x'.repeat(301) }))).status).toBe(400);
    const big = Buffer.alloc(4 * 1024 * 1024 + 10, 1);
    big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
    expect((await post(page({ images: [{ data: big.toString('base64') }] }))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe('Bildanzahl aus einem doppel.fit-Tab', () => {
  const wish = (id, links) => ({ id, date: '2026-12-16T10:00:00.000Z', category: 'Hoodie / Pullover', brand: 'Marke', name: `Teil ${id}`, links });
  const report = (body, origin = EXT) => t.request({ method: 'POST', url: '/api/ext/doppel', origin, host: `127.0.0.1:${t.port}`, body });

  it('gilt für jedes Teil mit diesem Shop-Artikel, auch über Tmall, und nur für die', async () => {
    await t.store.saveHistoryEntry(wish('a', ['https://item.taobao.com/item.htm?id=700012345678']));
    await t.store.saveHistoryEntry(wish('b', ['https://detail.tmall.com/item.htm?id=700012345678']));
    await t.store.saveHistoryEntry(wish('c', ['https://item.taobao.com/item.htm?id=700099999999']));
    const r = await report({ platform: 'taobao', id: '700012345678', count: 994 });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ updated: 2 });
    expect((await t.store.getHistoryEntry('a')).doppel).toEqual({ count: 994, at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
    expect((await t.store.getHistoryEntry('b')).doppel.count).toBe(994);
    expect((await t.store.getHistoryEntry('c')).doppel).toBeUndefined();
  });

  it('lehnt ungültige Meldungen und fremde Herkunft ab', async () => {
    for (const bad of [{ platform: 'amazon', id: '700012345678', count: 1 }, { platform: 'taobao', id: '12', count: 1 }, { platform: 'taobao', id: '700012345678', count: -1 }, { platform: 'taobao', id: 700012345678, count: 1 }]) {
      expect((await report(bad)).status).toBe(400);
    }
    expect((await report({ platform: 'taobao', id: '700012345678', count: 1 }, 'https://doppel.fit')).status).toBe(403);
  });
});
