// Weidian-Preis über Weidians öffentliche Artikel-Schnittstelle. Feste
// Adresse, Artikelnummer nur aus Ziffern, keine Weiterleitungen, 15 s und
// höchstens 1 MB. Weidian rechnet in Fen (1/100 ¥). Mit Größe zählt der
// Preis der passenden Variante, sonst der niedrigste.

const ENDPOINT = 'https://thor.weidian.com/detail/getItemSkuInfo/1.0';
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

export async function fetchWeidianPrice(itemId, { size, fetchImpl = fetch } = {}) {
  const url = weidianUrl(itemId);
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
  return readWeidian(json, { size });
}
