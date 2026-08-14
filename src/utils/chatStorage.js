// Persistenz der Chat-Verläufe im bestehenden Dual-Storage-Muster:
// Server-Modus → SQLite (Tabelle chats, Routen /api/chats),
// Fallback-Modus → localStorage.
//
// Die 30-Tage-Löschung greift zweifach, analog zum Papierkorb: serverseitig beim
// Laden und beim Start (pruneChats in db.js), clientseitig beim Laden hier.
//
// Chats gehen bewusst NICHT ins Backup (siehe handleExportBackup in App.jsx):
// sie sind per Definition flüchtig und würden ein Backup nur aufblähen.

import { api } from './api';
import { capSessions, isChatExpired, MAX_STORED_CHATS } from './chatSession';

export const CHATS_STORAGE_KEY = 'chats';

function readLocal() {
  try {
    const stored = localStorage.getItem(CHATS_STORAGE_KEY);
    const parsed = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return []; // beschädigter Datensatz → leere Liste statt Absturz
  }
}

// Schreibt die Liste in den localStorage. Chats sind der einzige unbegrenzt
// wachsende Speicher der App — läuft das Kontingent über (in der Praxis geteilt
// mit den Data-URL-Bildern der Garderobe), wird die ältere Hälfte verworfen und
// einmal erneut versucht, statt den Chat komplett scheitern zu lassen.
function writeLocal(sessions) {
  const list = capSessions(sessions, MAX_STORED_CHATS);
  try {
    localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(list));
    return list;
  } catch (error) {
    if (error?.name !== 'QuotaExceededError' && error?.code !== 22) throw error;
    const reduced = list.slice(0, Math.floor(list.length / 2));
    localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(reduced));
    return reduced;
  }
}

// Lädt alle Sitzungen (neueste zuerst) und entfernt dabei abgelaufene.
export async function loadChats(storageMode) {
  if (storageMode === 'sqlite') {
    // Der Server prunet bereits beim GET — hier nichts weiter nötig.
    const list = await api.get('/api/chats');
    return Array.isArray(list) ? list : [];
  }

  const stored = readLocal();
  const kept = stored.filter(s => !isChatExpired(s));
  if (kept.length !== stored.length) writeLocal(kept);
  return capSessions(kept, MAX_STORED_CHATS);
}

// Legt eine Sitzung an oder aktualisiert sie. Gibt die neue Gesamtliste zurück,
// damit der Aufrufer nicht selbst zusammenführen muss.
export async function saveChat(storageMode, session, currentSessions = []) {
  const others = currentSessions.filter(s => s.id !== session.id);
  const merged = capSessions([session, ...others], MAX_STORED_CHATS);

  if (storageMode === 'sqlite') {
    await api.post('/api/chats', session);
    return merged;
  }
  return writeLocal(merged);
}

export async function deleteChat(storageMode, id, currentSessions = []) {
  const remaining = currentSessions.filter(s => s.id !== id);
  if (storageMode === 'sqlite') {
    await api.delete(`/api/chats/${id}`);
    return remaining;
  }
  return writeLocal(remaining);
}

export async function clearChats(storageMode) {
  if (storageMode === 'sqlite') {
    await api.delete('/api/chats');
    return [];
  }
  return writeLocal([]);
}
