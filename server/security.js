// Schutz einer reinen Lokal-App vor Zugriffen aus dem Browser fremder Seiten.
//
// Host-Prüfung gegen DNS-Rebinding: Eine fremde Seite kann ihren Domainnamen
// auf 127.0.0.1 umbiegen; ihre Anfragen tragen dann aber ihren eigenen Namen
// im Host-Header. Erlaubt sind nur localhost, 127.0.0.1 und [::1] mit dem
// eigenen Port. Origin-Prüfung gegen CSRF: Schreibende Anfragen aus fremder
// Herkunft werden abgelehnt (der Vite-Dev-Server auf 5173/5174 ist erlaubt).
// Die Maßarchiv-Browser-Erweiterung (feste ID) darf nur auf /api/ext/ schreiben.

import { EXTENSION_ORIGIN } from '../shared/extension.js';

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const DEV_PORTS = [5173, 5174];
const EXT_PATH = /^\/api\/ext\/[a-z-]+(\?|$)/;

export function hostGuard({ getPort }) {
  return (req, res, next) => {
    const port = getPort();
    const allowedHosts = new Set(LOOPBACK.map((h) => `${h}:${port}`));
    const host = String(req.headers.host ?? '').toLowerCase();
    if (!allowedHosts.has(host)) {
      return res.status(403).json({ error: 'Zugriff nur über localhost erlaubt.' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin;
      if (origin !== undefined) {
        const allowedOrigins = new Set([
          ...[...allowedHosts].map((h) => `http://${h}`),
          ...DEV_PORTS.flatMap((p) => LOOPBACK.map((h) => `http://${h}:${p}`)),
        ]);
        const fromExtension = String(origin) === EXTENSION_ORIGIN && EXT_PATH.test(String(req.originalUrl ?? req.url ?? ''));
        if (!fromExtension && !allowedOrigins.has(String(origin).toLowerCase())) {
          return res.status(403).json({ error: 'Anfrage aus fremder Herkunft abgelehnt.' });
        }
      }
    }
    return next();
  };
}
