// Aktualisierung in den Einstellungen: Stand, Prüfen, Einspielen, Fortschritt.
// Aus der Anfrage kommt nichts; Quelle und Zweig stehen fest im Code.

import express from 'express';

export function updateRouter({ updater }) {
  const r = express.Router();

  r.get('/update/status', async (req, res) => {
    try {
      res.json(await updater.status());
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  r.post('/update/check', async (req, res) => {
    try {
      res.json(await updater.check());
    } catch (error) {
      res.status(502).json({ error: error.message });
    }
  });

  r.post('/update/start', (req, res) => {
    try {
      res.status(202).json(updater.start());
    } catch (error) {
      res.status(error.status ?? 500).json({ error: error.message });
    }
  });

  r.get('/update/job', (req, res) => res.set('Cache-Control', 'no-store').json(updater.job()));

  return r;
}
