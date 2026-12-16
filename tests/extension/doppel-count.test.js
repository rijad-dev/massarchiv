import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'doppel-count.js'), 'utf8');

// Kleine Seite: Blatt-Elemente mit Text, ein Beobachter, den der Test selbst
// auslöst, und Zeitgeber, die sofort laufen. framed: in einem fremden Frame
// statt oben im Tab. storage: der Speicher des Tabs, über Seiten hinweg.
const NOW = Date.parse('2026-12-16T20:00:00.000Z');

function tabStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function page({ name, path: start = '/item/tok1', texts = [], framed = Boolean(name), storage = tabStorage(), now = NOW }) {
  const posted = [];
  const messages = [];
  const observers = [];
  const leaves = () => texts.map((t) => ({ childElementCount: 0, textContent: t }));
  const win = { name, parent: { postMessage: (data, target) => posted.push({ data, target }) } };
  win.top = framed ? {} : win;
  const context = {
    window: win,
    location: { pathname: start },
    document: { body: { querySelectorAll: () => leaves() }, documentElement: {} },
    sessionStorage: storage,
    chrome: { runtime: { sendMessage: (m) => messages.push(m) } },
    Date: { now: () => now },
    MutationObserver: class { constructor(cb) { this.cb = cb; observers.push(this); } observe() {} },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return {
    context,
    posted,
    messages,
    storage,
    mutate(next = {}) {
      if (next.path) context.location.pathname = next.path;
      if (next.texts) texts = next.texts;
      observers.forEach((o) => o.cb([]));
    },
  };
}

describe('Bildanzahl auf doppel.fit ablesen', () => {
  const { readQcCount } = page({ name: '' }).context.massarchivDoppel;

  it('liest deutsche und englische Angaben mit Tausendertrennern', () => {
    expect(readQcCount('994 QC-Bilder')).toBe(994);
    expect(readQcCount('1.024 QC-Bilder')).toBe(1024);
    expect(readQcCount('1,024 QC photos')).toBe(1024);
    expect(readQcCount('  7 qc images ')).toBe(7);
  });

  it('nimmt nur Angaben, die mit der Zahl beginnen, und keine Ausreißer', () => {
    expect(readQcCount('QC-Bilder')).toBeNull();
    expect(readQcCount('Alle (994)')).toBeNull();
    expect(readQcCount('Overview 716')).toBeNull();
    expect(readQcCount('2.000.000 QC-Bilder')).toBeNull();
  });

  it('tut beim normalen Surfen auf doppel.fit nichts', () => {
    const p = page({ name: '', texts: ['994 QC-Bilder'] });
    expect(p.posted).toEqual([]);
    expect(p.messages).toEqual([]);
    const other = page({ name: 'fremdes-fenster', texts: ['994 QC-Bilder'] });
    expect(other.posted).toEqual([]);
    expect(other.messages).toEqual([]);
  });

  it('meldet im Maßarchiv-Frame die Zahl der ersten Produktseite, einmal', () => {
    const p = page({ name: 'massarchiv-doppel:wish:abc', texts: ['Strickjacke aus Wolle', '994 QC-Bilder'] });
    expect(p.posted).toEqual([{ data: { source: 'massarchiv-doppel', ref: 'wish:abc', count: 994 }, target: '*' }]);
    p.mutate();
    expect(p.posted).toHaveLength(1);
  });

  it('wartet, bis die Zahl erscheint, und schweigt nach einem Klick zu einem anderen Produkt', () => {
    const p = page({ name: 'massarchiv-doppel:album:nordlicht:12', path: '/item/taobao/700012345678', texts: ['Einen Moment'] });
    expect(p.posted).toEqual([]);
    p.mutate({ path: '/item/tok1', texts: ['994 QC-Bilder'] });
    expect(p.posted.map((x) => x.data.count)).toEqual([994]);
    p.mutate({ path: '/item/tok2', texts: ['12 QC-Bilder'] });
    expect(p.posted.map((x) => x.data.count)).toEqual([994]);
  });
});

describe('Bildanzahl aus einem Tab, den Maßarchiv in Chrome geöffnet hat', () => {
  const report = (count) => ({ type: 'massarchiv-doppel-count', platform: 'taobao', id: '700012345678', count });

  it('merkt sich den Artikel vor der Weiterleitung und meldet die Zahl einmal', () => {
    const p = page({ name: '', path: '/item/taobao/700012345678', texts: ['Einen Moment'] });
    expect(p.messages).toEqual([]);
    p.mutate({ path: '/item/tok1', texts: ['994 QC-Bilder'] });
    expect(p.messages).toEqual([report(994)]);
    expect(p.posted).toEqual([]);
    p.mutate({ path: '/item/tok2', texts: ['12 QC-Bilder'] });
    expect(p.messages).toEqual([report(994)]);
    expect(p.storage.map.size).toBe(0);
  });

  it('meldet auch, wenn die Weiterleitung die Seite neu lädt', () => {
    const storage = tabStorage();
    page({ name: '', path: '/item/weidian/7000123456', texts: [], storage });
    const after = page({ name: '', path: '/item/tok1', texts: ['1.024 QC-Bilder'], storage });
    expect(after.messages).toEqual([{ type: 'massarchiv-doppel-count', platform: 'weidian', id: '7000123456', count: 1024 }]);
  });

  it('meldet nichts zu alten Einträgen, in fremden Frames oder bei kaputtem Speicher', () => {
    const old = tabStorage({ 'massarchiv-doppel-artikel': JSON.stringify({ platform: 'taobao', id: '700012345678', at: NOW - 11 * 60_000 }) });
    expect(page({ name: '', path: '/item/tok1', texts: ['994 QC-Bilder'], storage: old }).messages).toEqual([]);
    expect(page({ name: '', framed: true, path: '/item/taobao/700012345678', texts: ['994 QC-Bilder'] }).messages).toEqual([]);
    const broken = { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('gesperrt'); }, removeItem: () => {} };
    expect(page({ name: '', path: '/item/taobao/700012345678', texts: ['994 QC-Bilder'], storage: broken }).messages).toEqual([]);
  });

  it('erkennt nur echte Artikel-Links von doppel.fit', () => {
    const { readOrigin } = page({ name: '' }).context.massarchivDoppel;
    expect(readOrigin('/item/taobao/700012345678')).toEqual({ platform: 'taobao', id: '700012345678' });
    expect(readOrigin('/item/1688/70001234567/')).toEqual({ platform: '1688', id: '70001234567' });
    for (const bad of ['/item/tok1', '/item/amazon/700012345678', '/item/taobao/12', '/item/taobao/7000x']) expect(readOrigin(bad)).toBeNull();
  });
});
