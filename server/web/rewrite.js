// Yupoo-Seiten für die Leinwand umschreiben. Yupoo verbietet das Einbetten
// seiner Seiten, deshalb lädt Maßarchiv sie selbst und zeigt sie auf einem
// eigenen Port. Dabei fliegt alles Ausführbare raus (Skripte, Handler,
// Einbettungen); Links innerhalb von Yupoo bleiben in der Leinwand, fremde
// öffnen im normalen Browser, Fotos laufen über den lokalen Server, weil Yupoo
// sie nur mit eigenem Referer ausliefert. Eingefügt wird nur die Brücke.

import * as cheerio from 'cheerio';
import { absoluteUrl, decodeYupooRedirect, photoOf } from '../yupoo/parse.js';
import { canvasPath, photoVariant, albumIdOf, isYupooPhotoUrl } from '../../shared/yupoo.js';
import { bestShopLink } from '../../shared/shops.js';
import { extractShopLinks } from '../../shared/links.js';
import { isYupooAssetUrl } from '../yupoo/client.js';
import { BRIDGE_SCRIPT, BRIDGE_HASH } from './bridge.js';

export { BRIDGE_SCRIPT, BRIDGE_HASH };
export const proxyPath = canvasPath;
// Der Schlüssel des laufenden Servers hängt an jeder Adresse der Leinwand:
// Ohne ihn antwortet der Leinwand-Server nicht (fremde Seiten könnten sonst
// am Tempo ablesen, welche Fotos im Cache liegen).
export const withKey = (path, key) => (key ? `${path}${path.includes('?') ? '&' : '?'}k=${key}` : path);
export const imgPath = (photoUrl, key) => withKey(`/img?u=${encodeURIComponent(photoUrl)}`, key);
export const assetPath = (assetUrl, key) => withKey(`/s?u=${encodeURIComponent(assetUrl)}`, key);

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const STRIP = 'script, noscript, base, iframe, frame, frameset, object, embed, applet, portal, template, '
  + 'link[rel~="preload"], link[rel~="modulepreload"], link[rel~="prefetch"], link[rel~="manifest"], link[rel~="icon"], meta[http-equiv]';
const DANGEROUS_ATTR = /^(on|formaction$|ping$|srcset$|xlink:href$)/i;
// Ein Durchgang für @import "…" und url(…), damit nichts doppelt umgeschrieben wird.
const CSS_REF = /@import\s+(['"])([^'"]+)\1|url\(\s*(['"]?)([^'")]+)\3\s*\)/gi;

// Ohne Yupoos Skripte: Lade-Platzhalter ausblenden, Bilder nie breiter als
// der Platz. Weitere Störer werden an echten Seiten ergänzt.
// Die ersten Bilder schweben gestaffelt ein und federn nach (nur, wenn
// Bewegung erwünscht ist). translate und scale wirken zusätzlich zu Yupoos
// eigenem transform, überschreiben es also nicht.
const BEND_IN = [
  '@keyframes ma-in { from { opacity: 0; translate: 0 26px; scale: 1 0.94; transform-origin: 50% 100%; } to { opacity: 1; translate: 0 0; scale: 1 1; transform-origin: 50% 100%; } }',
  '@media (prefers-reduced-motion: no-preference) {',
  '  [data-ma-in] { animation: ma-in 0.75s cubic-bezier(0.2, 1.3, 0.35, 1) backwards; }',
  ...Array.from({ length: 7 }, (_, i) => `  [data-ma-in="${i + 1}"] { animation-delay: ${(i + 1) * 45}ms; }`),
  '}',
];

const INJECT_CSS = [
  '.album3__loading, .showheader__download, .showheader__login, .yupoo-app-download { display: none !important; }',
  'img { max-width: 100%; }',
  '[data-ma-photo] { cursor: zoom-in; }',
  ...BEND_IN,
].join('\n');

// JSON sicher in ein Script-Element schreiben (kein </script> möglich).
const jsonForHtml = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

// Verweise in CSS: Fotos über /img, Yupoos Dateien über /s, data: bleibt,
// alles andere fliegt raus (ungültiger Wert, der Browser ignoriert die Regel).
export function rewriteCss(text, baseUrl, key) {
  return String(text).replace(CSS_REF, (all, q1, importUrl, q2, plainUrl) => {
    const raw = String(importUrl ?? plainUrl ?? '').trim();
    if (/^data:/i.test(raw)) return all;
    const abs = absoluteUrl(raw, baseUrl);
    let mapped = 'none';
    if (abs && isYupooPhotoUrl(abs)) mapped = `url("${imgPath(abs, key)}")`;
    else if (abs && isYupooAssetUrl(abs)) mapped = `url("${assetPath(abs, key)}")`;
    return importUrl !== undefined ? `@import ${mapped}` : mapped;
  });
}

function rewriteLinks($, pageUrl, key) {
  $('a[href], area[href]').each((_, el) => {
    const $a = $(el);
    const href = absoluteUrl($a.attr('href'), pageUrl);
    const inside = href && canvasPath(href);
    if (inside) {
      $a.attr('href', withKey(inside, key)).removeAttr('target');
      return;
    }
    const target = href && (decodeYupooRedirect(href) ?? href);
    let host = null;
    try { host = target ? new URL(target).hostname : null; } catch { host = null; }
    if (!host || !/^https?:/.test(target) || /(^|\.)yupoo\.com$/.test(host)) {
      $a.removeAttr('href').removeAttr('target');
      return;
    }
    $a.attr({ href: target, target: '_blank', rel: 'noopener noreferrer' });
  });
}

function rewriteForms($, pageUrl, key) {
  $('form').each((_, el) => {
    const $f = $(el);
    const action = absoluteUrl($f.attr('action') || pageUrl, pageUrl);
    const inside = action && canvasPath(action);
    if (inside && ($f.attr('method') ?? 'get').toLowerCase() === 'get') {
      $f.attr('action', inside.split('?')[0]).attr('method', 'get');
      $f.find('input[name="k"]').remove();
      if (key) $f.append(`<input type="hidden" name="k" value="${key}">`);
    } else {
      $f.replaceWith($f.html() ?? '');
    }
  });
}

// Sofort geladen werden nur die ersten Bilder (Kopf und erste Reihe), der Rest
// erst kurz bevor er ins Bild scrollt. Dekodiert wird nie im Hauptthread.
const EAGER_IMAGES = 8;

// Albumfotos lassen sich in der App öffnen: Sie bekommen ihre Nummer
// (data-ma-photo), die App die Liste in großer Fassung. Gleiche Fotos
// teilen sich eine Nummer, Videos bleiben außen vor.
const MAX_PHOTOS = 80;

function rewriteImages($, pageUrl, key) {
  const photos = [];
  $('.image__imagewrap[data-type="photo"] img').each((_, el) => {
    const $img = $(el);
    const photo = photoOf($img, pageUrl);
    if (!photo) return;
    const big = photoVariant(photo, 'big');
    let index = photos.indexOf(big);
    if (index < 0 && photos.length < MAX_PHOTOS) index = photos.push(big) - 1;
    if (index >= 0) $img.attr('data-ma-photo', String(index));
  });
  $('img').each((i, el) => {
    const $img = $(el);
    if (i < EAGER_IMAGES) $img.removeAttr('loading').attr('data-ma-in', String(i));
    else $img.attr('loading', 'lazy');
    $img.attr('decoding', 'async');
    const photo = photoOf($img, pageUrl);
    if (photo) {
      // Mittlere Größe reicht fürs Raster und lädt deutlich schneller.
      $img.attr('src', imgPath(photoVariant(photo, 'medium'), key));
    } else {
      const src = absoluteUrl($img.attr('src'), pageUrl);
      const raw = String($img.attr('src') ?? '');
      if (src && isYupooAssetUrl(src)) $img.attr('src', assetPath(src, key));
      else if (!raw.startsWith('data:')) $img.removeAttr('src');
    }
    $img.removeAttr('data-src').removeAttr('data-origin-src').removeAttr('data-path');
  });
  return photos;
}

// Shop-Link des Albums für den doppel.fit-Tab, aus Links und Text der
// Beschreibung. Externe Links sind hier schon entpackt (rewriteLinks).
function albumShop($) {
  const desc = $('.showalbumheader__gallerysubtitle').first();
  if (!desc.length) return null;
  const hrefs = desc.find('a[href]').map((_, a) => $(a).attr('href')).get();
  const shop = bestShopLink([...hrefs, ...extractShopLinks(desc.text())]);
  return shop ? { shop: shop.shop, id: shop.id, url: shop.url } : null;
}

export function rewritePage(html, { pageUrl, key }) {
  const $ = cheerio.load(html);
  const page = new URL(pageUrl);
  $(STRIP).remove();
  // Kommentare raus (alte IE-Bedingungen enthalten Skripte).
  $.root().find('*').addBack().contents().filter((_, node) => node.type === 'comment').remove();
  $('*').each((_, el) => {
    for (const name of Object.keys(el.attribs ?? {})) {
      if (DANGEROUS_ATTR.test(name)) $(el).removeAttr(name);
      else if (/^(href|src|action)$/i.test(name) && /^\s*javascript:/i.test(el.attribs[name])) $(el).removeAttr(name);
    }
  });
  rewriteLinks($, pageUrl, key);
  rewriteForms($, pageUrl, key);
  const photos = rewriteImages($, pageUrl, key);
  $('[style]').each((_, el) => { $(el).attr('style', rewriteCss($(el).attr('style'), pageUrl, key)); });
  $('style').each((_, el) => { $(el).text(rewriteCss($(el).html() ?? '', pageUrl, key)); });
  $('link[rel~="stylesheet"]').each((_, el) => {
    const href = absoluteUrl($(el).attr('href'), pageUrl);
    if (href && isYupooAssetUrl(href)) $(el).attr('href', assetPath(href, key));
    else $(el).remove();
  });
  // Eigene Referrer-Regel der Seite raus, sonst ginge die lokale Adresse mit.
  $('meta[name="referrer"]').remove();

  const albumId = albumIdOf(page.pathname);
  const meta = {
    url: page.toString(),
    seller: page.hostname.split('.')[0],
    sellerName: clean($('.showheader__nickname').first().text()).slice(0, 120) || null,
    title: clean($('title').first().text()).slice(0, 300),
    albumId,
    kind: albumId ? 'album' : 'seite',
    photos,
    shop: albumId ? albumShop($) : null,
  };

  if (!$('head').length) $('html').prepend('<head></head>');
  $('head').prepend('<meta name="referrer" content="no-referrer">');
  $('head').append(`<style>${INJECT_CSS}</style>`);
  $('body').append(`<script type="application/json" id="massarchiv-meta">${jsonForHtml(meta)}</script><script>${BRIDGE_SCRIPT}</script>`);
  return { html: $.html(), meta };
}

// Fehlerseite in der Leinwand, mit Brücke, damit die App den Stand kennt.
export function errorPage(message, meta = {}) {
  const safe = String(message).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const data = jsonForHtml({ ...meta, error: String(message), kind: 'fehler' });
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Maßarchiv</title>
<style>body{margin:0;display:grid;place-items:center;min-height:100vh;font:16px/1.5 system-ui,sans-serif;color:#0b0b0b;background:#fff}main{max-width:44ch;padding:24px}p{color:#555}</style></head>
<body><main><strong>Seite nicht geladen</strong><p>${safe}</p></main><script type="application/json" id="massarchiv-meta">${data}</script><script>${BRIDGE_SCRIPT}</script></body></html>`;
}
