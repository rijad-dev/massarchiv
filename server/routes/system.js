// System-Routen: Healthcheck, Browser-Erkennung und -Prüfung, externe Links.

import express from 'express';
import { detectBrowsers, validateBrowserPath, openUrl, isSafeExternalUrl } from '../../browser-launcher.js';

export function systemRouter({ store }) {
  const r = express.Router();

  r.get('/health', (req, res) => res.json({ ok: true }));

  // Nur Vorschläge fürs Dropdown, nie ein Fehler.
  r.get('/browsers', (req, res) => {
    try {
      res.json({ browsers: detectBrowsers() });
    } catch {
      res.json({ browsers: [] });
    }
  });

  // Prüft nur, startet nichts.
  r.post('/browser/validate', (req, res) => {
    try {
      res.json(validateBrowserPath(req.body?.path));
    } catch (error) {
      res.json({ ok: false, error: error.message });
    }
  });

  // Aus der Anfrage kommt nur die URL; welches Programm startet, steht in den
  // gespeicherten Einstellungen und muss ein bekannter Browser sein.
  r.post('/open-external', async (req, res) => {
    try {
      const url = req.body?.url;
      if (!isSafeExternalUrl(url)) return res.status(400).json({ error: 'Nur http(s)-Adressen können geöffnet werden.' });
      const settings = await store.getAppSettings();
      const result = openUrl({ url, browser: settings.browser, appWindow: false });
      if (!result.ok) return res.status(500).json({ error: result.error });
      return res.json({ ok: true, usedFallback: result.usedFallback, error: result.error });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  });

  return r;
}
