// Verlauf des Rechners: Rechnungen und Umrechnungen, mit Stern als Favorit.
// Ohne Stern bleiben die neuesten 200 Einträge; Favoriten bleiben immer,
// auch beim Leeren.

import express from 'express';
import { validateCalcEntry } from '../../shared/schema.js';
import { wrap } from './respond.js';

export const CALC_LIMIT = 200;

export function calcRouter({ store }) {
  const r = express.Router();

  r.get('/calc', wrap(async (req, res) => res.json(await store.getCalc())));

  r.post('/calc', wrap(async (req, res) => {
    const check = validateCalcEntry(req.body);
    if (!check.ok) return res.status(400).json({ error: 'Ungültiger Eintrag im Verlauf.', errors: check.errors });
    const { id, kind, expr, result, value, rate, at, favorite } = req.body;
    const saved = await store.saveCalc({ id, kind, expr, result, value, ...(rate != null ? { rate } : {}), at, favorite: Boolean(favorite) });
    await store.pruneCalc(CALC_LIMIT);
    return res.json(saved);
  }));

  r.delete('/calc/:id', wrap(async (req, res) => res.json(await store.deleteCalc(req.params.id))));
  r.delete('/calc', wrap(async (req, res) => res.json(await store.clearCalc())));

  return r;
}
