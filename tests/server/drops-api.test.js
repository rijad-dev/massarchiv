import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { dropsRouter } from '../../server/routes/drops.js';
import { sellersRouter } from '../../server/routes/sellers.js';

let t;
let checks;
let favorites;
let allResult;
const watcher = {
  async checkStale() { checks.push('stale'); },
  checkAll() { checks.push('all'); return allResult(); },
  async onFavorite(s) { favorites.push([s.name, s.favorite]); },
};

beforeEach(async () => {
  checks = [];
  favorites = [];
  allResult = async () => ({ checked: 2, fresh: 1, errors: [] });
  t = await startTestApp({ extraRouters: ({ store }) => [dropsRouter({ store, watcher, waitMs: 50 }), sellersRouter({ store, onFavorite: (s) => watcher.onFavorite(s) })] });
});
afterEach(async () => { await t.close(); });

const drop = (albumId) => ({ id: `s1:${albumId}`, sellerId: 's1', albumId, title: `Album ${albumId}`, price: null, cover: null, url: `https://nordlicht.x.yupoo.com/albums/${albumId}?uid=1`, firstSeenAt: '2026-12-12T12:00:00.000Z' });

describe('Drop-Routen', () => {
  it('liefert Drops, neueste zuerst, und markiert sie als gesehen', async () => {
    await t.store.saveDrops([drop('10'), drop('12')]);
    const list = (await t.request({ url: '/api/drops' })).json;
    expect(list.map((d) => d.albumId)).toEqual(['12', '10']);
    expect((await t.request({ method: 'POST', url: '/api/drops/seen', body: { ids: ['s1:12'] } })).status).toBe(200);
    expect((await t.request({ url: '/api/drops' })).json.find((d) => d.albumId === '12').seenAt).toMatch(/^\d{4}-/);
    expect((await t.request({ method: 'POST', url: '/api/drops/seen', body: { sellerId: 's1' } })).status).toBe(200);
    expect((await t.request({ url: '/api/drops' })).json.every((d) => d.seenAt)).toBe(true);
    expect((await t.request({ method: 'POST', url: '/api/drops/seen', body: { ids: 'kaputt' } })).status).toBe(400);
  });

  it('stößt beim Öffnen des Tabs eine Prüfung an, ohne zu warten', async () => {
    const r = await t.request({ method: 'POST', url: '/api/drops/check' });
    expect(r.status).toBe(202);
    expect(checks).toEqual(['stale']);
  });

  it('prüft auf Knopfdruck alle Favoriten und wartet auf das Ergebnis', async () => {
    const r = await t.request({ method: 'POST', url: '/api/drops/check', body: { force: true } });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ checked: 2, fresh: 1, errors: [] });
    expect(checks).toEqual(['all']);
  });

  it('antwortet nach der Wartezeit, auch wenn die Prüfung noch läuft', async () => {
    allResult = () => new Promise(() => {});
    const r = await t.request({ method: 'POST', url: '/api/drops/check', body: { force: true } });
    expect(r.status).toBe(202);
    expect(r.json).toEqual({ pending: true });
  });

  it('meldet neue Favoriten an den Wächter und schützt dessen Prüfstand', async () => {
    const { json } = await t.request({ method: 'POST', url: '/api/sellers/bulk', body: { text: 'https://nordlicht.x.yupoo.com/' } });
    const s = json.added[0];
    await t.request({ method: 'POST', url: '/api/sellers', body: { ...s, favorite: true } });
    expect(favorites).toEqual([['nordlicht', true]]);
    await t.store.saveSeller({ ...(await t.store.getSeller(s.id)), watch: { maxAlbumId: '300', checkedAt: '2026-12-12T12:00:00.000Z' } });
    await t.request({ method: 'POST', url: '/api/sellers', body: { ...s, favorite: true, note: 'neu', watch: { maxAlbumId: '1' } } });
    expect((await t.store.getSeller(s.id)).watch.maxAlbumId).toBe('300');
  });

  it('löscht mit dem Seller auch seine Drops', async () => {
    const { json } = await t.request({ method: 'POST', url: '/api/sellers/bulk', body: { text: 'https://nordlicht.x.yupoo.com/' } });
    const s = json.added[0];
    await t.store.saveDrops([{ ...drop('7'), id: `${s.id}:7`, sellerId: s.id }]);
    await t.request({ method: 'DELETE', url: `/api/sellers/${s.id}` });
    expect(await t.store.getDrops()).toEqual([]);
  });
});
