// Neue Drops der Favoriten (höchstens sechs). Geprüft wird Yupoos Galerie-Seite
// eines Sellers (neueste Alben zuerst). Beim ersten Prüfen entsteht eine
// Grundlinie (höchste Album-Nummer); damit der Ordner nicht leer bleibt,
// kommen die vier neuesten Alben als „gesehen“ hinein. Dasselbe gilt für einen
// älteren Favoriten, dessen Ordner leer ist. Neu ist danach jedes Album mit
// einer höheren Nummer; alte Alben, die nur nach vorn rutschen, zählen nicht.
// Die Prüfungen laufen nacheinander mit Pause zwischen den Sellern und melden
// zurück, was geprüft wurde, was neu ist und was nicht erreichbar war.

import { parseAlbumList } from '../yupoo/parse.js';

const SEED = 4;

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
      const at = iso();
      const toDrop = (a, seenAt = null) => ({
        id: `${seller.id}:${a.albumId}`, sellerId: seller.id, albumId: a.albumId, title: a.title, price: a.price, cover: a.cover, url: a.url, firstSeenAt: at, seenAt,
      });
      const fresh = known === null ? [] : list.filter((a) => Number(a.albumId) > known);
      const empty = !(await store.getDrops()).some((d) => d.sellerId === seller.id);
      if (fresh.length) await store.saveDrops(fresh.map((a) => toDrop(a)));
      if (empty) {
        const freshIds = new Set(fresh.map((a) => a.albumId));
        const seed = list.filter((a) => !freshIds.has(a.albumId)).sort((a, b) => Number(b.albumId) - Number(a.albumId)).slice(0, SEED);
        if (seed.length) await store.saveDrops(seed.map((a) => toDrop(a, at)));
      }
      const top = Math.max(known ?? 0, ...list.map((a) => Number(a.albumId)).filter(Number.isFinite));
      await setWatch(seller.id, { maxAlbumId: top > 0 ? String(top) : null, checkedAt: at, baselineAt: seller.watch?.baselineAt ?? at, error: null });
      return { fresh: fresh.length, error: null };
    } catch (error) {
      const message = String(error?.message ?? error).slice(0, 200);
      await setWatch(seller.id, { ...(seller.watch ?? {}), checkedAt: iso(), error: message });
      return { fresh: 0, error: message };
    }
  }

  async function run(filter) {
    const sellers = (await store.getSellers()).filter((s) => s.favorite && s.kind === 'yupoo').filter(filter);
    const result = { checked: 0, fresh: 0, errors: [] };
    for (let i = 0; i < sellers.length; i++) {
      if (i) await sleep(pauseMs);
      const one = await checkOne(sellers[i]);
      result.checked += 1;
      result.fresh += one.fresh;
      if (one.error) result.errors.push({ seller: sellers[i].name, error: one.error });
    }
    return result;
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
