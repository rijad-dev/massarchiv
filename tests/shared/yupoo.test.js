import { describe, it, expect } from 'vitest';
import {
  parseYupooUrl, sellerUrl, albumUrl, albumIdOf, priceFromTitle, formatPrice, isYupooPhotoUrl, photoVariant, canvasPath,
} from '../../shared/yupoo.js';

describe('Yupoo-Adressen erkennen', () => {
  it('erkennt Seller-Startseite und vereinheitlicht sie', () => {
    expect(parseYupooUrl('https://Nordlicht.x.yupoo.com/albums?tab=gallery')).toEqual({
      kind: 'seller', seller: 'nordlicht', albumId: null, url: 'https://nordlicht.x.yupoo.com/',
    });
  });

  it('erkennt ein Album samt Nummer', () => {
    expect(parseYupooUrl('https://nordlicht.x.yupoo.com/albums/812345670?uid=1&isSubCate=false')).toEqual({
      kind: 'album', seller: 'nordlicht', albumId: '812345670', url: 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1',
    });
  });

  it('nimmt Adressen ohne https und alte photos-Pfade an', () => {
    expect(parseYupooUrl('nordlicht.x.yupoo.com/categories/77')?.seller).toBe('nordlicht');
    expect(parseYupooUrl('http://x.yupoo.com/photos/nordlicht/albums/42')).toMatchObject({ kind: 'album', seller: 'nordlicht', albumId: '42' });
    expect(parseYupooUrl('https://x.yupoo.com/photos/nordlicht/albums')).toMatchObject({ kind: 'seller', seller: 'nordlicht' });
  });

  it('lehnt Fremdes und Täuschungen ab', () => {
    for (const bad of [
      'https://x.yupoo.com/',
      'https://help.x.yupoo.com/categories',
      'https://nordlicht.x.yupoo.com.evil.example/albums/1',
      'https://evil.example/?u=nordlicht.x.yupoo.com',
      'https://user@nordlicht.x.yupoo.com/',
      'https://nordlicht.x.yupoo.com:8443/',
      'ftp://nordlicht.x.yupoo.com/',
      'javascript:alert(1)',
      '',
      null,
    ]) expect(parseYupooUrl(bad), String(bad)).toBeNull();
  });

  it('baut Seller- und Album-Adressen', () => {
    expect(sellerUrl('nordlicht')).toBe('https://nordlicht.x.yupoo.com/');
    expect(albumUrl('nordlicht', '42')).toBe('https://nordlicht.x.yupoo.com/albums/42?uid=1');
    expect(albumIdOf('/albums/812345601?uid=1&referrercate=77')).toBe('812345601');
    expect(albumIdOf('/categories/1')).toBeNull();
  });
});

describe('Preis aus dem Albumtitel', () => {
  it('liest Yuan in den üblichen Schreibweisen', () => {
    expect(priceFromTitle('￥229 K1042-N52')).toEqual({ amount: 229, currency: 'CNY' });
    expect(priceFromTitle('Cargo Pants ¥ 189')).toEqual({ amount: 189, currency: 'CNY' });
    expect(priceFromTitle('Hoodie 268元')).toEqual({ amount: 268, currency: 'CNY' });
    expect(priceFromTitle('RMB 99 Tee')).toEqual({ amount: 99, currency: 'CNY' });
    expect(priceFromTitle('P320 Jacket')).toBeNull();
    expect(priceFromTitle('')).toBeNull();
  });

  it('formatiert den Preis knapp', () => {
    expect(formatPrice({ amount: 229, currency: 'CNY' })).toBe('¥229');
    expect(formatPrice(null)).toBe('');
  });
});

describe('Yupoo-Fotos', () => {
  it('erkennt nur Fotos von photo.yupoo.com', () => {
    expect(isYupooPhotoUrl('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/big.jpg')).toBe(true);
    expect(isYupooPhotoUrl('https://photo.yupoo.com.evil.example/x.jpg')).toBe(false);
    expect(isYupooPhotoUrl('http://photo.yupoo.com/nordlicht/a/b.jpg')).toBe(false);
  });

  it('wählt eine Größe des Fotos', () => {
    expect(photoVariant('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/5e6f7a8b.jpg', 'medium')).toBe('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg');
    expect(photoVariant('//photo.yupoo.com/nordlicht/3f9a1c7d2b/small.jpg', 'big')).toBe('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/big.jpg');
    expect(photoVariant('https://evil.example/a/b/c.jpg', 'big')).toBeNull();
  });
});

describe('Pfade der Leinwand', () => {
  it('bildet Seller-Seiten samt Abfrage auf /y/<seller>/… ab', () => {
    expect(canvasPath('https://nordlicht.x.yupoo.com/albums/42?uid=1')).toBe('/y/nordlicht/albums/42?uid=1');
    expect(canvasPath('http://Nordlicht.x.yupoo.com/')).toBe('/y/nordlicht/');
    expect(canvasPath('https://x.yupoo.com/photos/feldweg/categories/3')).toBe('/y/feldweg/categories/3');
    expect(canvasPath('https://x.yupoo.com/login')).toBeNull();
    expect(canvasPath('https://nordlicht.x.yupoo.com.evil.example/')).toBeNull();
  });
});
