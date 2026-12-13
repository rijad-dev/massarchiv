import { describe, it, expect } from 'vitest';
import { normalizeImageUrl, largestFromSrcset, pickImages } from '../../extension/lib/images.js';

const BASE = 'https://item.taobao.com/item.htm?id=987654321012';

describe('Bilder einer Seite: Adressen', () => {
  it('macht aus Taobao-Vorschauen das Original', () => {
    expect(normalizeImageUrl('//img.alicdn.com/imgextra/i1/111/O1CN01abc.jpg_60x60q90.jpg', BASE)).toBe('https://img.alicdn.com/imgextra/i1/111/O1CN01abc.jpg');
    expect(normalizeImageUrl('https://img.alicdn.com/bao/O1CN01xyz.png_.webp', BASE)).toBe('https://img.alicdn.com/bao/O1CN01xyz.png');
    expect(normalizeImageUrl('https://gw.alicdn.com/imgextra/O1CN01q.jpg_q50.jpg_.webp?x=1', BASE)).toBe('https://gw.alicdn.com/imgextra/O1CN01q.jpg');
  });

  it('nimmt bei Weidian und Yupoo die große Fassung', () => {
    expect(normalizeImageUrl('https://si.geilicdn.com/pcitem1-a_3333_3333.jpg.webp?w=750&h=750&cp=1', BASE)).toBe('https://si.geilicdn.com/pcitem1-a_3333_3333.jpg');
    expect(normalizeImageUrl('https://photo.yupoo.com/nordlicht/abc/small.jpg', BASE)).toBe('https://photo.yupoo.com/nordlicht/abc/big.jpg');
  });

  it('lehnt Unbrauchbares ab', () => {
    for (const bad of ['data:image/png;base64,AAAA', 'blob:https://x/1', 'javascript:alert(1)', '', null]) expect(normalizeImageUrl(bad, BASE)).toBeNull();
  });

  it('nimmt aus srcset das größte Bild', () => {
    expect(largestFromSrcset('a.jpg 300w, b.jpg 1200w, c.jpg 800w')).toBe('b.jpg');
    expect(largestFromSrcset('a.jpg 1x, b.jpg 2x')).toBe('b.jpg');
    expect(largestFromSrcset('')).toBeNull();
  });
});

describe('Bilder einer Seite: Auswahl', () => {
  const img = (src, w = 800, h = 800, more = {}) => ({ src, naturalWidth: w, naturalHeight: h, width: w / 2, height: h / 2, ...more });

  it('behält große Fotos, ohne Doppelte, og:image zuerst', () => {
    const got = pickImages([
      img('https://shop.example/a.jpg'),
      img('https://shop.example/a.jpg'),
      img('https://shop.example/b.jpg'),
      { src: 'https://shop.example/og.jpg', og: true },
    ], { base: BASE });
    expect(got).toEqual(['https://shop.example/og.jpg', 'https://shop.example/a.jpg', 'https://shop.example/b.jpg']);
  });

  it('wirft Icons, Logos, kleine Bilder, SVG und GIF raus', () => {
    const got = pickImages([
      img('https://shop.example/logo.png'),
      img('https://shop.example/icons/cart.png'),
      img('https://shop.example/klein.jpg', 120, 120),
      img('https://shop.example/x.svg'),
      img('https://shop.example/spin.gif'),
      img('https://shop.example/ok.jpg'),
    ], { base: BASE });
    expect(got).toEqual(['https://shop.example/ok.jpg']);
  });

  it('nimmt kleine Taobao-Vorschauen, weil dahinter das Original steckt', () => {
    expect(pickImages([img('https://img.alicdn.com/i1/O1CN01a.jpg_60x60q90.jpg', 60, 60)], { base: BASE })).toEqual(['https://img.alicdn.com/i1/O1CN01a.jpg']);
  });

  it('nimmt nachgeladene Bilder über ihr data-Attribut', () => {
    expect(pickImages([img('https://shop.example/platzhalter.png', 1, 1, { lazy: 'https://shop.example/echt.jpg' })], { base: BASE })).toEqual(['https://shop.example/echt.jpg']);
  });

  it('begrenzt die Anzahl', () => {
    const many = Array.from({ length: 60 }, (_, i) => img(`https://shop.example/${i}.jpg`));
    expect(pickImages(many, { base: BASE, limit: 40 })).toHaveLength(40);
  });
});
