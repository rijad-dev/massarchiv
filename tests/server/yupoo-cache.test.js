import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDiskCache } from '../../server/yupoo/cache.js';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-cache-')); });
// Caches schreiben und räumen im Hintergrund. Erst darauf warten, dann löschen.
const caches = [];
const disk = (opts) => { const c = createDiskCache(opts); caches.push(c); return c; };
afterEach(async () => {
  await Promise.all(caches.splice(0).map((c) => c.idle()));
  fs.rmSync(dir, { recursive: true, force: true });
});

const files = (root) => fs.readdirSync(root, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(root, f)).isFile());
const bytes = (n, fill = 1) => Buffer.alloc(n, fill);
const URL_A = 'https://photo.yupoo.com/nordlicht/aaaaaaaaaa/medium.jpg';
const URL_B = 'https://photo.yupoo.com/nordlicht/bbbbbbbbbb/medium.jpg';
const URL_C = 'https://photo.yupoo.com/nordlicht/cccccccccc/medium.jpg';

describe('Platten-Cache für Yupoo', () => {
  it('speichert Einträge samt Typ und liefert sie wieder', async () => {
    const cache = disk({ dir });
    await cache.set(URL_A, { type: 'image/jpeg', buffer: Buffer.from('foto') });
    const hit = await cache.get(URL_A);
    expect(hit.type).toBe('image/jpeg');
    expect(hit.buffer.toString()).toBe('foto');
    expect(await cache.get(URL_B)).toBeNull();
  });

  it('benennt Dateien nur nach dem Hash und lässt keine halben Dateien liegen', async () => {
    const cache = disk({ dir });
    await cache.set(URL_A, { type: 'image/jpeg', buffer: bytes(10) });
    const list = files(dir);
    expect(list).toHaveLength(1);
    expect(path.basename(list[0])).toMatch(/^[0-9a-f]{64}$/);
    expect(list.join()).not.toMatch(/yupoo|nordlicht|tmp/);
  });

  it('räumt über der Obergrenze die am längsten unbenutzten Einträge weg', async () => {
    let t = 1_000_000;
    // Aufgeräumt wird bis 80 % der Grenze: 3200 lässt Platz für zwei Einträge.
    const cache = disk({ dir, maxBytes: 3200, now: () => t });
    await cache.set(URL_A, { type: 'image/jpeg', buffer: bytes(1200) });
    t += 1000;
    await cache.set(URL_B, { type: 'image/jpeg', buffer: bytes(1200) });
    t += 1000;
    expect(await cache.get(URL_A)).not.toBeNull();
    t += 1000;
    await cache.set(URL_C, { type: 'image/jpeg', buffer: bytes(1200) });
    await cache.idle();
    expect(await cache.get(URL_B)).toBeNull();
    expect(await cache.get(URL_A)).not.toBeNull();
    expect(await cache.get(URL_C)).not.toBeNull();
  });

  it('zählt beim Start vorhandene Dateien mit', async () => {
    let t = 1_000_000;
    const first = disk({ dir, maxBytes: 10_000, now: () => t });
    await first.set(URL_A, { type: 'image/jpeg', buffer: bytes(1200) });
    t += 1000;
    await first.set(URL_B, { type: 'image/jpeg', buffer: bytes(1200) });
    t += 1000;
    const second = disk({ dir, maxBytes: 3000, now: () => t });
    await second.set(URL_C, { type: 'image/jpeg', buffer: bytes(1200) });
    await second.idle();
    // Aufgeräumt wird bis 80 % (2400 Bytes): A und B fliegen, nur C bleibt.
    expect(await second.get(URL_A)).toBeNull();
    expect(await second.get(URL_B)).toBeNull();
    expect(await second.get(URL_C)).not.toBeNull();
  });

  it('bricht nichts, wenn die Platte nicht will', async () => {
    const blocker = path.join(dir, 'datei');
    fs.writeFileSync(blocker, 'x');
    const cache = disk({ dir: path.join(blocker, 'cache') });
    await expect(cache.set(URL_A, { type: 'image/jpeg', buffer: bytes(10) })).resolves.toBeUndefined();
    await expect(cache.get(URL_A)).resolves.toBeNull();
  });

  it('nimmt kaputte Einträge nicht als Treffer', async () => {
    const cache = disk({ dir });
    await cache.set(URL_A, { type: 'image/jpeg', buffer: bytes(10) });
    const file = path.join(dir, files(dir)[0]);
    fs.writeFileSync(file, 'Müll ohne Kopf');
    expect(await cache.get(URL_A)).toBeNull();
  });

  it('erkennt einen nach einem Absturz mit Nullen gefüllten Rest an der Prüfsumme', async () => {
    const cache = disk({ dir });
    await cache.set(URL_A, { type: 'image/jpeg', buffer: bytes(64, 7) });
    const file = path.join(dir, files(dir)[0]);
    const raw = fs.readFileSync(file);
    raw.fill(0, raw.length - 32);
    fs.writeFileSync(file, raw);
    expect(await cache.get(URL_A)).toBeNull();
  });

  it('räumt alte Zwischendateien weg und lässt frische stehen', async () => {
    let t = Date.parse('2026-12-13T12:00:00Z');
    const shard = path.join(dir, 'ab');
    fs.mkdirSync(shard, { recursive: true });
    const old = path.join(shard, `${'a'.repeat(64)}.aaaaaaaaaaaa.tmp`);
    const fresh = path.join(shard, `${'b'.repeat(64)}.bbbbbbbbbbbb.tmp`);
    fs.writeFileSync(old, 'x');
    fs.writeFileSync(fresh, 'y');
    fs.utimesSync(old, new Date(t - 2 * 3_600_000), new Date(t - 2 * 3_600_000));
    fs.utimesSync(fresh, new Date(t - 60_000), new Date(t - 60_000));
    const cache = disk({ dir, now: () => t });
    await cache.set(URL_A, { type: 'image/jpeg', buffer: bytes(10) });
    await cache.idle();
    expect(fs.existsSync(old)).toBe(false);
    expect(fs.existsSync(fresh)).toBe(true);
  });
});
