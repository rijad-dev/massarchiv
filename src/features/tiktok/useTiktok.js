// Daten der TikTok-Seite: Übersicht vom Server, solange etwas im Hintergrund
// läuft (Freistellen, Promi-Suche) alle 1,5 s neu. Die Folien des Entwurfs
// führt der Browser; sie werden nach kurzer Ruhe gespeichert.

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';

export function useTiktok() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const next = await api.get('/api/tiktok');
      setData(next);
      setError(null);
      return next;
    } catch (e) {
      setError(e);
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api.get('/api/tiktok')
      .then((next) => { if (alive) { setData(next); setError(null); } })
      .catch((e) => { if (alive) setError(e); });
    return () => { alive = false; };
  }, []);

  const busy = Boolean(data && (data.draft?.cover?.promi?.state === 'suche' || data.promis.some((p) => p.state === 'freistellen' && !p.removedAt)));
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(load, 1500);
    return () => clearInterval(timer);
  }, [busy, load]);

  return { data, error, load };
}

const SAVE_AFTER_MS = 500;

// Folien eines Entwurfs. Die Komponente, die das nutzt, hängt am Schlüssel des
// Entwurfs; ein neuer Entwurf startet also mit frischem Zustand.
export function useDraftSlides(initial, onError) {
  const [slides, setSlides] = useState(initial);
  const latest = useRef(initial);
  const pending = useRef(false);
  const timer = useRef(null);
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  }, [onError]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    pending.current = false;
    await api.put('/api/tiktok/draft', { slides: latest.current });
  }, []);

  const update = useCallback((fn) => {
    const next = typeof fn === 'function' ? fn(latest.current) : fn;
    latest.current = next;
    setSlides(next);
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save().catch((e) => errorRef.current?.(e)), SAVE_AFTER_MS);
  }, [save]);

  // Beim Verlassen der Seite nichts verlieren.
  useEffect(() => () => {
    if (pending.current) api.put('/api/tiktok/draft', { slides: latest.current }).catch(() => {});
    clearTimeout(timer.current);
  }, []);

  return { slides, update, flush: save };
}
