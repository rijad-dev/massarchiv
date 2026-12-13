// Drop-Routen: neue Alben der Favoriten lesen, als gesehen markieren und
// prüfen. Beim Öffnen des Seller-Tabs läuft die Prüfung im Hintergrund; auf
// Knopfdruck (force) prüft sie alle Favoriten und wartet auf das Ergebnis.

import express from 'express';

const ID = /^[A-Za-z0-9_:-]{1,140}$/;

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((error) => {
  console.error(error);
  res.status(500).json({ error: error.message });
});

export function dropsRouter({ store, watcher, waitMs = 60_000 }) {
  const r = express.Router();

  r.get('/drops', wrap(async (req, res) => res.json(await store.getDrops())));

  r.post('/drops/seen', wrap(async (req, res) => {
    const { ids, sellerId } = req.body ?? {};
    const okIds = Array.isArray(ids) && ids.length <= 500 && ids.every((id) => typeof id === 'string' && ID.test(id));
    const okSeller = typeof sellerId === 'string' && ID.test(sellerId);
    if (!okIds && !okSeller) return res.status(400).json({ error: 'Bitte Drops oder einen Seller angeben.' });
    await store.markDropsSeen({ ids: okIds ? ids : null, sellerId: okSeller ? sellerId : null, at: new Date().toISOString() });
    return res.json({ ok: true });
  }));

  r.post('/drops/check', wrap(async (req, res) => {
    if (req.body?.force !== true) {
      watcher.checkStale().catch((error) => console.error('Drop-Prüfung fehlgeschlagen:', error.message));
      return res.status(202).json({ started: true });
    }
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
    const result = await Promise.race([watcher.checkAll(), late]).finally(() => clearTimeout(timer));
    return result ? res.json(result) : res.status(202).json({ pending: true });
  }));

  return r;
}
