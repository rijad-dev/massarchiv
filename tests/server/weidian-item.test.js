import { describe, it, expect } from 'vitest';
import { readWeidianItem, fetchWeidianItem, weidianPhoto } from '../../server/prices/weidian.js';

const PIC = (n) => `https://si.geilicdn.com/pcitem1111-${n}_3333_3333.jpg`;
// Gekürzt nach dem Muster der echten Antworten (getItemSkuInfo, getDetailDesc).
const SKU = {
  status: { code: 0 },
  result: {
    itemTitle: 'Nordlicht Jeans weiß（Pre-sale）',
    itemMainPic: PIC('main'),
    itemDiscountLowPrice: 34900,
    skuInfos: [{ skuInfo: { title: 'M', img: PIC('main'), discountPrice: 34900 } }, { skuInfo: { title: 'L', img: '', discountPrice: 36900 } }],
  },
};
const DESC = {
  status: { code: 0 },
  result: {
    item_detail: {
      desc_content: [
        { type: 1, text: 'Material: 100% Baumwolle' },
        { type: 2, url: PIC('a') },
        { type: 2, url: PIC('b') },
        { type: 2, url: 'https://evil.example/x.jpg' },
        { type: 10000, text: '购前说明', url: PIC('hinweis') },
      ],
    },
  },
};

describe('Weidian-Artikel lesen', () => {
  it('liefert Titel, Preis, Text und Fotos ohne Doppelte und fremde Hosts', () => {
    expect(readWeidianItem(SKU, DESC)).toEqual({
      title: 'Nordlicht Jeans weiß（Pre-sale）',
      cny: 349,
      text: 'Material: 100% Baumwolle',
      photos: [PIC('main'), PIC('a'), PIC('b')],
    });
  });

  it('kommt ohne Beschreibung mit dem Hauptbild aus', () => {
    expect(readWeidianItem(SKU, null).photos).toEqual([PIC('main')]);
  });

  it('meldet unbekannte Artikel', () => {
    expect(() => readWeidianItem({ status: { code: 2 } }, DESC)).toThrow(/kennt den Artikel nicht/);
  });

  it('fragt beide Schnittstellen mit fester Adresse ab', async () => {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(String(url));
      const body = String(url).includes('getDetailDesc') ? DESC : SKU;
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    };
    const item = await fetchWeidianItem('1234567890', { fetchImpl });
    expect(item.photos).toHaveLength(3);
    expect(urls.every((u) => u.startsWith('https://thor.weidian.com/detail/'))).toBe(true);
    expect(urls.some((u) => u.includes('getDetailDesc') && u.includes('1234567890'))).toBe(true);
  });

  it('übersteht eine fehlende Beschreibung', async () => {
    const fetchImpl = async (url) => (String(url).includes('getDetailDesc')
      ? { ok: false, status: 500, text: async () => '' }
      : { ok: true, status: 200, text: async () => JSON.stringify(SKU) });
    expect((await fetchWeidianItem('1234567890', { fetchImpl })).photos).toEqual([PIC('main')]);
  });

  it('lehnt ungültige Nummern ab', async () => {
    await expect(fetchWeidianItem('12ab', { fetchImpl: async () => { throw new Error('nie'); } })).rejects.toMatchObject({ status: 400 });
  });

  it('verkleinert Fotos über den Weidian-Server und nimmt nur dessen Bilder', () => {
    expect(weidianPhoto(PIC('a'), 'small')).toBe(`${PIC('a')}?w=320`);
    expect(weidianPhoto(PIC('a'), 'medium')).toBe(`${PIC('a')}?w=1000`);
    expect(weidianPhoto(PIC('a'), 'big')).toBe(`${PIC('a')}?w=1600`);
    expect(weidianPhoto('https://evil.example/a.jpg', 'small')).toBeNull();
    expect(weidianPhoto('http://si.geilicdn.com/a.jpg', 'small')).toBeNull();
    expect(weidianPhoto('https://geilicdn.com.evil.example/a.jpg', 'small')).toBeNull();
  });
});
