import { describe, it, expect } from 'vitest';
import { siteOf } from '../../extension/lib/site.js';

describe('Welche Seite ist offen', () => {
  it('erkennt Shops und Agenten', () => {
    expect(siteOf('https://item.taobao.com/item.htm?id=1')).toMatchObject({ key: 'taobao', label: 'Taobao', serverReads: false });
    expect(siteOf('https://detail.tmall.com/item.htm?id=1')).toMatchObject({ key: 'tmall' });
    expect(siteOf('https://detail.1688.com/offer/1.html')).toMatchObject({ key: '1688' });
    expect(siteOf('https://www.kakobuy.com/item/details?url=x')).toMatchObject({ key: 'kakobuy', label: 'KakoBuy', serverReads: false });
    expect(siteOf('https://www.cnfans.com/product?id=1')).toMatchObject({ key: 'agent', label: 'cnfans.com' });
  });

  it('lässt Yupoo-Alben und Weidian den Server lesen', () => {
    expect(siteOf('https://nordlicht.x.yupoo.com/albums/812345670?uid=1')).toMatchObject({ key: 'yupoo', serverReads: true });
    expect(siteOf('https://weidian.com/item.html?itemID=1234567890')).toMatchObject({ key: 'weidian', serverReads: true });
    expect(siteOf('https://www.kakobuy.com/item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D1234567890')).toMatchObject({ serverReads: true });
    expect(siteOf('https://nordlicht.x.yupoo.com/categories/1')).toMatchObject({ key: 'other', serverReads: false });
  });

  it('kennt Seiten, die sich nicht lesen lassen', () => {
    expect(siteOf('edge://extensions')).toMatchObject({ key: 'none' });
    expect(siteOf('')).toMatchObject({ key: 'none' });
    expect(siteOf('https://shop.example/x')).toMatchObject({ key: 'other', label: 'shop.example' });
  });
});
