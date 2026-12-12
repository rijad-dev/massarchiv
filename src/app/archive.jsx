// Datenzentrale: lädt alles vom lokalen Server und bietet Aktionen mit
// sofortiger Anzeige (optimistisch) und Rücknahme bei Fehlern. Kein stiller
// Browser-Speicher mehr: Ohne Server gibt es eine klare Fehlerseite.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useToast } from './toast.jsx';

const ArchiveContext = createContext(null);

const EMPTY = { wardrobe: [], history: [], trash: [], profile: {}, settings: {} };

// Einmalig: alte KI-Einstellungen aus dem Browser-Speicher auf den Server.
async function importLegacySettings() {
  try {
    const raw = window.localStorage.getItem('settings');
    if (!raw) return;
    await api.post('/api/llm/import-local', JSON.parse(raw));
    window.localStorage.removeItem('settings');
  } catch {
    /* bleibt liegen und wird beim nächsten Start erneut versucht */
  }
}

export function ArchiveProvider({ children }) {
  const toast = useToast();
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [data, setData] = useState(EMPTY);
  const [focusId, setFocusId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const highlightTimer = useRef(null);

  // Neues Teil kurz blau hervorheben und auswählen (wie im NoviQ-Video).
  const highlight = useCallback((id) => {
    setHighlightId(id);
    setFocusId(id);
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightId(null), 4000);
  }, []);

  const fetchAll = useCallback(async () => {
    await importLegacySettings();
    const [wardrobe, history, trash, profile, settings] = await Promise.all([
      api.get('/api/wardrobe'), api.get('/api/history'), api.get('/api/trash'), api.get('/api/profile'), api.get('/api/app-settings'),
    ]);
    return { wardrobe, history, trash, profile: profile ?? {}, settings: settings ?? {} };
  }, []);

  const apply = useCallback((promise) => promise.then(
    (next) => { setData(next); setStatus('ready'); },
    (e) => { setError(e); setStatus('error'); },
  ), []);

  // Erstes Laden: Zustand ändert sich erst nach der Antwort.
  useEffect(() => { apply(fetchAll()); }, [apply, fetchAll]);

  const load = useCallback(() => {
    setStatus('loading');
    return apply(fetchAll());
  }, [apply, fetchAll]);

  const patch = (key, fn) => setData((d) => ({ ...d, [key]: fn(d[key]) }));
  const upsert = (list, item) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list]);

  const fail = useCallback((e) => toast.show(e.message, { tone: 'error' }), [toast]);

  // Speichern ohne Meldung; Grundlage für „Rückgängig“.
  const persistGarment = useCallback(async (garment) => {
    let before = null;
    setData((d) => {
      before = d.wardrobe;
      return { ...d, wardrobe: upsert(d.wardrobe, garment) };
    });
    try {
      const saved = await api.post('/api/wardrobe', garment);
      patch('wardrobe', (list) => upsert(list, saved));
      return saved;
    } catch (e) {
      if (before) setData((d) => ({ ...d, wardrobe: before }));
      fail(e);
      throw e;
    }
  }, [fail]);

  const saveGarment = useCallback(async (garment, { quiet = false, undoFrom } = {}) => {
    const saved = await persistGarment(garment);
    if (!quiet) {
      const action = undoFrom ? { label: 'Rückgängig', onClick: () => persistGarment(undoFrom).catch(() => {}) } : undefined;
      toast.show('Gespeichert', { key: `save:${garment.id}`, action });
    }
    return saved;
  }, [toast, persistGarment]);

  const restoreTrash = useCallback(async (id) => {
    try {
      const garment = await api.post(`/api/trash/${id}/restore`);
      patch('trash', (list) => list.filter((x) => x.id !== id));
      patch('wardrobe', (list) => upsert(list, garment));
      toast.show('Wiederhergestellt');
    } catch (e) {
      fail(e);
    }
  }, [toast, fail]);

  const trashGarment = useCallback(async (garment) => {
    patch('wardrobe', (list) => list.filter((x) => x.id !== garment.id));
    try {
      const entry = await api.post(`/api/wardrobe/${garment.id}/trash`);
      patch('trash', (list) => [entry, ...list]);
      toast.show('In den Papierkorb gelegt', { action: { label: 'Rückgängig', onClick: () => restoreTrash(garment.id) } });
    } catch (e) {
      patch('wardrobe', (list) => upsert(list, garment));
      fail(e);
    }
  }, [toast, fail, restoreTrash]);

  const deleteTrash = useCallback(async (id) => {
    try {
      await api.del(id ? `/api/trash/${id}` : '/api/trash');
      patch('trash', (list) => (id ? list.filter((x) => x.id !== id) : []));
      toast.show(id ? 'Endgültig gelöscht' : 'Papierkorb geleert');
    } catch (e) {
      fail(e);
    }
  }, [toast, fail]);

  const saveHistory = useCallback(async (entry, { quiet = false } = {}) => {
    try {
      const saved = await api.post('/api/history', entry);
      patch('history', (list) => upsert(list, saved));
      if (!quiet) toast.show('Im Verlauf gemerkt');
      return saved;
    } catch (e) {
      fail(e);
      throw e;
    }
  }, [toast, fail]);

  const deleteHistory = useCallback(async (id) => {
    try {
      await api.del(`/api/history/${id}`);
      patch('history', (list) => list.filter((x) => x.id !== id));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  const saveProfile = useCallback(async (profile) => {
    try {
      const saved = await api.post('/api/profile', profile);
      patch('profile', () => saved);
      return saved;
    } catch (e) {
      fail(e);
      throw e;
    }
  }, [fail]);

  const saveSettings = useCallback(async (settingsPatch) => {
    const saved = await api.post('/api/app-settings', settingsPatch);
    patch('settings', () => saved);
    return saved;
  }, []);

  const value = useMemo(() => ({
    status, error, ...data, reload: load, focusId, setFocusId, highlightId, highlight,
    saveGarment, trashGarment, restoreTrash, deleteTrash, saveHistory, deleteHistory, saveProfile, saveSettings,
  }), [status, error, data, load, focusId, highlightId, highlight, saveGarment, trashGarment, restoreTrash, deleteTrash, saveHistory, deleteHistory, saveProfile, saveSettings]);

  return <ArchiveContext.Provider value={value}>{children}</ArchiveContext.Provider>;
}

export function useArchive() {
  return useContext(ArchiveContext);
}
