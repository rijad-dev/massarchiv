import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseAlbumList, parseAlbum, decodeYupooRedirect } from '../../server/yupoo/parse.js';

const fixture = (name) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'yupoo', name), 'utf8');

describe('Albumliste eines Sellers', () => {
  const list = parseAlbumList(fixture('seller-albums.html'), 'https://nordlicht.x.yupoo.com/albums');

  it('findet jedes Album genau einmal mit Nummer und Titel', () => {
    expect(list.map((a) => a.albumId)).toEqual(['812345670', '812345601', '265990001']);
    expect(list[0]).toMatchObject({ title: '￥229 Cargo K1042', url: 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1', price: { amount: 229, currency: 'CNY' } });
    expect(list[1].price).toEqual({ amount: 268, currency: 'CNY' });
  });

  it('nimmt als Cover die mittlere Größe, auch bei nachgeladenen Bildern', () => {
    expect(list.map((a) => a.cover)).toEqual([
      'https://photo.yupoo.com/nordlicht/7c1e9a4b30/medium.jpg',
      'https://photo.yupoo.com/nordlicht/2d8f6b1c95/medium.jpg',
      'https://photo.yupoo.com/nordlicht/0f0f0f0f0f/medium.jpg',
    ]);
  });
});

describe('Album-Seite', () => {
  const album = parseAlbum(fixture('album.html'), 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1');

  it('liest Titel ohne Bildzähler, Seller und Beschreibung', () => {
    expect(album.title).toBe('￥229 Cargo K1042');
    expect(album.albumId).toBe('812345670');
    expect(album.seller).toBe('nordlicht');
    expect(album.sellerName).toBe('Nordlicht Archiv');
    expect(album.description).toContain('Material: 100% Baumwolle');
    expect(album.description).not.toContain('<');
  });

  it('sammelt Fotos ohne Videos und Doppelte, in allen Größen', () => {
    expect(album.photos).toHaveLength(3);
    expect(album.photos[0]).toEqual({
      original: 'https://photo.yupoo.com/nordlicht/3f9a1c7d2b/5e6f7a8b.jpg',
      big: 'https://photo.yupoo.com/nordlicht/3f9a1c7d2b/big.jpg',
      medium: 'https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg',
      small: 'https://photo.yupoo.com/nordlicht/3f9a1c7d2b/small.jpg',
    });
  });

  it('löst Yupoos Weiterleitungen in den Links auf', () => {
    expect(album.links).toContain('https://weidian.com/item.html?itemID=1234567890');
  });
});

describe('Weiterleitungen', () => {
  it('entschlüsselt doppelt kodierte Ziele und lehnt Fremdes ab', () => {
    expect(decodeYupooRedirect('https://x.yupoo.com/external?url=https%253A%252F%252Fweidian.com%252F%253Fuserid%253D1')).toBe('https://weidian.com/?userid=1');
    expect(decodeYupooRedirect('https://x.yupoo.com/external?url=javascript%253Aalert(1)')).toBeNull();
    expect(decodeYupooRedirect('https://evil.example/external?url=https%253A%252F%252Fa.b')).toBeNull();
  });
});
