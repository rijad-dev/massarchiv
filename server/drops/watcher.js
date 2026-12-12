// Neue Drops der Favoriten (höchstens fünf). Geprüft wird Yupoos Galerie-Seite
// eines Sellers (neueste Alben zuerst). Beim ersten Prüfen entsteht nur eine
// Grundlinie (höchste Album-Nummer). Neu ist danach jedes Album mit einer
// höheren Nummer; alte Alben, die nur nach vorn rutschen, zählen nicht.
// Die Prüfungen laufen nacheinander mit Pause zwischen den Sellern.

import { parseAlbumList } from '../yupoo/parse.js';

export function createDropWatcher({ store, yupoo, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pauseMs = 2000, staleMs = 5 * 60_000 }) {
  let chain = Promise.resolve();
  const iso = () => new Date(now()).toISOString();
  const galleryUrl = (seller) => `https://${seller.host.split('.')[0]}.x.yupoo.com/albums?tab=gallery`;

  // Nur watch ändern, den Rest des Sellers frisch lesen (Namen, Notizen).
  async function setWatch(id, watch) {
    const current = await store.getSeller(id);
    if (current) await store.saveSeller({ ...current, watch });
  }

  async function checkOne(seller) {
    try {
      const page = await yupoo.getPage(galleryUrl(seller));
      const list = parseAlbumList(page.html, page.url);
      const known = seller.watch?.maxAlbumId ? Number(seller.watch.maxAlbumId) : null;
      if (known !== null) {
        const fresh = list.filter((a) => Number(a.albumId) > known);
        if (fresh.length) {
          await store.saveDrops(fresh.map((a) => ({
            id: `${seller.id}:${a.albumId}`, sellerId: seller.id, albumId: a.albumId, title: a.title, price: a.price, cover: a.cover, url: a.url, firstSeenAt: iso(),
          })));
        }
      }
      const top = Math.max(known ?? 0, ...list.map((a) => Number(a.albumId)).filter(Number.isFinite));
      await setWatch(seller.id, { maxAlbumId: top > 0 ? String(top) : null, checkedAt: iso(), baselineAt: seller.watch?.baselineAt ?? iso(), error: null });
    } catch (error) {
      await setWatch(seller.id, { ...(seller.watch ?? {}), checkedAt: iso(), error: String(error?.message ?? error).slice(0, 200) });
    }
  }

  async function run(filter) {
    const sellers = (await store.getSellers()).filter((s) => s.favorite && s.kind === 'yupoo').filter(filter);
    for (let i = 0; i < sellers.length; i++) {
      if (i) await sleep(pauseMs);
      await checkOne(sellers[i]);
    }
  }

  // Prüfungen nie gleichzeitig: jede wartet auf die vorige.
  const queued = (fn) => {
    chain = chain.then(fn, fn);
    return chain;
  };

  const stale = (s) => !s.watch?.checkedAt || now() - Date.parse(s.watch.checkedAt) >= staleMs;

  return {
    checkAll: () => queued(() => run(() => true)),
    checkStale: () => queued(() => run(stale)),
    async onFavorite(seller) {
      if (seller.favorite) return queued(() => run((s) => s.id === seller.id));
      await store.deleteDropsOf(seller.id);
      return setWatch(seller.id, null);
    },
    start(intervalMs = 20 * 60_000) {
      const timer = setInterval(() => { queued(() => run(() => true)).catch(() => {}); }, intervalMs);
      timer.unref?.();
      return () => clearInterval(timer);
    },
  };
}
