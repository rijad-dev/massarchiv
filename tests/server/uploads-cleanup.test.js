import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../../server/db.js';
import { createUploads } from '../../server/uploads.js';

let tmp;
let store;

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-cleanup-'));
  fs.mkdirSync(path.join(tmp, 'uploads'));
  store = await openStore(path.join(tmp, 'wardrobe.db'));
});
afterEach(async () => {
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Aufräumen verwaister Uploads', () => {
  it('behält Bilder, Titelbilder und Vorschauen, räumt den Rest in den Papierkorb', async () => {
    const dir = path.join(tmp, 'uploads');
    const old = Date.now() / 1000 - 3 * 24 * 3600;
    for (const f of ['bild.jpg', 'vorschau.jpg', 'titel.webp', 'waise.jpg']) {
      fs.writeFileSync(path.join(dir, f), 'x');
      fs.utimesSync(path.join(dir, f), old, old);
    }
    await store.saveHistoryEntry({ id: 'w1', date: '2026-12-13T10:00:00.000Z', category: 'T-Shirt', images: [{ url: '/uploads/bild.jpg', thumb: '/uploads/vorschau.jpg' }], thumbnail: '/uploads/titel.webp' });
    await createUploads({ uploadsDir: dir, trashDir: path.join(tmp, 'trash'), store }).cleanupOrphans();
    expect(fs.readdirSync(dir).sort()).toEqual(['bild.jpg', 'titel.webp', 'vorschau.jpg']);
    expect(fs.readdirSync(path.join(tmp, 'trash'))).toHaveLength(1);
  });
});

describe('Aufräumen und Unterordner', () => {
  it('lässt Unterordner von uploads/ in Ruhe', async () => {
    const dir = path.join(tmp, 'uploads');
    const file = path.join(dir, 'eigenes', 'bild.jpg');
    const old = Date.now() / 1000 - 3 * 24 * 3600;
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, 'x');
    for (const f of [file, path.dirname(file)]) fs.utimesSync(f, old, old);
    await createUploads({ uploadsDir: dir, trashDir: path.join(tmp, 'trash'), store }).cleanupOrphans();
    expect(fs.existsSync(file)).toBe(true);
  });
});
