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
