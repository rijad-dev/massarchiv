// Adresse des Leinwand-Servers (eigener Port). Wird einmal geholt und
// zwischengespeichert; schlägt es fehl, versucht der nächste Aufruf es neu.

import { useEffect, useState } from 'react';
import { api } from './api.js';
import { canvasPath } from '../../shared/yupoo.js';

let cached = null;

export function getWebOrigin() {
  if (!cached) {
    cached = api.get('/api/web-origin').then((r) => r.origin).catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}

export function useWebOrigin() {
  const [origin, setOrigin] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    getWebOrigin().then((o) => { if (alive) setOrigin(o); }, (e) => { if (alive) setError(e); });
    return () => { alive = false; };
  }, []);
  return { origin, error };
}

// Yupoo-Adresse → Adresse in der Leinwand (oder null, wenn kein Yupoo-Seller).
export function canvasUrl(origin, yupooUrl) {
  const path = canvasPath(yupooUrl);
  return origin && path ? `${origin}${path}` : null;
}

// Foto über den lokalen Server (Yupoo liefert Fotos nur mit eigenem Referer).
export function photoUrl(origin, yupooPhoto) {
  return origin && yupooPhoto ? `${origin}/img?u=${encodeURIComponent(yupooPhoto)}` : null;
}
