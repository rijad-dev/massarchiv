// Yupoo-Seiten lesen: Albumliste eines Sellers (für neue Drops) und eine
// Album-Seite (für die Wunschliste). Yupoo rendert serverseitig, die Daten
// stehen im HTML; nachgeladene Bilder tragen ihre Adresse in data-src.

import * as cheerio from 'cheerio';
import { albumIdOf, albumUrl, parseYupooUrl, photoVariant, isYupooPhotoUrl, priceFromTitle } from '../../shared/yupoo.js';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function absoluteUrl(src, base) {
  const s = String(src ?? '').trim();
  if (!s || s.startsWith('data:') || s.startsWith('javascript:')) return null;
  try {
    return new URL(s.startsWith('//') ? `https:${s}` : s, base).toString();
  } catch {
    return null;
  }
}

// Yupoo legt externe Links als x.yupoo.com/external?url=<doppelt kodiert> ab.
export function decodeYupooRedirect(href) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.hostname !== 'x.yupoo.com' || u.pathname !== '/external') return null;
  let target = u.searchParams.get('url');
  if (!target) return null;
  try {
    if (/%[0-9a-f]{2}/i.test(target)) target = decodeURIComponent(target);
    const t = new URL(target);
    return t.protocol === 'https:' || t.protocol === 'http:' ? t.toString() : null;
  } catch {
    return null;
  }
}

// Erste Yupoo-Foto-Adresse eines Bildes, egal in welchem Attribut.
export function photoOf($img, base) {
  for (const attr of ['data-src', 'src', 'data-origin-src']) {
    const url = absoluteUrl($img.attr(attr), base);
    if (url && isYupooPhotoUrl(url)) return url;
  }
  return null;
}

export function parseAlbumList(html, baseUrl) {
  const $ = cheerio.load(html);
  const seller = parseYupooUrl(baseUrl)?.seller;
  const out = [];
  const seen = new Set();
  $('a[href*="/albums/"]').each((_, a) => {
    const el = $(a);
    const href = absoluteUrl(el.attr('href'), baseUrl);
    const p = href ? parseYupooUrl(href) : null;
    if (!p || p.kind !== 'album' || (seller && p.seller !== seller) || seen.has(p.albumId)) return;
    seen.add(p.albumId);
    const title = clean(el.attr('title') || el.find('.album__title').text() || el.text()).slice(0, 300);
    let cover = null;
    el.find('img').each((__, img) => {
      if (!cover) cover = photoVariant(photoOf($(img), baseUrl), 'medium');
    });
    out.push({ albumId: p.albumId, url: albumUrl(p.seller, p.albumId), title, cover, price: priceFromTitle(title) });
  });
  return out;
}

export function parseAlbum(html, url) {
  const $ = cheerio.load(html);
  $('noscript, script').remove();
  const parsed = parseYupooUrl(url);

  const heading = $('.showalbumheader__gallerytitle').first().clone();
  heading.find('span').remove();
  const ogTitle = String($('meta[property="og:title"]').attr('content') ?? '').split('|')[0];
  const title = clean(heading.text() || ogTitle).slice(0, 300);

  const desc = $('.showalbumheader__gallerysubtitle').first();
  const links = [];
  desc.find('a[href]').each((_, a) => {
    const href = absoluteUrl($(a).attr('href'), url);
    const target = href && (decodeYupooRedirect(href) ?? (/^https?:/.test(href) && !/(^|\.)yupoo\.com$/.test(new URL(href).hostname) ? href : null));
    if (target && !links.includes(target)) links.push(target);
  });
  desc.find('br').replaceWith('\n');
  desc.find('p, div').each((_, el) => { $(el).append('\n'); });
  const description = desc.text().split('\n').map(clean).filter(Boolean).join('\n').slice(0, 4000);

  const photos = [];
  const seen = new Set();
  $('.image__main img, .showalbum__children img').each((_, img) => {
    const $img = $(img);
    if ($img.closest('[data-type]').attr('data-type') === 'video') return;
    const base = photoOf($img, url);
    const key = base && photoVariant(base, 'big');
    if (!key || seen.has(key)) return;
    seen.add(key);
    const original = absoluteUrl($img.attr('data-origin-src'), url);
    photos.push({
      original: original && isYupooPhotoUrl(original) ? original : null,
      big: key,
      medium: photoVariant(base, 'medium'),
      small: photoVariant(base, 'small'),
    });
  });

  return {
    albumId: albumIdOf(url),
    seller: parsed?.seller ?? null,
    sellerName: clean($('.showheader__nickname').first().text()).slice(0, 120) || null,
    title,
    description,
    links,
    photos,
    price: priceFromTitle(title),
  };
}
