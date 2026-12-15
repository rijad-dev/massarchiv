// SQLite-Speicher. Datensätze bleiben JSON-Blobs (eine Person, eine Maschine),
// dazu eine meta-Tabelle für die Schema-Version.
//
// Robustheit: Eine defekte Zeile wird übersprungen und gemeldet, statt die
// ganze Liste mit einem 500 zu verlieren. Schreibende Transaktionen laufen
// nacheinander (Sperre), damit sich Transaktionen auf der gemeinsamen
// Verbindung nie verschachteln. Sicherungen über VACUUM INTO enthalten auch
// den Inhalt der WAL-Datei; ein bloßes Kopieren von wardrobe.db tut das nicht.

import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS wardrobe (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS history (id TEXT PRIMARY KEY, date TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS profile (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS trash (id TEXT PRIMARY KEY, deletedAt TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS app_settings (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, updatedAt TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS sellers (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS drops (id TEXT PRIMARY KEY, sellerId TEXT, albumId TEXT, seenAt TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS calc (id TEXT PRIMARY KEY, at TEXT, favorite INTEGER NOT NULL DEFAULT 0, data TEXT);
  CREATE TABLE IF NOT EXISTS tiktok_persons (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS tiktok_promis (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS tiktok_posts (id TEXT PRIMARY KEY, data TEXT);
`;

// TikTok-Slides: Personen, Pool-Fotos und Posts (server/tiktok/service.js).
const TIKTOK = { persons: 'tiktok_persons', promis: 'tiktok_promis', posts: 'tiktok_posts' };
function tiktokTable(kind) {
  const table = TIKTOK[kind];
  if (!table) throw new Error(`Unbekannte TikTok-Tabelle: ${kind}`);
  return table;
}

function parseRows(rows, label, extra) {
  const out = [];
  let skipped = 0;
  for (const r of rows) {
    try {
      const obj = JSON.parse(r.data);
      out.push(extra ? { ...obj, ...extra(r) } : obj);
    } catch {
      skipped++;
    }
  }
  if (skipped) console.warn(`${label}: ${skipped} defekte Zeile(n) übersprungen.`);
  return out;
}

function parseOne(row) {
  if (!row) return null;
  try {
    return JSON.parse(row.data);
  } catch {
    return null;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const daysAgoIso = (days) => new Date(Date.now() - days * 86_400_000).toISOString();

export async function openStore(dbPath) {
  const db = await open({ filename: dbPath, driver: sqlite3.Database });
  await db.exec('PRAGMA journal_mode=WAL;');
  await db.exec(SCHEMA);

  let lock = Promise.resolve();
  // Führt fn in einer Transaktion aus, streng nacheinander.
  function tx(fn) {
    const run = lock.then(async () => {
      await db.exec('BEGIN');
      try {
        const result = await fn();
        await db.exec('COMMIT');
        return result;
      } catch (error) {
        await db.exec('ROLLBACK');
        throw error;
      }
    });
    lock = run.catch(() => {});
    return run;
  }

  const listeners = new Set();
  const changed = () => listeners.forEach((fn) => fn());

  async function getAppSettings() {
    const row = await db.get("SELECT data FROM app_settings WHERE id = 'app'");
    const parsed = parseOne(row);
    return isObj(parsed) ? parsed : {};
  }

  const store = {
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    async getWardrobe() { return parseRows(await db.all('SELECT data FROM wardrobe'), 'Garderobe'); },
    async getGarment(id) { return parseOne(await db.get('SELECT data FROM wardrobe WHERE id = ?', id)); },
    async saveGarment(g) {
      await db.run('INSERT OR REPLACE INTO wardrobe (id, data) VALUES (?, ?)', g.id, JSON.stringify(g));
      changed();
      return g;
    },
    async deleteGarment(id) { await db.run('DELETE FROM wardrobe WHERE id = ?', id); changed(); return { id }; },

    async getHistory() { return parseRows(await db.all('SELECT data FROM history ORDER BY date DESC'), 'Wunschliste'); },
    async getHistoryEntry(id) { return parseOne(await db.get('SELECT data FROM history WHERE id = ?', id)); },
    async saveHistoryEntry(e) {
      await db.run('INSERT OR REPLACE INTO history (id, date, data) VALUES (?, ?, ?)', e.id, e.date, JSON.stringify(e));
      changed();
      return e;
    },
    async deleteHistoryEntry(id) { await db.run('DELETE FROM history WHERE id = ?', id); changed(); return { id }; },
    async clearHistory() { await db.run('DELETE FROM history'); changed(); return { cleared: true }; },

    async getSellers() { return parseRows(await db.all('SELECT data FROM sellers'), 'Seller'); },
    async getSeller(id) { return parseOne(await db.get('SELECT data FROM sellers WHERE id = ?', id)); },
    async saveSeller(seller) {
      await db.run('INSERT OR REPLACE INTO sellers (id, data) VALUES (?, ?)', seller.id, JSON.stringify(seller));
      changed();
      return seller;
    },
    async saveSellers(list) {
      await tx(async () => {
        for (const seller of list) await db.run('INSERT OR REPLACE INTO sellers (id, data) VALUES (?, ?)', seller.id, JSON.stringify(seller));
      });
      changed();
      return list;
    },
    async deleteSeller(id) { await db.run('DELETE FROM sellers WHERE id = ?', id); changed(); return { id }; },

    // Neue Alben der Favoriten. Ein Album wird nie doppelt gemeldet (INSERT OR IGNORE).
    async getDrops() {
      return parseRows(await db.all('SELECT seenAt, data FROM drops ORDER BY CAST(albumId AS INTEGER) DESC'), 'Drops', (r) => ({ seenAt: r.seenAt ?? null }));
    },
    async saveDrops(list) {
      await tx(async () => {
        for (const { seenAt = null, ...d } of list) await db.run('INSERT OR IGNORE INTO drops (id, sellerId, albumId, seenAt, data) VALUES (?, ?, ?, ?, ?)', d.id, d.sellerId, d.albumId, seenAt, JSON.stringify(d));
      });
      return list;
    },
    async markDropsSeen({ ids, sellerId, at }) {
      if (Array.isArray(ids) && ids.length) {
        await tx(async () => { for (const id of ids) await db.run('UPDATE drops SET seenAt = ? WHERE id = ? AND seenAt IS NULL', at, id); });
      } else if (sellerId) {
        await db.run('UPDATE drops SET seenAt = ? WHERE sellerId = ? AND seenAt IS NULL', at, sellerId);
      }
    },
    async deleteDropsOf(sellerId) { await db.run('DELETE FROM drops WHERE sellerId = ?', sellerId); },

    async getProfile() { return parseOne(await db.get("SELECT data FROM profile WHERE id = 'me'")); },
    async saveProfile(p) {
      await db.run("INSERT OR REPLACE INTO profile (id, data) VALUES ('me', ?)", JSON.stringify(p));
      changed();
      return p;
    },

    async getTrash() {
      return parseRows(await db.all('SELECT deletedAt, data FROM trash ORDER BY deletedAt DESC'), 'Papierkorb', (r) => ({ deletedAt: r.deletedAt }));
    },
    async moveGarmentToTrash(id) {
      const row = await db.get('SELECT data FROM wardrobe WHERE id = ?', id);
      if (!row) return null;
      const deletedAt = new Date().toISOString();
      await tx(async () => {
        await db.run('INSERT OR REPLACE INTO trash (id, deletedAt, data) VALUES (?, ?, ?)', id, deletedAt, row.data);
        await db.run('DELETE FROM wardrobe WHERE id = ?', id);
      });
      changed();
      return { ...parseOne(row), deletedAt };
    },
    // Rückgabe: Teil | null (nicht im Papierkorb) | { conflict: true } (id belegt).
    async restoreFromTrash(id) {
      const row = await db.get('SELECT data FROM trash WHERE id = ?', id);
      if (!row) return null;
      if (await db.get('SELECT id FROM wardrobe WHERE id = ?', id)) return { conflict: true };
      await tx(async () => {
        await db.run('INSERT INTO wardrobe (id, data) VALUES (?, ?)', id, row.data);
        await db.run('DELETE FROM trash WHERE id = ?', id);
      });
      changed();
      return parseOne(row);
    },
    async deleteTrashItem(id) { await db.run('DELETE FROM trash WHERE id = ?', id); changed(); return { id }; },
    async clearTrash() { await db.run('DELETE FROM trash'); changed(); return { cleared: true }; },
    async pruneTrash(days = 30) {
      const r = await db.run('DELETE FROM trash WHERE deletedAt < ?', daysAgoIso(days));
      return { deleted: r.changes || 0 };
    },

    getAppSettings,
    // Führt Teilaktualisierungen zusammen; Unterobjekte (llm, browser,
    // onboarding) werden eine Ebene tief gemischt.
    async saveAppSettings(patch) {
      const current = await getAppSettings();
      const next = { ...current };
      for (const [key, value] of Object.entries(isObj(patch) ? patch : {})) {
        next[key] = isObj(value) && isObj(current[key]) ? { ...current[key], ...value } : value;
      }
      await db.run("INSERT OR REPLACE INTO app_settings (id, data) VALUES ('app', ?)", JSON.stringify(next));
      return next;
    },

    async getChats() { return parseRows(await db.all('SELECT data FROM chats ORDER BY updatedAt DESC'), 'Chats'); },
    async saveChat(c) {
      await db.run('INSERT OR REPLACE INTO chats (id, updatedAt, data) VALUES (?, ?, ?)', c.id, c.updatedAt, JSON.stringify(c));
      return c;
    },
    async deleteChat(id) { await db.run('DELETE FROM chats WHERE id = ?', id); return { id }; },
    async clearChats() { await db.run('DELETE FROM chats'); return { cleared: true }; },
    async pruneChats(days = 30) {
      const r = await db.run('DELETE FROM chats WHERE updatedAt < ?', daysAgoIso(days));
      return { deleted: r.changes || 0 };
    },
    async pruneChatCount(limit = 30) {
      const r = await db.run('DELETE FROM chats WHERE id NOT IN (SELECT id FROM chats ORDER BY updatedAt DESC LIMIT ?)', limit);
      return { deleted: r.changes || 0 };
    },

    // Verlauf des Rechners. Favoriten stehen zusätzlich in einer eigenen
    // Spalte, damit Kürzen und Leeren sie per SQL auslassen.
    async getCalc() { return parseRows(await db.all('SELECT data FROM calc ORDER BY at DESC'), 'Rechner'); },
    async saveCalc(entry) {
      await db.run('INSERT OR REPLACE INTO calc (id, at, favorite, data) VALUES (?, ?, ?, ?)', entry.id, entry.at, entry.favorite ? 1 : 0, JSON.stringify(entry));
      return entry;
    },
    async deleteCalc(id) { await db.run('DELETE FROM calc WHERE id = ?', id); return { id }; },
    async pruneCalc(limit = 200) {
      const r = await db.run('DELETE FROM calc WHERE favorite = 0 AND id NOT IN (SELECT id FROM calc WHERE favorite = 0 ORDER BY at DESC LIMIT ?)', limit);
      return { deleted: r.changes || 0 };
    },
    async clearCalc() {
      const r = await db.run('DELETE FROM calc WHERE favorite = 0');
      return { deleted: r.changes || 0 };
    },
    async getTiktok(kind) { return parseRows(await db.all(`SELECT data FROM ${tiktokTable(kind)}`), `TikTok (${kind})`); },
    async getTiktokItem(kind, id) { return parseOne(await db.get(`SELECT data FROM ${tiktokTable(kind)} WHERE id = ?`, id)); },
    async saveTiktok(kind, item) {
      await db.run(`INSERT OR REPLACE INTO ${tiktokTable(kind)} (id, data) VALUES (?, ?)`, item.id, JSON.stringify(item));
      changed();
      return item;
    },
    // Mehrere Einträge in einer Transaktion (Fertigstellen: Post und Foto zusammen).
    async saveTiktokMany(list) {
      await tx(async () => {
        for (const { kind, item } of list) await db.run(`INSERT OR REPLACE INTO ${tiktokTable(kind)} (id, data) VALUES (?, ?)`, item.id, JSON.stringify(item));
      });
      changed();
      return list.map((x) => x.item);
    },
    async deleteTiktok(kind, id) { await db.run(`DELETE FROM ${tiktokTable(kind)} WHERE id = ?`, id); changed(); return { id }; },

    async getMeta(key) {
      const row = await db.get('SELECT value FROM meta WHERE key = ?', key);
      return row ? row.value : null;
    },
    async setMeta(key, value) { await db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, String(value)); },

    // Ersetzt Garderobe, Wunschliste, Papierkorb und Seller in einer Transaktion
    // (Migration und Backup-Import). Alles oder nichts.
    async replaceAll({ wardrobe, history, trash, sellers }) {
      await tx(async () => {
        if (sellers) {
          await db.run('DELETE FROM sellers');
          for (const s of sellers) await db.run('INSERT INTO sellers (id, data) VALUES (?, ?)', s.id, JSON.stringify(s));
        }
        if (wardrobe) {
          await db.run('DELETE FROM wardrobe');
          for (const g of wardrobe) await db.run('INSERT INTO wardrobe (id, data) VALUES (?, ?)', g.id, JSON.stringify(g));
        }
        if (history) {
          await db.run('DELETE FROM history');
          for (const h of history) await db.run('INSERT INTO history (id, date, data) VALUES (?, ?, ?)', h.id, h.date, JSON.stringify(h));
        }
        if (trash) {
          await db.run('DELETE FROM trash');
          for (const t of trash) {
            const { deletedAt, ...rest } = t;
            await db.run('INSERT INTO trash (id, deletedAt, data) VALUES (?, ?, ?)', t.id, deletedAt ?? new Date().toISOString(), JSON.stringify(rest));
          }
        }
      });
      changed();
    },

    async checkpoint() { await db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); },
    async backupTo(file) { await db.run('VACUUM INTO ?', file); },
    async close() { await db.close(); },
  };
  return store;
}
