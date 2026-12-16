// Datenzentrale: lädt alles vom lokalen Server und bietet Aktionen mit
// sofortiger Anzeige (optimistisch) und Rücknahme bei Fehlern. Kein stiller
// Browser-Speicher mehr: Ohne Server gibt es eine klare Fehlerseite.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { dismissEntry, restoreEntry, isImporting } from '../../shared/wishlist.js';
import { bestShopLink } from '../../shared/shops.js';
import { dominantColors } from '../lib/images.js';
import { useToast } from './toast.jsx';
import { mergeDoppelCounts } from './merge.js';

const ArchiveContext = createContext(null);

const EMPTY = { wardrobe: [], history: [], trash: [], sellers: [], drops: [], profile: {}, settings: {} };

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
    const [wardrobe, history, trash, sellers, drops, profile, settings] = await Promise.all([
      api.get('/api/wardrobe'), api.get('/api/history'), api.get('/api/trash'), api.get('/api/sellers'), api.get('/api/drops'), api.get('/api/profile'), api.get('/api/app-settings'),
    ]);
    return { wardrobe, history, trash, sellers, drops, profile: profile ?? {}, settings: settings ?? {} };
  }, []);

  // Bekannte Drops, damit nur wirklich neue einen Hinweis bekommen.
  const knownDrops = useRef(null);
  const apply = useCallback((promise) => promise.then(
    (next) => { knownDrops.current = new Set(next.drops.map((d) => d.id)); setData(next); setStatus('ready'); },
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

  // Wunschliste (Tabelle history). Gleiches Muster wie bei der Garderobe:
  // sofort anzeigen, bei Fehlern zurückrollen.
  const persistHistory = useCallback(async (entry) => {
    let before = null;
    setData((d) => {
      before = d.history;
      return { ...d, history: upsert(d.history, entry) };
    });
    try {
      const saved = await api.post('/api/history', entry);
      patch('history', (list) => upsert(list, saved));
      return saved;
    } catch (e) {
      if (before) setData((d) => ({ ...d, history: before }));
      fail(e);
      throw e;
    }
  }, [fail]);

  const saveHistory = useCallback(async (entry, { quiet = false, undoFrom, message } = {}) => {
    const saved = await persistHistory(entry);
    if (!quiet) {
      const action = undoFrom ? { label: 'Rückgängig', onClick: () => persistHistory(undoFrom).catch(() => {}) } : undefined;
      toast.show(message ?? (undoFrom ? 'Gespeichert' : 'Auf der Wunschliste'), { key: `wish:${entry.id}`, action });
    }
    return saved;
  }, [toast, persistHistory]);

  const dismissWish = useCallback(async (entry, reasons, note) => {
    await persistHistory(dismissEntry(entry, reasons, note));
    toast.show('Aussortiert', { key: `wish:${entry.id}`, action: { label: 'Rückgängig', onClick: () => persistHistory(entry).catch(() => {}) } });
  }, [toast, persistHistory]);

  // Stern in der Leinwand: Eintrag entsteht sofort, das Auslesen läuft auf dem Server.
  const starAlbum = useCallback(async (url) => {
    try {
      const entry = await api.post('/api/wishlist/from-album', { url });
      patch('history', (list) => upsert(list, entry));
      toast.show('Auf der Wunschliste. Maßarchiv liest das Album aus.', { key: `wish:${entry.id}` });
      return entry;
    } catch (e) {
      fail(e);
      throw e;
    }
  }, [toast, fail]);

  // Link einfügen: Yupoo und Weidian liest der Server, Taobao & Co. meldet er
  // als „nur im Browser“ zurück (ApiError mit data.needsBrowser).
  const addFromLink = useCallback(async (text) => {
    const { entry, existing } = await api.post('/api/wishlist/from-link', { url: text }, { timeout: 45_000 });
    patch('history', (list) => upsert(list, entry));
    toast.show(existing ? 'Steht schon auf der Wunschliste' : 'Auf der Wunschliste. Maßarchiv liest den Artikel aus.', { key: `wish:${entry.id}` });
    return { entry, existing };
  }, [toast]);

  const retryImport = useCallback(async (entry) => {
    try {
      await api.post(`/api/wishlist/${entry.id}/retry`);
      // Der Server setzt den Stand gleich selbst; bis dahin sofort „läuft“ zeigen.
      patch('history', (list) => upsert(list, { ...entry, import: { ...entry.import, state: 'laedt', error: null } }));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  const readChart = useCallback(async (entry, index) => {
    toast.show('Liest die Größentabelle…', { key: `wish:${entry.id}` });
    try {
      const saved = await api.post(`/api/wishlist/${entry.id}/read-chart`, { index }, { timeout: 180_000 });
      patch('history', (list) => upsert(list, saved));
      toast.show('Größentabelle übernommen', { key: `wish:${entry.id}` });
      return saved;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [toast, fail]);

  // Stern zurücknehmen. Rückgängig legt den Eintrag wieder an und setzt ein
  // unterbrochenes Auslesen fort.
  const unstarWish = useCallback(async (entry) => {
    patch('history', (list) => list.filter((x) => x.id !== entry.id));
    try {
      await api.del(`/api/history/${entry.id}`);
      toast.show('Von der Wunschliste genommen', {
        key: `wish:${entry.id}`,
        action: {
          label: 'Rückgängig',
          onClick: async () => {
            await persistHistory(entry).catch(() => {});
            if (isImporting(entry)) api.post(`/api/wishlist/${entry.id}/retry`).catch(() => {});
          },
        },
      });
    } catch (e) {
      patch('history', (list) => upsert(list, entry));
      fail(e);
    }
  }, [toast, fail, persistHistory]);

  const restoreWish = useCallback(async (entry) => {
    await persistHistory(restoreEntry(entry));
    toast.show('Zurück auf der Wunschliste', { key: `wish:${entry.id}`, action: { label: 'Rückgängig', onClick: () => persistHistory(entry).catch(() => {}) } });
  }, [toast, persistHistory]);

  // Endgültig löschen mit Rückgängig. Die Fotos bleiben dabei liegen: Das
  // Aufräumen läuft frühestens 30 s nach einer Änderung.
  const deleteWish = useCallback(async (entry) => {
    patch('history', (list) => list.filter((x) => x.id !== entry.id));
    try {
      await api.del(`/api/history/${entry.id}`);
      toast.show('Endgültig gelöscht', { key: `wish:${entry.id}`, action: { label: 'Rückgängig', onClick: () => persistHistory(entry).catch(() => {}) } });
    } catch (e) {
      patch('history', (list) => upsert(list, entry));
      fail(e);
    }
  }, [toast, fail, persistHistory]);

  const deleteHistory = useCallback(async (id) => {
    try {
      await api.del(`/api/history/${id}`);
      patch('history', (list) => list.filter((x) => x.id !== id));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  // Hintergrund eines Bildes entfernen (GPU über den Server). Das Ergebnis
  // ersetzt das Teil in der Liste; quiet unterdrückt Fehlermeldungen (für das
  // automatische Freistellen nach „Neues Teil“).
  const cutoutImage = useCallback(async (kind, entity, url, { quiet = false } = {}) => {
    try {
      const saved = await api.post('/api/cutout', { kind, id: entity.id, url }, { timeout: 200_000 });
      patch(kind === 'wardrobe' ? 'wardrobe' : 'history', (list) => upsert(list, saved));
      return saved;
    } catch (e) {
      if (!quiet) fail(e);
      return null;
    }
  }, [fail]);

  // Haul: Preis bei Weidian holen (der Server packt Agenten-Links aus).
  const fetchHaulPrice = useCallback(async (entry, { quiet = false } = {}) => {
    try {
      const saved = await api.post(`/api/haul/${encodeURIComponent(entry.id)}/price`, { size: entry.haul?.size ?? '' });
      patch('history', (list) => upsert(list, saved));
      return saved;
    } catch (e) {
      if (!quiet) fail(e);
      throw e;
    }
  }, [fail]);

  // Bildanzahl von doppel.fit (abgelesen von der Erweiterung im eingebetteten
  // Tab). Nur speichern, wenn sie sich geändert hat; Fehler bleiben still.
  const saveDoppelCount = useCallback(async (entry, count) => {
    if (!entry || entry.doppel?.count === count) return null;
    try {
      const saved = await api.post(`/api/history/${encodeURIComponent(entry.id)}/doppel`, { count });
      patch('history', (list) => upsert(list, saved));
      return saved;
    } catch {
      return null;
    }
  }, []);

  // Teil in den Haul legen oder herausnehmen, mit „Rückgängig“. Beim Hineinlegen
  // holt Maßarchiv einmal den Preis, wenn ein Weidian-Link da ist und keiner
  // von Hand eingetragen wurde.
  const toggleHaul = useCallback(async (entry, { size } = {}) => {
    const adding = !entry.haul;
    const next = { ...entry, haul: adding ? { at: new Date().toISOString(), ...(size ? { size: String(size).slice(0, 40) } : {}) } : null };
    const saved = await persistHistory(next);
    toast.show(adding ? 'Im Haul' : 'Aus dem Haul genommen', { key: `haul:${entry.id}`, action: { label: 'Rückgängig', onClick: () => persistHistory(entry).catch(() => {}) } });
    if (adding && entry.price?.source !== 'hand' && bestShopLink(entry.links)?.shop === 'weidian') fetchHaulPrice(saved, { quiet: true }).catch(() => {});
    return saved;
  }, [persistHistory, toast, fetchHaulPrice]);

  // Seller: sofort anzeigen, bei Fehlern (z. B. siebter Favorit) zurückrollen.
  const persistSeller = useCallback(async (seller) => {
    let before = null;
    setData((d) => {
      before = d.sellers;
      return { ...d, sellers: upsert(d.sellers, seller) };
    });
    try {
      const saved = await api.post('/api/sellers', seller);
      patch('sellers', (list) => upsert(list, saved));
      return saved;
    } catch (e) {
      if (before) setData((d) => ({ ...d, sellers: before }));
      fail(e);
      throw e;
    }
  }, [fail]);

  const saveSeller = useCallback(async (seller, { quiet = true, undoFrom, message } = {}) => {
    const saved = await persistSeller(seller);
    if (!quiet) {
      const action = undoFrom ? { label: 'Rückgängig', onClick: () => persistSeller(undoFrom).catch(() => {}) } : undefined;
      toast.show(message ?? 'Gespeichert', { key: `seller:${seller.id}`, action });
    }
    return saved;
  }, [toast, persistSeller]);

  const addSellers = useCallback(async (text) => {
    const result = await api.post('/api/sellers/bulk', { text });
    patch('sellers', (list) => [...result.added, ...list]);
    return result;
  }, []);

  const deleteSeller = useCallback(async (seller) => {
    patch('sellers', (list) => list.filter((x) => x.id !== seller.id));
    try {
      await api.del(`/api/sellers/${seller.id}`);
      toast.show(`${seller.name} gelöscht`, { key: `seller:${seller.id}`, action: { label: 'Rückgängig', onClick: () => persistSeller(seller).catch(() => {}) } });
    } catch (e) {
      patch('sellers', (list) => upsert(list, seller));
      fail(e);
    }
  }, [toast, fail, persistSeller]);

  // Drops und Seller (samt Prüfstand) neu holen; neue Drops melden.
  const refreshDrops = useCallback(async () => {
    try {
      const [drops, sellers] = await Promise.all([api.get('/api/drops'), api.get('/api/sellers')]);
      setData((d) => ({ ...d, drops, sellers }));
      const known = knownDrops.current;
      if (known) {
        const bySeller = new Map();
        for (const x of drops) if (!x.seenAt && !known.has(x.id)) bySeller.set(x.sellerId, (bySeller.get(x.sellerId) ?? 0) + 1);
        for (const [sellerId, n] of bySeller) {
          const name = sellers.find((y) => y.id === sellerId)?.name ?? 'Ein Seller';
          toast.show(`${name} hat ${n === 1 ? 'ein neues Album' : `${n} neue Alben`}`, { key: `drops:${sellerId}`, action: { label: 'Ansehen', onClick: () => { window.location.hash = '/seller'; } } });
        }
      }
      knownDrops.current = new Set(drops.map((x) => x.id));
    } catch { /* nächster Versuch */ }
  }, [toast]);

  // Beim Öffnen des Seller-Tabs: veraltete Favoriten prüfen lassen, dann nachsehen.
  // Beim Öffnen des Seller-Tabs: Prüfung im Hintergrund, später nachsehen.
  // Auf Knopfdruck (force): alle Favoriten sofort prüfen und das Ergebnis
  // melden. Neue Alben meldet refreshDrops selbst, pro Seller.
  const checkDrops = useCallback(async ({ force = false } = {}) => {
    if (!force) {
      try {
        await api.post('/api/drops/check');
      } catch { /* Prüfung ist nur ein Angebot */ }
      setTimeout(refreshDrops, 12_000);
      return null;
    }
    try {
      const result = await api.post('/api/drops/check', { force: true }, { timeout: 75_000 });
      await refreshDrops();
      if (result?.pending) {
        toast.show('Die Prüfung läuft noch; neue Alben erscheinen gleich hier.', { key: 'drops-check' });
      } else if (result && !result.fresh) {
        const who = result.checked === 1 ? 'Favorit' : `Alle ${result.checked} Favoriten`;
        const failed = result.errors?.length ? `, ${result.errors.length} gerade nicht erreichbar` : '';
        toast.show(`${who} geprüft: nichts Neues${failed}`, { key: 'drops-check' });
      }
      return result;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [refreshDrops, toast, fail]);

  const markDropsSeen = useCallback(async ({ ids, sellerId }) => {
    const at = new Date().toISOString();
    patch('drops', (list) => list.map((d) => (!d.seenAt && (ids?.includes(d.id) || (sellerId && d.sellerId === sellerId)) ? { ...d, seenAt: at } : d)));
    try {
      await api.post('/api/drops/seen', ids ? { ids } : { sellerId });
    } catch { /* bleibt lokal gesehen, beim nächsten Laden neu */ }
  }, []);

  // Bildanzahlen, die die Erweiterung aus einem doppel.fit-Tab gemeldet hat.
  const refreshDoppel = useCallback(async () => {
    try {
      const server = await api.get('/api/history');
      setData((d) => {
        const history = mergeDoppelCounts(d.history, server);
        return history === d.history ? d : { ...d, history };
      });
    } catch { /* beim nächsten Mal */ }
  }, []);

  // Alle 2 Minuten und beim Zurückkehren in den Tab nachsehen, solange die App sichtbar ist.
  useEffect(() => {
    if (status !== 'ready') return undefined;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      refreshDrops();
      refreshDoppel();
    };
    const timer = setInterval(tick, 120_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [status, refreshDrops, refreshDoppel]);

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

  // Während ein Album ausgelesen wird, alle 2 s den Stand holen.
  const importing = data.history.some(isImporting);
  useEffect(() => {
    if (!importing) return undefined;
    const timer = setInterval(async () => {
      try {
        const history = await api.get('/api/history');
        setData((d) => ({ ...d, history }));
      } catch { /* nächster Versuch in 2 s */ }
    }, 2000);
    return () => clearInterval(timer);
  }, [importing]);

  // Farben eines ausgelesenen Albums einmal lokal aus dem Titelbild (keine KI).
  const colorTried = useRef(new Set());
  useEffect(() => {
    for (const e of data.history) {
      if (!e.source || isImporting(e) || e.colors?.length || !e.thumbnail || colorTried.current.has(e.id)) continue;
      colorTried.current.add(e.id);
      dominantColors(e.thumbnail)
        .then((colors) => (colors.length ? persistHistory({ ...e, colors }) : null))
        .catch(() => {});
    }
  }, [data.history, persistHistory]);

  const value = useMemo(() => ({
    status, error, ...data, reload: load, focusId, setFocusId, highlightId, highlight,
    saveGarment, trashGarment, restoreTrash, deleteTrash, saveHistory, dismissWish, restoreWish, deleteHistory, deleteWish, cutoutImage, fetchHaulPrice, saveDoppelCount, toggleHaul,
    starAlbum, addFromLink, unstarWish, retryImport, readChart,
    saveSeller, addSellers, deleteSeller, checkDrops, markDropsSeen, saveProfile, saveSettings,
  }), [status, error, data, load, focusId, highlightId, highlight, saveGarment, trashGarment, restoreTrash, deleteTrash, saveHistory, dismissWish, restoreWish, deleteHistory, deleteWish, cutoutImage, fetchHaulPrice, saveDoppelCount, toggleHaul, starAlbum, addFromLink, unstarWish, retryImport, readChart, saveSeller, addSellers, deleteSeller, checkDrops, markDropsSeen, saveProfile, saveSettings]);

  return <ArchiveContext.Provider value={value}>{children}</ArchiveContext.Provider>;
}

export function useArchive() {
  return useContext(ArchiveContext);
}
