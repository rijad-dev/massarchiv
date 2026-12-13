// Link einfügen: Aus eingefügtem Text oder einer Adresse den Artikel
// bestimmen. Erkannt werden Yupoo-Alben und Shop-Artikel (Weidian, Taobao,
// Tmall, 1688), auch in Agenten-Links verpackt (shared/shops.js). Kurzlinks
// werden über höchstens drei Weiterleitungen aufgelöst, dazu wird die Zielseite
// kurz nach einem Shop-Link durchsucht (Taobao-Kurzlinks leiten per Skript
// weiter). Abgerufen wird nur über https, ohne eigenen Port, ohne Zugangsdaten
// und nie zu lokalen oder privaten Adressen (auch nicht über DNS).

import dns from 'node:dns/promises';
import net from 'node:net';
import { parseYupooUrl } from '../../shared/yupoo.js';
import { shopLinkOf } from '../../shared/shops.js';

const MAX_HOPS = 3;
const TIMEOUT_MS = 8_000;
const MAX_BODY = 64 * 1024;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FULL = /https?:\/\/[^\s"'<>「」【】（）]+/gi;
const BARE = /(?<![a-z0-9./-])((?:[a-z0-9-]+\.)*(?:taobao\.com|tmall\.com|tmall\.hk|weidian\.com|1688\.com|tb\.cn|yupoo\.com)\/[^\s"'<>「」【】（）]*)/gi;
const TRAILING = /[.,;:!?)\]}>。，；！？]+$/;

export function classifyLink(url) {
  const album = parseYupooUrl(url);
  if (album?.kind === 'album') return { kind: 'yupoo', url };
  const shop = shopLinkOf(url);
  return shop ? { kind: 'shop', ...shop } : null;
}

function cleanUrl(raw) {
  try {
    const u = new URL(String(raw).replace(TRAILING, ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

// Alle Adressen im Text in ihrer Reihenfolge, nackte Shop-Adressen mit https.
export function urlsIn(text) {
  const s = String(text ?? '').slice(0, 4000);
  const found = [];
  for (const m of s.matchAll(FULL)) found.push([m.index, m[0]]);
  for (const m of s.matchAll(BARE)) if (!found.some(([i, u]) => m.index >= i && m.index < i + u.length)) found.push([m.index, `https://${m[1]}`]);
  found.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [, raw] of found) {
    const u = cleanUrl(raw);
    if (u && !out.includes(u)) out.push(u);
  }
  return out.slice(0, 10);
}

function v4Private(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

export function isPrivateAddress(ip) {
  const s = String(ip).toLowerCase();
  if (net.isIPv4(s)) return v4Private(s);
  if (!net.isIPv6(s)) return true;
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return v4Private(mapped[1]);
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s);
}

async function safeTarget(url, lookup) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(host) || host === 'localhost' || /\.(localhost|local|internal|lan|home)$/.test(host) || !host.includes('.')) return false;
  try {
    const addresses = await lookup(host, { all: true });
    return addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

async function bodyOf(response) {
  try { return (await response.text()).slice(0, MAX_BODY); } catch { return ''; }
}

// Einen Kurzlink verfolgen: Weiterleitungen und Shop-Links in der Zielseite.
async function follow(start, { fetchImpl, lookup }) {
  let url = start;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (!(await safeTarget(url, lookup))) return null;
    let response;
    try {
      response = await fetchImpl(url, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return null;
    }
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (location) {
      let next;
      try { next = new URL(location, url).toString(); } catch { return null; }
      const hit = classifyLink(next);
      if (hit) return hit;
      url = next;
      continue;
    }
    if (response.status !== 200) return null;
    for (const inner of urlsIn(await bodyOf(response))) {
      const hit = classifyLink(inner);
      if (hit) return hit;
    }
    return null;
  }
  return null;
}

export async function resolveLink(text, { fetchImpl = fetch, lookup = dns.lookup } = {}) {
  const urls = urlsIn(text);
  for (const url of urls) {
    const hit = classifyLink(url);
    if (hit) return { ...hit, input: url };
  }
  for (const url of urls.slice(0, 2)) {
    const hit = await follow(url, { fetchImpl, lookup });
    if (hit) return { ...hit, input: url };
  }
  return null;
}
