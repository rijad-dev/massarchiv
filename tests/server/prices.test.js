import { describe, it, expect } from 'vitest';
import { weidianUrl, readWeidian, fetchWeidianPrice, PriceError } from '../../server/prices/weidian.js';
import { readEcb, createFx } from '../../server/prices/fx.js';

// Erfundene Antworten im Aufbau der echten Schnittstellen.
const weidian = (over = {}) => ({
  status: { code: 0, message: 'OK' },
  result: {
    itemId: 1234567890,
    itemTitle: 'Testjacke',
    itemDiscountLowPrice: 16800,
    itemOriginalLowPrice: 19800,
    skuInfos: [
      { skuInfo: { id: 1, title: 's', discountPrice: 16800, originalPrice: 19800 } },
      { skuInfo: { id: 2, title: 'M', discountPrice: 17200, originalPrice: 19800 } },
      { skuInfo: { id: 3, title: '黑色 XL', discountPrice: 17900, originalPrice: 19800 } },
    ],
    ...over,
  },
});

const respond = (body, { status = 200 } = {}) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ 'content-type': 'application/json' }),
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

describe('Weidian-Preis', () => {
  it('baut die feste Adresse nur aus Ziffern', () => {
    expect(weidianUrl('1234567890')).toBe('https://thor.weidian.com/detail/getItemSkuInfo/1.0?param=%7B%22itemId%22%3A%221234567890%22%7D');
    expect(() => weidianUrl('12&x=1')).toThrow(PriceError);
  });

  it('nimmt den Preis der passenden Größe, sonst den niedrigsten, in ¥', () => {
    expect(readWeidian(weidian(), { size: 'm' })).toEqual({ cny: 172, sku: 'M', title: 'Testjacke' });
    expect(readWeidian(weidian(), { size: 'XL' })).toEqual({ cny: 179, sku: '黑色 XL', title: 'Testjacke' });
    expect(readWeidian(weidian(), { size: '44' })).toEqual({ cny: 168, sku: null, title: 'Testjacke' });
    expect(readWeidian(weidian({ skuInfos: [] }))).toEqual({ cny: 168, sku: null, title: 'Testjacke' });
  });

  it('meldet unbekannte Artikel und unsinnige Preise verständlich', () => {
    expect(() => readWeidian({ status: { code: 404, message: 'x' } })).toThrow(/Weidian/);
    expect(() => readWeidian(weidian({ itemDiscountLowPrice: 0, itemOriginalLowPrice: 0, skuInfos: [] }))).toThrow(PriceError);
  });

  it('ruft ab, ohne Weiterleitungen zu folgen, und prüft Antwort und Größe', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, init }); return respond(weidian())(); };
    const r = await fetchWeidianPrice('1234567890', { size: 'S', fetchImpl });
    expect(r.cny).toBe(168);
    expect(calls[0].url).toBe(weidianUrl('1234567890'));
    expect(calls[0].init.redirect).toBe('manual');
    await expect(fetchWeidianPrice('1234567890', { fetchImpl: respond('kein json') })).rejects.toThrow(PriceError);
    await expect(fetchWeidianPrice('1234567890', { fetchImpl: respond('x', { status: 302 }) })).rejects.toThrow(PriceError);
    await expect(fetchWeidianPrice('1234567890', { fetchImpl: respond('x'.repeat(1_100_000)) })).rejects.toThrow(/groß/);
  });
});

const ECB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<Cube><Cube time='2026-12-11'><Cube currency='USD' rate='1.05'/><Cube currency='CNY' rate='7.5'/></Cube></Cube></gesmes:Envelope>`;

describe('Wechselkurs der EZB', () => {
  it('liest Datum und ¥ je €', () => {
    expect(readEcb(ECB_XML)).toEqual({ cnyPerEur: 7.5, date: '2026-12-11' });
    expect(readEcb(ECB_XML.replace("rate='7.5'", "rate='75'"))).toBeNull();
    expect(readEcb('<html>Wartung</html>')).toBeNull();
  });

  it('hält den Kurs zwölf Stunden und behält bei Fehlern den letzten', async () => {
    let t = 1_000_000;
    let fail = false;
    let calls = 0;
    const fetchImpl = async () => { calls += 1; if (fail) throw new Error('offline'); return { ok: true, status: 200, text: async () => ECB_XML }; };
    const fx = createFx({ fetchImpl, now: () => t });
    expect(await fx.get()).toMatchObject({ cnyPerEur: 7.5, date: '2026-12-11', source: 'ezb' });
    await fx.get();
    expect(calls).toBe(1);
    t += 13 * 3_600_000;
    fail = true;
    expect(await fx.get()).toMatchObject({ cnyPerEur: 7.5, stale: true });
    expect(await createFx({ fetchImpl, now: () => t }).get()).toBeNull();
  });
});
