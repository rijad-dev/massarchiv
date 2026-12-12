// Drop-Routen: neue Alben der Favoriten lesen, als gesehen markieren und
// beim Öffnen des Seller-Tabs eine Prüfung anstoßen (läuft im Hintergrund).

import express from 'express';

const ID = /^[A-Za-z0-9_:-]{1,140}$/;

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((error) => {
  console.error(error);
  res.status(500).json({ error: error.message });
});

export function dropsRouter({ store, watcher }) {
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

  r.post('/drops/check', (req, res) => {
    watcher.checkStale().catch((error) => console.error('Drop-Prüfung fehlgeschlagen:', error.message));
    res.status(202).json({ started: true });
  });

  return r;
}
