// Express-App zusammensetzen. Ohne Seiteneffekte beim Import, damit Tests
// eine App gegen eine temporäre Datenbank starten können.

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { hostGuard } from './security.js';
import { createUploads } from './uploads.js';
import { createBackups } from './backup.js';
import { dataRouter } from './routes/data.js';
import { systemRouter } from './routes/system.js';

export function createApp({ config, store, getPort = () => config.port, extraRouters = [] }) {
  const app = express();
  app.disable('x-powered-by');

  const uploads = createUploads({ uploadsDir: config.uploadsDir, trashDir: config.uploadsTrashDir, store });
  const { backup } = createBackups({ store, dir: config.backupsDir });
  app.locals.uploads = uploads;
  app.locals.backup = backup;

  app.use(hostGuard({ getPort }));
  app.use(express.json({ limit: '25mb' }));
  app.use('/uploads', express.static(config.uploadsDir, { dotfiles: 'deny', fallthrough: false }));

  app.post('/api/images', uploads.handleUpload);
  app.use('/api', dataRouter({ store, backup }));
  app.use('/api', systemRouter({ store }));
  extraRouters.forEach((router) => app.use('/api', router));
  app.use('/api', (req, res) => res.status(404).json({ error: `Unbekannte API-Route: ${req.method} ${req.originalUrl}` }));

  // Kaputtes oder zu großes JSON ist ein Fehler des Clients, kein 500.
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Ungültiges JSON.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Anfrage zu groß.' });
    return next(err);
  });

  const distIndex = path.join(config.distDir, 'index.html');
  app.use(express.static(config.distDir));
  app.get('*', (req, res) => {
    if (!fs.existsSync(distIndex)) {
      return res.status(503).send('<h1>Maßarchiv</h1><p>Frontend-Build fehlt. Bitte einmal <code>npm run build</code> ausführen.</p>');
    }
    return res.sendFile(distIndex);
  });
  return app;
}
