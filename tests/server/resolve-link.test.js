import { describe, it, expect } from 'vitest';
import { classifyLink, resolveLink, isPrivateAddress, urlsIn } from '../../server/wishlist/resolve.js';

const WD = 'https://weidian.com/item.html?itemID=1234567890';
const TB = 'https://item.taobao.com/item.htm?id=987654321012';
const publicDns = async () => [{ address: '203.0.113.7', family: 4 }];

function redirects(map) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    const hit = map[String(url)];
    if (!hit) return { status: 404, headers: new Headers(), text: async () => '' };
    if (hit.location) return { status: 301, headers: new Headers({ location: hit.location }), text: async () => '' };
    return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), text: async () => hit.body };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

describe('Link einfügen: erkennen', () => {
  it('erkennt Yupoo-Alben und Shop-Artikel, auch in Agenten-Links', () => {
    expect(classifyLink('https://nordlicht.x.yupoo.com/albums/812345670?uid=1')).toMatchObject({ kind: 'yupoo' });
    expect(classifyLink(WD)).toEqual({ kind: 'shop', shop: 'weidian', id: '1234567890', url: WD });
    expect(classifyLink(`https://www.kakobuy.com/item/details?url=${encodeURIComponent(TB)}`)).toMatchObject({ kind: 'shop', shop: 'taobao' });
    expect(classifyLink('https://nordlicht.x.yupoo.com/categories/1')).toBeNull();
    expect(classifyLink('https://example.com/')).toBeNull();
  });

  it('findet Links mitten im Text, auch ohne https', () => {
    expect(urlsIn('Schau mal hier: https://weidian.com/item.html?itemID=1234567890 ist gut')).toEqual([WD]);
    expect(urlsIn('【淘宝】item.taobao.com/item.htm?id=987654321012 「Hose」')).toEqual([TB]);
    expect(urlsIn('nichts')).toEqual([]);
  });
});

describe('Link einfügen: auflösen', () => {
  it('nimmt erkannte Links ohne Netzabruf', async () => {
    const fetchImpl = redirects({});
    expect(await resolveLink(`Hose ${WD}`, { fetchImpl, lookup: publicDns })).toMatchObject({ kind: 'shop', shop: 'weidian', input: WD });
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it('folgt Kurzlinks über höchstens drei Weiterleitungen', async () => {
    const fetchImpl = redirects({
      'https://kurz.example/a': { location: 'https://kurz.example/b' },
      'https://kurz.example/b': { location: `https://www.kakobuy.com/item/details?url=${encodeURIComponent(WD)}` },
    });
    expect(await resolveLink('https://kurz.example/a', { fetchImpl, lookup: publicDns })).toMatchObject({ kind: 'shop', shop: 'weidian', input: 'https://kurz.example/a' });
    expect(fetchImpl.calls.every((c) => c.init.redirect === 'manual')).toBe(true);
  });

  it('liest Ziel-Links aus einer Weiterleitungsseite (Taobao-Kurzlinks)', async () => {
    const fetchImpl = redirects({ 'https://e.tb.cn/h.abc': { body: `<script>var url = '${TB}&spm=x';</script>` } });
    expect(await resolveLink('https://e.tb.cn/h.abc', { fetchImpl, lookup: publicDns })).toMatchObject({ kind: 'shop', shop: 'taobao', id: '987654321012' });
  });

  it('gibt nach drei Sprüngen auf', async () => {
    const fetchImpl = redirects({
      'https://k.example/1': { location: 'https://k.example/2' },
      'https://k.example/2': { location: 'https://k.example/3' },
      'https://k.example/3': { location: 'https://k.example/4' },
      'https://k.example/4': { location: WD },
    });
    expect(await resolveLink('https://k.example/1', { fetchImpl, lookup: publicDns })).toBeNull();
  });

  it('ruft keine lokalen, privaten oder unsicheren Ziele ab', async () => {
    const fetchImpl = redirects({ 'https://kurz.example/a': { location: 'https://intern.example/x' } });
    const lookup = async (host) => (host === 'intern.example' ? [{ address: '192.168.1.10', family: 4 }] : [{ address: '203.0.113.7', family: 4 }]);
    expect(await resolveLink('https://kurz.example/a', { fetchImpl, lookup })).toBeNull();
    expect(fetchImpl.calls.map((c) => c.url)).toEqual(['https://kurz.example/a']);
    for (const bad of ['http://kurz.example/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://localhost/a', 'https://kurz.example:8080/a', 'https://user:pw@kurz.example/a']) {
      const f = redirects({});
      expect(await resolveLink(bad, { fetchImpl: f, lookup: publicDns })).toBeNull();
      expect(f.calls).toHaveLength(0);
    }
  });

  it('erkennt private Adressen', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ['203.0.113.7', '8.8.8.8', '2606:4700::1111']) expect(isPrivateAddress(ip)).toBe(false);
  });
});
