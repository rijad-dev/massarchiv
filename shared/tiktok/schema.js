// Prüfung an der Grenze: Folien, die der Browser für einen Entwurf schickt.
// Übernommen werden nur bekannte Felder; Bildpfade müssen im Ordner dieses
// Posts liegen, damit nie eine fremde Datei auf der Leinwand landet.

export const ID = /^[a-f0-9]{16}$/;
export const SHOPS = ['weidian', 'taobao', 'tmall', '1688'];
export const CARD_SOURCES = ['wunschliste', 'weidian', 'hand'];
export const MAX_FINDS = 34;
export const MAX_TITLE = 120;

const POST_FILE = /^\/uploads\/tiktok\/posts\/([a-f0-9]{16})\/[a-f0-9]{16}\.(jpg|png|webp)$/;
const PROMI_FILE = /^\/uploads\/tiktok\/promis\/[a-f0-9]{16}(-frei)?\.(jpg|png|webp)$/;
const ITEM = /^\d{5,20}$/;

export function isPostFile(url, postId) {
  const m = String(url ?? '').match(POST_FILE);
  return Boolean(m) && (postId === undefined || m[1] === postId);
}

export const isPromiFile = (url) => PROMI_FILE.test(String(url ?? ''));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const unit = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

function cleanLink(link, errors, at) {
  if (link === null || link === undefined) return null;
  if (!isObj(link)) return void errors.push(`${at}: Link ungültig.`);
  const input = typeof link.input === 'string' ? link.input.trim() : '';
  if (!input || input.length > 2000) errors.push(`${at}: Link fehlt oder ist zu lang.`);
  if (!SHOPS.includes(link.shop)) errors.push(`${at}: Unbekannter Shop.`);
  if (!ITEM.test(String(link.itemId ?? ''))) errors.push(`${at}: Ungültige Artikelnummer.`);
  if (typeof link.url !== 'string' || !link.url.startsWith('https://') || link.url.length > 300) errors.push(`${at}: Ungültige Shop-Adresse.`);
  return { input, shop: link.shop, itemId: String(link.itemId ?? ''), url: link.url };
}

function cleanCard(card, postId, errors, at) {
  if (card === null || card === undefined) return null;
  if (!isObj(card)) return void errors.push(`${at}: Karte ungültig.`);
  if (card.photo !== null && card.photo !== undefined && !isPostFile(card.photo, postId)) errors.push(`${at}: Produktfoto gehört nicht zu diesem Post.`);
  const price = card.price === null || card.price === undefined || card.price === '' ? null : card.price;
  if (price !== null && !(typeof price === 'number' && Number.isFinite(price) && price >= 0 && price <= 1_000_000)) errors.push(`${at}: Ungültiger Preis.`);
  const title = typeof card.title === 'string' ? card.title.trim() : '';
  if (title.length > MAX_TITLE) errors.push(`${at}: Titel zu lang (höchstens ${MAX_TITLE} Zeichen).`);
  if (!unit(card.x) || !unit(card.y)) errors.push(`${at}: Lage der Karte ungültig.`);
  if (!(typeof card.angle === 'number' && Math.abs(card.angle) <= 10)) errors.push(`${at}: Neigung der Karte ungültig.`);
  if (!CARD_SOURCES.includes(card.source)) errors.push(`${at}: Unbekannte Quelle der Karte.`);
  return { photo: card.photo ?? null, price, title, x: card.x, y: card.y, angle: card.angle, source: card.source };
}

// Liefert { ok, slides, errors }. slides sind bereinigte Kopien.
export function cleanSlides(input, postId) {
  const errors = [];
  if (!Array.isArray(input)) return { ok: false, slides: [], errors: ['Folien fehlen.'] };
  if (input.length > MAX_FINDS) errors.push(`Höchstens ${MAX_FINDS} Funde pro Post.`);
  const ids = new Set();
  const slides = input.slice(0, MAX_FINDS + 1).map((s, i) => {
    const at = `Fund ${i + 1}`;
    if (!isObj(s)) {
      errors.push(`${at}: ungültig.`);
      return null;
    }
    if (!ID.test(String(s.id ?? ''))) errors.push(`${at}: ungültige id.`);
    else if (ids.has(s.id)) errors.push(`${at}: doppelt.`);
    ids.add(s.id);
    if (s.image !== null && s.image !== undefined && !isPostFile(s.image, postId)) errors.push(`${at}: Bild gehört nicht zu diesem Post.`);
    const focus = s.focus === undefined ? { x: 0.5, y: 0.5 } : s.focus;
    if (!isObj(focus) || !unit(focus.x) || !unit(focus.y)) errors.push(`${at}: Bildausschnitt ungültig.`);
    return {
      id: s.id,
      image: s.image ?? null,
      focus: isObj(focus) ? { x: focus.x, y: focus.y } : { x: 0.5, y: 0.5 },
      link: cleanLink(s.link, errors, at),
      card: cleanCard(s.card, postId, errors, at),
    };
  });
  return { ok: errors.length === 0, slides: errors.length ? [] : slides, errors };
}
