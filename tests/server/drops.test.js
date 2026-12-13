import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../../server/db.js';
import { createDropWatcher } from '../../server/drops/watcher.js';
import { YupooError } from '../../server/yupoo/client.js';

let tmp;
let store;
let albums;
let pageCalls;
let failFor;
let clock;

// Albumliste je Seller: neueste zuerst, wie auf Yupoos Galerie-Seite.
function galleryHtml(list) {
  return `<html><body>${list.map((a) => `<a class="album__main" href="/albums/${a.id}?uid=1" title="${a.title}"><img src="https://photo.yupoo.com/x/${a.id}aa/medium.jpg"></a>`).join('')}</body></html>`;
}

const yupoo = {
  async getPage(url) {
    pageCalls.push(url);
    const seller = new URL(url).hostname.split('.')[0];
    if (failFor === seller) throw new YupooError('Yupoo blockt gerade kurz. Gleich noch einmal versuchen.', 503);
    return { url, html: galleryHtml(albums[seller] ?? []) };
  },
};

const seller = (name, over = {}) => ({
  id: `id-${name}`, url: `https://${name}.x.yupoo.com/`, host: `${name}.x.yupoo.com`, kind: 'yupoo', name, tags: [], note: '', favorite: true,
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', ...over,
});

const make = () => createDropWatcher({ store, yupoo, now: () => clock, sleep: async () => {} });

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-drops-'));
  store = await openStore(path.join(tmp, 'wardrobe.db'));
  albums = {
    nordlicht: [{ id: 300, title: '￥199 Hose' }, { id: 200, title: 'Jacke' }],
    feldweg: [{ id: 150, title: 'Tee' }],
  };
  pageCalls = [];
  failFor = null;
  clock = Date.parse('2026-12-12T12:00:00.000Z');
});

afterEach(async () => {
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Neue Drops der Favoriten', () => {
  it('setzt beim ersten Prüfen eine Grundlinie und legt die neuesten Alben als gesehen in den Ordner', async () => {
    await store.saveSeller(seller('nordlicht'));
    const result = await make().checkAll();
    const drops = await store.getDrops();
    expect(drops.map((d) => d.albumId)).toEqual(['300', '200']);
    expect(drops.every((d) => d.seenAt === '2026-12-12T12:00:00.000Z')).toBe(true);
    expect(result).toEqual({ checked: 1, fresh: 0, errors: [] });
    const s = await store.getSeller('id-nordlicht');
    expect(s.watch).toMatchObject({ maxAlbumId: '300', checkedAt: '2026-12-12T12:00:00.000Z', error: null });
    expect(pageCalls).toEqual(['https://nordlicht.x.yupoo.com/albums?tab=gallery']);
  });

  it('meldet nur Alben, die neuer sind als alles Bekannte', async () => {
    await store.saveSeller(seller('nordlicht'));
    const watcher = make();
    await watcher.checkAll();
    albums.nordlicht = [{ id: 320, title: '￥229 Cargo' }, { id: 310, title: 'Shorts' }, { id: 120, title: 'Alt, nach vorn gerückt' }, ...albums.nordlicht];
    clock += 20 * 60_000;
    await watcher.checkAll();
    const drops = (await store.getDrops()).filter((d) => !d.seenAt);
    expect(drops.map((d) => d.albumId)).toEqual(['320', '310']);
    expect(drops[0]).toMatchObject({ sellerId: 'id-nordlicht', seenAt: null, title: '￥229 Cargo', price: { amount: 229, currency: 'CNY' }, url: 'https://nordlicht.x.yupoo.com/albums/320?uid=1' });
    expect(drops[0].cover).toBe('https://photo.yupoo.com/x/320aa/medium.jpg');
    expect((await store.getSeller('id-nordlicht')).watch.maxAlbumId).toBe('320');
    expect(await watcher.checkAll()).toEqual({ checked: 1, fresh: 0, errors: [] });
    expect(await store.getDrops()).toHaveLength(4);
  });

  it('prüft nur Favoriten', async () => {
    await store.saveSeller(seller('nordlicht'));
    await store.saveSeller(seller('feldweg', { favorite: false }));
    await make().checkAll();
    expect(pageCalls).toEqual(['https://nordlicht.x.yupoo.com/albums?tab=gallery']);
  });

  it('merkt sich Fehler pro Seller und prüft die anderen weiter', async () => {
    await store.saveSeller(seller('nordlicht'));
    await store.saveSeller(seller('feldweg'));
    failFor = 'nordlicht';
    await make().checkAll();
    expect((await store.getSeller('id-nordlicht')).watch.error).toContain('Yupoo blockt');
    expect((await store.getSeller('id-feldweg')).watch.maxAlbumId).toBe('150');
  });

  it('räumt beim Entfernen des Favoriten auf und setzt beim neuen Favoriten eine Grundlinie', async () => {
    await store.saveSeller(seller('nordlicht'));
    const watcher = make();
    await watcher.checkAll();
    albums.nordlicht.unshift({ id: 400, title: 'Neu' });
    await watcher.checkAll();
    expect((await store.getDrops()).filter((d) => !d.seenAt)).toHaveLength(1);
    await watcher.onFavorite({ ...(await store.getSeller('id-nordlicht')), favorite: false });
    expect(await store.getDrops()).toHaveLength(0);
    expect((await store.getSeller('id-nordlicht')).watch).toBeNull();
    await store.saveSeller(seller('feldweg'));
    await watcher.onFavorite(await store.getSeller('id-feldweg'));
    expect((await store.getSeller('id-feldweg')).watch.maxAlbumId).toBe('150');
  });

  it('prüft beim Öffnen nur, was länger als fünf Minuten her ist', async () => {
    await store.saveSeller(seller('nordlicht'));
    const watcher = make();
    await watcher.checkAll();
    clock += 2 * 60_000;
    await watcher.checkStale();
    expect(pageCalls).toHaveLength(1);
    clock += 4 * 60_000;
    await watcher.checkStale();
    expect(pageCalls).toHaveLength(2);
  });

  it('markiert Drops als gesehen, einzeln oder pro Seller', async () => {
    await store.saveSeller(seller('nordlicht'));
    const watcher = make();
    await watcher.checkAll();
    albums.nordlicht.unshift({ id: 401, title: 'A' }, { id: 402, title: 'B' });
    await watcher.checkAll();
    const [first] = await store.getDrops();
    await store.markDropsSeen({ ids: [first.id], at: '2026-12-12T13:00:00.000Z' });
    expect((await store.getDrops()).filter((d) => !d.seenAt)).toHaveLength(1);
    await store.markDropsSeen({ sellerId: 'id-nordlicht', at: '2026-12-12T13:05:00.000Z' });
    expect((await store.getDrops()).every((d) => d.seenAt)).toBe(true);
  });

  it('füllt den leeren Ordner eines älteren Favoriten mit den vier neuesten Alben', async () => {
    albums.nordlicht = [{ id: 90, title: 'A' }, { id: 300, title: 'B' }, { id: 120, title: 'C' }, { id: 250, title: 'D' }, { id: 200, title: 'E' }, { id: 110, title: 'F' }];
    await store.saveSeller(seller('nordlicht', { watch: { maxAlbumId: '300', checkedAt: '2026-12-11T12:00:00.000Z', baselineAt: '2026-12-10T12:00:00.000Z', error: null } }));
    await make().checkAll();
    const drops = await store.getDrops();
    expect(drops.map((d) => d.albumId)).toEqual(['300', '250', '200', '120']);
    expect(drops.every((d) => d.seenAt)).toBe(true);
    expect((await store.getSeller('id-nordlicht')).watch.baselineAt).toBe('2026-12-10T12:00:00.000Z');
  });

  it('meldet, wie viele Favoriten geprüft wurden, was neu ist und was nicht erreichbar war', async () => {
    await store.saveSeller(seller('nordlicht'));
    await store.saveSeller(seller('feldweg'));
    const watcher = make();
    await watcher.checkAll();
    albums.feldweg.unshift({ id: 160, title: 'Neu' });
    failFor = 'nordlicht';
    const result = await watcher.checkAll();
    expect(result.checked).toBe(2);
    expect(result.fresh).toBe(1);
    expect(result.errors).toEqual([{ seller: 'nordlicht', error: 'Yupoo blockt gerade kurz. Gleich noch einmal versuchen.' }]);
  });
});
