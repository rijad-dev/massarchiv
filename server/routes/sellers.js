// Seller-Routen: Liste, einzeln speichern (höchstens sechs Favoriten), viele
// Links auf einmal einfügen, löschen. onFavorite meldet neue Favoriten an den
// Drop-Wächter, damit er eine Grundlinie setzt.

import express from 'express';
import { validateSeller } from '../../shared/schema.js';
import { parseSellerLinks, mergeSellers, MAX_FAVORITES } from '../../shared/sellers.js';

const MAX_BULK_TEXT = 200_000;
const MAX_BULK_ADD = 500;

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((error) => {
  console.error(error);
  res.status(500).json({ error: error.message });
});

export function sellersRouter({ store, onFavorite } = {}) {
  const r = express.Router();

  r.get('/sellers', wrap(async (req, res) => res.json(await store.getSellers())));

  r.post('/sellers', wrap(async (req, res) => {
    const seller = req.body;
    const check = validateSeller(seller);
    if (!check.ok) return res.status(400).json({ error: 'Ungültiger Seller.', errors: check.errors });
    const all = await store.getSellers();
    const before = all.find((s) => s.id === seller.id);
    const others = all.filter((s) => s.favorite && s.id !== seller.id).length;
    if (seller.favorite && !before?.favorite && others >= MAX_FAVORITES) {
      return res.status(409).json({ error: `Höchstens ${MAX_FAVORITES} Favoriten. Nimm erst einen raus.` });
    }
    const now = new Date().toISOString();
    // Den Prüfstand der Drops führt nur der Server (watch), nie die Oberfläche.
    const saved = await store.saveSeller({ ...seller, watch: before?.watch ?? null, createdAt: seller.createdAt ?? now, updatedAt: now });
    if (onFavorite && saved.favorite !== Boolean(before?.favorite)) {
      Promise.resolve(onFavorite(saved)).catch((error) => console.error('Drop-Grundlinie fehlgeschlagen:', error.message));
    }
    return res.json(saved);
  }));

  r.post('/sellers/bulk', wrap(async (req, res) => {
    const text = req.body?.text;
    if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'Bitte Links einfügen.' });
    if (text.length > MAX_BULK_TEXT) return res.status(413).json({ error: 'Zu viel Text auf einmal.' });
    const parsed = parseSellerLinks(text);
    const { added, skipped } = mergeSellers(await store.getSellers(), parsed);
    if (added.length > MAX_BULK_ADD) return res.status(400).json({ error: `Höchstens ${MAX_BULK_ADD} neue Seller auf einmal.` });
    if (added.length) await store.saveSellers(added);
    return res.json({ added, skipped, invalid: parsed.invalid.slice(0, 50) });
  }));

  r.delete('/sellers/:id', wrap(async (req, res) => {
    await store.deleteDropsOf(req.params.id);
    return res.json(await store.deleteSeller(req.params.id));
  }));

  return r;
}
