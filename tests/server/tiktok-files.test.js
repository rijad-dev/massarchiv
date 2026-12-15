import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodeImage, hasAlpha, createTiktokFiles } from '../../server/tiktok/files.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const POST = 'aaaaaaaaaaaaaaaa';

function png(colorType, extraChunk = null) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(10, 0);
  ihdr.writeUInt32BE(20, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([sig, chunk('IHDR', ihdr), ...(extraChunk ? [chunk(extraChunk, Buffer.from([0]))] : []), chunk('IDAT', Buffer.from([1, 2])), chunk('IEND', Buffer.alloc(0))]);
}

function webp(kind, alpha) {
  const head = Buffer.from(`RIFF\x00\x00\x00\x00WEBP${kind}`, 'latin1');
  const body = Buffer.alloc(16);
  if (kind === 'VP8X') body[4] = alpha ? 0x10 : 0;
  if (kind === 'VP8L') {
    body[4] = 0x2f;
    body.writeUInt32LE(alpha ? 1 << 28 : 0, 5);
  }
  return Buffer.concat([head, body]);
}

const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic', 'latin1'), Buffer.alloc(16)]);

describe('Bilder aus dem Browser', () => {
  it('liest Base64 mit und ohne Daten-Präfix', () => {
    expect(decodeImage(`data:image/jpeg;base64,${JPEG.toString('base64')}`)).toMatchObject({ type: 'jpg' });
    expect(decodeImage(JPEG.toString('base64')).buffer.equals(JPEG)).toBe(true);
  });

  it('nennt bei iPhone-Fotos im HEIC-Format den Ausweg', () => {
    expect(() => decodeImage(heic.toString('base64'))).toThrow(/HEIC/);
    try { decodeImage(heic.toString('base64')); } catch (e) { expect(e.status).toBe(415); }
  });

  it('lehnt Fremdes, Leeres und zu Großes ab', () => {
    expect(() => decodeImage(Buffer.from('hallo').toString('base64'))).toThrow(/JPEG, PNG oder WebP/);
    expect(() => decodeImage('')).toThrow();
    expect(() => decodeImage(42)).toThrow();
    const big = Buffer.concat([JPEG, Buffer.alloc(10 * 1024 * 1024)]);
    try { decodeImage(big.toString('base64')); throw new Error('nicht abgelehnt'); } catch (e) { expect(e.status).toBe(413); }
  });
});

describe('Transparenz erkennen', () => {
  it('erkennt PNG mit Alphakanal oder transparenter Palette', () => {
    expect(hasAlpha(png(6), 'png')).toBe(true);
    expect(hasAlpha(png(4), 'png')).toBe(true);
    expect(hasAlpha(png(3, 'tRNS'), 'png')).toBe(true);
    expect(hasAlpha(png(2), 'png')).toBe(false);
    expect(hasAlpha(png(3), 'png')).toBe(false);
  });

  it('erkennt WebP mit Alpha', () => {
    expect(hasAlpha(webp('VP8X', true), 'webp')).toBe(true);
    expect(hasAlpha(webp('VP8X', false), 'webp')).toBe(false);
    expect(hasAlpha(webp('VP8L', true), 'webp')).toBe(true);
    expect(hasAlpha(webp('VP8L', false), 'webp')).toBe(false);
    expect(hasAlpha(webp('VP8 ', false), 'webp')).toBe(false);
  });

  it('kennt bei JPEG keine Transparenz', () => {
    expect(hasAlpha(JPEG, 'jpg')).toBe(false);
  });
});

describe('Ablage unter uploads/tiktok', () => {
  let tmp;
  let files;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-tiktok-'));
    fs.mkdirSync(path.join(tmp, 'uploads'));
    files = createTiktokFiles({ uploadsDir: path.join(tmp, 'uploads'), trashDir: path.join(tmp, 'trash'), now: () => 1700000000000 });
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('legt Bilder eines Posts in dessen Ordner und findet sie wieder', () => {
    const url = files.savePostImage(POST, JPEG, 'jpg');
    expect(url).toMatch(/^\/uploads\/tiktok\/posts\/aaaaaaaaaaaaaaaa\/[a-f0-9]{16}\.jpg$/);
    expect(fs.readFileSync(files.pathOf(url)).equals(JPEG)).toBe(true);
  });

  it('gibt für fremde Pfade keinen Ort heraus', () => {
    for (const url of ['/uploads/aaaaaaaaaaaaaaaa.jpg', '/uploads/tiktok/posts/aaaaaaaaaaaaaaaa/../../x.jpg', 'C:/x.jpg', null]) {
      expect(files.pathOf(url)).toBeNull();
    }
  });

  it('kopiert ein Foto der Wunschliste in den Post', () => {
    fs.writeFileSync(path.join(tmp, 'uploads', 'bbbbbbbbbbbbbbbb.jpeg'), JPEG);
    const url = files.copyIntoPost(POST, '/uploads/bbbbbbbbbbbbbbbb.jpeg');
    expect(url).toMatch(/\.jpg$/);
    expect(fs.readFileSync(files.pathOf(url)).equals(JPEG)).toBe(true);
    expect(fs.existsSync(path.join(tmp, 'uploads', 'bbbbbbbbbbbbbbbb.jpeg'))).toBe(true);
    expect(files.copyIntoPost(POST, '/uploads/../wardrobe.db')).toBeNull();
    expect(files.copyIntoPost(POST, '/uploads/fehlt0000000000.jpg')).toBeNull();
  });

  it('legt Pool-Fotos und Freisteller ab', () => {
    const url = files.savePromi('cccccccccccccccc', JPEG, 'jpg');
    expect(url).toBe('/uploads/tiktok/promis/cccccccccccccccc.jpg');
    expect(files.cutoutTarget('cccccccccccccccc').url).toBe('/uploads/tiktok/promis/cccccccccccccccc-frei.webp');
  });

  it('verschiebt einen Post samt Ordner in den Papierkorb', () => {
    const url = files.savePostImage(POST, JPEG, 'jpg');
    files.trashPost(POST);
    expect(fs.existsSync(files.pathOf(url))).toBe(false);
    const moved = fs.readdirSync(path.join(tmp, 'trash'));
    expect(moved).toEqual([`1700000000000-tiktok-${POST}`]);
    expect(() => files.trashPost(POST)).not.toThrow();
    expect(() => files.trashPost('../x')).toThrow();
  });

  it('verschiebt einzelne Pool-Dateien in den Papierkorb', () => {
    const url = files.savePromi('cccccccccccccccc', JPEG, 'jpg');
    files.trashFile(url);
    expect(fs.existsSync(files.pathOf(url))).toBe(false);
    expect(fs.readdirSync(path.join(tmp, 'trash'))).toEqual(['1700000000000-cccccccccccccccc.jpg']);
  });
});
