// Bild-Uploads und das Aufräumen verwaister Dateien.
//
// Der Dateityp wird an den ersten Bytes erkannt, nicht an der Angabe des
// Clients. Verwaiste Dateien werden nie gelöscht, sondern nach uploads-trash/
// verschoben (Schutz vor Datenverlust, falls der Server einmal gegen eine
// leere oder fremde Datenbank läuft). Frische Dateien (5 Minuten) bleiben
// unangetastet, weil die referenzierende Zeile erst kurz nach dem Upload kommt.
// Unterordner bleiben immer liegen: uploads/tiktok/ verwalten die TikTok-Slides
// selbst (server/tiktok/files.js).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const CLEANUP_GRACE_MS = 5 * 60 * 1000;

export function sniffImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export function createUploads({ uploadsDir, trashDir, store }) {
  fs.mkdirSync(uploadsDir, { recursive: true });

  function handleUpload(req, res) {
    try {
      let data = req.body?.data;
      if (typeof data !== 'string' || !data) return res.status(400).json({ error: 'Bilddaten fehlen.' });
      const m = data.match(/^data:image\/[a-z+.-]+;base64,(.+)$/s);
      if (m) data = m[1];
      const buffer = Buffer.from(data, 'base64');
      if (!buffer.length) return res.status(400).json({ error: 'Ungültige Bilddaten.' });
      if (buffer.length > MAX_UPLOAD_BYTES) return res.status(400).json({ error: 'Bild zu groß (höchstens 10 MB).' });
      const ext = sniffImageType(buffer);
      if (!ext) return res.status(400).json({ error: 'Nur JPEG, PNG oder WebP sind erlaubt.' });
      const name = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(uploadsDir, name), buffer);
      return res.json({ url: `/uploads/${name}` });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  async function cleanupOrphans() {
    try {
      const [wardrobe, history, trash] = await Promise.all([store.getWardrobe(), store.getHistory(), store.getTrash()]);
      const referenced = new Set();
      for (const entity of [...wardrobe, ...history, ...trash]) {
        for (const url of [...(entity.images || []).flatMap((i) => [i?.url, i?.thumb]), entity.thumbnail]) {
          if (typeof url === 'string' && url.startsWith('/uploads/')) referenced.add(path.basename(url));
        }
      }
      const now = Date.now();
      for (const file of fs.readdirSync(uploadsDir)) {
        if (referenced.has(file)) continue;
        try {
          const filePath = path.join(uploadsDir, file);
          const stat = fs.statSync(filePath);
          if (!stat.isFile() || now - stat.mtimeMs < CLEANUP_GRACE_MS) continue;
          fs.mkdirSync(trashDir, { recursive: true });
          fs.renameSync(filePath, path.join(trashDir, `${now}-${file}`));
        } catch { /* bestmöglich */ }
      }
    } catch (error) {
      console.error('Upload-Aufräumen fehlgeschlagen:', error.message);
    }
  }

  return { handleUpload, cleanupOrphans };
}
