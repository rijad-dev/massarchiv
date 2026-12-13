// Adresse und Schlüssel des Leinwand-Servers (eigener Port). Der Schlüssel
// gilt nur, solange der Server läuft; deshalb hält die App beides höchstens
// eine Minute und holt es beim Öffnen der Leinwand frisch.

import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { canvasPath } from '../../shared/yupoo.js';

const KEEP_MS = 60_000;
let cached = null;
let cachedAt = 0;

export function getWebOrigin({ fresh = false } = {}) {
  if (!cached || fresh || Date.now() - cachedAt > KEEP_MS) {
    cachedAt = Date.now();
    cached = api.get('/api/web-origin').then((r) => ({ origin: r.origin, key: r.key })).catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}

export function useWebOrigin({ fresh = false } = {}) {
  const [web, setWeb] = useState({ origin: null, key: null });
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    getWebOrigin({ fresh }).then((w) => { if (alive) setWeb(w); }, (e) => { if (alive) setError(e); });
    return () => { alive = false; };
  }, [fresh]);
  return { ...web, error };
}

const withKey = (path, key) => (key ? `${path}${path.includes('?') ? '&' : '?'}k=${key}` : path);

// Yupoo-Adresse → Adresse in der Leinwand (oder null, wenn kein Yupoo-Seller).
export function canvasUrl(origin, yupooUrl, key) {
  const path = canvasPath(yupooUrl);
  return origin && path ? `${origin}${withKey(path, key)}` : null;
}

// Foto über den lokalen Server (Yupoo liefert Fotos nur mit eigenem Referer).
export function photoUrl(origin, yupooPhoto, key) {
  return origin && yupooPhoto ? `${origin}${withKey(`/img?u=${encodeURIComponent(yupooPhoto)}`, key)}` : null;
}

// Seite vorab in den Server-Speicher holen, damit die Leinwand sofort steht.
// Die Antwort bleibt undurchsichtig (no-cors), es geht nur ums Aufwärmen.
// Dieselbe Adresse höchstens einmal pro Minute (so lange hält der Server sie)
// und nie mehr als ein Abruf gleichzeitig: Der Server holt Seiten nur zu
// zweit, ein Stau aus Vorab-Abrufen würde den echten Klick ausbremsen.
const warmed = new Map();
let warming = false;
export function prefetchCanvas(origin, yupooUrl, key) {
  const url = canvasUrl(origin, yupooUrl, key);
  if (!url || warming) return;
  const now = Date.now();
  if (now - (warmed.get(url) ?? 0) < 60_000) return;
  warmed.set(url, now);
  if (warmed.size > 200) warmed.delete(warmed.keys().next().value);
  warming = true;
  fetch(url, { mode: 'no-cors', credentials: 'omit', cache: 'no-store' })
    .catch(() => {})
    .finally(() => { warming = false; });
}

// Ruht der Zeiger kurz auf einem Seller oder Album, wird vorab geladen.
// Ein kurzes Drüberwischen löst nichts aus.
export function usePrefetchOnHover(yupooUrl, delay = 150) {
  const { origin, key } = useWebOrigin();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!yupooUrl) return {};
  return {
    onPointerEnter: (e) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => prefetchCanvas(origin, yupooUrl, key), delay);
    },
    onPointerLeave: () => clearTimeout(timer.current),
  };
}
