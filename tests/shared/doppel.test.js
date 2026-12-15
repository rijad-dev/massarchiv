import { describe, it, expect } from 'vitest';
import { doppelUrl, doppelUrlOf, frameName, refOfFrame, readDoppelMessage, DOPPEL_ORIGIN } from '../../shared/doppel.js';
import { shopLinkOf } from '../../shared/shops.js';

describe('doppel.fit-Link', () => {
  it('baut den Link aus Taobao, Weidian und 1688', () => {
    expect(doppelUrl(['https://item.taobao.com/item.htm?id=700012345678'])).toBe('https://doppel.fit/item/taobao/700012345678');
    expect(doppelUrl(['https://weidian.com/item.html?itemID=7000123456'])).toBe('https://doppel.fit/item/weidian/7000123456');
    expect(doppelUrl(['https://detail.1688.com/offer/612345678901.html'])).toBe('https://doppel.fit/item/1688/612345678901');
  });

  it('nimmt Tmall als Taobao und findet Shop-Links in Agenten-Links', () => {
    expect(doppelUrl(['https://detail.tmall.com/item.htm?id=681234567890'])).toBe('https://doppel.fit/item/taobao/681234567890');
    expect(doppelUrl(['https://www.kakobuy.com/item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D1234567'])).toBe('https://doppel.fit/item/weidian/1234567');
  });

  it('bevorzugt wie beim Preis Weidian und lässt Teile ohne Shop-Link aus', () => {
    expect(doppelUrl(['https://item.taobao.com/item.htm?id=111111111', 'https://weidian.com/item.html?itemID=222222222'])).toBe('https://doppel.fit/item/weidian/222222222');
    expect(doppelUrl(['https://nordlicht.x.yupoo.com/albums/12'])).toBeNull();
    expect(doppelUrl([])).toBeNull();
    expect(doppelUrl(undefined)).toBeNull();
    expect(doppelUrlOf(null)).toBeNull();
    expect(doppelUrlOf(shopLinkOf('https://item.taobao.com/item.htm?id=700012345678'))).toBe('https://doppel.fit/item/taobao/700012345678');
  });
});

describe('Frame und Nachrichten', () => {
  it('trägt den Bezug im Frame-Namen', () => {
    expect(frameName('wish:abc123')).toBe('massarchiv-doppel:wish:abc123');
    expect(refOfFrame('massarchiv-doppel:album:nordlicht:12345')).toBe('album:nordlicht:12345');
    expect(refOfFrame('irgendwas')).toBeNull();
  });

  it('nimmt nur gültige Zahlen von doppel.fit an', () => {
    const ok = { source: 'massarchiv-doppel', ref: 'wish:abc', count: 994 };
    expect(DOPPEL_ORIGIN).toBe('https://doppel.fit');
    expect(readDoppelMessage(ok)).toEqual({ ref: 'wish:abc', count: 994 });
    expect(readDoppelMessage({ ...ok, count: 0 })).toEqual({ ref: 'wish:abc', count: 0 });
    for (const bad of [null, 'text', { ...ok, source: 'andere' }, { ...ok, count: -1 }, { ...ok, count: 2.5 }, { ...ok, count: 1_000_001 }, { ...ok, count: '994' }, { ...ok, ref: '' }, { ...ok, ref: 'x'.repeat(200) }]) {
      expect(readDoppelMessage(bad)).toBeNull();
    }
  });
});
