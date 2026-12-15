// Shop-Links erkennen: Weidian, Taobao, Tmall und 1688, auch wenn sie in
// einem Agenten-Link stecken (KakoBuy, Superbuy, CNFans und andere). Liefert
// den Shop, die Artikelnummer (nur Ziffern) und eine einheitliche Adresse.
// Abgerufen wird damit nur der Weidian-Preis; die anderen Shops blocken
// automatische Abrufe.

const ID = /^\d{5,20}$/;
const WRAP_PARAMS = ['url', 'productLink', 'link', 'goodsUrl', 'itemUrl'];
const SHOP_TYPES = { weidian: 'weidian', wd: 'weidian', taobao: 'taobao', tb: 'taobao', tmall: 'tmall', '1688': '1688', ali_1688: '1688', alibaba: '1688' };

const canonical = {
  weidian: (id) => `https://weidian.com/item.html?itemID=${id}`,
  taobao: (id) => `https://item.taobao.com/item.htm?id=${id}`,
  tmall: (id) => `https://detail.tmall.com/item.htm?id=${id}`,
  1688: (id) => `https://detail.1688.com/offer/${id}.html`,
};

const make = (shop, id) => (ID.test(String(id ?? '')) ? { shop, id: String(id), url: canonical[shop](id) } : null);
const hostIs = (host, domain) => host === domain || host.endsWith(`.${domain}`);

function parse(input) {
  try {
    const u = new URL(String(input ?? '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
  } catch {
    return null;
  }
}

// Parameter aus Suche und Hash (manche Agenten nutzen #/…?productLink=).
// Der erste Treffer zählt.
function params(u) {
  const out = new Map();
  const add = (sp) => { for (const [k, v] of sp) if (!out.has(k)) out.set(k, v); };
  add(u.searchParams);
  const q = u.hash.indexOf('?');
  if (q >= 0) add(new URL(`http://x/?${u.hash.slice(q + 1)}`).searchParams);
  return { get: (k) => out.get(k) ?? null };
}

function direct(u) {
  const host = u.hostname.toLowerCase();
  const p = params(u);
  if (hostIs(host, 'weidian.com') || hostIs(host, 'youshop10.com')) return make('weidian', p.get('itemID') ?? p.get('itemId') ?? p.get('itemid'));
  if (hostIs(host, 'tmall.com') || hostIs(host, 'tmall.hk')) return make('tmall', p.get('id'));
  if (hostIs(host, 'taobao.com')) {
    const m = u.pathname.match(/\/item\/(\d+)\.htm/);
    return make('taobao', p.get('id') ?? m?.[1]);
  }
  if (hostIs(host, '1688.com')) return make('1688', u.pathname.match(/\/offer\/(\d+)\.html/)?.[1]);
  return null;
}

// Manche Agenten kodieren den Shop-Link doppelt (%253A statt %3A).
function decodedTwice(inner) {
  if (/^https?:\/\//i.test(inner)) return null;
  try { return decodeURIComponent(inner); } catch { return null; }
}

// Agenten mit eigenen Pfaden: bbdbuy /goods/WEIDIAN/<id>, cssbuy
// item-micro-<id>.html (Weidian), item-1688-<id>.html, item-<id>.html (Taobao).
function agentPath(u) {
  const goods = u.pathname.match(/\/(?:product|goods)\/(weidian|taobao|tmall|1688)\/(\d+)/i);
  if (goods) return make(SHOP_TYPES[goods[1].toLowerCase()], goods[2]);
  const css = u.pathname.match(/\/item-(?:(micro|1688)-)?(\d+)\.html$/i);
  if (css) return make(css[1] ? SHOP_TYPES[css[1].toLowerCase() === 'micro' ? 'wd' : '1688'] : 'taobao', css[2]);
  return null;
}

function wrapped(u, depth) {
  const p = params(u);
  for (const key of WRAP_PARAMS) {
    const inner = p.get(key);
    if (inner) {
      const hit = shopLinkOf(inner, depth + 1) ?? shopLinkOf(decodedTwice(inner), depth + 1);
      if (hit) return hit;
    }
  }
  const type = SHOP_TYPES[String(p.get('shop_type') ?? p.get('platform') ?? '').toLowerCase()];
  if (type) return make(type, p.get('id') ?? p.get('itemID'));
  // loongbuy: ?weidian=<id> oder ?taobao=<id>
  for (const shop of ['weidian', 'taobao', 'tmall', '1688']) if (p.get(shop)) return make(shop, p.get(shop));
  return agentPath(u);
}

export function shopLinkOf(input, depth = 0) {
  if (depth > 2) return null;
  const u = parse(input);
  if (!u) return null;
  return direct(u) ?? wrapped(u, depth);
}

// Aus allen Links eines Teils den besten für den Preis: Weidian zuerst
// (lässt sich lesen), dann die übrigen Shops in der Reihenfolge der Links.
export function bestShopLink(links) {
  const found = (Array.isArray(links) ? links : []).map((l) => shopLinkOf(l)).filter(Boolean);
  return found.find((f) => f.shop === 'weidian') ?? found[0] ?? null;
}

// Steht derselbe Artikel schon auf der Wunschliste? Ja, wenn ein Eintrag ihn
// als Quelle hat oder einen Link auf ihn trägt (etwa aus einem gemerkten Album
// oder über einen Agenten).
export function findShopEntry(entries, hit) {
  return (entries ?? []).find((h) => (h.source?.kind === hit.shop && h.source?.itemId === hit.id)
    || (h.links ?? []).some((l) => shopLinkOf(l)?.url === hit.url)) ?? null;
}
