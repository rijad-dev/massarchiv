// Stand des Freistellens (GPU, CPU oder nicht eingerichtet), einmal pro
// Sitzung geholt; die Einstellungen holen ihn frisch.

import { useEffect, useState } from 'react';
import { api } from './api.js';

let cached = null;

export function getCutoutStatus({ fresh = false } = {}) {
  if (!cached || fresh) {
    cached = api.get('/api/cutout/status').catch(() => {
      cached = null;
      return { available: false, provider: null, reason: 'Stand nicht abrufbar.' };
    });
  }
  return cached;
}

const MAX_IMAGES = 40;

// Ein Freisteller kommt vom Server, während im Panel noch ungespeicherte
// Änderungen warten: ihn in diese Fassung übernehmen, sonst überschreibt das
// Autosave ihn. previous ist der zuletzt bekannte Server-Stand; was dort schon
// war und lokal fehlt, wurde bewusst entfernt und bleibt weg.
export function withCutout(local, external, previous = null) {
  const cut = external?.images?.find((i) => i?.kind === 'freigestellt' && i.url === external.thumbnail);
  if (!cut || previous?.images?.some((i) => i?.url === cut.url)) return null;
  const images = local?.images ?? [];
  if (images.some((i) => i?.url === cut.url)) return null;
  if (cut.from && local?.thumbnail !== cut.from && !images.some((i) => i?.url === cut.from)) return null;
  return { images: [cut, ...images].slice(0, MAX_IMAGES), thumbnail: cut.url };
}

export function useCutoutStatus({ fresh = false } = {}) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let alive = true;
    getCutoutStatus({ fresh }).then((s) => { if (alive) setStatus(s); });
    return () => { alive = false; };
  }, [fresh]);
  return status;
}
