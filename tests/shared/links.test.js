import { describe, it, expect } from 'vitest';
import { extractShopLinks, mergeLinks } from '../../shared/links.js';

describe('Shop-Links aus Albumtexten', () => {
  it('findet Links mit und ohne https, auch Agenten-Links', () => {
    const text = [
      'https://weidian.com/item.html?itemID=1234567890',
      'Taobao: item.taobao.com/item.htm?id=681234567890 Agent: https://www.kakobuy.com/item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D1234567890&affcode=abc',
      'Kurz: m.tb.cn/h.5abcdE?tk=x, 1688: detail.1688.com/offer/123456789.html.',
      'Tmall https://detail.tmall.com/item.htm?id=55',
    ].join('\n');
    expect(extractShopLinks(text)).toEqual([
      'https://weidian.com/item.html?itemID=1234567890',
      'https://item.taobao.com/item.htm?id=681234567890',
      'https://www.kakobuy.com/item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D1234567890&affcode=abc',
      'https://m.tb.cn/h.5abcdE?tk=x',
      'https://detail.1688.com/offer/123456789.html',
      'https://detail.tmall.com/item.htm?id=55',
    ]);
  });

  it('ignoriert Yupoo selbst, Fremdes ohne https und Unsinn', () => {
    expect(extractShopLinks('https://nordlicht.x.yupoo.com/albums/1 javascript:alert(1) z.B. 100% Baumwolle')).toEqual([]);
  });

  it('nimmt weitere ausgeschriebene https-Links mit', () => {
    expect(extractShopLinks('Mehr unter https://example-shop.com/p/12')).toEqual(['https://example-shop.com/p/12']);
  });

  it('führt Links ohne Doppelte zusammen, höchstens 20', () => {
    const many = Array.from({ length: 25 }, (_, i) => `https://weidian.com/item.html?itemID=${i}`);
    expect(mergeLinks(['https://a.example/'], ['https://a.example/', 'https://b.example/'])).toEqual(['https://a.example/', 'https://b.example/']);
    expect(mergeLinks(many)).toHaveLength(20);
  });
});
