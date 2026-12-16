import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp } from './helpers.js';
import { tiktokRouter } from '../../server/routes/tiktok.js';
import { createTiktokService } from '../../server/tiktok/service.js';
import { deltaE } from '../../shared/tiktok/color.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 1, 2, 3]);
const b64 = (buf) => buf.toString('base64');
const HASHES = ['ffffffff00000000', '00000000ffffffff', 'ff00ff00ff00ff00', '0f0f0f0f0f0f0f0f', 'f0f0f0f0f0f0f0f0', '3333333333333333', 'cccccccccccccccc', '5555555555555555'];

function pngWithAlpha() {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(4, 0);
  ihdr.writeUInt32BE(8, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IEND', Buffer.alloc(0))]);
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cand = (pageid) => ({
  pageid, title: `File:Foto ${pageid}.jpg`, width: 1000, height: 1600, thumb: `https://upload.wikimedia.org/${pageid}.jpg`,
  pageUrl: `https://commons.wikimedia.org/wiki/File:Foto_${pageid}.jpg`, license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', artist: 'Fotograf',
});

function fakeWikimedia() {
  const calls = { lookup: [], list: [], download: [] };
  return {
    calls,
    lookupPerson: async (name) => {
      calls.lookup.push(name);
      if (name === 'Kaputt') throw new Error('Wikimedia ist nicht erreichbar.');
      if (name === 'Unbekannt') return { state: 'nicht-gefunden' };
      const qid = name === 'Doppelgänger' ? 'QPerson A' : `Q${name}`;
      return { state: 'gefunden', qid, label: name, description: 'erfunden', category: name };
    },
    listCandidates: async (category) => {
      calls.list.push(category);
      return [cand(1), cand(2), cand(3)];
    },
    pickOrder: (list, known) => list.filter((c) => !known.has(c.pageid)),
    download: async (c) => {
      calls.download.push(c.pageid);
      return { buffer: JPEG, type: 'jpg' };
    },
  };
}

async function fakeResolve(text) {
  const t = String(text).trim();
  if (t.includes('weidian')) return { kind: 'shop', shop: 'weidian', id: '1234567', url: 'https://weidian.com/item.html?itemID=1234567', input: t };
  if (t.includes('taobao')) return { kind: 'shop', shop: 'taobao', id: '7654321', url: 'https://item.taobao.com/item.htm?id=7654321', input: t };
  if (t.includes('yupoo')) return { kind: 'yupoo', url: t };
  return null;
}
const fakeWeidian = {
  getItem: async () => ({ title: 'Karierter Hoodie', cny: 230, photos: ['https://si.geilicdn.com/abc.jpg'] }),
  getPhoto: async () => ({ buffer: JPEG, type: 'jpg' }),
};

let app;
let service;
let engine;
let wm;
let slideNo = 0;

afterEach(async () => {
  await service?.idle();
  await app?.close();
  app = null;
  service = null;
});

async function start() {
  engine = {
    available: true,
    size: { w: 400, h: 1000 },
    runs: [],
    status() { return { available: this.available, provider: 'cuda', reason: this.available ? null : 'Die Python-Umgebung fürs Freistellen fehlt.' }; },
    async run(input, output) {
      this.runs.push({ input, output });
      if (!this.available) throw Object.assign(new Error('Die Python-Umgebung fürs Freistellen fehlt.'), { status: 503 });
      fs.writeFileSync(output, Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'));
      return { provider: 'cuda', ms: 5, width: this.size.w, height: this.size.h };
    },
  };
  wm = fakeWikimedia();
  app = await startTestApp({
    extraRouters: ({ store, config }) => {
      service = createTiktokService({ store, uploadsDir: config.uploadsDir, trashDir: config.uploadsTrashDir, engine, wikimedia: wm, resolve: fakeResolve, weidian: fakeWeidian, random: seeded(7) });
      return [tiktokRouter({ service })];
    },
  });
}

const req = (method, url, body) => app.request({ method, url, body });
const overview = async () => (await req('GET', '/api/tiktok')).json;
const slideId = () => (++slideNo).toString(16).padStart(16, '0');

async function person(name) {
  const r = await req('POST', '/api/tiktok/persons', { name });
  expect(r.status).toBe(200);
  return r.json;
}

async function photo(personId, hash, data = b64(JPEG)) {
  const r = await req('POST', '/api/tiktok/promis', { personId, data, hash });
  expect(r.status).toBe(200);
  await service.idle();
  return r.json;
}

async function twoPeopleWithPhotos(n = 3) {
  const a = await person('Person A');
  const b = await person('Person B');
  for (let i = 0; i < n; i++) {
    await photo(a.id, HASHES[i]);
    await photo(b.id, HASHES[i + 4]);
  }
  return { a, b };
}

async function draftReady() {
  await req('POST', '/api/tiktok/draft');
  await service.idle();
  return (await overview()).draft;
}

async function withFind(draft, over = {}) {
  const up = await req('POST', '/api/tiktok/images', { data: b64(JPEG) });
  expect(up.status).toBe(200);
  const slide = { id: slideId(), image: up.json.url, focus: { x: 0.5, y: 0.5 }, link: null, card: null, ...over };
  const r = await req('PUT', '/api/tiktok/draft', { slides: [...draft.slides, slide] });
  expect(r.status).toBe(200);
  return r.json;
}

async function finishOne() {
  const draft = await draftReady();
  expect(draft.cover.promi.state).toBe('fertig');
  await withFind(draft);
  const r = await req('POST', '/api/tiktok/draft/finish');
  expect(r.status).toBe(200);
  return r.json;
}

describe('Personen', () => {
  it('legt eine Person mit Wikidata-Abgleich an', async () => {
    await start();
    const a = await person('Person A');
    expect(a).toMatchObject({ name: 'Person A', wikimedia: { state: 'gefunden', category: 'Person A' } });
    expect(a.id).toMatch(/^[a-f0-9]{16}$/);
  });

  it('lehnt denselben Namen und dieselbe Wikidata-Person ab', async () => {
    await start();
    await person('Person A');
    const same = await req('POST', '/api/tiktok/persons', { name: '  person   a ' });
    expect(same.status).toBe(409);
    const twin = await req('POST', '/api/tiktok/persons', { name: 'Doppelgänger' });
    expect(twin.status).toBe(409);
    expect(twin.json.error).toMatch(/Person A/);
  });

  it('speichert die Person auch, wenn Wikimedia nicht erreichbar ist', async () => {
    await start();
    const p = await person('Kaputt');
    expect(p.wikimedia.state).toBe('fehler');
  });

  it('lehnt leere und zu lange Namen ab', async () => {
    await start();
    expect((await req('POST', '/api/tiktok/persons', { name: ' ' })).status).toBe(400);
    expect((await req('POST', '/api/tiktok/persons', { name: 'x'.repeat(81) })).status).toBe(400);
  });

  it('nimmt eine Commons-Kategorie von Hand und blendet gelöschte Personen aus', async () => {
    await start();
    const a = await person('Person A');
    const r = await req('PATCH', `/api/tiktok/persons/${a.id}`, { category: 'Category:Person A in 2019' });
    expect(r.json.wikimedia).toMatchObject({ state: 'gefunden', category: 'Person A in 2019', manual: true });
    expect((await req('DELETE', `/api/tiktok/persons/${a.id}`)).status).toBe(200);
    expect((await overview()).persons).toHaveLength(0);
  });
});

describe('Pool', () => {
  it('stellt ein Foto frei und legt den Freisteller daneben', async () => {
    await start();
    const a = await person('Person A');
    const r = await req('POST', '/api/tiktok/promis', { personId: a.id, data: b64(JPEG), hash: HASHES[0] });
    expect(r.json.state).toBe('freistellen');
    await service.idle();
    const p = (await overview()).promis[0];
    expect(p).toMatchObject({ state: 'fertig', source: 'eigen', cutout: `/uploads/tiktok/promis/${p.id}-frei.webp` });
    expect(path.basename(engine.runs[0].input)).toBe(`${p.id}.jpg`);
    expect(fs.existsSync(path.join(app.config.uploadsDir, 'tiktok', 'promis', `${p.id}-frei.webp`))).toBe(true);
  });

  it('übernimmt ein PNG mit Transparenz ohne Freistellen', async () => {
    await start();
    const a = await person('Person A');
    const p = await photo(a.id, HASHES[0], b64(pngWithAlpha()));
    expect(p).toMatchObject({ state: 'fertig', cutout: p.original });
    expect(engine.runs).toHaveLength(0);
  });

  it('erkennt ein doppeltes Foto', async () => {
    await start();
    const a = await person('Person A');
    await photo(a.id, 'ffffffff00000000');
    expect((await req('POST', '/api/tiktok/promis', { personId: a.id, data: b64(JPEG), hash: 'ffffffff00000003' })).status).toBe(409);
  });

  it('lehnt HEIC mit Hinweis und unbekannte Personen ab', async () => {
    await start();
    const a = await person('Person A');
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic', 'latin1'), Buffer.alloc(16)]);
    const r = await req('POST', '/api/tiktok/promis', { personId: a.id, data: b64(heic), hash: HASHES[0] });
    expect(r.status).toBe(415);
    expect(r.json.error).toMatch(/HEIC/);
    expect((await req('POST', '/api/tiktok/promis', { personId: 'eeeeeeeeeeeeeeee', data: b64(JPEG) })).status).toBe(404);
  });

  it('meldet fehlendes Freistellen am Foto und versucht es auf Wunsch erneut', async () => {
    await start();
    engine.available = false;
    const a = await person('Person A');
    const p = await photo(a.id, HASHES[0]);
    let now = (await overview()).promis.find((x) => x.id === p.id);
    expect(now.state).toBe('fehler');
    expect(now.error).toMatch(/Python/);
    engine.available = true;
    expect((await req('POST', `/api/tiktok/promis/${p.id}/retry`)).status).toBe(200);
    await service.idle();
    now = (await overview()).promis.find((x) => x.id === p.id);
    expect(now.state).toBe('fertig');
  });
});

describe('Entwurf und Cover', () => {
  it('legt einen Entwurf mit Farbe, Neigung und Promi aus dem Pool an', async () => {
    await start();
    await twoPeopleWithPhotos();
    const first = await req('POST', '/api/tiktok/draft');
    expect(first.json.cover.promi.state).toBe('suche');
    await service.idle();
    const draft = (await overview()).draft;
    expect(draft.cover.color.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(draft.cover.color.name.length).toBeGreaterThan(2);
    expect(Math.abs(draft.cover.angle)).toBeGreaterThanOrEqual(4);
    expect(Math.abs(draft.cover.angle)).toBeLessThanOrEqual(9);
    expect(draft.cover.promi).toMatchObject({ state: 'fertig', source: 'eigen' });
    const again = await req('POST', '/api/tiktok/draft');
    expect(again.json.id).toBe(draft.id);
  });

  it('meldet, wenn es weniger als zwei Promis gibt', async () => {
    await start();
    const a = await person('Person A');
    await photo(a.id, HASHES[0]);
    const draft = await draftReady();
    expect(draft.cover.promi.state).toBe('fehler');
    expect(draft.cover.promi.error).toMatch(/zwei/);
  });

  it('würfelt Farbe, Neigung und Promi neu, ohne etwas zu verbrauchen', async () => {
    await start();
    await twoPeopleWithPhotos();
    const draft = await draftReady();
    const color = (await req('POST', '/api/tiktok/draft/reroll', { what: 'farbe' })).json.cover.color;
    expect(color.hex).not.toBe(draft.cover.color.hex);
    expect(deltaE(color.hex, draft.cover.color.hex)).toBeGreaterThanOrEqual(0.08);
    const angled = (await req('POST', '/api/tiktok/draft/reroll', { what: 'winkel' })).json.cover.angle;
    expect(Math.abs(angled)).toBeGreaterThanOrEqual(4);
    await req('POST', '/api/tiktok/draft/reroll', { what: 'promi' });
    await service.idle();
    const next = (await overview()).draft;
    expect(next.cover.promi.state).toBe('fertig');
    expect(next.cover.promi.promiId).not.toBe(draft.cover.promi.promiId);
    expect(next.cover.promi.personId).not.toBe(draft.cover.promi.personId);
    const { promis } = await overview();
    expect(promis.some((p) => p.usedAt || p.rejectedAt)).toBe(false);
    expect((await req('POST', '/api/tiktok/draft/reroll', { what: 'quatsch' })).status).toBe(400);
  });
});

describe('Funde', () => {
  it('speichert Bilder im Ordner des Entwurfs und lehnt fremde Pfade ab', async () => {
    await start();
    await twoPeopleWithPhotos(1);
    const draft = await draftReady();
    const up = await req('POST', '/api/tiktok/images', { data: b64(JPEG) });
    expect(up.json.url).toMatch(new RegExp(`^/uploads/tiktok/posts/${draft.id}/[a-f0-9]{16}\\.jpg$`));
    const bad = await req('PUT', '/api/tiktok/draft', { slides: [{ id: slideId(), image: '/uploads/aaaaaaaaaaaaaaaa.jpg' }] });
    expect(bad.status).toBe(400);
  });

  it('füllt die Karte bei Weidian selbst', async () => {
    await start();
    await twoPeopleWithPhotos(1);
    const draft = await draftReady();
    const r = await req('POST', '/api/tiktok/link', { text: 'https://weidian.com/item.html?itemID=1234567' });
    expect(r.status).toBe(200);
    expect(r.json.link).toMatchObject({ shop: 'weidian', itemId: '1234567' });
    expect(r.json.card).toMatchObject({ price: 230, title: 'Karierter Hoodie', source: 'weidian', x: 0.06, y: 0.47 });
    expect(r.json.card.photo).toMatch(new RegExp(`^/uploads/tiktok/posts/${draft.id}/`));
    expect(Math.abs(r.json.card.angle)).toBeGreaterThanOrEqual(2);
    expect(Math.abs(r.json.card.angle)).toBeLessThanOrEqual(5);
  });

  it('schickt Taobao in den Browser', async () => {
    await start();
    await twoPeopleWithPhotos(1);
    await draftReady();
    const text = 'https://www.kakobuy.com/item/details?url=https%3A%2F%2Fitem.taobao.com%2Fitem.htm%3Fid%3D7654321';
    const r = await req('POST', '/api/tiktok/link', { text });
    expect(r.json).toMatchObject({ needsBrowser: true, openUrl: text, card: { photo: null, source: 'hand' } });
    expect(r.json.link.input).toBe(text);
  });

  it('nimmt Foto, Preis und Namen von der Wunschliste', async () => {
    await start();
    await twoPeopleWithPhotos(1);
    const draft = await draftReady();
    fs.writeFileSync(path.join(app.config.uploadsDir, 'eeeeeeeeeeeeeeee.jpg'), JPEG);
    await app.store.saveHistoryEntry({
      id: 'w1', date: '2026-12-01T10:00:00.000Z', category: 'Hoodie / Pullover', brand: 'Marke X', name: 'Hoodie',
      links: ['https://item.taobao.com/item.htm?id=7654321'], images: [{ url: '/uploads/eeeeeeeeeeeeeeee.jpg', kind: 'produkt', group: 'galerie' }],
      thumbnail: '/uploads/eeeeeeeeeeeeeeee.jpg', price: { cny: 99, source: 'hand' },
    });
    const r = await req('POST', '/api/tiktok/link', { text: 'https://item.taobao.com/item.htm?id=7654321' });
    expect(r.json.card).toMatchObject({ price: 99, title: 'Marke X Hoodie', source: 'wunschliste' });
    expect(r.json.card.photo).toMatch(new RegExp(`^/uploads/tiktok/posts/${draft.id}/`));
    expect(r.json.needsBrowser).toBeFalsy();
  });

  it('lehnt Yupoo-Alben, Unbekanntes und Anfragen ohne Entwurf ab', async () => {
    await start();
    expect((await req('POST', '/api/tiktok/link', { text: 'https://weidian.com/item.html?itemID=1234567' })).status).toBe(409);
    expect((await req('POST', '/api/tiktok/images', { data: b64(JPEG) })).status).toBe(409);
    await twoPeopleWithPhotos(1);
    await draftReady();
    expect((await req('POST', '/api/tiktok/link', { text: 'https://x.yupoo.com/albums/1' })).status).toBe(400);
    expect((await req('POST', '/api/tiktok/link', { text: 'irgendwas' })).status).toBe(400);
  });
});

describe('Fertigstellen', () => {
  it('verlangt mindestens einen Fund mit Bild und bei Links ein Produktfoto', async () => {
    await start();
    await twoPeopleWithPhotos(1);
    const draft = await draftReady();
    expect((await req('POST', '/api/tiktok/draft/finish')).status).toBe(409);
    const link = { input: 'https://item.taobao.com/item.htm?id=7654321', shop: 'taobao', itemId: '7654321', url: 'https://item.taobao.com/item.htm?id=7654321' };
    await withFind(draft, { link, card: { photo: null, price: 89, title: '', x: 0.06, y: 0.47, angle: 3, source: 'hand' } });
    const r = await req('POST', '/api/tiktok/draft/finish');
    expect(r.status).toBe(409);
    expect(r.json.error).toMatch(/Produktfoto/);
  });

  it('vergibt Nummern, verbraucht Foto und Farbe und hält über drei Posts die Regeln ein', async () => {
    await start();
    await twoPeopleWithPhotos(3);
    const posts = [];
    for (let i = 0; i < 3; i++) posts.push(await finishOne());
    expect(posts.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(posts[1].cover.promi.personId).not.toBe(posts[0].cover.promi.personId);
    expect(posts[2].cover.promi.personId).not.toBe(posts[1].cover.promi.personId);
    expect(new Set(posts.map((p) => p.cover.promi.promiId)).size).toBe(3);
    for (let i = 1; i < 3; i++) for (let j = 0; j < i; j++) expect(deltaE(posts[i].cover.color.hex, posts[j].cover.color.hex)).toBeGreaterThanOrEqual(0.08);
    const { promis, draft } = await overview();
    expect(draft).toBeNull();
    for (const p of posts) expect(promis.find((x) => x.id === p.cover.promi.promiId).usedInPost).toBe(p.id);
    expect((await req('POST', '/api/tiktok/draft/finish')).status).toBe(409);
  });
});

describe('Wikimedia als Ersatz', () => {
  it('springt ein, wenn der Pool leer ist, und merkt sich Urheber und Lizenz', async () => {
    await start();
    await person('Person A');
    await person('Person B');
    const draft = await draftReady();
    expect(draft.cover.promi).toMatchObject({ state: 'fertig', source: 'wikimedia' });
    const p = (await overview()).promis.find((x) => x.id === draft.cover.promi.promiId);
    expect(p).toMatchObject({ source: 'wikimedia', state: 'fertig', credit: { artist: 'Fotograf', license: 'CC BY-SA 4.0' } });
    expect(wm.calls.download).toHaveLength(1);
  });

  it('verwirft einen weggewürfelten Wikimedia-Freisteller für immer', async () => {
    await start();
    await person('Person A');
    await person('Person B');
    const draft = await draftReady();
    await req('POST', '/api/tiktok/draft/reroll', { what: 'promi' });
    await service.idle();
    const { promis, draft: next } = await overview();
    expect(promis.find((x) => x.id === draft.cover.promi.promiId).rejectedAt).toBeTruthy();
    expect(next.cover.promi.promiId).not.toBe(draft.cover.promi.promiId);
    expect(next.cover.promi.state).toBe('fertig');
  });

  it('fragt Wikimedia erneut, wenn die gemerkte Liste leer war', async () => {
    await start();
    let lists = 0;
    wm.listCandidates = async () => (++lists === 1 ? [] : [cand(1), cand(2)]);
    await person('Person A');
    await person('Unbekannt');
    const draft = await draftReady();
    expect(draft.cover.promi.state).toBe('fehler');
    await req('POST', '/api/tiktok/draft/reroll', { what: 'promi' });
    await service.idle();
    expect((await overview()).draft.cover.promi.state).toBe('fertig');
    expect(lists).toBe(2);
  });

  it('verwirft Freisteller, die breiter als hoch sind', async () => {
    await start();
    engine.size = { w: 1000, h: 500 };
    await person('Person A');
    await person('Person B');
    const draft = await draftReady();
    expect(draft.cover.promi.state).toBe('fehler');
    const { promis } = await overview();
    expect(promis.length).toBeGreaterThan(0);
    expect(promis.every((p) => p.rejectedAt)).toBe(true);
  });
});

describe('Löschen und Nachtragen', () => {
  it('verwirft einen Entwurf samt Dateien, ohne etwas zu verbrauchen', async () => {
    await start();
    await twoPeopleWithPhotos(1);
    const draft = await draftReady();
    await withFind(draft);
    expect((await req('DELETE', '/api/tiktok/draft')).status).toBe(200);
    const o = await overview();
    expect(o.draft).toBeNull();
    expect(o.promis.some((p) => p.usedAt)).toBe(false);
    expect(fs.readdirSync(app.config.uploadsTrashDir).some((f) => f.endsWith(`tiktok-${draft.id}`))).toBe(true);
  });

  it('löscht einen fertigen Post, Farbe und Foto bleiben verbraucht', async () => {
    await start();
    await twoPeopleWithPhotos(2);
    const post = await finishOne();
    expect((await req('DELETE', `/api/tiktok/posts/${post.id}`)).status).toBe(200);
    const o = await overview();
    const kept = o.posts.find((p) => p.id === post.id);
    expect(kept.deletedAt).toBeTruthy();
    expect(kept.slides).toEqual([]);
    expect(kept.cover.color.hex).toBe(post.cover.color.hex);
    expect(o.promis.find((p) => p.id === post.cover.promi.promiId).usedAt).toBeTruthy();
  });

  it('trägt einen früheren Post nach und richtet den nächsten danach', async () => {
    await start();
    const { a, b } = await twoPeopleWithPhotos(1);
    const r = await req('POST', '/api/tiktok/posts/import', { hex: '#1A0AA0', personId: a.id, date: '2026-12-01T12:00:00.000Z' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ number: 1, status: 'fertig', imported: true, cover: { color: { hex: '#1a0aa0' } } });
    const draft = await draftReady();
    expect(draft.cover.promi.personId).toBe(b.id);
    expect(draft.cover.color.hex).not.toBe('#1a0aa0');
  });

  it('lehnt kaputte Nachträge und verbogene ids ab', async () => {
    await start();
    const { a } = await twoPeopleWithPhotos(1);
    expect((await req('POST', '/api/tiktok/posts/import', { hex: 'blau', personId: a.id })).status).toBe(400);
    expect((await req('POST', '/api/tiktok/posts/import', { hex: '#123456', personId: 'eeeeeeeeeeeeeeee' })).status).toBe(404);
    expect((await req('POST', '/api/tiktok/posts/import', { hex: '#123456', personId: a.id, date: '2999-01-01T00:00:00Z' })).status).toBe(400);
    expect((await req('DELETE', '/api/tiktok/posts/abc')).status).toBe(400);
    expect((await req('DELETE', '/api/tiktok/promis/..%2Fx')).status).toBe(400);
  });
});
