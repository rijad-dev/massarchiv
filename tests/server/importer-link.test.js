import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../../server/db.js';
import { createImporter } from '../../server/wishlist/importer.js';
import { validateHistoryEntry } from '../../shared/schema.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const WD = 'https://weidian.com/item.html?itemID=1234567890';
const TB = 'https://item.taobao.com/item.htm?id=987654321012';
const PIC = (n) => `https://si.geilicdn.com/pcitem1111-${n}_3333_3333.jpg`;
const FINDER = { kategorie: 'Hose / Jeans', marke: 'Nordlicht', produktname: 'Weiße Jeans', material: '', titelBild: 2, tabellenBilder: [1], etikettBilder: [] };
const EXTRACT = {
  marke: '', produktname: '', kategorie: 'Hose / Jeans', material: '', bildRollen: ['tabelle'],
  tabelle: { tabellenart: 'kleidung', einheit: 'cm', spalten: ['Waist', 'Length'], zeilen: [{ groesse: 'M', werte: ['80', '102'] }] },
};

let tmp;
let store;
let uploadsDir;
let photoCalls;
let itemCalls;

const llmFetch = async (url, init) => {
  const body = JSON.parse(init.body);
  const isFinder = Boolean(body.response_format?.json_schema?.schema?.properties?.tabellenBilder);
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(isFinder ? FINDER : EXTRACT) } }] }), text: async () => '' };
};
const weidian = {
  async getItem(id) {
    itemCalls.push(id);
    return { title: 'Nordlicht Jeans weiß', cny: 349, text: 'Material: Baumwolle', photos: [PIC('tabelle'), PIC('hose'), PIC('detail')] };
  },
  async getPhoto(url) {
    photoCalls.push(url);
    return { buffer: JPEG, type: 'jpg', mime: 'image/jpeg' };
  },
};
const noYupoo = { getPage: async () => { throw new Error('nie'); }, getPhoto: async () => { throw new Error('nie'); } };
const resolveDouble = (map) => async (text) => map[text] ?? null;

const make = (resolve) => createImporter({ store, yupoo: noYupoo, weidian, resolve, uploadsDir, fetchImpl: llmFetch, now: () => '2026-12-13T21:00:00.000Z' });

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-link-'));
  uploadsDir = path.join(tmp, 'uploads');
  fs.mkdirSync(uploadsDir);
  store = await openStore(path.join(tmp, 'wardrobe.db'));
  await store.saveAppSettings({ llm: { provider: 'openai', apiKey: 'test-key' } });
  photoCalls = [];
  itemCalls = [];
});

afterEach(async () => {
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Link einfügen', () => {
  it('liest einen Weidian-Artikel wie ein Album: Fotos, KI, Titelbild, Preis', async () => {
    const importer = make(resolveDouble({ [WD]: { kind: 'shop', shop: 'weidian', id: '1234567890', url: WD, input: WD } }));
    const { entry, existing } = await importer.startFromLink(WD);
    expect(existing).toBe(false);
    expect(entry.source).toMatchObject({ kind: 'weidian', itemId: '1234567890', url: WD });
    await importer.idle();
    const [e] = await store.getHistory();
    expect(itemCalls).toEqual(['1234567890']);
    expect(e.import.state).toBe('fertig');
    expect(e).toMatchObject({ brand: 'Nordlicht', name: 'Weiße Jeans', category: 'Hose / Jeans' });
    expect(e.price).toEqual({ cny: 349, source: 'weidian', at: '2026-12-13T21:00:00.000Z' });
    expect(e.images).toHaveLength(3);
    expect(e.thumbnail).toBe(e.images[1].url);
    expect(e.links).toEqual([WD]);
    expect(e.chart.sizes).toEqual(['M']);
    // Vorschauen klein, gespeichert mittel, Tabelle scharf.
    expect(photoCalls.filter((u) => u.endsWith('?w=320'))).toHaveLength(3);
    expect(photoCalls.filter((u) => u.endsWith('?w=1000'))).toHaveLength(3);
    expect(photoCalls).toContain(`${PIC('tabelle')}?w=1600`);
    expect(validateHistoryEntry(e).ok).toBe(true);
  });

  it('erkennt denselben Artikel wieder, auch aus einem gemerkten Album', async () => {
    await store.saveHistoryEntry({ id: 'alt1', date: '2026-12-01T10:00:00.000Z', category: 'Hose / Jeans', brand: '', name: 'Jeans', links: ['https://nordlicht.x.yupoo.com/albums/1?uid=1', `https://www.kakobuy.com/item/details?url=${encodeURIComponent(WD)}`] });
    const importer = make(resolveDouble({ [WD]: { kind: 'shop', shop: 'weidian', id: '1234567890', url: WD, input: WD } }));
    const { entry, existing } = await importer.startFromLink(WD);
    expect(existing).toBe(true);
    expect(entry.id).toBe('alt1');
    expect(itemCalls).toHaveLength(0);
  });

  it('schickt Taobao in den Browser, weil der Server dort nicht hineinkommt', async () => {
    const agent = `https://www.kakobuy.com/item/details?url=${encodeURIComponent(TB)}`;
    const importer = make(resolveDouble({ [agent]: { kind: 'shop', shop: 'taobao', id: '987654321012', url: TB, input: agent } }));
    await expect(importer.startFromLink(agent)).rejects.toMatchObject({ status: 422, details: { needsBrowser: true, shop: 'taobao', openUrl: agent } });
    expect(await store.getHistory()).toHaveLength(0);
  });

  it('lehnt Unbekanntes ab', async () => {
    await expect(make(resolveDouble({})).startFromLink('irgendwas')).rejects.toMatchObject({ status: 400 });
  });
});

describe('Seite aus der Browser-Erweiterung', () => {
  const PAGE = `https://www.kakobuy.com/item/details?url=${encodeURIComponent(TB)}`;
  const img = () => ({ image: { buffer: JPEG, type: 'jpg' }, thumb: { buffer: JPEG, type: 'jpg' } });
  const page = (over = {}) => ({ url: PAGE, title: 'Weiße Jeans | KakoBuy', text: 'Size Waist Length\nM 80 102', images: [img(), img(), img()], ...over });

  it('legt Fotos und Vorschauen ab und läuft durch denselben Ablauf', async () => {
    const importer = make(resolveDouble({}));
    const { entry, existing } = await importer.startFromPage(page());
    expect(existing).toBe(false);
    expect(entry.source).toMatchObject({ kind: 'seite', url: PAGE, title: 'Weiße Jeans | KakoBuy' });
    expect(entry.links).toEqual([PAGE, TB]);
    expect(entry.images).toHaveLength(3);
    for (const i of entry.images) {
      expect(fs.existsSync(path.join(uploadsDir, path.basename(i.url)))).toBe(true);
      expect(fs.existsSync(path.join(uploadsDir, path.basename(i.thumb)))).toBe(true);
    }
    await importer.idle();
    const [e] = await store.getHistory();
    expect(e.import.state).toBe('fertig');
    expect(e.thumbnail).toBe(e.images[1].url);
    expect(e).toMatchObject({ brand: 'Nordlicht', name: 'Weiße Jeans' });
    expect(e.chart.sizes).toEqual(['M']);
    expect(photoCalls).toHaveLength(0);
    expect(validateHistoryEntry(e).ok).toBe(true);
  });

  it('erkennt einen Artikel, der schon da ist', async () => {
    await store.saveHistoryEntry({ id: 'alt2', date: '2026-12-01T10:00:00.000Z', category: 'Hose / Jeans', brand: '', name: 'Jeans', links: [TB] });
    const { entry, existing } = await make(resolveDouble({})).startFromPage(page());
    expect(existing).toBe(true);
    expect(entry.id).toBe('alt2');
    expect(fs.readdirSync(uploadsDir)).toHaveLength(0);
  });

  it('nimmt auch Seiten ohne erkannten Shop', async () => {
    const { entry } = await make(resolveDouble({})).startFromPage(page({ url: 'https://shop.example/hose' }));
    expect(entry.links).toEqual(['https://shop.example/hose']);
    const again = await make(resolveDouble({})).startFromPage(page({ url: 'https://shop.example/hose' }));
    expect(again).toMatchObject({ existing: true, entry: { id: entry.id } });
  });
});
