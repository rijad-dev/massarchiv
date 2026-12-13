// Freistellen auf Knopfdruck (Panel) und nach „Neues Teil“: ein Bild eines
// Teils bekommt den Hintergrund entfernt. Der Freisteller wird Titelbild,
// das Original bleibt in den Bildern. Dazu der Stand der Einrichtung für die
// Einstellungen (GPU, CPU oder nicht eingerichtet).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { isImporting } from '../../shared/wishlist.js';
import { validateGarment, validateHistoryEntry } from '../../shared/schema.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const UPLOAD = /^\/uploads\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const MAX_IMAGES = 40;

const fail = (status, message) => Object.assign(new Error(message), { status });
const owns = (entity, url) => entity.thumbnail === url || (entity.images ?? []).some((i) => i?.url === url);

const send = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) res.status(status).json({ error: error.message });
  }
};

export function cutoutRouter({ store, engine, uploadsDir, now = () => new Date().toISOString() }) {
  const r = express.Router();
  const kinds = {
    wardrobe: { get: (id) => store.getGarment(id), save: (e) => store.saveGarment(e), validate: validateGarment },
    history: { get: (id) => store.getHistoryEntry(id), save: (e) => store.saveHistoryEntry(e), validate: validateHistoryEntry },
  };

  r.get('/cutout/status', (req, res) => res.json(engine.status()));

  r.post('/cutout', send(async (req) => {
    const { kind, id, url } = req.body ?? {};
    const k = kinds[kind];
    if (!k || !ID.test(String(id ?? '')) || !UPLOAD.test(String(url ?? ''))) throw fail(400, 'Ungültige Anfrage.');
    const entity = await k.get(id);
    if (!entity) throw fail(404, 'Dieses Teil gibt es nicht.');
    if (!owns(entity, url)) throw fail(400, 'Das Bild gehört nicht zu diesem Teil.');
    if (kind === 'history' && isImporting(entity)) throw fail(409, 'Das Teil wird gerade ausgelesen. Gleich noch einmal versuchen.');
    const status = engine.status();
    if (!status.available) throw fail(503, status.reason ?? 'Freistellen ist nicht eingerichtet.');

    const name = `${crypto.randomBytes(8).toString('hex')}.webp`;
    const output = path.join(uploadsDir, name);
    const discard = (code, message) => {
      fs.rmSync(output, { force: true });
      return fail(code, message);
    };
    try {
      await engine.run(path.join(uploadsDir, path.basename(url)), output);
    } catch (error) {
      fs.rmSync(output, { force: true });
      throw error;
    }
    // Das Freistellen dauert Sekunden. Was in der Zeit gespeichert wurde,
    // bleibt: frisch lesen und nur den Freisteller dazulegen.
    const fresh = await k.get(id);
    if (!fresh) throw discard(404, 'Dieses Teil gibt es nicht mehr.');
    if (!owns(fresh, url)) throw discard(409, 'Das Bild wurde inzwischen entfernt.');
    if (kind === 'history' && isImporting(fresh)) throw discard(409, 'Das Teil wird gerade ausgelesen. Gleich noch einmal versuchen.');
    const cut = `/uploads/${name}`;
    const images = [{ url: cut, kind: 'freigestellt', group: 'galerie', from: url }, ...(fresh.images ?? [])].slice(0, MAX_IMAGES);
    const next = { ...fresh, images, thumbnail: cut, updatedAt: now() };
    const check = k.validate(next);
    if (!check.ok) throw discard(500, check.errors.join(' '));
    return k.save(next);
  }));

  return r;
}
