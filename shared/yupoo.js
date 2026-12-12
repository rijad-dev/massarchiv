// Yupoo-Adressen: Seller und Alben erkennen, vereinheitlichen und streng
// gegen Täuschungen prüfen (fremde Hosts, Zugangsdaten, Ports). Dazu der
// Preis aus dem Albumtitel und die Größen-Varianten der Fotos.
//
// Seller-Seiten: https://<seller>.x.yupoo.com/… oder alt
// https://x.yupoo.com/photos/<seller>/…; Fotos liegen auf photo.yupoo.com.

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Yupoo-eigene Unterseiten, keine Seller.
const RESERVED = new Set(['www', 'help', 'm', 'api', 's', 'photo', 'h5', 'x', 'pic', 'static']);
const ALBUM = /\/albums\/(\d{1,20})(?:[/?#]|$)/;

export function sellerUrl(seller) {
  return `https://${seller}.x.yupoo.com/`;
}

export function albumUrl(seller, albumId) {
  return `https://${seller}.x.yupoo.com/albums/${albumId}?uid=1`;
}

export function albumIdOf(pathOrUrl) {
  const m = String(pathOrUrl ?? '').match(ALBUM);
  return m ? m[1] : null;
}

function toUrl(input) {
  if (typeof input !== 'string') return null;
  let raw = input.trim();
  if (!raw) return null;
  if (raw.startsWith('//')) raw = `https:${raw}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password || u.port) return null;
    return u;
  } catch {
    return null;
  }
}

// Seller und Pfad aus einer Yupoo-Adresse, oder null.
function sellerAndPath(u) {
  const host = u.hostname.toLowerCase();
  let seller = null;
  let path = u.pathname;
  const sub = host.match(/^([a-z0-9-]+)\.x\.yupoo\.com$/);
  if (sub) {
    seller = sub[1];
  } else if (host === 'x.yupoo.com') {
    const p = path.match(/^\/photos\/([A-Za-z0-9-]+)(\/.*)?$/);
    if (!p) return null;
    seller = p[1].toLowerCase();
    path = p[2] || '/';
  } else {
    return null;
  }
  if (!LABEL.test(seller) || RESERVED.has(seller)) return null;
  return { seller, path };
}

// Liefert { kind: 'seller'|'album', seller, albumId, url } oder null.
export function parseYupooUrl(input) {
  const u = toUrl(input);
  const sp = u && sellerAndPath(u);
  if (!sp) return null;
  const albumId = albumIdOf(sp.path);
  if (albumId) return { kind: 'album', seller: sp.seller, albumId, url: albumUrl(sp.seller, albumId) };
  return { kind: 'seller', seller: sp.seller, albumId: null, url: sellerUrl(sp.seller) };
}

// Pfad einer Seller-Seite in der Leinwand (eigener Port, /y/<seller>/…).
// Gilt für <seller>.x.yupoo.com und die alte Form x.yupoo.com/photos/<seller>.
export function canvasPath(input) {
  const u = toUrl(input);
  const sp = u && sellerAndPath(u);
  return sp ? `/y/${sp.seller}${sp.path}${u.search}` : null;
}

const PRICE_PATTERNS = [
  /[￥¥]\s*(\d{1,6}(?:[.,]\d{1,2})?)/,
  /(?:rmb|cny)\s*(\d{1,6}(?:[.,]\d{1,2})?)/i,
  /(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:元|[￥¥]|rmb\b|cny\b)/i,
];

export function priceFromTitle(title) {
  const text = String(title ?? '');
  for (const re of PRICE_PATTERNS) {
    const m = text.match(re);
    if (m) {
      const amount = Number(m[1].replace(',', '.'));
      if (Number.isFinite(amount) && amount > 0) return { amount, currency: 'CNY' };
    }
  }
  return null;
}

export function formatPrice(price) {
  if (!price || !Number.isFinite(price.amount)) return '';
  return `¥${String(price.amount).replace('.', ',')}`;
}

const PHOTO_PATH = /^(\/[A-Za-z0-9_.~%-]+){3,}$/;

export function isYupooPhotoUrl(input) {
  if (typeof input !== 'string' || !input.startsWith('https://')) return false;
  try {
    const u = new URL(input);
    return u.hostname === 'photo.yupoo.com' && !u.port && !u.username && !u.password && !u.search && PHOTO_PATH.test(u.pathname);
  } catch {
    return false;
  }
}

// Yupoo legt jedes Foto in mehreren Größen ab: small, medium, big, square
// (und das Original unter einem eigenen Namen). Alle teilen den Ordner.
export function photoVariant(input, variant) {
  const url = typeof input === 'string' && input.startsWith('//') ? `https:${input}` : input;
  if (!isYupooPhotoUrl(url)) return null;
  const u = new URL(url);
  const parts = u.pathname.split('/');
  parts[parts.length - 1] = `${variant}.jpg`;
  return `https://photo.yupoo.com${parts.join('/')}`;
}
