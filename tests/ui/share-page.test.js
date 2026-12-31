import { describe, it, expect } from 'vitest';
import { buildSharePage } from '../../src/features/share/page/template.js';

const assets = {
  css: '.f{color:red}',
  js: 'window.x=1',
  fonts: { sans: 'data:font/woff2;base64,AA', mono: 'data:font/woff2;base64,BB' },
  art: [0, 1, 2].map((i) => ({ image: `data:image/webp;base64,ART${i}`, glow: `data:image/webp;base64,GLOW${i}`, dark: i === 1 })),
};
const item = (name, over = {}) => ({ name, url: `https://${name}.x.yupoo.com/`, meta: '', info: '', ...over });
const page = (over = {}) => buildSharePage({ title: 'Meine Seller', noun: ['Seller', 'Seller'], items: [item('nord')], ...over }, assets);

describe('Geteilte Seite', () => {
  it('öffnet den Seller direkt und kopiert dieselbe Adresse', () => {
    const html = page();
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toMatch(/<a class="hit" href="https:\/\/nord\.x\.yupoo\.com\/" target="_blank" rel="noopener noreferrer"/);
    expect(html).toContain('data-copy="https://nord.x.yupoo.com/"');
    expect(html).toContain('In die Zwischenablage kopiert');
    expect(html).toContain('name="viewport"');
  });

  it('gibt jedem Ordner der Reihe nach eine andere Farbe und bettet nur benutzte ein', () => {
    const html = page({ items: [item('a'), item('b')] });
    expect(html).toContain('ART0');
    expect(html).toContain('ART1');
    expect(html).not.toContain('ART2');
    const many = page({ items: ['a', 'b', 'c', 'd'].map((n) => item(n)) });
    expect([...many.matchAll(/<li class="folder[^>]*data-art="(\d)"/g)].map((m) => m[1])).toEqual(['0', '1', '2', '0']);
  });

  it('zeigt die Info unter dem Namen und im Popup, ohne Info gibt es kein Popup', () => {
    const html = page({ items: [item('a', { info: 'Fällt klein aus\nGröße hoch' }), item('b')] });
    expect(html.match(/Fällt klein aus/g).length).toBe(2);
    expect(html.match(/class="tip"/g)).toHaveLength(1);
  });

  it('maskiert Text und lässt nur http(s)-Links zu', () => {
    const html = page({ title: '</title><script>1</script>', items: [item('x', { name: '<img onerror=1>', info: '"><b>' }), item('y', { url: 'javascript:alert(1)' })] });
    expect(html).not.toContain('<img onerror');
    expect(html).not.toContain('<script>1');
    expect(html).not.toContain('"><b>');
    expect(html).not.toContain('javascript:alert');
    expect(html).toContain('1 Seller');
  });

  it('lädt nichts nach', () => {
    const html = page({ invite: 'https://www.kakobuy.com/register?affcode=ab12c' });
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<(script|img|link|iframe)[^>]+(src|href)="https?:/);
  });

  it('zeigt Einladung und Werbehinweis nur auf Wunsch', () => {
    expect(page()).not.toContain('Affiliate');
    const html = page({ invite: 'https://www.kakobuy.com/register?affcode=ab12c', disclosure: true });
    expect(html).toContain('href="https://www.kakobuy.com/register?affcode=ab12c"');
    expect(html).toContain('Affiliate-Links');
  });

  it('zeigt Produktfotos nur als eingebettete Daten', () => {
    const html = page({ items: [item('a', { image: 'data:image/webp;base64,FOTO' }), item('b', { image: 'https://evil.test/x.png' })] });
    expect(html).toContain('src="data:image/webp;base64,FOTO"');
    expect(html).not.toContain('evil.test');
  });
});
