// Verlauf des Rechners, gemeinsam für die Rechner-Seite und das schwebende
// Fenster: einmal vom Server geladen, Änderungen sofort sichtbar und im
// Hintergrund gespeichert. Wie der Server: Favoriten bleiben, sonst die
// neuesten 200. Löschen und Leeren lassen sich rückgängig machen.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { api } from '../../lib/api.js';
import { uid } from '../../lib/format.js';
import { useToast } from '../../app/toast.jsx';

export const LIMIT = 200;
const newest = (a, b) => String(b.at).localeCompare(String(a.at));

export function prune(list) {
  let rest = 0;
  return [...list].sort(newest).filter((e) => e.favorite || (rest += 1) <= LIMIT);
}

let state = { entries: [], status: 'idle' };
const listeners = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

let loading = null;
function load() {
  if (loading) return loading;
  set({ status: 'loading' });
  loading = api.get('/api/calc')
    .then((list) => set({ entries: prune(Array.isArray(list) ? list : []), status: 'ready' }))
    .catch(() => {
      loading = null;
      set({ status: 'error' });
    });
  return loading;
}

const persist = (entry) => api.post('/api/calc', entry);

function restore(list) {
  set({ entries: prune([...list, ...state.entries.filter((e) => !list.some((x) => x.id === e.id))]) });
  return Promise.all(list.map(persist));
}

export function useCalcHistory() {
  const snap = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (state.status === 'idle' || state.status === 'error') load();
  }, []);
  return snap;
}

// Aktionen mit Meldungen; für Seite und Fenster gleich.
export function useCalcActions() {
  const toast = useToast();
  const failed = useCallback((e) => toast.show(`Verlauf nicht gespeichert: ${e.message}`, { tone: 'error', key: 'calc' }), [toast]);

  const add = useCallback((partial) => {
    const entry = { id: `c${Date.now().toString(36)}${uid()}`, at: new Date().toISOString(), favorite: false, ...partial };
    set({ entries: prune([entry, ...state.entries]) });
    persist(entry).catch(failed);
  }, [failed]);

  const toggleFavorite = useCallback((entry) => {
    const next = { ...entry, favorite: !entry.favorite };
    set({ entries: state.entries.map((e) => (e.id === entry.id ? next : e)) });
    persist(next).catch(failed);
  }, [failed]);

  const remove = useCallback((entry) => {
    set({ entries: state.entries.filter((e) => e.id !== entry.id) });
    api.del(`/api/calc/${encodeURIComponent(entry.id)}`).catch(() => {});
    toast.show('Aus dem Verlauf gelöscht', { key: 'calc-del', action: { label: 'Rückgängig', onClick: () => restore([entry]).catch(failed) } });
  }, [toast, failed]);

  const clear = useCallback(() => {
    const removed = state.entries.filter((e) => !e.favorite);
    if (!removed.length) return;
    set({ entries: state.entries.filter((e) => e.favorite) });
    api.del('/api/calc').catch(() => {});
    toast.show(`${removed.length} ${removed.length === 1 ? 'Eintrag' : 'Einträge'} gelöscht, Favoriten bleiben`, { key: 'calc-clear', action: { label: 'Rückgängig', onClick: () => restore(removed).catch(failed) } });
  }, [toast, failed]);

  return useMemo(() => ({ add, toggleFavorite, remove, clear }), [add, toggleFavorite, remove, clear]);
}
