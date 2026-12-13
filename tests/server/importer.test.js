import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../../server/db.js';
import { createImporter } from '../../server/wishlist/importer.js';
import { YupooError } from '../../server/yupoo/client.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const ALBUM_URL = 'https://nordlicht.x.yupoo.com/albums/812345670?uid=1&isSubCate=false';
const albumHtml = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'yupoo', 'album.html'), 'utf8');

const FINDER = { kategorie: 'Hose / Jeans', marke: 'Nordlicht', produktname: 'Cargo-Hose', material: '', titelBild: 1, tabellenBilder: [3], etikettBilder: [] };
const EXTRACT = {
  marke: '', produktname: '', kategorie: 'Hose / Jeans', material: '100% Baumwolle', bildRollen: ['tabelle'],
  tabelle: { tabellenart: 'kleidung', einheit: 'cm', spalten: ['Waist', 'Hip', 'Length'], zeilen: [{ groesse: 'M', werte: ['80', '104', '102'] }, { groesse: 'L', werte: ['84', '108', '104'] }] },
};

let tmp;
let store;
let uploadsDir;
let llmCalls;
let photoCalls;
let pageCalls;
let photoFails;
let finder;
let llmFails;
let order;

// KI-Double: antwortet je nach Schema als Finder oder als Tabellen-Leser.
const llmFetch = async (url, init) => {
  const body = JSON.parse(init.body);
  llmCalls.push(body);
  order.push('ki');
  if (llmFails) return { ok: false, status: 500, json: async () => ({ error: { message: 'Server überlastet' } }), text: async () => 'Server überlastet' };
  const isFinder = Boolean(body.response_format?.json_schema?.schema?.properties?.tabellenBilder);
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(isFinder ? finder : EXTRACT) } }] }), text: async () => '' };
};

const yupoo = {
  async getPage(url) {
    pageCalls.push(url);
    return { url, html: albumHtml };
  },
  async getPhoto(url) {
    photoCalls.push(url);
    if (photoFails) throw new YupooError('Yupoo blockt gerade kurz. Gleich noch einmal versuchen.', 503);
    return { buffer: JPEG, type: 'jpg', mime: 'image/jpeg' };
  },
};

const make = () => createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch });
const withAi = () => store.saveAppSettings({ llm: { provider: 'openai', apiKey: 'test-key' } });

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-import-'));
  uploadsDir = path.join(tmp, 'uploads');
  fs.mkdirSync(uploadsDir);
  store = await openStore(path.join(tmp, 'wardrobe.db'));
  llmCalls = [];
  photoCalls = [];
  pageCalls = [];
  photoFails = false;
  finder = FINDER;
  llmFails = false;
  order = [];
});

afterEach(async () => {
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Stern: einmaliges Auslesen eines Albums', () => {
  it('legt den Eintrag sofort an und liest ihn danach vollständig aus', async () => {
    await withAi();
    const importer = make();
    const entry = await importer.startFromAlbum(ALBUM_URL);
    expect(entry).toMatchObject({ status: 'wunsch', import: { state: 'laedt' }, links: ['https://nordlicht.x.yupoo.com/albums/812345670?uid=1'] });
    expect(entry.source).toMatchObject({ kind: 'yupoo', seller: 'nordlicht', albumId: '812345670' });

    await importer.idle();
    const [done] = await store.getHistory();
    expect(done.import).toMatchObject({ state: 'fertig', provider: 'openai', model: 'gpt-6-luna' });
    expect(done.import.aiAt).toMatch(/^\d{4}-/);
    expect(done).toMatchObject({ brand: 'Nordlicht', name: 'Cargo-Hose', category: 'Hose / Jeans', material: '100% Baumwolle' });
    expect(done.chart.sizes).toEqual(['M', 'L']);
    expect(done.images).toHaveLength(3);
    expect(done.thumbnail).toBe(done.images[0].url);
    for (const img of done.images) expect(fs.existsSync(path.join(uploadsDir, path.basename(img.url)))).toBe(true);
    expect(done.links).toEqual(expect.arrayContaining([
      'https://nordlicht.x.yupoo.com/albums/812345670?uid=1',
      'https://weidian.com/item.html?itemID=1234567890',
      'https://item.taobao.com/item.htm?id=681234567890',
    ]));
    expect(done.links.some((l) => l.startsWith('https://www.kakobuy.com/'))).toBe(true);
    expect(done.source.title).toBe('￥229 Cargo K1042');
    expect(done.check).toBeTruthy();
    expect(llmCalls).toHaveLength(2);
    // Alle Fotos als Vorschau, die Tabelle danach scharf.
    expect(llmCalls[0].messages[1].content.filter((p) => p.type === 'image_url').map((p) => p.image_url.detail)).toEqual(['low', 'low', 'low']);
    expect(llmCalls[1].messages[1].content.filter((p) => p.type === 'image_url')).toHaveLength(1);
  });

  it('merkt dasselbe Album nur einmal', async () => {
    const importer = make();
    const a = await importer.startFromAlbum(ALBUM_URL);
    const b = await importer.startFromAlbum('https://x.yupoo.com/photos/nordlicht/albums/812345670');
    expect(b.id).toBe(a.id);
    await importer.idle();
    expect(await store.getHistory()).toHaveLength(1);
  });

  it('lehnt alles ab, was kein Yupoo-Album ist', async () => {
    await expect(make().startFromAlbum('https://nordlicht.x.yupoo.com/albums')).rejects.toMatchObject({ status: 400 });
    await expect(make().startFromAlbum('https://evil.example/albums/1')).rejects.toMatchObject({ status: 400 });
  });

  it('übernimmt ohne Anbieter Fotos und Links und holt die KI auf Knopfdruck nach', async () => {
    const importer = make();
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    let [e] = await store.getHistory();
    expect(e.import.state).toBe('ohne-ki');
    expect(e.images).toHaveLength(3);
    expect(llmCalls).toHaveLength(0);
    await withAi();
    await importer.retry(id);
    await importer.idle();
    [e] = await store.getHistory();
    expect(e.import.state).toBe('fertig');
    expect(llmCalls).toHaveLength(2);
    expect(pageCalls).toHaveLength(1);
  });

  it('fragt die KI nie ein zweites Mal von selbst', async () => {
    await withAi();
    const importer = make();
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    await importer.retry(id);
    await importer.resumeAll();
    await importer.idle();
    expect(llmCalls).toHaveLength(2);
  });

  it('meldet Fehler und macht beim fehlgeschlagenen Schritt weiter', async () => {
    await withAi();
    const importer = make();
    photoFails = true;
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    let [e] = await store.getHistory();
    expect(e.import.state).toBe('fehler');
    expect(e.import.error).toContain('Yupoo blockt');
    photoFails = false;
    await importer.retry(id);
    await importer.idle();
    [e] = await store.getHistory();
    expect(e.import.state).toBe('fertig');
    expect(pageCalls).toHaveLength(1);
  });

  it('setzt nach einem Neustart fort', async () => {
    await withAi();
    const first = make();
    const { id } = await first.startFromAlbum(ALBUM_URL);
    await first.idle();
    const [e] = await store.getHistory();
    await store.saveHistoryEntry({ ...e, images: [], thumbnail: null, import: { state: 'bilder' } });
    const second = make();
    await second.resumeAll();
    await second.idle();
    const [again] = await store.getHistory();
    expect(again.id).toBe(id);
    expect(again.images).toHaveLength(3);
    expect(again.import.state).toBe('fertig');
  });

  it('liest auf Knopfdruck ein bestimmtes Foto als Größentabelle', async () => {
    const importer = make();
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    await withAi();
    const updated = await importer.readChart(id, 2);
    expect(updated.chart.sizes).toEqual(['M', 'L']);
    expect(llmCalls).toHaveLength(1);
    expect(photoCalls.at(-1)).toBe('https://photo.yupoo.com/nordlicht/e5e5e5e5e5/big.jpg');
  });

  it('nimmt eine Tabelle aus dem Albumtext ohne zweiten KI-Aufruf', async () => {
    await withAi();
    const withTable = albumHtml.replace('Size S M L XL', 'Size Waist Hip Length<br>M 80 104 102<br>L 84 108 104');
    const importer = createImporter({ store, yupoo: { ...yupoo, getPage: async (url) => ({ url, html: withTable }) }, uploadsDir, fetchImpl: llmFetch });
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    const [e] = await store.getHistory();
    expect(e.chart.sizes).toEqual(['M', 'L']);
    expect(llmCalls).toHaveLength(1);
  });
});

describe('Stern: Titelbild freistellen', () => {
  // Erfundener Freisteller: nur die WebP-Kennung, mehr braucht der Test nicht.
  const WEBP = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1');
  const cutoutDouble = ({ available = true, fail = false } = {}) => {
    const runs = [];
    return {
      runs,
      status: () => ({ available, provider: 'cuda', reason: available ? null : 'Python-Umgebung fehlt.' }),
      run: async (input, output) => {
        runs.push({ input, output });
        order.push('freistellen');
        if (fail) throw Object.assign(new Error('Kein Motiv erkannt.'), { status: 422 });
        fs.writeFileSync(output, WEBP);
        return { provider: 'cuda', ms: 900, width: 800, height: 1000 };
      },
    };
  };

  it('stellt das Titelbild einmal frei und behält das Original', async () => {
    const cutout = cutoutDouble();
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    const [e] = await store.getHistory();
    expect(cutout.runs).toHaveLength(1);
    expect(e.images).toHaveLength(4);
    expect(e.images[0]).toMatchObject({ kind: 'freigestellt', from: e.images[1].url });
    expect(e.images[0].url).toMatch(/^\/uploads\/[0-9a-f]{16}\.webp$/);
    expect(e.thumbnail).toBe(e.images[0].url);
    expect(fs.existsSync(path.join(uploadsDir, path.basename(e.images[0].url)))).toBe(true);
    expect(path.basename(cutout.runs[0].input)).toBe(path.basename(e.images[1].url));
    expect(e.import).toMatchObject({ state: 'ohne-ki', cutout: 'fertig', cutoutBy: 'cuda' });
    await importer.retry(e.id);
    await importer.idle();
    expect(cutout.runs).toHaveLength(1);
  });

  it('lässt sich vom Freistellen nicht aufhalten', async () => {
    const cutout = cutoutDouble({ fail: true });
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    const [e] = await store.getHistory();
    expect(e.import).toMatchObject({ state: 'ohne-ki', cutout: 'fehler', cutoutError: 'Kein Motiv erkannt.' });
    expect(e.images).toHaveLength(3);
    expect(e.thumbnail).toBe(e.images[0].url);
  });

  it('überspringt es ohne Einrichtung', async () => {
    const cutout = cutoutDouble({ available: false });
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    const [e] = await store.getHistory();
    expect(cutout.runs).toHaveLength(0);
    expect(e.import.cutout).toBe('aus');
  });
});

describe('Stern: die KI wählt das Titelbild', () => {
  const WEBP = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1');
  const cutoutDouble = () => {
    const runs = [];
    return {
      runs,
      status: () => ({ available: true, provider: 'cuda' }),
      run: async (input, output) => {
        runs.push({ input, output });
        order.push('freistellen');
        fs.writeFileSync(output, WEBP);
        return { provider: 'cuda' };
      },
    };
  };
  const base = (u) => path.basename(String(u));
  const photo = (e, n) => e.images.filter((i) => i.kind !== 'freigestellt')[n - 1];

  it('stellt das gewählte Produktfoto frei, nicht Foto 1 (dort liegt die Tabelle)', async () => {
    await withAi();
    finder = { ...FINDER, titelBild: 3, tabellenBilder: [1] };
    const cutout = cutoutDouble();
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    const [e] = await store.getHistory();
    expect(order.slice(0, 2)).toEqual(['ki', 'freistellen']);
    expect(cutout.runs).toHaveLength(1);
    expect(base(cutout.runs[0].input)).toBe(base(photo(e, 3).url));
    expect(e.images[0]).toMatchObject({ kind: 'freigestellt', from: photo(e, 3).url });
    expect(e.thumbnail).toBe(e.images[0].url);
    expect(e.import).toMatchObject({ state: 'fertig', cover: photo(e, 3).url, charts: [photo(e, 1).url] });
  });

  it('nimmt ohne Freistell-Einrichtung das gewählte Foto als Titelbild', async () => {
    await withAi();
    finder = { ...FINDER, titelBild: 2, tabellenBilder: [1] };
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch });
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    const [e] = await store.getHistory();
    expect(e.thumbnail).toBe(photo(e, 2).url);
    expect(e.import.cutout).toBe('aus');
  });

  it('stellt bei einem KI-Fehler nichts frei und setzt mit „Erneut versuchen“ fort', async () => {
    await withAi();
    llmFails = true;
    finder = { ...FINDER, titelBild: 2, tabellenBilder: [1] };
    const cutout = cutoutDouble();
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    let [e] = await store.getHistory();
    expect(e.import.state).toBe('fehler');
    expect(cutout.runs).toHaveLength(0);
    llmFails = false;
    await importer.retry(id);
    await importer.idle();
    [e] = await store.getHistory();
    expect(e.import.state).toBe('fertig');
    expect(cutout.runs).toHaveLength(1);
    expect(base(cutout.runs[0].input)).toBe(base(photo(e, 2).url));
  });

  it('ersetzt den Freisteller von Foto 1, wenn die KI später ein anderes Foto wählt', async () => {
    const cutout = cutoutDouble();
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    let [e] = await store.getHistory();
    const first = e.images[0].url;
    expect(e.images[0].from).toBe(photo(e, 1).url);
    await withAi();
    finder = { ...FINDER, titelBild: 3, tabellenBilder: [1] };
    await importer.retry(id);
    await importer.idle();
    [e] = await store.getHistory();
    expect(cutout.runs).toHaveLength(2);
    expect(e.images.filter((i) => i.kind === 'freigestellt')).toHaveLength(1);
    expect(e.images[0]).toMatchObject({ kind: 'freigestellt', from: photo(e, 3).url });
    expect(e.thumbnail).toBe(e.images[0].url);
    expect(fs.existsSync(path.join(uploadsDir, base(first)))).toBe(false);
  });

  it('lässt ein selbst gewähltes Titelbild in Ruhe', async () => {
    const cutout = cutoutDouble();
    const importer = createImporter({ store, yupoo, uploadsDir, fetchImpl: llmFetch, cutout });
    const { id } = await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    let [e] = await store.getHistory();
    await store.saveHistoryEntry({ ...e, thumbnail: photo(e, 2).url });
    await withAi();
    finder = { ...FINDER, titelBild: 3, tabellenBilder: [1] };
    await importer.retry(id);
    await importer.idle();
    [e] = await store.getHistory();
    expect(cutout.runs).toHaveLength(1);
    expect(e.thumbnail).toBe(photo(e, 2).url);
  });

  it('liest das Titelbild scharf nach, wenn die Marke fehlt', async () => {
    await withAi();
    finder = { ...FINDER, marke: '', titelBild: 2, tabellenBilder: [1] };
    const importer = make();
    await importer.startFromAlbum(ALBUM_URL);
    await importer.idle();
    expect(llmCalls).toHaveLength(2);
    expect(llmCalls[1].messages[1].content.filter((p) => p.type === 'image_url')).toHaveLength(2);
  });
});
