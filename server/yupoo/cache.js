// Platten-Cache für Yupoo-Fotos und -Gestaltung. Die Leinwand läuft in einer
// Sandbox ohne eigene Herkunft; deren Abrufe legt der Browser nicht in seinen
// Cache. Ohne diesen Speicher lädt deshalb jeder Besuch alle Fotos neu.
//
// Dateinamen sind nur der SHA-256 der Adresse (zwei Zeichen als Unterordner),
// geschrieben wird erst in eine Zwischendatei, dann umbenannt. Eine
// Prüfsumme erkennt Dateien, die ein Absturz halb geschrieben hat. Über der
// Obergrenze fliegen im Hintergrund die am längsten unbenutzten Einträge
// raus, bis 80 % frei sind (ein Treffer frischt die Änderungszeit auf).
// Fehler der Platte brechen nie einen Abruf.
//
// Aufbau einer Datei: "MA2" (3 Bytes), CRC32 der Daten (4 Bytes), Länge des
// Typs (1 Byte), Typ (ASCII), danach die Daten.

import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const MAGIC = Buffer.from('MA2');
const HASH = /^[0-9a-f]{64}$/;
const STALE_TMP_MS = 60 * 60_000;
// Virenscanner und Suchindex halten frische Dateien unter Windows kurz fest.
const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RETRY_MS = [25, 60, 140];

function encode(type, buffer) {
  const t = Buffer.from(String(type ?? '').slice(0, 255), 'latin1');
  const head = Buffer.alloc(8);
  MAGIC.copy(head, 0);
  head.writeUInt32BE(zlib.crc32(buffer), 3);
  head[7] = t.length;
  return Buffer.concat([head, t, buffer]);
}

function decode(raw) {
  if (raw.length < 8 || !raw.subarray(0, 3).equals(MAGIC)) return null;
  const n = raw[7];
  if (raw.length < 8 + n) return null;
  const buffer = raw.subarray(8 + n);
  if (zlib.crc32(buffer) !== raw.readUInt32BE(3)) return null;
  return { type: raw.subarray(8, 8 + n).toString('latin1'), buffer };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function retrying(fn) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (!TRANSIENT.has(error?.code) || i >= RETRY_MS.length) throw error;
      await pause(RETRY_MS[i]);
    }
  }
}

export function createDiskCache({ dir, maxBytes = 400 * 1024 * 1024, now = Date.now, onError = () => {} } = {}) {
  const keyOf = (url) => crypto.createHash('sha256').update(String(url)).digest('hex');
  const fileOf = (key) => path.join(dir, key.slice(0, 2), key);
  const pending = new Set();
  let total = null;
  let evicting = null;
  let warned = false;

  const track = (p) => {
    pending.add(p);
    p.finally(() => pending.delete(p)).catch(() => {});
    return p;
  };

  // Nur bleibende Fehler melden, und nur einmal.
  const fail = (error) => {
    if (warned || TRANSIENT.has(error?.code)) return;
    warned = true;
    onError(error);
  };

  // Alle Einträge mit Größe und Zeit; alte Zwischendateien werden dabei entsorgt.
  async function list() {
    const out = [];
    let shards = [];
    try {
      shards = await fsp.readdir(dir);
    } catch {
      return out;
    }
    for (const shard of shards) {
      let names = [];
      try {
        names = await fsp.readdir(path.join(dir, shard));
      } catch {
        continue;
      }
      for (const name of names) {
        const file = path.join(dir, shard, name);
        try {
          const st = await fsp.stat(file);
          if (!st.isFile()) continue;
          if (HASH.test(name)) out.push({ file, size: st.size, mtime: st.mtimeMs });
          else if (name.endsWith('.tmp') && now() - st.mtimeMs > STALE_TMP_MS) await fsp.rm(file, { force: true });
        } catch { /* weg oder gesperrt */ }
      }
    }
    return out;
  }

  // Größe beim Start einmal ermitteln, im Hintergrund.
  const scanned = track(list().then((entries) => { total = entries.reduce((n, e) => n + e.size, 0); }));

  async function evict() {
    const entries = (await list()).sort((a, b) => a.mtime - b.mtime);
    let size = entries.reduce((n, e) => n + e.size, 0);
    const target = maxBytes * 0.8;
    for (const e of entries) {
      if (size <= target) break;
      try {
        await retrying(() => fsp.rm(e.file, { force: true }));
        size -= e.size;
      } catch { /* gesperrt: beim nächsten Mal */ }
    }
    total = size;
  }

  async function get(url) {
    const file = fileOf(keyOf(url));
    let raw;
    try {
      raw = await fsp.readFile(file);
    } catch {
      return null;
    }
    const entry = decode(raw);
    if (!entry) return null;
    const t = new Date(now());
    await fsp.utimes(file, t, t).catch(() => {});
    return entry;
  }

  async function write(url, { type, buffer }) {
    const file = fileOf(keyOf(url));
    const data = encode(type, buffer);
    const tmpFile = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      await scanned;
      await fsp.mkdir(path.dirname(file), { recursive: true });
      let before = 0;
      try {
        before = (await fsp.stat(file)).size;
      } catch { /* neu */ }
      await fsp.writeFile(tmpFile, data);
      const t = new Date(now());
      await fsp.utimes(tmpFile, t, t).catch(() => {});
      await retrying(() => fsp.rename(tmpFile, file));
      total = (total ?? 0) + data.length - before;
    } catch (error) {
      fsp.rm(tmpFile, { force: true }).catch(() => {});
      fail(error);
      return;
    }
    if (total > maxBytes && !evicting) {
      evicting = track(evict().finally(() => { evicting = null; }));
    }
  }

  // Schreiben läuft im Hintergrund weiter; das Promise sagt nur, wann der
  // Eintrag selbst liegt. Aufräumen wartet nicht auf den Aufrufer.
  function set(url, entry) {
    if (!Buffer.isBuffer(entry?.buffer)) return Promise.resolve();
    return track(write(url, entry));
  }

  // Für Tests und sauberes Herunterfahren: wartet auf alles, was läuft.
  async function idle() {
    while (pending.size) await Promise.allSettled([...pending]);
  }

  return { get, set, idle };
}
