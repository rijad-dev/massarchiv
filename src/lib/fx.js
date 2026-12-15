// Wechselkurs ¥ je € für die ganze Oberfläche. Startwert ist der zuletzt
// bekannte Kurs aus den Einstellungen; einmal pro Sitzung kommt der wirksame
// Kurs frisch vom Server (von Hand vor EZB). Nach einer Änderung von Hand
// holt refreshFx() ihn neu, alle Ansichten bekommen ihn gleichzeitig.

import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api.js';
import { useArchive } from '../app/archive.jsx';

let current = null;
let loading = null;
const listeners = new Set();

function publish(next) {
  current = next;
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

const snapshot = () => current;

export function refreshFx() {
  if (!loading) {
    loading = api.get('/api/fx')
      .then((r) => publish({ rate: r?.rate ?? null, error: '' }))
      .catch((e) => publish({ rate: current?.rate ?? null, error: e.message }))
      .finally(() => { loading = null; });
  }
  return loading;
}

export function useFxRate() {
  const { settings } = useArchive();
  const state = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => { if (!current) refreshFx(); }, []);
  return { rate: state?.rate ?? settings?.haul?.rate ?? null, error: state?.error ?? '' };
}
