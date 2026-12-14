// Seller-Liste: Links aus beliebig eingefügtem Text erkennen (Yupoo-Seller
// und andere Shop-Links), neue Seller anlegen, Doppelte überspringen,
// höchstens sechs Favoriten, Suche, Schlagworte und Sortierung.

import { parseYupooUrl, sellerUrl } from './yupoo.js';
import { foldText, matchesQuery } from './filter.js';

export const MAX_FAVORITES = 6;
export const MAX_TAGS = 12;

// Trennt an Leerraum und typischen Satzzeichen um Links herum.
const TOKEN = /[^\s,;<>"'„“”«»()[\]{}]+/g;
const TRAILING = /[.,;:!?)\]}>。，；！？]+$/;
// Host ohne Schema: name.tld, die Endung mit mindestens zwei Buchstaben
// (sonst würde „z.B.“ zum Link).
const BARE_HOST = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]|$)/i;

function asHttpUrl(token) {
  let raw = token.replace(TRAILING, '');
  if (!/^https?:\/\//i.test(raw)) {
    if (!BARE_HOST.test(raw)) return null;
    raw = `https://${raw}`;
  }
  try {
    const u = new URL(raw);
    if (u.username || u.password || (u.protocol !== 'https:' && u.protocol !== 'http:')) return null;
    return u;
  } catch {
    return null;
  }
}

// Liefert { sellers: [{ kind, seller, url, host }], links: [{ kind, url, host }], invalid: [...] }.
export function parseSellerLinks(text) {
  const sellers = [];
  const links = [];
  const invalid = [];
  const seen = new Set();
  for (const token of String(text ?? '').match(TOKEN) ?? []) {
    if (!token.includes('.')) continue;
    const y = parseYupooUrl(token.replace(TRAILING, ''));
    if (y) {
      const url = sellerUrl(y.seller);
      if (!seen.has(url)) {
        seen.add(url);
        sellers.push({ kind: 'yupoo', seller: y.seller, url, host: `${y.seller}.x.yupoo.com` });
      }
      continue;
    }
    if (/(^|[/.])yupoo\.com/i.test(token)) {
      invalid.push(token.replace(TRAILING, ''));
      continue;
    }
    const u = asHttpUrl(token);
    if (!u) continue;
    const url = u.toString();
    if (!seen.has(url)) {
      seen.add(url);
      links.push({ kind: 'link', url, host: u.hostname.replace(/^www\./, '') });
    }
  }
  return { sellers, links, invalid };
}

function newId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function newSeller(parsed, now = new Date().toISOString()) {
  return {
    id: newId(),
    url: parsed.url,
    host: parsed.host,
    kind: parsed.kind,
    name: parsed.kind === 'yupoo' ? parsed.seller : parsed.host,
    tags: [],
    note: '',
    favorite: false,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: null,
  };
}

// Fügt nur Seller hinzu, deren Adresse noch nicht in der Liste steht.
export function mergeSellers(existing, parsed, now = new Date().toISOString()) {
  const known = new Set((existing ?? []).map((s) => s.url));
  const added = [];
  let skipped = 0;
  for (const p of [...parsed.sellers, ...parsed.links]) {
    if (known.has(p.url)) {
      skipped++;
      continue;
    }
    known.add(p.url);
    added.push(newSeller(p, now));
  }
  return { added, skipped };
}

export function favoriteCount(sellers) {
  return (sellers ?? []).filter((s) => s.favorite).length;
}

export function normalizeTags(input) {
  const list = Array.isArray(input) ? input : String(input ?? '').split(',');
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const tag = String(raw ?? '').trim().slice(0, 40);
    const key = foldText(tag);
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.slice(0, MAX_TAGS);
}

export function tagCounts(sellers) {
  const counts = new Map();
  for (const s of sellers ?? []) for (const t of s.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  return new Map([...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de')));
}

const byName = (a, b) => foldText(a.name).localeCompare(foldText(b.name), 'de');
const byDateDesc = (key) => (a, b) => {
  if (!a[key] && !b[key]) return byName(a, b);
  if (!a[key]) return 1;
  if (!b[key]) return -1;
  return b[key].localeCompare(a[key]) || byName(a, b);
};
const SORTS = { name: byName, geoeffnet: byDateDesc('lastOpenedAt'), neu: byDateDesc('createdAt') };

// Favoriten stehen immer oben, darunter nach gewählter Sortierung.
export function filterSellers(sellers, { query = '', tag = '', onlyFavorites = false, sort = 'name' } = {}) {
  const cmp = SORTS[sort] ?? byName;
  return (sellers ?? [])
    .filter((s) => !onlyFavorites || s.favorite)
    .filter((s) => !tag || (s.tags ?? []).includes(tag))
    .filter((s) => matchesQuery(query, [s.name, s.host, s.url, s.tags ?? [], s.note]))
    .sort((a, b) => (Number(Boolean(b.favorite)) - Number(Boolean(a.favorite))) || cmp(a, b));
}
