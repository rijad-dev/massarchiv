// Yupoo-Seiten für die Leinwand umschreiben. Yupoo verbietet das Einbetten
// seiner Seiten, deshalb lädt Maßarchiv sie selbst und zeigt sie auf einem
// eigenen Port. Dabei fliegt alles Ausführbare raus (Skripte, Handler,
// Einbettungen); Links innerhalb von Yupoo bleiben in der Leinwand, fremde
// öffnen im normalen Browser, Fotos laufen über den lokalen Server, weil Yupoo
// sie nur mit eigenem Referer ausliefert. Eingefügt wird nur die Brücke.

import * as cheerio from 'cheerio';
import { absoluteUrl, decodeYupooRedirect, photoOf } from '../yupoo/parse.js';
import { canvasPath, photoVariant, albumIdOf, isYupooPhotoUrl } from '../../shared/yupoo.js';
import { isYupooAssetUrl } from '../yupoo/client.js';
import { BRIDGE_SCRIPT, BRIDGE_HASH } from './bridge.js';

export { BRIDGE_SCRIPT, BRIDGE_HASH };
export const proxyPath = canvasPath;
export const imgPath = (photoUrl) => `/img?u=${encodeURIComponent(photoUrl)}`;
export const assetPath = (assetUrl) => `/s?u=${encodeURIComponent(assetUrl)}`;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const STRIP = 'script, noscript, base, iframe, frame, frameset, object, embed, applet, portal, template, '
  + 'link[rel~="preload"], link[rel~="modulepreload"], link[rel~="prefetch"], link[rel~="manifest"], link[rel~="icon"], meta[http-equiv]';
const DANGEROUS_ATTR = /^(on|formaction$|ping$|srcset$|xlink:href$)/i;
// Ein Durchgang für @import "…" und url(…), damit nichts doppelt umgeschrieben wird.
const CSS_REF = /@import\s+(['"])([^'"]+)\1|url\(\s*(['"]?)([^'")]+)\3\s*\)/gi;

// Ohne Yupoos Skripte: Lade-Platzhalter ausblenden, Bilder nie breiter als
// der Platz. Weitere Störer werden an echten Seiten ergänzt.
const INJECT_CSS = [
  '.album3__loading, .showheader__download, .showheader__login, .yupoo-app-download { display: none !important; }',
  'img { max-width: 100%; }',
].join('\n');

// JSON sicher in ein Script-Element schreiben (kein </script> möglich).
const jsonForHtml = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

// Verweise in CSS: Fotos über /img, Yupoos Dateien über /s, data: bleibt,
// alles andere fliegt raus (ungültiger Wert, der Browser ignoriert die Regel).
export function rewriteCss(text, baseUrl) {
  return String(text).replace(CSS_REF, (all, q1, importUrl, q2, plainUrl) => {
    const raw = String(importUrl ?? plainUrl ?? '').trim();
    if (/^data:/i.test(raw)) return all;
    const abs = absoluteUrl(raw, baseUrl);
    let mapped = 'none';
    if (abs && isYupooPhotoUrl(abs)) mapped = `url("${imgPath(abs)}")`;
    else if (abs && isYupooAssetUrl(abs)) mapped = `url("${assetPath(abs)}")`;
    return importUrl !== undefined ? `@import ${mapped}` : mapped;
  });
}

function rewriteLinks($, pageUrl) {
  $('a[href], area[href]').each((_, el) => {
    const $a = $(el);
    const href = absoluteUrl($a.attr('href'), pageUrl);
    const inside = href && canvasPath(href);
    if (inside) {
      $a.attr('href', inside).removeAttr('target');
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

function rewriteForms($, pageUrl) {
  $('form').each((_, el) => {
    const $f = $(el);
    const action = absoluteUrl($f.attr('action') || pageUrl, pageUrl);
    const inside = action && canvasPath(action);
    if (inside && ($f.attr('method') ?? 'get').toLowerCase() === 'get') {
      $f.attr('action', inside.split('?')[0]).attr('method', 'get');
    } else {
      $f.replaceWith($f.html() ?? '');
    }
  });
}

function rewriteImages($, pageUrl) {
  $('img').each((_, el) => {
    const $img = $(el);
    const photo = photoOf($img, pageUrl);
    if (photo) {
      // Mittlere Größe reicht fürs Raster und lädt deutlich schneller.
      $img.attr('src', imgPath(photoVariant(photo, 'medium')));
    } else {
      const src = absoluteUrl($img.attr('src'), pageUrl);
      const raw = String($img.attr('src') ?? '');
      if (src && isYupooAssetUrl(src)) $img.attr('src', assetPath(src));
      else if (!raw.startsWith('data:')) $img.removeAttr('src');
    }
    $img.removeAttr('data-src').removeAttr('data-origin-src').removeAttr('data-path');
  });
}

export function rewritePage(html, { pageUrl }) {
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
  rewriteLinks($, pageUrl);
  rewriteForms($, pageUrl);
  rewriteImages($, pageUrl);
  $('[style]').each((_, el) => { $(el).attr('style', rewriteCss($(el).attr('style'), pageUrl)); });
  $('style').each((_, el) => { $(el).text(rewriteCss($(el).html() ?? '', pageUrl)); });
  $('link[rel~="stylesheet"]').each((_, el) => {
    const href = absoluteUrl($(el).attr('href'), pageUrl);
    if (href && isYupooAssetUrl(href)) $(el).attr('href', assetPath(href));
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
