import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'wardrobe.db');

let db = null;

export async function getDb() {
  if (db) return db;
  db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  // WAL-Journaling: schützt die einzige Datenkopie vor Korruption, falls der
  // Prozess mitten in einem Schreibvorgang beendet wird.
  await db.exec('PRAGMA journal_mode=WAL;');

  // Create tables for wardrobe garments and analysis history
  await db.exec(`
    CREATE TABLE IF NOT EXISTS wardrobe (
      id TEXT PRIMARY KEY,
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS history (
      id TEXT PRIMARY KEY,
      date TEXT,
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS profile (
      id TEXT PRIMARY KEY,
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS trash (
      id TEXT PRIMARY KEY,
      deletedAt TEXT,
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      id TEXT PRIMARY KEY,
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      updatedAt TEXT,
      data TEXT
    );
  `);

  return db;
}

export async function getWardrobe() {
  const database = await getDb();
  const rows = await database.all('SELECT data FROM wardrobe');
  return rows.map(r => JSON.parse(r.data));
}

export async function saveGarment(garment) {
  const database = await getDb();
  await database.run(
    'INSERT OR REPLACE INTO wardrobe (id, data) VALUES (?, ?)',
    garment.id,
    JSON.stringify(garment)
  );
  return garment;
}

export async function deleteGarment(id) {
  const database = await getDb();
  await database.run('DELETE FROM wardrobe WHERE id = ?', id);
  return { id };
}

export async function getHistory() {
  const database = await getDb();
  const rows = await database.all('SELECT data FROM history ORDER BY date DESC');
  return rows.map(r => JSON.parse(r.data));
}

export async function saveHistoryEntry(entry) {
  const database = await getDb();
  await database.run(
    'INSERT OR REPLACE INTO history (id, date, data) VALUES (?, ?, ?)',
    entry.id,
    entry.date,
    JSON.stringify(entry)
  );
  return entry;
}

export async function deleteHistoryEntry(id) {
  const database = await getDb();
  await database.run('DELETE FROM history WHERE id = ?', id);
  return { id };
}

export async function clearHistory() {
  const database = await getDb();
  await database.run('DELETE FROM history');
  return { cleared: true };
}

export async function getProfile() {
  const database = await getDb();
  const row = await database.get("SELECT data FROM profile WHERE id = 'me'");
  return row ? JSON.parse(row.data) : null;
}

export async function saveProfile(profile) {
  const database = await getDb();
  await database.run(
    "INSERT OR REPLACE INTO profile (id, data) VALUES ('me', ?)",
    JSON.stringify(profile)
  );
  return profile;
}

// ---------------------------------------------------------------------------
// App-Einstellungen (ein Datensatz, id='app'): Browser-Wahl und Onboarding-Flags.
// Bewusst NICHT im localStorage: Der Launcher muss den Browser lesen können, und
// die Onboarding-Flags dürfen bei einem Browserwechsel nicht verloren gehen
// (sonst liefe das Tutorial erneut). Die LLM-Einstellungen bleiben unberührt im
// Browser-Speicher.
// ---------------------------------------------------------------------------

export async function getAppSettings() {
  const database = await getDb();
  const row = await database.get("SELECT data FROM app_settings WHERE id = 'app'");
  if (!row) return {};
  try {
    return JSON.parse(row.data) || {};
  } catch {
    return {}; // beschädigter Datensatz → Defaults statt Absturz
  }
}

// Führt `patch` auf oberster Ebene mit dem gespeicherten Stand zusammen, damit
// ein Teil-Update (nur Browser oder nur Onboarding) den Rest nicht überschreibt.
export async function saveAppSettings(patch) {
  const database = await getDb();
  const current = await getAppSettings();
  const next = { ...current, ...(patch && typeof patch === 'object' ? patch : {}) };
  await database.run(
    "INSERT OR REPLACE INTO app_settings (id, data) VALUES ('app', ?)",
    JSON.stringify(next)
  );
  return next;
}

// Kappt den Verlauf auf die neuesten `limit` Einträge (analog zum Frontend-Limit).
export async function pruneHistory(limit = 50) {
  const database = await getDb();
  const result = await database.run(
    'DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY date DESC LIMIT ?)',
    limit
  );
  return { deleted: result.changes || 0 };
}

// ---------------------------------------------------------------------------
// Papierkorb: Aus der Garderobe gelöschte Teile wandern hierher (statt sofort
// weg zu sein) und werden nach 30 Tagen automatisch endgültig entfernt.
// ---------------------------------------------------------------------------

export async function getTrash() {
  const database = await getDb();
  const rows = await database.all('SELECT deletedAt, data FROM trash ORDER BY deletedAt DESC');
  return rows.map(r => ({ ...JSON.parse(r.data), deletedAt: r.deletedAt }));
}

// Verschiebt ein Kleidungsstück atomar aus der Garderobe in den Papierkorb: der
// Datensatz bleibt unverändert, zusätzlich wird der Löschzeitpunkt festgehalten.
// Rückgabe: der Papierkorb-Eintrag — oder null, falls das Teil nicht (mehr) existiert.
export async function moveGarmentToTrash(id) {
  const database = await getDb();
  const row = await database.get('SELECT data FROM wardrobe WHERE id = ?', id);
  if (!row) return null;
  const deletedAt = new Date().toISOString();
  await database.exec('BEGIN');
  try {
    await database.run(
      'INSERT OR REPLACE INTO trash (id, deletedAt, data) VALUES (?, ?, ?)',
      id, deletedAt, row.data
    );
    await database.run('DELETE FROM wardrobe WHERE id = ?', id);
    await database.exec('COMMIT');
  } catch (error) {
    await database.exec('ROLLBACK');
    throw error;
  }
  return { ...JSON.parse(row.data), deletedAt };
}

// Holt ein Teil atomar aus dem Papierkorb zurück in die Garderobe.
// Rückgabe: das wiederhergestellte Kleidungsstück — oder null, falls nicht im Papierkorb.
export async function restoreFromTrash(id) {
  const database = await getDb();
  const row = await database.get('SELECT data FROM trash WHERE id = ?', id);
  if (!row) return null;
  await database.exec('BEGIN');
  try {
    await database.run('INSERT OR REPLACE INTO wardrobe (id, data) VALUES (?, ?)', id, row.data);
    await database.run('DELETE FROM trash WHERE id = ?', id);
    await database.exec('COMMIT');
  } catch (error) {
    await database.exec('ROLLBACK');
    throw error;
  }
  return JSON.parse(row.data);
}

export async function deleteTrashItem(id) {
  const database = await getDb();
  await database.run('DELETE FROM trash WHERE id = ?', id);
  return { id };
}

export async function clearTrash() {
  const database = await getDb();
  await database.run('DELETE FROM trash');
  return { cleared: true };
}

// Entfernt Papierkorb-Einträge, deren Löschung länger als `maxAgeDays` zurückliegt.
// Zeitvergleich über ISO-Strings (bei einheitlichem UTC-Z-Format = chronologisch).
export async function pruneTrash(maxAgeDays = 30) {
  const database = await getDb();
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();
  const result = await database.run('DELETE FROM trash WHERE deletedAt < ?', cutoff);
  return { deleted: result.changes || 0 };
}

// ---------------------------------------------------------------------------
// KI-Chat: Gesprächsverläufe. Werden nach 30 Tagen automatisch gelöscht — die
// Frist läuft ab updatedAt (letzte Nachricht), NICHT ab createdAt: ein gestern
// fortgeführter Chat darf nicht morgen verschwinden, nur weil er alt begonnen hat.
// ---------------------------------------------------------------------------

export async function getChats() {
  const database = await getDb();
  const rows = await database.all('SELECT data FROM chats ORDER BY updatedAt DESC');
  return rows.map(r => JSON.parse(r.data));
}

export async function saveChat(chat) {
  const database = await getDb();
  await database.run(
    'INSERT OR REPLACE INTO chats (id, updatedAt, data) VALUES (?, ?, ?)',
    chat.id,
    chat.updatedAt,
    JSON.stringify(chat)
  );
  return chat;
}

export async function deleteChat(id) {
  const database = await getDb();
  await database.run('DELETE FROM chats WHERE id = ?', id);
  return { id };
}

export async function clearChats() {
  const database = await getDb();
  await database.run('DELETE FROM chats');
  return { cleared: true };
}

// Entfernt Chats, deren letzte Nachricht länger als `maxAgeDays` zurückliegt.
// Zeitvergleich über ISO-Strings (bei einheitlichem UTC-Z-Format = chronologisch).
export async function pruneChats(maxAgeDays = 30) {
  const database = await getDb();
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();
  const result = await database.run('DELETE FROM chats WHERE updatedAt < ?', cutoff);
  return { deleted: result.changes || 0 };
}

// Kappt die Chatliste auf die neuesten `limit` Sitzungen (analog pruneHistory).
export async function pruneChatCount(limit = 30) {
  const database = await getDb();
  const result = await database.run(
    'DELETE FROM chats WHERE id NOT IN (SELECT id FROM chats ORDER BY updatedAt DESC LIMIT ?)',
    limit
  );
  return { deleted: result.changes || 0 };
}

// Schließt die Verbindung (für sauberes Herunterfahren in server.js).
export async function closeDb() {
  if (!db) return;
  const database = db;
  db = null;
  await database.close();
}
