import { describe, it, expect } from 'vitest';
import { readAffCode, affiliateUrl } from '../../shared/affiliate.js';
import { shopLinkOf } from '../../shared/shops.js';

const WD = 'https://weidian.com/item.html?itemID=1234567890';

describe('Affiliate-Code lesen', () => {
  it('nimmt den Code selbst oder einen KakoBuy-Link mit Code', () => {
    expect(readAffCode(' ab12c ')).toBe('ab12c');
    expect(readAffCode(`https://www.kakobuy.com/item/details?url=${encodeURIComponent(WD)}&affcode=ab12c`)).toBe('ab12c');
    expect(readAffCode('kakobuy.com/register/?affcode=ab12c')).toBe('ab12c');
    expect(readAffCode('https://www.kakobuy.com/#/register?affcode=ab12c')).toBe('ab12c');
  });

  it('lehnt alles andere ab', () => {
    for (const bad of ['', null, 'a b', 'x"><script>', 'https://www.kakobuy.com/', 'https://kakobuy.com.evil.test/?affcode=ab12c', 'https://evil.test/?affcode=ab12c', 'https://ikako.vip/r/ab12c', 'a'.repeat(41)]) {
      expect(readAffCode(bad)).toBeNull();
    }
  });
});

describe('Affiliate-Link bauen', () => {
  it('setzt den eigenen Code auf die KakoBuy-Artikelseite', () => {
    const url = affiliateUrl(['https://nordlicht.x.yupoo.com/albums/1?uid=1', WD], 'ab12c');
    expect(url).toBe(`https://www.kakobuy.com/item/details?url=${encodeURIComponent(WD)}&affcode=ab12c`);
    expect(shopLinkOf(url)?.url).toBe(WD);
  });

  it('ersetzt fremde Codes in Agenten-Links', () => {
    const url = affiliateUrl([`https://www.kakobuy.com/item/details?url=${encodeURIComponent(WD)}&affcode=fremd`], 'ab12c');
    expect(url).toContain('affcode=ab12c');
    expect(url).not.toContain('fremd');
  });

  it('liefert ohne Code oder Shop-Link nichts, nie einen Link ohne Code', () => {
    expect(affiliateUrl([WD], '')).toBeNull();
    expect(affiliateUrl([WD], undefined)).toBeNull();
    expect(affiliateUrl(['https://nordlicht.x.yupoo.com/'], 'ab12c')).toBeNull();
    expect(affiliateUrl(undefined, 'ab12c')).toBeNull();
  });
});
