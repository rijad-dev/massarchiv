// Externe Links über den in den Einstellungen gewählten Browser öffnen.
// Im Server-Modus startet der Server den Browser (er kennt die Einstellung und
// darf Programme starten); ohne Server — und bei jedem Fehler — bleibt es beim
// normalen window.open, damit ein Klick nie ins Leere läuft.

import { api } from './api';
import { normalizeUrl } from './helpers';

// → { ok, usedFallback, error }
//   usedFallback = true  → Link wurde geöffnet, aber nicht im gewählten Browser
export async function openExternalUrl(rawUrl, storageMode) {
  const url = normalizeUrl(rawUrl);
  if (!url) return { ok: false, usedFallback: false, error: 'Kein gültiger Link.' };

  if (storageMode === 'sqlite') {
    try {
      const result = await api.post('/api/open-external', { url });
      return { ok: true, usedFallback: !!result.usedFallback, error: result.error || null };
    } catch (e) {
      openInBrowserTab(url);
      return { ok: true, usedFallback: true, error: e.message || 'Browser konnte nicht gestartet werden' };
    }
  }

  openInBrowserTab(url);
  return { ok: true, usedFallback: false, error: null };
}

function openInBrowserTab(url) {
  window.open(url, '_blank', 'noopener,noreferrer');
}
