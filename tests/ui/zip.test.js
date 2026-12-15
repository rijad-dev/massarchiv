import { describe, it, expect } from 'vitest';
import { crc32, zipStore } from '../../src/lib/zip.js';
import { dhashFromGray } from '../../src/lib/dhash.js';

const utf8 = (s) => new TextEncoder().encode(s);
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

describe('CRC-32', () => {
  it('stimmt mit den bekannten Prüfsummen überein', () => {
    expect(crc32(utf8('hello'))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
  });
});

describe('ZIP ohne Kompression', () => {
  const files = [
    { name: '01-cover.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
    { name: 'beschreibung.txt', data: utf8('1 – Zip-Hoodie\nhttps://example.com/a\n') },
    { name: 'äöü.txt', data: utf8('Umlaute') },
  ];
  const date = new Date(2026, 11, 15, 10, 30, 20);
  const zip = zipStore(files, date);

  it('beginnt mit einem lokalen Kopf und endet mit dem Verzeichnisende', () => {
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const end = zip.length - 22;
    expect(u32(zip, end)).toBe(0x06054b50);
    expect(u16(zip, end + 8)).toBe(3);
    expect(u16(zip, end + 10)).toBe(3);
  });

  it('lässt sich über das zentrale Verzeichnis wieder lesen', () => {
    const end = zip.length - 22;
    let at = u32(zip, end + 16);
    const decoder = new TextDecoder();
    for (const f of files) {
      expect(u32(zip, at)).toBe(0x02014b50);
      expect(u16(zip, at + 8) & 0x0800).toBe(0x0800);
      expect(u16(zip, at + 10)).toBe(0);
      expect(u16(zip, at + 12)).toBe((10 << 11) | (30 << 5) | 10);
      expect(u16(zip, at + 14)).toBe(((2026 - 1980) << 9) | (12 << 5) | 15);
      const crc = u32(zip, at + 16);
      const size = u32(zip, at + 20);
      const nameLen = u16(zip, at + 28);
      const local = u32(zip, at + 42);
      expect(decoder.decode(zip.slice(at + 46, at + 46 + nameLen))).toBe(f.name);
      expect(crc).toBe(crc32(f.data));
      expect(size).toBe(f.data.length);
      expect(u32(zip, local)).toBe(0x04034b50);
      const dataAt = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
      expect([...zip.slice(dataAt, dataAt + size)]).toEqual([...f.data]);
      at += 46 + nameLen;
    }
  });
});

describe('Fingerabdruck eines Fotos (dHash)', () => {
  const grid = (fn) => Array.from({ length: 72 }, (_, i) => fn(Math.floor(i / 9), i % 9));

  it('setzt ein Bit, wenn ein Pixel heller ist als sein rechter Nachbar', () => {
    expect(dhashFromGray(grid((r, c) => c * 10))).toBe('0000000000000000');
    expect(dhashFromGray(grid((r, c) => 200 - c * 10))).toBe('ffffffffffffffff');
    expect(dhashFromGray(grid((r, c) => (r === 0 ? 200 - c * 10 : c * 10)))).toBe('ff00000000000000');
  });

  it('lehnt eine falsche Größe ab', () => {
    expect(dhashFromGray([1, 2, 3])).toBeNull();
  });
});
