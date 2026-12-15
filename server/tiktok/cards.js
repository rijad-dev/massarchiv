// Produktkarte eines Funds aus einem eingefügten Link.
//
// 1. Steht der Artikel auf der Wunschliste, kommen Foto, Preis und Name von dort
//    (das Foto wird in den Post kopiert, damit er auch ohne den Eintrag bleibt).
// 2. Weidian liest der Server selbst: Titel, Preis und Hauptfoto.
// 3. Taobao, Tmall und 1688 lassen nur einen echten Browser hinein: Die Karte
//    bleibt leer, die Seite bietet „Im Browser öffnen“ und nimmt einen
//    eingefügten Screenshot. Das gilt auch, wenn Weidian nicht antwortet.
// In der Beschreibung steht immer der eingegebene Link (etwa der Agenten-Link).

import { resolveLink } from '../wishlist/resolve.js';
import { fetchImage } from '../wishlist/sources.js';
import { fetchWeidianItem, weidianPhoto } from '../prices/weidian.js';
import { findShopEntry } from '../../shared/shops.js';
import { priceOf } from '../../shared/haul.js';
import { MAX_TITLE } from '../../shared/tiktok/schema.js';
import { httpError } from '../routes/respond.js';

const realWeidian = {
  getItem: (id) => fetchWeidianItem(id),
  getPhoto: (url) => fetchImage(url, { referer: 'https://weidian.com/' }),
};

const NOT_PRODUCT = new Set(['freigestellt', 'tabelle', 'etikett']);

// Das Produktfoto eines Wunschlisten-Eintrags: das Original hinter dem
// freigestellten Titelbild, sonst das Titelbild, sonst das erste Galeriefoto.
export function productPhotoOf(entry) {
  const images = entry?.images ?? [];
  const cut = images.find((i) => i?.kind === 'freigestellt' && i.url === entry.thumbnail);
  if (cut?.from) return cut.from;
  if (entry?.thumbnail && !cut) return entry.thumbnail;
  return images.find((i) => i?.url && !NOT_PRODUCT.has(i.kind))?.url ?? null;
}

const manual = (link, extra = {}) => ({
  link,
  card: { photo: null, price: null, title: '', source: 'hand' },
  needsBrowser: true,
  openUrl: link.input,
  ...extra,
});

export function createCards({ store, files, resolve = resolveLink, weidian = realWeidian }) {
  async function fromLink({ postId, text }) {
    const hit = await resolve(text);
    if (!hit) throw httpError(400, 'Diesen Link kenne ich nicht. Es gehen Weidian, Taobao, Tmall und 1688, auch über Agenten wie KakoBuy.');
    if (hit.kind !== 'shop') throw httpError(400, 'Bitte den Shop-Link einfügen (Weidian, Taobao, Tmall oder 1688), kein Yupoo-Album.');
    const link = { input: String(hit.input ?? text).trim().slice(0, 2000), shop: hit.shop, itemId: hit.id, url: hit.url };

    const entry = findShopEntry(await store.getHistory(), hit);
    const copied = entry ? files.copyIntoPost(postId, productPhotoOf(entry)) : null;
    if (entry && copied) {
      const title = [entry.brand, entry.name].map((s) => String(s ?? '').trim()).filter(Boolean).join(' ').slice(0, MAX_TITLE);
      return { link, card: { photo: copied, price: priceOf(entry)?.cny ?? null, title, source: 'wunschliste' } };
    }

    if (hit.shop !== 'weidian') return manual(link);
    try {
      const item = await weidian.getItem(hit.id);
      const main = weidianPhoto(item.photos?.[0], 'medium');
      const img = main ? await weidian.getPhoto(main) : null;
      return {
        link,
        card: {
          photo: img ? files.savePostImage(postId, img.buffer, img.type) : null,
          price: Number.isFinite(item.cny) ? item.cny : null,
          title: String(item.title ?? '').trim().slice(0, MAX_TITLE),
          source: 'weidian',
        },
      };
    } catch (error) {
      return manual(link, { notice: `Weidian: ${error.message}` });
    }
  }

  return { fromLink };
}
