import { describe, it, expect } from 'vitest';
import { formatPrice, slideFileNames, zipName, describePost, pasteTarget, cardHit, withLinkResult, SHOP_STYLE, isTransparent, photoStatus } from '../../src/features/tiktok/logic.js';
import { cardSize, W, H } from '../../shared/tiktok/layout.js';

const link = (n) => ({ input: `https://example.com/agent?id=${n}`, shop: 'taobao', itemId: String(1000000 + n), url: `https://item.taobao.com/item.htm?id=${1000000 + n}` });
const card = (over = {}) => ({ photo: '/uploads/tiktok/posts/aaaaaaaaaaaaaaaa/bbbbbbbbbbbbbbbb.jpg', price: 230, title: 'Zip-Hoodie', x: 0.06, y: 0.47, angle: 3, source: 'hand', ...over });

describe('Preis und Dateinamen', () => {
  it('zeigt ganze Yuan ohne und andere mit zwei Nachkommastellen', () => {
    expect(formatPrice(230)).toBe('¥230');
    expect(formatPrice(89.9)).toBe('¥89.90');
    expect(formatPrice(null)).toBe('');
  });

  it('nummeriert die Folien mit dem Cover zuerst', () => {
    expect(slideFileNames(3)).toEqual(['01-cover.png', '02.png', '03.png']);
    expect(zipName(13, new Date(2026, 11, 15))).toBe('tiktok-post-13-2026-12-15.zip');
  });

  it('kennt Farbe und Zeichen jedes Shops', () => {
    expect(SHOP_STYLE.taobao.badge).toBe('淘宝');
    expect(SHOP_STYLE.weidian.badge).toBe('微店');
    expect(Object.keys(SHOP_STYLE).sort()).toEqual(['1688', 'taobao', 'tmall', 'weidian']);
  });
});

describe('Beschreibung', () => {
  it('listet Funde mit Link in Folienreihenfolge und nennt bei Wikimedia die Quelle', () => {
    const text = describePost({
      number: 13,
      date: new Date(2026, 11, 15),
      slides: [{ link: link(1), card: card() }, { link: null, card: null }, { link: link(3), card: card({ title: '', price: null }) }],
      credit: { artist: 'Fotograf', license: 'CC BY-SA 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg' },
    });
    expect(text).toContain('Post 13 · 15.12.2026');
    expect(text).toContain('Fund 1 · Zip-Hoodie · ¥230\nhttps://example.com/agent?id=1');
    expect(text).toContain('Fund 3\nhttps://example.com/agent?id=3');
    expect(text).not.toContain('Fund 2');
    expect(text).toContain('Cover-Foto: Fotograf, CC BY-SA 4.0, via Wikimedia Commons (https://commons.wikimedia.org/wiki/File:X.jpg)');
  });

  it('kommt ohne Links und ohne Quellenangabe aus', () => {
    const text = describePost({ number: 2, date: new Date(2026, 0, 2), slides: [{ link: null }], credit: null });
    expect(text).toBe('Post 2 · 02.01.2026\n');
  });
});

describe('Wohin ein eingefügtes Bild geht', () => {
  const slides = [
    { id: 'a', image: '/x.jpg', link: link(1), card: card({ photo: null }) },
    { id: 'b', image: null, link: null, card: null },
  ];

  it('folgt dem gewählten Ziel', () => {
    expect(pasteTarget({ active: { slideId: 'a', zone: 'card' }, slides })).toEqual({ slideId: 'a', zone: 'card' });
  });

  it('füllt sonst zuerst einen Fund ohne Bild, dann eine Karte ohne Foto, sonst einen neuen Fund', () => {
    expect(pasteTarget({ active: null, slides })).toEqual({ slideId: 'b', zone: 'bg' });
    expect(pasteTarget({ active: null, slides: [slides[0]] })).toEqual({ slideId: 'a', zone: 'card' });
    expect(pasteTarget({ active: null, slides: [{ id: 'c', image: '/y.jpg', link: null, card: null }] })).toEqual({ slideId: null, zone: 'neu' });
  });

  it('ignoriert ein Ziel, das es nicht mehr gibt', () => {
    expect(pasteTarget({ active: { slideId: 'weg', zone: 'bg' }, slides })).toEqual({ slideId: 'b', zone: 'bg' });
  });
});

describe('Treffer auf der gedrehten Karte', () => {
  const { w, h } = cardSize();
  it('trifft die Mitte und verfehlt Punkte daneben', () => {
    const c = card({ x: 0.1, y: 0.4, angle: 5 });
    const cx = c.x * W + w / 2;
    const cy = c.y * H + h / 2;
    expect(cardHit({ x: cx, y: cy }, c)).toBe(true);
    expect(cardHit({ x: cx + w, y: cy }, c)).toBe(false);
    expect(cardHit({ x: 5, y: 5 }, c)).toBe(false);
    expect(cardHit({ x: cx, y: cy }, null)).toBe(false);
  });
});

describe('Antwort auf einen Link übernehmen', () => {
  it('setzt Link und Karte, behält aber Lage und Neigung einer schon gesetzten Karte', () => {
    const slide = { id: 'a', image: '/x.jpg', link: null, card: card({ x: 0.2, y: 0.3, angle: -4 }) };
    const next = withLinkResult(slide, { link: link(2), card: { photo: '/p.jpg', price: 99, title: 'Neu', source: 'weidian', x: 0.06, y: 0.47, angle: 2 } });
    expect(next.link).toEqual(link(2));
    expect(next.card).toEqual({ photo: '/p.jpg', price: 99, title: 'Neu', source: 'weidian', x: 0.2, y: 0.3, angle: -4 });
  });

  it('übernimmt Lage und Neigung der Antwort bei einer neuen Karte', () => {
    const next = withLinkResult({ id: 'b', image: null, link: null, card: null }, { link: link(1), card: { photo: null, price: null, title: '', source: 'hand', x: 0.06, y: 0.47, angle: 3 } });
    expect(next.card).toMatchObject({ x: 0.06, y: 0.47, angle: 3, source: 'hand' });
  });
});

describe('Echte Transparenz', () => {
  const rgba = (alphas) => {
    const data = new Uint8ClampedArray(alphas.length * 4);
    alphas.forEach((a, i) => { data[i * 4 + 3] = a; });
    return data;
  };

  it('nennt ein PNG mit Alphakanal, aber ohne durchsichtige Pixel, undurchsichtig', () => {
    expect(isTransparent(rgba(new Array(1000).fill(255)))).toBe(false);
    expect(isTransparent(rgba([...new Array(999).fill(255), 254]))).toBe(false);
  });

  it('erkennt einen Freisteller an seinen durchsichtigen Pixeln', () => {
    expect(isTransparent(rgba([...new Array(600).fill(255), ...new Array(400).fill(0)]))).toBe(true);
    expect(isTransparent(rgba([...new Array(990).fill(255), ...new Array(10).fill(0)]))).toBe(true);
  });
});

describe('Zustand eines Promi-Fotos', () => {
  const posts = new Map([['p3', 3]]);
  const promi = (over = {}) => ({ id: 'x', state: 'fertig', usedAt: null, usedInPost: null, ...over });

  it('markiert ein benutztes Foto mit dem Post, auf dem es war', () => {
    expect(photoStatus(promi({ usedAt: '2026-12-16T10:00:00Z', usedInPost: 'p3' }), { postNumbers: posts })).toEqual({ kind: 'benutzt', label: 'Benutzt in Post 3', short: 'Post 3' });
    expect(photoStatus(promi({ usedAt: '2026-12-16T10:00:00Z', usedInPost: 'weg' }), { postNumbers: posts })).toEqual({ kind: 'benutzt', label: 'Benutzt', short: 'Benutzt' });
  });

  it('erkennt das Foto auf dem Cover des Entwurfs, vor allem anderen außer „benutzt“', () => {
    expect(photoStatus(promi(), { coverPromiId: 'x', postNumbers: posts })).toEqual({ kind: 'cover', label: 'Auf dem Cover des Entwurfs', short: 'Cover' });
    expect(photoStatus(promi({ usedAt: 'x', usedInPost: 'p3' }), { coverPromiId: 'x', postNumbers: posts }).kind).toBe('benutzt');
  });

  it('kennt frei, freistellen und Fehler', () => {
    expect(photoStatus(promi(), { postNumbers: posts }).kind).toBe('frei');
    expect(photoStatus(promi({ state: 'freistellen' }), { postNumbers: posts }).kind).toBe('freistellen');
    expect(photoStatus(promi({ state: 'fehler' }), { postNumbers: posts }).kind).toBe('fehler');
  });
});
