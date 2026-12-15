import { describe, it, expect } from 'vitest';
import { cleanSlides, isPostFile, isPromiFile, MAX_FINDS } from '../../shared/tiktok/schema.js';

const POST = 'aaaaaaaaaaaaaaaa';
const file = (name = 'bbbbbbbbbbbbbbbb', ext = 'jpg', post = POST) => `/uploads/tiktok/posts/${post}/${name}.${ext}`;
const slide = (over = {}) => ({
  id: 'cccccccccccccccc',
  image: file(),
  focus: { x: 0.5, y: 0.4 },
  link: { input: 'https://example.com/x?url=https%3A%2F%2Fitem.taobao.com%2Fitem.htm%3Fid%3D1234567', shop: 'taobao', itemId: '1234567', url: 'https://item.taobao.com/item.htm?id=1234567' },
  card: { photo: file('dddddddddddddddd', 'png'), price: 230, title: 'Zip-Hoodie', x: 0.06, y: 0.47, angle: -3.2, source: 'hand' },
  ...over,
});

describe('Dateipfade', () => {
  it('erkennt Dateien eines Posts und des Pools', () => {
    expect(isPostFile(file(), POST)).toBe(true);
    expect(isPostFile(file(), 'eeeeeeeeeeeeeeee')).toBe(false);
    expect(isPostFile('/uploads/aaaaaaaaaaaaaaaa.jpg', POST)).toBe(false);
    expect(isPromiFile('/uploads/tiktok/promis/aaaaaaaaaaaaaaaa-frei.webp')).toBe(true);
    expect(isPromiFile('/uploads/tiktok/promis/aaaaaaaaaaaaaaaa.png')).toBe(true);
    expect(isPromiFile('/uploads/tiktok/promis/../x.png')).toBe(false);
  });
});

describe('Folien aus dem Browser', () => {
  it('übernimmt gültige Folien und lässt unbekannte Felder weg', () => {
    const r = cleanSlides([{ ...slide(), extra: 'weg' }], POST);
    expect(r.ok).toBe(true);
    expect(r.slides[0]).not.toHaveProperty('extra');
    expect(r.slides[0].card.title).toBe('Zip-Hoodie');
    expect(r.slides[0].link.shop).toBe('taobao');
  });

  it('erlaubt einen Fund ohne Link und ohne Karte', () => {
    const r = cleanSlides([slide({ link: null, card: null })], POST);
    expect(r.ok).toBe(true);
    expect(r.slides[0].link).toBeNull();
  });

  it('setzt fehlenden Fokus auf die Mitte', () => {
    const r = cleanSlides([slide({ focus: undefined })], POST);
    expect(r.slides[0].focus).toEqual({ x: 0.5, y: 0.5 });
  });

  it('lehnt fremde oder verbogene Bildpfade ab', () => {
    for (const image of ['/uploads/../server.js', '/uploads/aaaaaaaaaaaaaaaa.jpg', 'http://example.com/a.jpg', file('bbbbbbbbbbbbbbbb', 'jpg', 'eeeeeeeeeeeeeeee'), 'C:/x.jpg']) {
      expect(cleanSlides([slide({ image })], POST).ok).toBe(false);
    }
    expect(cleanSlides([slide({ card: { ...slide().card, photo: '/uploads/x.jpg' } })], POST).ok).toBe(false);
  });

  it('lehnt unsinnige Werte ab', () => {
    const bad = [
      slide({ focus: { x: 2, y: 0.5 } }),
      slide({ link: { ...slide().link, shop: 'amazon' } }),
      slide({ link: { ...slide().link, itemId: '12a' } }),
      slide({ card: { ...slide().card, price: -1 } }),
      slide({ card: { ...slide().card, title: 'x'.repeat(121) } }),
      slide({ card: { ...slide().card, angle: 40 } }),
      slide({ card: { ...slide().card, source: 'erfunden' } }),
      slide({ id: 'kurz' }),
    ];
    for (const s of bad) expect(cleanSlides([s], POST).ok).toBe(false);
  });

  it('lehnt doppelte Folien und zu viele Funde ab', () => {
    expect(cleanSlides([slide(), slide()], POST).ok).toBe(false);
    const many = Array.from({ length: MAX_FINDS + 1 }, (_, i) => slide({ id: i.toString(16).padStart(16, '0') }));
    expect(cleanSlides(many, POST).ok).toBe(false);
    expect(cleanSlides('kein array', POST).ok).toBe(false);
  });
});
