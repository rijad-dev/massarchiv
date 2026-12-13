// Stern-Routen: ein Yupoo-Album oder einen eingefügten Link auf die
// Wunschliste legen (das Auslesen läuft danach auf dem Server),
// fehlgeschlagene Schritte wiederholen und ein bestimmtes Foto als
// Größentabelle lesen lassen.

import express from 'express';

const ID = /^[A-Za-z0-9_-]{1,64}$/;

const send = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) res.status(status).json({ error: error.message, ...(error.details ?? {}) });
  }
};

const bad = (message) => Object.assign(new Error(message), { status: 400 });

export function wishlistRouter({ importer }) {
  const r = express.Router();

  r.post('/wishlist/from-album', send(async (req) => {
    const url = req.body?.url;
    if (typeof url !== 'string' || !url || url.length > 2000) throw bad('Bitte eine Album-Adresse mitschicken.');
    return importer.startFromAlbum(url);
  }));

  // Eingefügter Text mit Link (Yupoo, Weidian, Taobao & Co., Agenten).
  r.post('/wishlist/from-link', send(async (req) => {
    const text = req.body?.url;
    if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw bad('Bitte einen Link einfügen.');
    return importer.startFromLink(text);
  }));

  r.post('/wishlist/:id/retry', send(async (req) => {
    if (!ID.test(req.params.id)) throw bad('Ungültige id.');
    return importer.retry(req.params.id);
  }));

  r.post('/wishlist/:id/read-chart', send(async (req) => {
    const index = req.body?.index;
    if (!ID.test(req.params.id) || !Number.isInteger(index) || index < 0 || index > 79) throw bad('Ungültiges Foto.');
    return importer.readChart(req.params.id, index);
  }));

  return r;
}
