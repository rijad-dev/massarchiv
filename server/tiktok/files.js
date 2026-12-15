// Dateien der TikTok-Slides unter uploads/tiktok/: promis/ für den Pool,
// posts/<id>/ für Hintergründe und Produktfotos eines Posts. Ausgeliefert
// werden sie über das bestehende /uploads. Das Aufräumen verwaister Uploads
// schaut nur auf Dateien direkt in uploads/ und lässt diesen Ordner in Ruhe.
// Weg kommt nie etwas: Es wandert nach uploads-trash/.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sniffImageType } from '../uploads.js';
import { isPostFile, isPromiFile, ID } from '../../shared/tiktok/schema.js';
import { httpError } from '../routes/respond.js';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const UPLOAD = /^\/uploads\/([A-Za-z0-9_-]+)\.(jpg|jpeg|png|webp)$/;
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'avif']);

const newName = () => crypto.randomBytes(8).toString('hex');

function isHeif(buffer) {
  return buffer.length >= 12 && buffer.toString('latin1', 4, 8) === 'ftyp' && HEIF_BRANDS.has(buffer.toString('latin1', 8, 12));
}

// Base64 (mit oder ohne data:-Präfix) → { buffer, type }. Fehler mit Status.
export function decodeImage(data) {
  if (typeof data !== 'string' || !data) throw httpError(400, 'Bilddaten fehlen.');
  const m = data.match(/^data:[a-z]+\/[a-z0-9+.-]+;base64,(.+)$/is);
  const b64 = m ? m[1] : data;
  if (b64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 8) throw httpError(413, 'Bild zu groß (höchstens 10 MB).');
  const buffer = Buffer.from(b64, 'base64');
  if (!buffer.length) throw httpError(400, 'Ungültige Bilddaten.');
  if (buffer.length > MAX_IMAGE_BYTES) throw httpError(413, 'Bild zu groß (höchstens 10 MB).');
  if (isHeif(buffer)) throw httpError(415, 'iPhone-Fotos im HEIC-Format kann der Browser nicht zeichnen. Bitte als JPEG schicken (iPhone: Einstellungen › Fotos › Auf Mac oder PC übertragen: Automatisch).');
  const type = sniffImageType(buffer);
  if (!type) throw httpError(415, 'Nur JPEG, PNG oder WebP sind erlaubt.');
  return { buffer, type };
}

// Hat das Bild schon einen transparenten Hintergrund (etwa „Motiv kopieren“
// auf dem iPhone)? Dann braucht es kein Freistellen.
export function hasAlpha(buffer, type) {
  if (type === 'png') {
    const colorType = buffer[25];
    if (colorType === 4 || colorType === 6) return true;
    if (colorType !== 3) return false;
    let at = 8;
    while (at + 8 <= buffer.length) {
      const len = buffer.readUInt32BE(at);
      const chunk = buffer.toString('ascii', at + 4, at + 8);
      if (chunk === 'tRNS') return true;
      if (chunk === 'IDAT' || chunk === 'IEND') return false;
      at += 12 + len;
    }
    return false;
  }
  if (type === 'webp' && buffer.length >= 21) {
    const kind = buffer.toString('ascii', 12, 16);
    if (kind === 'VP8X') return (buffer[20] & 0x10) !== 0;
    if (kind === 'VP8L' && buffer.length >= 25) return ((buffer.readUInt32LE(21) >>> 28) & 1) === 1;
  }
  return false;
}

export function createTiktokFiles({ uploadsDir, trashDir, now = () => Date.now() }) {
  const root = path.join(uploadsDir, 'tiktok');
  const promisDir = path.join(root, 'promis');

  function postDir(postId) {
    if (!ID.test(String(postId ?? ''))) throw httpError(400, 'Ungültiger Post.');
    return path.join(root, 'posts', postId);
  }

  function write(dir, name, buffer) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), buffer);
  }

  function savePostImage(postId, buffer, type) {
    const name = `${newName()}.${type}`;
    write(postDir(postId), name, buffer);
    return `/uploads/tiktok/posts/${postId}/${name}`;
  }

  // Eine Datei der Wunschliste (direkt in uploads/) in den Post kopieren, damit
  // der Post auch dann vollständig bleibt, wenn der Eintrag später geht.
  function copyIntoPost(postId, uploadUrl) {
    const m = String(uploadUrl ?? '').match(UPLOAD);
    if (!m) return null;
    const source = path.join(uploadsDir, `${m[1]}.${m[2]}`);
    if (!fs.existsSync(source)) return null;
    const type = m[2] === 'jpeg' ? 'jpg' : m[2];
    return savePostImage(postId, fs.readFileSync(source), type);
  }

  function savePromi(id, buffer, type) {
    if (!ID.test(String(id ?? ''))) throw httpError(400, 'Ungültiges Foto.');
    write(promisDir, `${id}.${type}`, buffer);
    return `/uploads/tiktok/promis/${id}.${type}`;
  }

  function cutoutTarget(id) {
    if (!ID.test(String(id ?? ''))) throw httpError(400, 'Ungültiges Foto.');
    fs.mkdirSync(promisDir, { recursive: true });
    return { url: `/uploads/tiktok/promis/${id}-frei.webp`, file: path.join(promisDir, `${id}-frei.webp`) };
  }

  function pathOf(url) {
    if (!isPostFile(url) && !isPromiFile(url)) return null;
    return path.join(uploadsDir, url.slice('/uploads/'.length));
  }

  function moveToTrash(from, name) {
    if (!fs.existsSync(from)) return;
    fs.mkdirSync(trashDir, { recursive: true });
    fs.renameSync(from, path.join(trashDir, `${now()}-${name}`));
  }

  return {
    root,
    savePostImage,
    copyIntoPost,
    savePromi,
    cutoutTarget,
    pathOf,
    trashPost: (postId) => moveToTrash(postDir(postId), `tiktok-${postId}`),
    trashFile: (url) => {
      const file = pathOf(url);
      if (file) moveToTrash(file, path.basename(file));
    },
  };
}
