import { describe, it, expect } from 'vitest';
import { createWikimedia, stripHtml, THUMB_WIDTH } from '../../server/tiktok/wikimedia.js';

// Fake-Fetch: Routen bekommen die URL und liefern JSON, eine Response oder nichts.
function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    const u = new URL(url);
    for (const route of routes) {
      const out = route(u);
      if (out instanceof Response) return out;
      if (out !== undefined) return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('nicht gefunden', { status: 404 });
  };
  return { impl, calls };
}

const claim = (value) => [{ mainsnak: { datavalue: { value } } }];
const wikidata = (u) => {
  if (u.hostname !== 'www.wikidata.org') return undefined;
  const action = u.searchParams.get('action');
  const search = u.searchParams.get('search');
  if (action === 'wbsearchentities') {
    if (search === 'Niemand') return { search: [{ id: 'Q1' }] };
    return { search: [{ id: 'Q100' }, { id: 'Q200' }, { id: 'Q300' }] };
  }
  if (action === 'wbgetentities') {
    return {
      entities: {
        Q1: { claims: { P31: claim({ id: 'Q11424' }) } },
        Q100: { claims: { P31: claim({ id: 'Q11424' }) } },
        Q200: { claims: { P31: claim({ id: 'Q5' }), P373: claim('Person A') }, labels: { de: { value: 'Person A' } }, descriptions: { de: { value: 'erfundene Schauspielerin' } } },
        Q300: { claims: { P31: claim({ id: 'Q5' }) }, sitelinks: { commonswiki: { title: 'Category:Person B' } }, labels: { en: { value: 'Person B' } } },
      },
    };
  }
  return undefined;
};

const file = (pageid, title, { w = 2000, h = 3000, mime = 'image/jpeg', license = 'CC BY-SA 4.0', host = 'upload.wikimedia.org', thumbHost = host } = {}) => ({
  pageid,
  title,
  imageinfo: [{
    url: `https://${host}/wikipedia/commons/a/ab/${pageid}.jpg`,
    descriptionurl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
    width: w,
    height: h,
    mime,
    thumburl: `https://${thumbHost}/wikipedia/commons/thumb/a/ab/${pageid}.jpg/1280px-${pageid}.jpg`,
    thumbwidth: Math.min(w, 1280),
    thumbheight: Math.round((h * Math.min(w, 1280)) / w),
    extmetadata: {
      LicenseShortName: { value: license },
      LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
      Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Fotograf">Fotograf &amp; Co</a>' },
    },
  }],
});

const commons = (u) => {
  if (u.hostname !== 'commons.wikimedia.org') return undefined;
  if (u.searchParams.get('list') === 'categorymembers') {
    return { query: { categorymembers: [{ title: 'Category:Person A in 2019' }, { title: 'Category:Signatures of Person A' }, { title: 'Category:Wax figures of Person A' }] } };
  }
  const cat = u.searchParams.get('gcmtitle');
  if (cat === 'Category:Person A') {
    return {
      query: {
        pages: [
          file(1, 'File:Person A 2019.jpg'),
          file(2, 'File:Person A quer.jpg', { w: 3000, h: 2000 }),
          file(3, 'File:Person A klein.jpg', { w: 600, h: 900 }),
          file(4, 'File:Person A GFDL.jpg', { license: 'GFDL' }),
          file(5, 'File:Person A signature.png', { mime: 'image/png' }),
          file(6, 'File:Person A (cropped).jpg', { w: 1500, h: 2000, license: 'CC BY 2.0' }),
          file(7, 'File:Person A.tif', { mime: 'image/tiff' }),
          file(8, 'File:Person A fremd.jpg', { host: 'example.com' }),
        ],
      },
    };
  }
  if (cat === 'Category:Person A in 2019') return { query: { pages: [file(9, 'File:Person A Gala.jpg', { w: 1800, h: 3200, license: 'CC0' })] } };
  return undefined;
};

describe('Person auf Wikidata finden', () => {
  it('nimmt den ersten Menschen und dessen Commons-Kategorie', async () => {
    const { impl, calls } = fakeFetch([wikidata]);
    const r = await createWikimedia({ fetchImpl: impl }).lookupPerson('Person A');
    expect(r).toEqual({ state: 'gefunden', qid: 'Q200', label: 'Person A', description: 'erfundene Schauspielerin', category: 'Person A' });
    expect(calls.every((c) => new URL(c.url).hostname === 'www.wikidata.org')).toBe(true);
  });

  it('nimmt die Kategorie auch aus dem Commons-Sitelink', async () => {
    const { impl } = fakeFetch([(u) => {
      const r = wikidata(u);
      if (r?.search) return { search: [{ id: 'Q300' }] };
      return r;
    }]);
    const r = await createWikimedia({ fetchImpl: impl }).lookupPerson('Person B');
    expect(r).toMatchObject({ state: 'gefunden', qid: 'Q300', category: 'Person B', label: 'Person B' });
  });

  it('meldet, wenn kein Mensch gefunden wird', async () => {
    const { impl } = fakeFetch([wikidata]);
    expect(await createWikimedia({ fetchImpl: impl }).lookupPerson('Niemand')).toEqual({ state: 'nicht-gefunden' });
  });
});

describe('Kandidaten aus Commons', () => {
  it('nimmt nur hohe, große, frei lizenzierte Fotos von upload.wikimedia.org und sucht in Unterkategorien nach', async () => {
    const { impl, calls } = fakeFetch([commons]);
    const list = await createWikimedia({ fetchImpl: impl, random: () => 0 }).listCandidates('Person A');
    expect(list.map((c) => c.pageid).sort()).toEqual([1, 6, 9]);
    const c1 = list.find((c) => c.pageid === 1);
    expect(c1).toMatchObject({ license: 'CC BY-SA 4.0', artist: 'Fotograf & Co', title: 'File:Person A 2019.jpg' });
    expect(c1.thumb).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
    const fileQueries = calls.filter((c) => new URL(c.url).searchParams.get('generator') === 'categorymembers');
    expect(fileQueries.map((c) => new URL(c.url).searchParams.get('gcmtitle'))).toEqual(['Category:Person A', 'Category:Person A in 2019']);
    for (const c of fileQueries) expect(new URL(c.url).searchParams.get('iiurlwidth')).toBe(String(THUMB_WIDTH));
    expect(THUMB_WIDTH).toBe(1280);
  });

  it('fragt nur Wikimedia, ohne Weiterleitungen und ohne persönliche Angaben', async () => {
    const { impl, calls } = fakeFetch([wikidata, commons]);
    const wm = createWikimedia({ fetchImpl: impl, random: () => 0 });
    await wm.lookupPerson('Person A');
    await wm.listCandidates('Person A');
    expect(calls.length).toBeGreaterThanOrEqual(5);
    for (const c of calls) {
      expect(['www.wikidata.org', 'commons.wikimedia.org']).toContain(new URL(c.url).hostname);
      expect(c.opts.redirect).toBe('error');
      const ua = c.opts.headers?.['User-Agent'] ?? '';
      expect(ua.length).toBeGreaterThan(5);
      expect(ua).not.toMatch(/massarchiv|github|https?:|@/i);
    }
  });

  it('meldet Fehler der Schnittstelle verständlich', async () => {
    const down = createWikimedia({ fetchImpl: async () => new Response('x', { status: 503 }) });
    await expect(down.lookupPerson('Person A')).rejects.toThrow(/Wikimedia/);
    const huge = createWikimedia({ fetchImpl: async () => new Response('x'.repeat(2 * 1024 * 1024 + 10), { status: 200 }) });
    await expect(huge.listCandidates('Person A')).rejects.toThrow(/zu groß/);
  });
});

describe('Reihenfolge und Laden', () => {
  const cands = [
    { pageid: 6, title: 'File:A (cropped).jpg', width: 1500, height: 2000, thumb: 'https://upload.wikimedia.org/6.jpg' },
    { pageid: 1, title: 'File:A.jpg', width: 2000, height: 3000, thumb: 'https://upload.wikimedia.org/1.jpg' },
    { pageid: 9, title: 'File:B.jpg', width: 1800, height: 3200, thumb: 'https://upload.wikimedia.org/9.jpg' },
  ];

  it('lässt Bekanntes weg und setzt hohe, ungeschnittene Fotos nach vorn', () => {
    const wm = createWikimedia({ fetchImpl: async () => new Response(''), random: () => 0.99 });
    const order = wm.pickOrder(cands, new Set([9]));
    expect(order.map((c) => c.pageid)).toEqual([1, 6]);
    expect(wm.pickOrder(cands, new Set([1, 6, 9]))).toEqual([]);
  });

  it('lädt nur von upload.wikimedia.org über https', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
    const seen = [];
    const wm = createWikimedia({ fetchImpl: async (url, opts) => { seen.push({ url, opts }); return new Response(jpeg, { status: 200 }); } });
    const img = await wm.download(cands[1]);
    expect(img.type).toBe('jpg');
    expect(seen[0].opts.redirect).toBe('error');
    await expect(wm.download({ thumb: 'https://example.com/1.jpg' })).rejects.toThrow();
    await expect(wm.download({ thumb: 'http://upload.wikimedia.org/1.jpg' })).rejects.toThrow();
  });
});

describe('Urheber aus HTML', () => {
  it('entfernt Tags und löst Entitäten auf', () => {
    expect(stripHtml('<a href="x">Fotograf &amp; Co</a>\n <span>2019</span>')).toBe('Fotograf & Co 2019');
    expect(stripHtml('x'.repeat(500)).length).toBe(200);
    expect(stripHtml(null)).toBe('');
  });
});

describe('Commons wie es heute aussieht', () => {
  it('nimmt Vorschaubilder von thumb.wikimedia.org und lädt sie auch', async () => {
    const pages = Array.from({ length: 10 }, (_, i) => file(100 + i, `File:Person D ${i}.jpg`, { thumbHost: 'thumb.wikimedia.org' }));
    const { impl } = fakeFetch([(u) => (u.hostname === 'commons.wikimedia.org' ? { query: { pages } } : undefined)]);
    const list = await createWikimedia({ fetchImpl: impl, random: () => 0 }).listCandidates('Person D');
    expect(list).toHaveLength(10);
    expect(new URL(list[0].thumb).hostname).toBe('thumb.wikimedia.org');
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
    const wm = createWikimedia({ fetchImpl: async () => new Response(jpeg, { status: 200 }) });
    expect((await wm.download({ thumb: 'https://thumb.wikimedia.org/x/1280px-a.jpg' })).type).toBe('jpg');
  });

  it('steigt durch Sammelkategorien wie „by year“ ab und lässt fremde Kategorien und Wandbilder weg', async () => {
    const { impl, calls } = fakeFetch([(u) => {
      if (u.hostname !== 'commons.wikimedia.org') return undefined;
      if (u.searchParams.get('list') === 'categorymembers') {
        const t = u.searchParams.get('cmtitle');
        if (t === 'Category:Person C') return { query: { categorymembers: [{ title: 'Category:Person C by year' }, { title: 'Category:Some Film' }] } };
        if (t === 'Category:Person C by year') return { query: { categorymembers: [{ title: 'Category:Person C in 2019' }, { title: 'Category:Person C in 2021' }] } };
        return { query: { categorymembers: [] } };
      }
      const cat = u.searchParams.get('gcmtitle');
      if (cat === 'Category:Person C') return { query: { pages: [file(20, 'File:Person C mural in Santiago.jpg')] } };
      if (cat === 'Category:Person C in 2019') return { query: { pages: [file(21, 'File:Person C 2019.jpg')] } };
      if (cat === 'Category:Person C in 2021') return { query: { pages: [file(22, 'File:Person C 2021.jpg', { thumbHost: 'thumb.wikimedia.org' })] } };
      return { query: { pages: [] } };
    }]);
    const list = await createWikimedia({ fetchImpl: impl, random: () => 0 }).listCandidates('Person C');
    expect(list.map((c) => c.pageid).sort()).toEqual([21, 22]);
    const asked = calls.map((c) => new URL(c.url).searchParams.get('gcmtitle') ?? new URL(c.url).searchParams.get('cmtitle'));
    expect(asked).not.toContain('Category:Some Film');
    expect(calls.length).toBeLessThanOrEqual(10);
  });
});

describe('Seitenverhältnis', () => {
  it('nimmt auch quadratische Fotos, aber keine Querformate', async () => {
    const pages = [file(301, 'File:Q.jpg', { w: 2000, h: 2000 }), file(302, 'File:H.jpg', { w: 1600, h: 2000 }), file(303, 'File:W.jpg', { w: 2400, h: 2000 })];
    const filler = Array.from({ length: 10 }, (_, i) => file(400 + i, `File:F${i}.jpg`));
    const { impl } = fakeFetch([(u) => (u.hostname === 'commons.wikimedia.org' ? { query: { pages: [...pages, ...filler] } } : undefined)]);
    const ids = (await createWikimedia({ fetchImpl: impl, random: () => 0 }).listCandidates('Person E')).map((c) => c.pageid);
    expect(ids).toContain(301);
    expect(ids).toContain(302);
    expect(ids).not.toContain(303);
  });
});
