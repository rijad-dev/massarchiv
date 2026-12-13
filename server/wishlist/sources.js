// Quellen der Wunschliste: Woher ein Eintrag Titel, Text, Links und Fotos
// bekommt. Jede Quelle kann lesen (read) und ein Foto in einer Größe holen
// (photo: 'small' als Vorschau für die KI, 'medium' zum Speichern, 'big' zum
// scharfen Auslesen). Der Ablauf danach ist für alle gleich (importer.js).
//   yupoo   Album über den Yupoo-Client (mit Cache und Drossel)
//   weidian Artikel über Weidians öffentliche Schnittstellen, Fotos nur vom
//           Weidian-Bildserver
// Einträge der Browser-Erweiterung bringen ihre Fotos schon mit und brauchen
// keine Quelle zum Lesen.

import { photoVariant } from '../../shared/yupoo.js';
import { mergeLinks, extractShopLinks } from '../../shared/links.js';
import { parseAlbum } from '../yupoo/parse.js';
import { fetchWeidianItem, weidianPhoto } from '../prices/weidian.js';
import { sniffImageType } from '../uploads.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_IMAGE = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export class ImportError extends Error {
  constructor(message, status = 400, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Ein Foto von einer festen Adresse laden: keine Weiterleitungen, 15 s,
// höchstens 8 MB, und es muss wirklich JPEG, PNG oder WebP sein.
export async function fetchImage(url, { fetchImpl = fetch, referer } = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      redirect: 'error',
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', ...(referer ? { Referer: referer } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ImportError(error?.name === 'TimeoutError' ? 'Der Bildserver antwortet gerade nicht.' : 'Der Bildserver ist nicht erreichbar.', 504);
  }
  if (!response.ok) throw new ImportError(`Der Bildserver antwortete mit ${response.status}.`, 502);
  if (Number(response.headers?.get?.('content-length')) > MAX_IMAGE) throw new ImportError('Das Foto ist zu groß.', 502);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_IMAGE) throw new ImportError('Das Foto ist zu groß.', 502);
  const type = sniffImageType(buffer);
  if (!type) throw new ImportError('Das Foto ist kein JPEG, PNG oder WebP.', 502);
  return { buffer, type, mime: MIME[type] };
}

const realWeidian = {
  getItem: (id) => fetchWeidianItem(id),
  getPhoto: (url) => fetchImage(url, { referer: 'https://weidian.com/' }),
};

export function createSources({ yupoo, weidian = realWeidian }) {
  return {
    yupoo: {
      async read(e) {
        const page = await yupoo.getPage(e.source.url);
        const album = parseAlbum(page.html, page.url);
        if (!album.photos.length) throw new ImportError('Im Album sind keine Fotos.', 422);
        return {
          title: album.title,
          description: album.description,
          links: mergeLinks(album.links, extractShopLinks(album.description)),
          photoUrls: album.photos.map((p) => p.big),
        };
      },
      async photo(url, variant) {
        const p = await yupoo.getPhoto(photoVariant(url, variant));
        return { buffer: p.buffer, type: p.type, mime: p.mime };
      },
    },
    weidian: {
      async read(e) {
        const item = await weidian.getItem(e.source.itemId);
        return {
          title: item.title,
          description: item.text,
          links: [],
          photoUrls: item.photos,
          price: item.cny ? { cny: item.cny, source: 'weidian' } : null,
        };
      },
      async photo(url, variant) {
        const target = weidianPhoto(url, variant);
        if (!target) throw new ImportError('Nur Fotos von Weidian können geladen werden.', 400);
        return weidian.getPhoto(target);
      },
    },
  };
}
