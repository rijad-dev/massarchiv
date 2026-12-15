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

describe('Aufräumen und TikTok-Ordner', () => {
  it('lässt uploads/tiktok samt Unterordnern in Ruhe', async () => {
    const dir = path.join(tmp, 'uploads');
    const old = Date.now() / 1000 - 3 * 24 * 3600;
    const files = [path.join(dir, 'tiktok', 'promis', 'aaaaaaaaaaaaaaaa.jpg'), path.join(dir, 'tiktok', 'posts', 'bbbbbbbbbbbbbbbb', 'cccccccccccccccc.jpg')];
    for (const f of files) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, 'x');
      fs.utimesSync(f, old, old);
    }
    fs.utimesSync(path.join(dir, 'tiktok'), old, old);
    await createUploads({ uploadsDir: dir, trashDir: path.join(tmp, 'trash'), store }).cleanupOrphans();
    for (const f of files) expect(fs.existsSync(f)).toBe(true);
    expect(fs.existsSync(path.join(tmp, 'trash'))).toBe(false);
  });
});
