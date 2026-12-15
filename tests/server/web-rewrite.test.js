import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { rewritePage, rewriteCss, proxyPath, BRIDGE_SCRIPT, BRIDGE_HASH } from '../../server/web/rewrite.js';

const fixture = (name) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'yupoo', name), 'utf8');

describe('Seller-Seite für die Leinwand umschreiben', () => {
  const out = rewritePage(fixture('seller-albums.html'), { pageUrl: 'https://nordlicht.x.yupoo.com/albums' });
  const $ = cheerio.load(out.html);

  it('entfernt alle fremden Skripte, Handler und Einbettungen', () => {
    const scripts = $('script').toArray().map((s) => $(s).attr('type') ?? 'js');
    expect(scripts).toEqual(['application/json', 'js']);
    expect($('script:not([type])').html()).toBe(BRIDGE_SCRIPT);
    expect(out.html).not.toContain('window.track');
    expect(out.html).not.toContain('altesIE');
    expect(out.html).not.toContain('<!--');
    expect(out.html).not.toMatch(/\son[a-z]+=/i);
    expect($('base, iframe, noscript, meta[http-equiv]').length).toBe(0);
  });

  it('führt Links innerhalb von Yupoo durch die Leinwand', () => {
    expect($('a.album3__main').first().attr('href')).toBe('/y/nordlicht/albums/812345670?uid=1&isSubCate=false&referrercate=77');
    expect($('a.show-layout-category__catetitle').attr('href')).toBe('/y/nordlicht/categories/77');
    expect($('a:contains("Freund-Seller")').attr('href')).toBe('/y/feldweg/albums');
    expect($('form.search__main').attr('action')).toBe('/y/nordlicht/search/album');
  });

  it('öffnet fremde Links im normalen Browser und entschärft den Rest', () => {
    const shop = $('a:contains("Weidian-Shop")');
    expect(shop.attr('href')).toBe('https://weidian.com/?userid=12345');
    expect(shop.attr('target')).toBe('_blank');
    expect(shop.attr('rel')).toContain('noopener');
    expect($('a:contains("Gefahr")').attr('href')).toBeUndefined();
    expect($('a.login').attr('href')).toBeUndefined();
  });

  it('lädt Fotos über den lokalen Server, auch nachgeladene', () => {
    const srcs = $('img').toArray().map((i) => $(i).attr('src')).filter((s) => s?.startsWith('/img'));
    expect(srcs).toContain(`/img?u=${encodeURIComponent('https://photo.yupoo.com/nordlicht/7c1e9a4b30/medium.jpg')}`);
    expect(srcs).toContain(`/img?u=${encodeURIComponent('https://photo.yupoo.com/nordlicht/2d8f6b1c95/medium.jpg')}`);
    expect(out.html).not.toContain('data-src=');
    expect($('style').first().html()).toContain('/img?u=');
  });

  it('lädt Yupoos Gestaltung über den lokalen Server und schickt keinen Referer', () => {
    expect($('link[rel=stylesheet]').toArray().map((l) => $(l).attr('href'))).toEqual([`/s?u=${encodeURIComponent('https://s.yupoo.com/website/4.0.0/styles/common.css')}`]);
    expect($('img.logo').attr('src')).toBe(`/s?u=${encodeURIComponent('https://s.yupoo.com/website/4.0.0/imgs/logo_3.png')}`);
    expect($('meta[name=referrer]').toArray().map((m) => $(m).attr('content'))).toEqual(['no-referrer']);
  });

  it('meldet Seller und Titel an die App', () => {
    expect(out.meta).toMatchObject({ url: 'https://nordlicht.x.yupoo.com/albums', seller: 'nordlicht', sellerName: 'Nordlicht Archiv', albumId: null, kind: 'seite' });
    expect(JSON.parse($('#massarchiv-meta').html())).toEqual(out.meta);
  });
});

describe('Album-Seite für die Leinwand', () => {
  it('zeigt Albumfotos in mittlerer Größe (schnell) und meldet die Album-Nummer', () => {
    const out = rewritePage(fixture('album.html'), { pageUrl: 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1' });
    const $ = cheerio.load(out.html);
    expect($('img.image__img').first().attr('src')).toBe(`/img?u=${encodeURIComponent('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg')}`);
    expect(out.meta).toMatchObject({ albumId: '812345670', kind: 'album', seller: 'nordlicht' });
  });

  it('meldet den Shop-Link des Albums für den doppel.fit-Tab, Weidian zuerst', () => {
    const out = rewritePage(fixture('album.html'), { pageUrl: 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1' });
    expect(out.meta.shop).toEqual({ shop: 'weidian', id: '1234567890', url: 'https://weidian.com/item.html?itemID=1234567890' });
    expect(rewritePage(fixture('seller-albums.html'), { pageUrl: 'https://nordlicht.x.yupoo.com/albums' }).meta.shop).toBeNull();
  });

  it('schützt den eingebetteten JSON-Block vor ausbrechendem Text', () => {
    const html = '<html><head><title>&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title></head><body></body></html>';
    const out = rewritePage(html, { pageUrl: 'https://nordlicht.x.yupoo.com/albums' });
    expect(out.html).not.toContain('</script><script>alert(1)');
  });
});

describe('Hilfen', () => {
  it('bildet nur Yupoo-Seller auf Proxy-Pfade ab', () => {
    expect(proxyPath('https://nordlicht.x.yupoo.com/albums?page=2')).toBe('/y/nordlicht/albums?page=2');
    expect(proxyPath('https://x.yupoo.com/photos/feldweg/albums/5')).toBe('/y/feldweg/albums/5');
    expect(proxyPath('https://x.yupoo.com/login')).toBeNull();
    expect(proxyPath('https://evil.example/')).toBeNull();
  });

  it('erlaubt per CSP genau das Brücken-Skript', () => {
    expect(BRIDGE_HASH).toBe(`sha256-${crypto.createHash('sha256').update(BRIDGE_SCRIPT).digest('base64')}`);
  });
});

describe('Stylesheets von Yupoo', () => {
  it('führt Schriften, Bilder und Importe über den lokalen Server und wirft Fremdes raus', () => {
    const css = [
      '@import url("/website/4.0.0/styles/extra.css");',
      "@import 'more.css';",
      "@font-face { src: url(../fonts/icons.woff2) format('woff2'); }",
      ".a { background: url('https://photo.yupoo.com/nordlicht/aa11bb22cc/medium.jpg'); }",
      '.b { background: url(data:image/png;base64,AAAA); }',
      '.c { background: url(https://evil.example/x.png); }',
    ].join('\n');
    const out = rewriteCss(css, 'https://s.yupoo.com/website/4.0.0/styles/common.css');
    const s = (u) => `/s?u=${encodeURIComponent(u)}`;
    expect(out).toContain(`url("${s('https://s.yupoo.com/website/4.0.0/styles/extra.css')}")`);
    expect(out).toContain(`url("${s('https://s.yupoo.com/website/4.0.0/styles/more.css')}")`);
    expect(out).toContain(`url("${s('https://s.yupoo.com/website/4.0.0/fonts/icons.woff2')}")`);
    expect(out).toContain(`url("/img?u=${encodeURIComponent('https://photo.yupoo.com/nordlicht/aa11bb22cc/medium.jpg')}")`);
    expect(out).toContain('url(data:image/png;base64,AAAA)');
    expect(out).not.toContain('evil.example');
  });
});

describe('Bilder später laden', () => {
  it('lädt die ersten acht Bilder sofort, den Rest erst beim Scrollen', () => {
    const imgs = Array.from({ length: 12 }, (_, i) => `<img src="https://photo.yupoo.com/nordlicht/${String(i).padStart(10, 'a')}/small.jpg" loading="lazy">`).join('');
    const out = rewritePage(`<html><head></head><body>${imgs}</body></html>`, { pageUrl: 'https://nordlicht.x.yupoo.com/albums' });
    const $ = cheerio.load(out.html);
    const loading = $('img').toArray().map((el) => $(el).attr('loading') ?? 'sofort');
    expect(loading).toEqual([...Array(8).fill('sofort'), ...Array(4).fill('lazy')]);
    expect($('img').toArray().every((el) => $(el).attr('decoding') === 'async')).toBe(true);
  });
});

describe('Schlüssel in umgeschriebenen Seiten', () => {
  it('hängt den Schlüssel an Links, Fotos, Gestaltung und Suche', () => {
    const KEY = '0123456789abcdef0123456789abcdef';
    const html = '<html><head><link rel="stylesheet" href="https://s.yupoo.com/w/a.css"></head><body>'
      + '<a href="/albums/1?uid=1">A</a><img src="https://photo.yupoo.com/nordlicht/aaaaaaaaaa/small.jpg">'
      + '<div style="background:url(https://photo.yupoo.com/nordlicht/bbbbbbbbbb/small.jpg)"></div>'
      + '<form action="/search/album"><input name="q"></form></body></html>';
    const out = rewritePage(html, { pageUrl: 'https://nordlicht.x.yupoo.com/albums', key: KEY });
    const $ = cheerio.load(out.html);
    expect($('a').attr('href')).toBe(`/y/nordlicht/albums/1?uid=1&k=${KEY}`);
    expect($('img').attr('src')).toMatch(new RegExp(`&k=${KEY}$`));
    expect($('link').attr('href')).toMatch(new RegExp(`&k=${KEY}$`));
    expect($('div').attr('style')).toContain(`&k=${KEY}`);
    expect($('form input[name="k"]').attr('value')).toBe(KEY);
    expect(rewriteCss('.a{background:url(/x.png)}', 'https://s.yupoo.com/w/a.css', KEY)).toContain(`&k=${KEY}`);
  });
});

describe('Fotos öffnen in der Leinwand', () => {
  const out = rewritePage(fixture('album.html'), { pageUrl: 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1' });
  const $ = cheerio.load(out.html);

  it('markiert die Albumfotos zum Öffnen, ohne Videos und ohne Doppelte', () => {
    const marked = $('img[data-ma-photo]').toArray().map((el) => $(el).attr('data-ma-photo'));
    expect(marked).toEqual(['0', '1', '2', '0']);
    expect($('.image__imagewrap[data-type="video"] img').attr('data-ma-photo')).toBeUndefined();
  });

  it('meldet die Fotos in großer Fassung an die App', () => {
    expect(out.meta.photos).toEqual([
      'https://photo.yupoo.com/nordlicht/3f9a1c7d2b/big.jpg',
      'https://photo.yupoo.com/nordlicht/c3c3c3c3c3/big.jpg',
      'https://photo.yupoo.com/nordlicht/e5e5e5e5e5/big.jpg',
    ]);
  });

  it('meldet auf Listen keine Fotos', () => {
    const list = rewritePage(fixture('seller-albums.html'), { pageUrl: 'https://nordlicht.x.yupoo.com/albums' });
    expect(list.meta.photos).toEqual([]);
  });

  it('lässt nur die ersten acht Bilder gestaffelt einschweben und zeigt Fotos als vergrößerbar', () => {
    const many = `<html><head></head><body>${'<img src="https://photo.yupoo.com/nordlicht/aaaaaaaaaa/small.jpg">'.repeat(10)}</body></html>`;
    const page = cheerio.load(rewritePage(many, { pageUrl: 'https://nordlicht.x.yupoo.com/albums' }).html);
    const order = page('img').toArray().map((el) => page(el).attr('data-ma-in'));
    expect(order).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', undefined, undefined]);
    const css = $('head style').text();
    expect(css).toMatch(/\[data-ma-photo\][^{]*\{[^}]*cursor:\s*zoom-in/);
    expect(css).toMatch(/prefers-reduced-motion:\s*no-preference/);
  });
});
