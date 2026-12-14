import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { sellersRouter } from '../../server/routes/sellers.js';

let t;
beforeEach(async () => { t = await startTestApp({ extraRouters: ({ store }) => [sellersRouter({ store })] }); });
afterEach(async () => { await t.close(); });

const bulk = (text) => t.request({ method: 'POST', url: '/api/sellers/bulk', body: { text } });

describe('Seller über die API', () => {
  it('legt Seller aus eingefügtem Text an und meldet Doppelte', async () => {
    const r1 = await bulk('https://nordlicht.x.yupoo.com/ https://feldweg.x.yupoo.com/albums/3 x.yupoo.com');
    expect(r1.status).toBe(200);
    expect(r1.json.added.map((s) => s.name)).toEqual(['nordlicht', 'feldweg']);
    expect(r1.json.invalid).toEqual(['x.yupoo.com']);
    const r2 = await bulk('nordlicht.x.yupoo.com');
    expect(r2.json).toMatchObject({ added: [], skipped: 1 });
    expect((await t.request({ url: '/api/sellers' })).json).toHaveLength(2);
  });

  it('erlaubt höchstens sechs Favoriten', async () => {
    const { json } = await bulk(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => `https://seller-${n}.x.yupoo.com/`).join('\n'));
    for (const s of json.added.slice(0, 6)) {
      expect((await t.request({ method: 'POST', url: '/api/sellers', body: { ...s, favorite: true } })).status).toBe(200);
    }
    const seventh = await t.request({ method: 'POST', url: '/api/sellers', body: { ...json.added[6], favorite: true } });
    expect(seventh.status).toBe(409);
    // Ein bestehender Favorit darf weiter gespeichert werden.
    expect((await t.request({ method: 'POST', url: '/api/sellers', body: { ...json.added[0], favorite: true, note: 'neu' } })).status).toBe(200);
  });

  it('lehnt ungültige Seller ab und löscht', async () => {
    expect((await t.request({ method: 'POST', url: '/api/sellers', body: { id: 'x1', url: 'javascript:1' } })).status).toBe(400);
    const { json } = await bulk('https://nordlicht.x.yupoo.com/');
    expect((await t.request({ method: 'DELETE', url: `/api/sellers/${json.added[0].id}` })).status).toBe(200);
    expect((await t.request({ url: '/api/sellers' })).json).toHaveLength(0);
  });

  it('nimmt Seller in die Sicherung auf und stellt sie wieder her', async () => {
    await bulk('https://nordlicht.x.yupoo.com/');
    const exported = (await t.request({ url: '/api/export' })).json;
    expect(exported.sellers).toHaveLength(1);
    await t.request({ method: 'DELETE', url: `/api/sellers/${exported.sellers[0].id}` });
    const r = await t.request({ method: 'POST', url: '/api/import', body: exported });
    expect(r.status).toBe(200);
    expect((await t.request({ url: '/api/sellers' })).json.map((s) => s.name)).toEqual(['nordlicht']);
  });
});
