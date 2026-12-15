import { describe, it, expect } from 'vitest';
import { shopLinkOf, bestShopLink, findShopEntry } from '../../shared/shops.js';

const enc = encodeURIComponent;
const WD = 'https://weidian.com/item.html?itemID=1234567890';
const TB = 'https://item.taobao.com/item.htm?id=987654321012';

describe('Shop-Links erkennen', () => {
  it('erkennt Weidian in seinen Schreibweisen', () => {
    for (const url of [WD, 'https://shop1122334.v.weidian.com/item.html?itemID=1234567890', 'https://weidian.com/item.html?itemId=1234567890&spider_token=x', 'http://k.youshop10.com/item.html?itemID=1234567890']) {
      expect(shopLinkOf(url)).toEqual({ shop: 'weidian', id: '1234567890', url: WD });
    }
  });

  it('erkennt Taobao, Tmall und 1688', () => {
    expect(shopLinkOf(TB)).toEqual({ shop: 'taobao', id: '987654321012', url: TB });
    expect(shopLinkOf('https://m.intl.taobao.com/detail/detail.html?id=987654321012')?.id).toBe('987654321012');
    expect(shopLinkOf('https://world.taobao.com/item/987654321012.htm')?.id).toBe('987654321012');
    expect(shopLinkOf('https://detail.tmall.com/item.htm?id=555666777888')).toEqual({ shop: 'tmall', id: '555666777888', url: 'https://detail.tmall.com/item.htm?id=555666777888' });
    expect(shopLinkOf('https://detail.1688.com/offer/612345678901.html')).toEqual({ shop: '1688', id: '612345678901', url: 'https://detail.1688.com/offer/612345678901.html' });
  });

  it('packt Agenten-Links aus', () => {
    expect(shopLinkOf(`https://www.kakobuy.com/item/details?url=${enc(WD)}&affcode=abc`)?.url).toBe(WD);
    expect(shopLinkOf(`https://www.superbuy.com/en/page/buy?nTag=Home-search&url=${enc(TB)}`)?.url).toBe(TB);
    expect(shopLinkOf(`https://www.allchinabuy.com/en/page/buy/?url=${enc(WD)}`)?.url).toBe(WD);
    expect(shopLinkOf(`https://www.sugargoo.com/#/home/productDetail?productLink=${enc(TB)}`)?.url).toBe(TB);
    expect(shopLinkOf(`https://www.acbuy.com/product?url=${enc(WD)}&id=1234567890&source=WD`)?.url).toBe(WD);
    expect(shopLinkOf('https://cnfans.com/product/?shop_type=weidian&id=1234567890')?.url).toBe(WD);
    expect(shopLinkOf('https://mulebuy.com/product/?shop_type=taobao&id=987654321012')?.url).toBe(TB);
    expect(shopLinkOf('https://oopbuy.com/product/weidian/1234567890')?.url).toBe(WD);
  });

  it('kennt auch bbdbuy, cssbuy, loongbuy und doppelt kodierte Links', () => {
    expect(shopLinkOf('https://www.bbdbuy.com/goods/WEIDIAN/1234567890?from=search')?.url).toBe(WD);
    expect(shopLinkOf('https://www.bbdbuy.com/goods/TAOBAO/987654321012')?.url).toBe(TB);
    expect(shopLinkOf('https://www.cssbuy.com/item-micro-1234567890.html?invite=abc')?.url).toBe(WD);
    expect(shopLinkOf('https://www.cssbuy.com/item-987654321012.html')?.url).toBe(TB);
    expect(shopLinkOf('https://www.cssbuy.com/item-1688-612345678901.html')?.url).toBe('https://detail.1688.com/offer/612345678901.html');
    expect(shopLinkOf('https://loongbuy.com/product-details?invitecode=X1&weidian=1234567890')?.url).toBe(WD);
    expect(shopLinkOf('https://loongbuy.com/product-details?taobao=987654321012')?.url).toBe(TB);
    expect(shopLinkOf(`https://www.sugargoo.com/products?productLink=${enc(enc(TB))}`)?.url).toBe(TB);
    expect(shopLinkOf('https://www.cssbuy.com/item-micro-12ab.html')).toBeNull();
  });

  it('nimmt nur Ziffern als Artikelnummer und lehnt Fremdes ab', () => {
    expect(shopLinkOf('https://weidian.com/item.html?itemID=12ab')).toBeNull();
    expect(shopLinkOf('https://weidian.com.evil.example/item.html?itemID=1234567890')).toBeNull();
    expect(shopLinkOf('https://evil.example/?url=https%3A%2F%2Fevil.example%2F')).toBeNull();
    expect(shopLinkOf('javascript:alert(1)')).toBeNull();
    expect(shopLinkOf('kein link')).toBeNull();
    expect(shopLinkOf(`https://www.kakobuy.com/item/details?url=${enc('https://weidian.com/item.html?itemID=1' + '0'.repeat(30))}`)).toBeNull();
  });

  it('wählt aus allen Links eines Teils den besten: Weidian zuerst', () => {
    const links = ['https://lion.x.yupoo.com/albums/1', TB, `https://www.kakobuy.com/item/details?url=${enc(WD)}`];
    expect(bestShopLink(links)).toMatchObject({ shop: 'weidian', id: '1234567890' });
    expect(bestShopLink([TB])).toMatchObject({ shop: 'taobao' });
    expect(bestShopLink(['https://lion.x.yupoo.com/albums/1'])).toBeNull();
    expect(bestShopLink(undefined)).toBeNull();
  });
});

describe('Eintrag zu einem Shop-Artikel finden', () => {
  const hit = shopLinkOf(WD);
  it('findet den Eintrag über seine Quelle', () => {
    const entries = [{ id: 'a', source: { kind: 'weidian', itemId: '1234567890' }, links: [] }];
    expect(findShopEntry(entries, hit)?.id).toBe('a');
  });

  it('findet den Eintrag über einen seiner Links, auch über einen Agenten', () => {
    const entries = [
      { id: 'x', source: { kind: 'yupoo' }, links: ['https://example.com'] },
      { id: 'b', source: { kind: 'yupoo' }, links: [`https://www.kakobuy.com/item/details?url=${enc(WD)}`] },
    ];
    expect(findShopEntry(entries, hit)?.id).toBe('b');
  });

  it('liefert null, wenn der Artikel nirgends steht', () => {
    expect(findShopEntry([{ id: 'c', links: ['https://item.taobao.com/item.htm?id=555555'] }], hit)).toBeNull();
    expect(findShopEntry(undefined, hit)).toBeNull();
  });
});
