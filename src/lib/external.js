// Externe Seiten öffnet der Server im eingestellten Browser, mit dessen Profil
// (Einstellungen → Browser), nicht das App-Fenster selbst. So landen Shops,
// Seller und doppel.fit dort, wo die Anmeldungen und die Erweiterung sind.
// Ist der Server nicht erreichbar, öffnet das App-Fenster die Seite selbst.

import { api } from './api.js';

export function openExternal(url) {
  if (!url) return Promise.resolve();
  return api.post('/api/open-external', { url }).catch(() => {
    window.open(url, '_blank', 'noopener,noreferrer');
  });
}

// Kurzer Name des eingestellten Browsers für Knöpfe („In Chrome öffnen“),
// sonst null. Maßgeblich ist das Programm; der gespeicherte Name nur, wenn
// das Programm unbekannt ist („Google Chrome“ → „Chrome“).
const KNOWN = { chrome: 'Chrome', msedge: 'Edge', firefox: 'Firefox', brave: 'Brave', vivaldi: 'Vivaldi', opera: 'Opera' };

export function browserName(settings) {
  const b = settings?.browser;
  if (b?.mode !== 'custom') return null;
  const exe = String(b.path ?? '').split(/[\\/]/).pop().replace(/\.exe$/i, '').trim().toLowerCase();
  if (KNOWN[exe]) return KNOWN[exe];
  const label = String(b.label ?? '').trim().replace(/^(Google|Microsoft|Mozilla)\s+/i, '');
  return label || null;
}

export const openLabel = (settings) => {
  const name = browserName(settings);
  return name ? `In ${name} öffnen` : 'Im Browser öffnen';
};
