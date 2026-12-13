// Abhängigkeiten in den Einstellungen: Stand abfragen, die fehlenden Teile
// eines oder beider Pakete installieren und den Fortschritt verfolgen.

import express from 'express';
import { PACKAGE_IDS } from '../setup/checks.js';

export function setupRouter({ checks, installer }) {
  const r = express.Router();

  r.get('/setup/status', async (req, res) => {
    try {
      res.json({ ...(await checks.status()), job: installer.job() });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  r.post('/setup/install', async (req, res) => {
    const packages = req.body?.packages;
    const ok = Array.isArray(packages) && packages.length > 0 && packages.length <= PACKAGE_IDS.length
      && packages.every((p) => PACKAGE_IDS.includes(p)) && new Set(packages).size === packages.length;
    if (!ok) return res.status(400).json({ error: 'Bitte Freistellen und/oder lokale KI wählen.' });
    try {
      return res.status(202).json(await installer.install(packages));
    } catch (error) {
      return res.status(error.status ?? 500).json({ error: error.message });
    }
  });

  r.get('/setup/job', (req, res) => res.json(installer.job()));

  return r;
}
