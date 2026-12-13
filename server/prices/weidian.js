// Weidian über Weidians öffentliche Artikel-Schnittstellen: Preis (Haul) und
// ganzer Artikel mit Titel, Text und Fotos (Link einfügen). Feste Adressen,
// Artikelnummer nur aus Ziffern, keine Weiterleitungen, 15 s und höchstens
// 1 MB. Weidian rechnet in Fen (1/100 ¥). Mit Größe zählt der Preis der
// passenden Variante, sonst der niedrigste.

const ENDPOINT = 'https://thor.weidian.com/detail/getItemSkuInfo/1.0';
const DESC_ENDPOINT = 'https://thor.weidian.com/detail/getDetailDesc/1.0';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 15_000;
const ID = /^\d{5,20}$/;

export class PriceError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function weidianUrl(itemId) {
  if (!ID.test(String(itemId ?? ''))) throw new PriceError('Ungültige Weidian-Artikelnummer.', 400);
  return `${ENDPOINT}?param=${encodeURIComponent(JSON.stringify({ itemId: String(itemId) }))}`;
}

const fen = (v) => (Number.isFinite(v) && v > 0 && v < 1e8 ? v / 100 : null);
const tokens = (s) => String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Passt eine Variante zur Größe? Ganz gleich, oder die Größe steht als
// eigenes Wort im Variantennamen („黑色 XL“, „M码“).
function matchesSize(title, size) {
  const want = String(size ?? '').trim().toLowerCase();
  if (!want) return false;
  const have = String(title ?? '').trim().toLowerCase();
  if (have === want) return true;
  const w = tokens(want);
  return w.length > 0 && w.every((t) => tokens(have).includes(t));
}

export function readWeidian(json, { size } = {}) {
  if (json?.status?.code !== 0 || !json.result) throw new PriceError('Weidian kennt den Artikel nicht (mehr).', 404);
  const r = json.result;
  const skus = (r.skuInfos ?? []).map((s) => s?.skuInfo ?? s).filter(Boolean);
  const hit = size ? skus.find((s) => matchesSize(s.title, size)) : null;
  const cny = hit ? (fen(hit.discountPrice) ?? fen(hit.originalPrice)) : (fen(r.itemDiscountLowPrice) ?? fen(r.itemOriginalLowPrice));
  if (!cny) throw new PriceError('Weidian nennt für diesen Artikel keinen Preis.', 502);
  return { cny: Math.round(cny * 100) / 100, sku: hit ? String(hit.title).slice(0, 80) : null, title: String(r.itemTitle ?? '').slice(0, 200) };
}

async function getJson(url, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', Referer: 'https://weidian.com/' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new PriceError(error?.name === 'TimeoutError' ? 'Weidian antwortet gerade nicht.' : 'Weidian ist nicht erreichbar.', 504);
  }
  if (!response.ok) throw new PriceError(`Weidian antwortete mit ${response.status}.`, 502);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new PriceError('Antwort von Weidian ist zu groß.', 502);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new PriceError('Weidian lieferte keine lesbaren Daten.', 502);
  }
  return json;
}

export async function fetchWeidianPrice(itemId, { size, fetchImpl = fetch } = {}) {
  return readWeidian(await getJson(weidianUrl(itemId), fetchImpl), { size });
}

// Fotos nur vom Weidian-Bildserver, nur https. Er verkleinert per ?w=.
const PHOTO_WIDTH = { small: 320, medium: 1000, big: 1600 };

export function isWeidianImage(url) {
  try {
    const u = new URL(String(url ?? ''));
    return u.protocol === 'https:' && (u.hostname === 'geilicdn.com' || u.hostname.endsWith('.geilicdn.com')) && !u.username && !u.password;
  } catch {
    return false;
  }
}

export function weidianPhoto(url, variant) {
  if (!isWeidianImage(url)) return null;
  const u = new URL(url);
  u.search = '';
  u.searchParams.set('w', String(PHOTO_WIDTH[variant] ?? PHOTO_WIDTH.medium));
  return u.toString();
}

// Ganzer Artikel: Titel und Preis aus den Varianten, Text und Fotos aus der
// Beschreibung (Typ 1 Text, Typ 2 Bild; Hinweisblöcke des Shops bleiben weg).
export function readWeidianItem(sku, desc) {
  if (sku?.status?.code !== 0 || !sku.result) throw new PriceError('Weidian kennt den Artikel nicht (mehr).', 404);
  const r = sku.result;
  const blocks = desc?.status?.code === 0 ? desc.result?.item_detail?.desc_content ?? [] : [];
  const photos = [];
  const add = (u) => { if (isWeidianImage(u) && !photos.includes(u)) photos.push(u); };
  add(r.itemMainPic);
  for (const b of blocks) if (b?.type === 2) add(b.url);
  const text = blocks.filter((b) => b?.type === 1 && typeof b.text === 'string').map((b) => b.text.trim()).filter(Boolean).join('\n').slice(0, 3000);
  const cny = fen(r.itemDiscountLowPrice) ?? fen(r.itemOriginalLowPrice);
  return { title: String(r.itemTitle ?? '').trim().slice(0, 300), cny: cny ? Math.round(cny * 100) / 100 : null, text, photos: photos.slice(0, 80) };
}

export async function fetchWeidianItem(itemId, { fetchImpl = fetch } = {}) {
  const sku = await getJson(weidianUrl(itemId), fetchImpl);
  const desc = await getJson(`${DESC_ENDPOINT}?param=${encodeURIComponent(JSON.stringify({ vItemId: String(itemId) }))}`, fetchImpl).catch(() => null);
  return readWeidianItem(sku, desc);
}
