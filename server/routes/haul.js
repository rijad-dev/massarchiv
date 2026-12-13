// Haul-Routen: den Preis eines Teils bei Weidian holen (auch über einen
// Agenten-Link, der einen Weidian-Link enthält) und den Wechselkurs liefern.
// Taobao, Tmall und 1688 blocken automatische Abrufe; dafür gibt es eine
// klare Meldung statt eines Versuchs.

import express from 'express';
import { bestShopLink } from '../../shared/shops.js';
import { isImporting } from '../../shared/wishlist.js';
import { validateHistoryEntry } from '../../shared/schema.js';
import { fetchWeidianPrice } from '../prices/weidian.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const SHOP_NAMES = { taobao: 'Taobao', tmall: 'Tmall', 1688: '1688' };

const fail = (status, message) => Object.assign(new Error(message), { status });

const send = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) res.status(status).json({ error: error.message });
  }
};

export function haulRouter({ store, fx, fetchPrice = fetchWeidianPrice, now = () => new Date().toISOString() }) {
  const r = express.Router();

  r.post('/haul/:id/price', send(async (req) => {
    if (!ID.test(req.params.id)) throw fail(400, 'Ungültige id.');
    const entry = await store.getHistoryEntry(req.params.id);
    if (!entry) throw fail(404, 'Diesen Eintrag gibt es nicht.');
    if (isImporting(entry)) throw fail(409, 'Das Teil wird gerade ausgelesen. Gleich noch einmal versuchen.');
    const link = bestShopLink(entry.links);
    if (!link) throw fail(422, 'Bei diesem Teil steht kein Shop-Link. Trag den Preis von Hand ein.');
    if (link.shop !== 'weidian') throw fail(422, `${SHOP_NAMES[link.shop] ?? 'Dieser Shop'} lässt den Preis nicht automatisch lesen. Trag ihn von Hand ein.`);
    const asked = typeof req.body?.size === 'string' ? req.body.size.trim().slice(0, 40) : '';
    const size = asked || entry.haul?.size || undefined;
    const got = await fetchPrice(link.id, { size });
    const at = now();
    const next = { ...entry, price: { cny: got.cny, source: 'weidian', at, ...(got.sku ? { sku: got.sku } : {}) }, updatedAt: at };
    const check = validateHistoryEntry(next);
    if (!check.ok) throw fail(502, `Preis nicht übernommen: ${check.errors.join(' ')}`);
    return store.saveHistoryEntry(next);
  }));

  // Wirksamer Kurs: von Hand gesetzt vor EZB vor dem zuletzt gemerkten.
  r.get('/fx', send(async () => {
    const [ezb, settings] = await Promise.all([fx.get(), store.getAppSettings()]);
    const stored = settings.haul?.rate ?? null;
    if (stored?.source === 'hand') return { rate: stored, ezb };
    if (ezb && !ezb.stale) {
      const rate = { cnyPerEur: ezb.cnyPerEur, date: ezb.date, source: 'ezb' };
      if (stored?.cnyPerEur !== rate.cnyPerEur || stored?.date !== rate.date) await store.saveAppSettings({ haul: { ...settings.haul, rate } });
      return { rate, ezb };
    }
    if (stored) return { rate: { ...stored, stale: true }, ezb };
    if (ezb) return { rate: { cnyPerEur: ezb.cnyPerEur, date: ezb.date, source: 'ezb', stale: true }, ezb };
    throw fail(503, 'Kein Wechselkurs verfügbar. Die EZB ist gerade nicht erreichbar.');
  }));

  return r;
}
