// Stern → Wunschliste. Der Eintrag entsteht sofort, danach liest ein Auftrag
// auf dem Server die Quelle einmal aus (Quellen: sources.js):
//   1. Quelle lesen (Titel, Text, Fotos, Links)
//   2. Fotos speichern (mittlere Größe, bis zu 40; Seiten aus der
//      Browser-Erweiterung bringen sie schon mit)
//   3. KI-Aufruf 1, einmalig: alle Fotos als Vorschau plus Text. Liefert
//      Kategorie, Marke, Name, Material, das Titelbild (das Teil allein, nie
//      Tabelle oder Etikett) und welche Fotos Tabelle und Etikett zeigen.
//   4. Titelbild freistellen (GPU, einmalig): Der Freisteller wird Titelbild,
//      das Original bleibt in den Bildern. Ein Fehler stoppt den Import nicht.
//      Ohne KI ist das Titelbild Foto 1.
//   5. KI-Aufruf 2: Tabelle und Etikett scharf (steht die Tabelle im Text,
//      reicht das), dazu das Titelbild, wenn Marke oder Name fehlen.
//   6. Urteil aus der aktuellen Garderobe
// Jeder Schritt läuft nur, wenn sein Ergebnis fehlt. So setzt ein Neustart
// oder „Erneut versuchen“ dort fort, wo es hakte, und die KI läuft nie zweimal
// von selbst (pickAt, aiAt). Ein KI-Fehler stoppt vor dem Freistellen, damit
// nie das falsche Foto freigestellt wird.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseYupooUrl, albumUrl } from '../../shared/yupoo.js';
import { mergeLinks } from '../../shared/links.js';
import { shopLinkOf } from '../../shared/shops.js';
import { findTableInText } from '../../shared/tablepaste.js';
import { predictFit } from '../../shared/fit/predict.js';
import { compactCheck, SCHEMA_VERSION } from '../../shared/migrate.js';
import { isImporting } from '../../shared/wishlist.js';
import { DEFAULT_MODELS } from '../../shared/llm-models.js';
import { findInAlbum } from '../llm/finder.js';
import { extractFromImages } from '../llm/extract.js';
import { createSources, ImportError } from './sources.js';
import { resolveLink } from './resolve.js';

export { ImportError };

const MAX_PHOTOS = 40;
const DOWNLOAD_BATCH = 4;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

class Gone extends Error {}

const newId = () => crypto.randomBytes(8).toString('hex');
// Fehlertexte landen in der Datenbank: angedeutete Keys unkenntlich machen.
const friendly = (error) => String(error?.message ?? error).replace(/sk-[A-Za-z0-9_*.-]{4,}/g, 'sk-…').slice(0, 300);
const hasAi = (llm) => Boolean(llm?.provider) && (llm.provider === 'ollama' || Boolean(llm.apiKey));
const modelOf = (llm) => llm.model || DEFAULT_MODELS[llm.provider] || '';
// Titel ohne Preis als vorläufiger Name.
const titleName = (title) => String(title ?? '').replace(/[￥¥]\s*\d+([.,]\d+)?|\d+\s*元/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
const photosOf = (e) => (e.images ?? []).filter((i) => i.kind !== 'freigestellt');
const SHOP_NAMES = { taobao: 'Taobao', tmall: 'Tmall', 1688: '1688', weidian: 'Weidian' };

export function createImporter({ store, yupoo, weidian, resolve = resolveLink, uploadsDir, fetchImpl, cutout = null, now = () => new Date().toISOString(), maxPhotos = MAX_PHOTOS }) {
  const sources = createSources({ yupoo, weidian });
  const queue = [];
  let running = null;

  const sourceOf = (e) => {
    const s = sources[e.source?.kind];
    if (!s) throw new ImportError('Unbekannte Quelle.', 400);
    return s;
  };

  async function save(entry, changes) {
    const current = await store.getHistoryEntry(entry.id);
    if (!current) throw new Gone();
    const next = { ...current, ...changes, schemaVersion: SCHEMA_VERSION, updatedAt: now() };
    await store.saveHistoryEntry(next);
    return next;
  }

  const imp = (e) => e.import ?? {};

  function localImage(url) {
    const file = path.join(uploadsDir, path.basename(String(url)));
    return { mimeType: MIME[path.extname(file).toLowerCase()] ?? 'image/jpeg', data: fs.readFileSync(file).toString('base64') };
  }

  // Bild für die KI: das Original der Quelle in der gewünschten Größe, sonst
  // die gespeicherte Datei (bei 'small' deren Vorschau, falls vorhanden).
  async function imageFor(e, img, variant) {
    const source = sources[e.source?.kind];
    if (img.photo && source?.photo) {
      const p = await source.photo(img.photo, variant);
      return { mimeType: p.mime, data: p.buffer.toString('base64') };
    }
    return localImage(variant === 'small' && img.thumb ? img.thumb : img.url);
  }

  function writeUpload(photo) {
    const name = `${newId()}.${photo.type}`;
    fs.writeFileSync(path.join(uploadsDir, name), photo.buffer);
    return `/uploads/${name}`;
  }

  async function checkFor(entry) {
    const [wardrobe, profile] = await Promise.all([store.getWardrobe(), store.getProfile()]);
    return compactCheck(predictFit({ wardrobe, product: entry, prefs: { lengthPref: profile?.lengthPref }, profile: profile ?? {} }), now());
  }

  async function readSource(e) {
    const read = await sourceOf(e).read(e);
    if (!read.photoUrls?.length) throw new ImportError('Dort sind keine Fotos.', 422);
    return save(e, {
      name: e.name || titleName(read.title),
      productNote: e.productNote || [read.title, read.description].filter(Boolean).join('\n').slice(0, 4000),
      links: mergeLinks(e.links ?? [], read.links ?? []),
      ...(read.price && !e.price ? { price: { ...read.price, at: now() } } : {}),
      source: { ...e.source, title: read.title, description: read.description, photoUrls: read.photoUrls.slice(0, 80) },
      import: { ...imp(e), state: 'bilder', step: null, error: null },
    });
  }

  async function savePhotos(e) {
    const source = sourceOf(e);
    const urls = e.source.photoUrls.slice(0, maxPhotos);
    const saved = [];
    for (let i = 0; i < urls.length; i += DOWNLOAD_BATCH) {
      const batch = urls.slice(i, i + DOWNLOAD_BATCH);
      const results = await Promise.allSettled(batch.map((u) => source.photo(u, 'medium')));
      results.forEach((r, k) => {
        // photo merkt sich das Original, damit Vorschau und scharfes Auslesen
        // das richtige Foto laden, auch wenn eines gefehlt hat.
        if (r.status === 'fulfilled') saved.push({ url: writeUpload(r.value), photo: batch[k] });
        else if (i + k === 0) throw r.reason; // ohne erstes Foto kein Eintrag
      });
      if (i + DOWNLOAD_BATCH < urls.length) e = await save(e, { import: { ...imp(e), step: `${Math.min(i + DOWNLOAD_BATCH, urls.length)}/${urls.length}` } });
    }
    if (!saved.length) throw new ImportError('Die Fotos ließen sich nicht laden.', 502);
    return save(e, { images: saved.map((img) => ({ ...img, kind: 'sonstiges', group: 'galerie' })), thumbnail: saved[0].url, import: { ...imp(e), step: null } });
  }

  // KI-Aufruf 1: Titelbild, Tabellen, Etikett und Eckdaten aus allen Vorschauen.
  // Gemerkt werden Bild-Adressen, keine Positionen: Der Freisteller kommt später
  // nach vorn und verschiebt die Reihenfolge.
  async function pick(e, llm) {
    const sent = [];
    for (const img of photosOf(e)) {
      try { sent.push({ url: img.url, image: await imageFor(e, img, 'small') }); } catch { /* Vorschau fehlt: überspringen */ }
    }
    if (!sent.length) throw new ImportError('Die Fotos ließen sich nicht laden.', 502);
    const found = await findInAlbum({ title: e.source.title, description: e.source.description, images: sent.map((s) => s.image), settings: llm, fetchImpl });
    const urlAt = (i) => sent[i].url;
    return save(e, {
      category: found.category,
      brand: found.brand || e.brand || '',
      name: found.name || e.name || '',
      material: found.material || e.material || '',
      import: { ...imp(e), pickAt: now(), cover: urlAt(found.cover), charts: found.chartImages.map(urlAt), labels: found.labelImages.map(urlAt) },
    });
  }

  // War das Titelbild schon ohne KI freigestellt (Foto 1) und wählt die KI ein
  // anderes, fliegt der alte Freisteller raus, solange du nichts geändert hast.
  // Danach stellt der nächste Schritt das richtige Foto frei.
  function dropStaleCutout(e) {
    const { cutoutUrl, cutoutFrom, cover } = imp(e);
    if (!cutoutUrl || !cover || cutoutFrom === cover || e.thumbnail !== cutoutUrl) return e;
    fs.rmSync(path.join(uploadsDir, path.basename(cutoutUrl)), { force: true });
    return save(e, {
      images: (e.images ?? []).filter((i) => i.url !== cutoutUrl),
      thumbnail: cover,
      import: { ...imp(e), cutout: null, cutoutUrl: null, cutoutFrom: null, cutoutBy: null },
    });
  }

  // Titelbild freistellen. Läuft einmal (import.cutout), ohne Einrichtung
  // wird es übersprungen, ein Fehler bleibt am Eintrag stehen. Titelbild ist
  // dann das gewählte Foto selbst.
  async function cutoutCover(e) {
    const cover = imp(e).cover ?? photosOf(e)[0]?.url ?? e.thumbnail;
    if (!cutout?.status().available || !cover?.startsWith('/uploads/')) return save(e, { thumbnail: cover ?? null, import: { ...imp(e), cutout: 'aus' } });
    e = await save(e, { import: { ...imp(e), state: 'freistellen', step: null, error: null } });
    const name = `${newId()}.webp`;
    try {
      const r = await cutout.run(path.join(uploadsDir, path.basename(cover)), path.join(uploadsDir, name));
      const url = `/uploads/${name}`;
      const images = [{ url, kind: 'freigestellt', group: 'galerie', from: cover }, ...(e.images ?? [])].slice(0, maxPhotos);
      return save(e, { images, thumbnail: url, import: { ...imp(e), cutout: 'fertig', cutoutBy: r.provider ?? null, cutoutUrl: url, cutoutFrom: cover } });
    } catch (error) {
      fs.rmSync(path.join(uploadsDir, name), { force: true });
      return save(e, { thumbnail: cover, import: { ...imp(e), cutout: 'fehler', cutoutError: friendly(error) } });
    }
  }

  // KI-Aufruf 2: Tabelle und Etikett scharf, dazu das Titelbild, wenn Marke
  // oder Name fehlen. Werte aus Aufruf 1 haben Vorrang.
  async function readDetails(e, llm) {
    const { charts = [], labels = [], cover } = imp(e);
    let chart = findTableInText(e.source.description, { category: e.category });
    const wanted = [...(chart ? [] : charts), ...(e.material ? [] : labels)].slice(0, 3);
    if ((!e.brand || !e.name) && cover && !wanted.includes(cover)) wanted.push(cover);
    let { brand, name, material } = e;
    const byUrl = new Map((e.images ?? []).map((i) => [i.url, i]));
    const images = [];
    for (const url of wanted) if (byUrl.has(url)) images.push(await imageFor(e, byUrl.get(url), 'big'));
    if (images.length) {
      const read = await extractFromImages({ images, categoryHint: e.category, settings: llm, fetchImpl });
      chart = chart ?? read.chart;
      material = material || read.material;
      brand = brand || read.brand;
      name = name || read.name;
    }
    return save(e, {
      brand: brand || '',
      name: name || '',
      material: material || '',
      chart: chart ?? e.chart ?? null,
      import: { ...imp(e), state: 'fertig', aiAt: now(), provider: llm.provider, model: modelOf(llm), error: null },
    });
  }

  async function runOne(id) {
    let e = await store.getHistoryEntry(id);
    if (!e?.source) return;
    try {
      if (!(e.images ?? []).length && !e.source.photoUrls?.length) e = await readSource(await save(e, { import: { ...imp(e), state: 'laedt', error: null } }));
      if (!(e.images ?? []).length) e = await savePhotos(await save(e, { import: { ...imp(e), state: 'bilder', error: null } }));
      const llm = (await store.getAppSettings()).llm ?? {};
      const ai = hasAi(llm);
      if (ai && !imp(e).pickAt && !imp(e).aiAt) {
        e = await pick(await save(e, { import: { ...imp(e), state: 'ki', step: null, error: null } }), llm);
        e = await dropStaleCutout(e);
      }
      if (!imp(e).cutout) e = await cutoutCover(e);
      if (ai && !imp(e).aiAt) {
        e = await readDetails(await save(e, { import: { ...imp(e), state: 'ki', step: null, error: null } }), llm);
      } else {
        e = await save(e, { import: { ...imp(e), state: imp(e).aiAt ? 'fertig' : 'ohne-ki', step: null, error: null } });
      }
      await save(e, { check: await checkFor(e) });
    } catch (error) {
      if (error instanceof Gone) return;
      await save(e, { import: { ...imp(e), state: 'fehler', step: null, error: friendly(error) } }).catch(() => {});
    }
  }

  async function drain() {
    while (queue.length) await runOne(queue.shift());
  }

  function enqueue(id) {
    if (!queue.includes(id)) queue.push(id);
    if (!running) running = drain().finally(() => { running = null; });
  }

  // Neuer Eintrag mit leerem Inhalt; die Quelle füllt ihn danach.
  async function create({ links, source, images = [], thumbnail = null, name = '', productNote = '' }) {
    const stamp = now();
    const entry = {
      id: newId(),
      schemaVersion: SCHEMA_VERSION,
      date: stamp,
      updatedAt: stamp,
      status: 'wunsch',
      category: 'Sonstiges',
      brand: '',
      name,
      material: '',
      productNote,
      links,
      images,
      thumbnail,
      chart: null,
      check: null,
      source,
      import: { state: 'laedt' },
    };
    await store.saveHistoryEntry(entry);
    enqueue(entry.id);
    return entry;
  }

  async function albumEntry(parsed) {
    return (await store.getHistory()).find((h) => h.source?.seller === parsed.seller && h.source?.albumId === parsed.albumId) ?? null;
  }

  async function startFromAlbum(input) {
    const parsed = parseYupooUrl(input);
    if (!parsed || parsed.kind !== 'album') throw new ImportError('Das ist kein Yupoo-Album.', 400);
    const existing = await albumEntry(parsed);
    if (existing) return existing;
    const url = albumUrl(parsed.seller, parsed.albumId);
    return create({ links: [url], source: { kind: 'yupoo', url, seller: parsed.seller, albumId: parsed.albumId, title: '', description: '', photoUrls: [] } });
  }

  // Derselbe Artikel steht schon da, wenn ein Eintrag ihn als Quelle hat oder
  // einen Link auf ihn trägt (etwa aus einem gemerkten Album).
  async function shopEntry(hit) {
    return (await store.getHistory()).find((h) => (h.source?.kind === hit.shop && h.source?.itemId === hit.id)
      || (h.links ?? []).some((l) => shopLinkOf(l)?.url === hit.url)) ?? null;
  }

  // Link einfügen: Yupoo und Weidian liest der Server selbst. Taobao, Tmall
  // und 1688 lassen nur einen echten Browser hinein; dorthin geht es mit der
  // Adresse, die eingefügt wurde (etwa der KakoBuy-Link).
  async function startFromLink(text) {
    const hit = await resolve(text);
    if (!hit) throw new ImportError('Diesen Link kenne ich nicht. Es gehen Yupoo-Alben, Weidian, Taobao, Tmall und 1688, auch über Agenten wie KakoBuy.', 400);
    if (hit.kind === 'yupoo') {
      const existing = await albumEntry(parseYupooUrl(hit.url));
      return existing ? { entry: existing, existing: true } : { entry: await startFromAlbum(hit.url), existing: false };
    }
    const existing = await shopEntry(hit);
    if (existing) return { entry: existing, existing: true };
    if (hit.shop !== 'weidian') {
      throw new ImportError(`${SHOP_NAMES[hit.shop]} lässt nur deinen Browser hinein. Öffne den Link und übernimm den Artikel dort mit der Maßarchiv-Erweiterung.`, 422, { needsBrowser: true, shop: hit.shop, openUrl: hit.input });
    }
    const entry = await create({ links: [hit.url], source: { kind: 'weidian', url: hit.url, itemId: hit.id, title: '', description: '', photoUrls: [] } });
    return { entry, existing: false };
  }

  // Seite aus der Browser-Erweiterung (Taobao, KakoBuy, jeder Shop): Fotos
  // und Vorschauen kommen mit, Titel und Seitentext ebenso (eine Tabelle im
  // Text wird gelesen). Danach derselbe Ablauf wie beim Album.
  async function startFromPage({ url, title = '', text = '', images = [] }) {
    const shop = shopLinkOf(url);
    const existing = shop
      ? await shopEntry({ shop: shop.shop, id: shop.id, url: shop.url })
      : (await store.getHistory()).find((h) => h.source?.url === url || (h.links ?? []).includes(url)) ?? null;
    if (existing) return { entry: existing, existing: true };
    const saved = images.slice(0, maxPhotos).map(({ image, thumb }) => ({
      url: writeUpload(image),
      ...(thumb ? { thumb: writeUpload(thumb) } : {}),
      kind: 'sonstiges',
      group: 'galerie',
    }));
    const entry = await create({
      links: mergeLinks([url], shop ? [shop.url] : []),
      source: { kind: 'seite', url, title: title.slice(0, 300), description: text.slice(0, 4000), photoUrls: [] },
      images: saved,
      thumbnail: saved[0]?.url ?? null,
      name: titleName(title),
      productNote: [title, text].filter(Boolean).join('\n').slice(0, 4000),
    });
    return { entry, existing: false };
  }

  // Wiederholt nur, was fehlt. Ohne Anbieter eingerichtet bleibt es „ohne KI“.
  async function retry(id) {
    const e = await store.getHistoryEntry(id);
    if (!e?.source) throw new ImportError('Eintrag nicht gefunden oder ohne Quelle.', 404);
    enqueue(id);
    return e;
  }

  // Auf Knopfdruck: genau dieses Foto als Größentabelle lesen.
  async function readChart(id, index) {
    const e = await store.getHistoryEntry(id);
    if (!e) throw new ImportError('Eintrag nicht gefunden.', 404);
    if (isImporting(e)) throw new ImportError('Wird gerade ausgelesen.', 409);
    const llm = (await store.getAppSettings()).llm ?? {};
    if (!hasAi(llm)) throw new ImportError('Kein KI-Anbieter eingerichtet. Bitte in den Einstellungen wählen.', 400);
    const img = e.images?.[index];
    if (!img?.url) throw new ImportError('Dieses Foto gibt es nicht.', 400);
    const read = await extractFromImages({ images: [await imageFor(e, img, 'big')], categoryHint: e.category, settings: llm, fetchImpl });
    if (!read.chart) throw new ImportError('Auf diesem Foto war keine Größentabelle zu erkennen.', 422);
    const next = await save(e, { chart: read.chart, material: e.material || read.material || '' });
    return save(next, { check: await checkFor(next) });
  }

  async function resumeAll() {
    for (const e of await store.getHistory()) if (isImporting(e)) enqueue(e.id);
  }

  return {
    startFromAlbum,
    startFromLink,
    startFromPage,
    retry,
    readChart,
    resumeAll,
    idle: async () => { while (running) await running; },
  };
}
