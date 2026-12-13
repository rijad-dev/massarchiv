// Stern → Wunschliste. Der Eintrag entsteht sofort, danach liest ein Auftrag
// auf dem Server das Album einmal aus:
//   1. Album lesen (Titel, Text, Fotos, Links aus Text und Weiterleitungen)
//   2. Fotos speichern (mittlere Größe, bis zu 40, erstes Foto = Titelbild)
//   2b. Titelbild freistellen (GPU, einmalig): Der Freisteller wird Titelbild,
//      das Original bleibt in den Bildern. Ein Fehler stoppt den Import nicht.
//   3. KI, einmalig: erstes Foto scharf plus Vorschauen der übrigen (Kategorie,
//      Marke, Name, Material, welche Fotos Tabelle und Etikett zeigen), dann nur
//      Tabelle und Etikett scharf. Steht die Tabelle im Albumtext, reicht das.
//   4. Urteil aus der aktuellen Garderobe
// Jeder Schritt läuft nur, wenn sein Ergebnis fehlt. So setzt ein Neustart
// oder „Erneut versuchen“ dort fort, wo es hakte, und die KI läuft nie zweimal
// von selbst (aiAt). Erneut ausgelesen wird nur auf Knopfdruck (readChart).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseYupooUrl, albumUrl, photoVariant } from '../../shared/yupoo.js';
import { mergeLinks, extractShopLinks } from '../../shared/links.js';
import { findTableInText } from '../../shared/tablepaste.js';
import { predictFit } from '../../shared/fit/predict.js';
import { compactCheck, SCHEMA_VERSION } from '../../shared/migrate.js';
import { isImporting } from '../../shared/wishlist.js';
import { DEFAULT_MODELS } from '../../shared/llm-models.js';
import { parseAlbum } from '../yupoo/parse.js';
import { findInAlbum } from '../llm/finder.js';
import { extractFromImages } from '../llm/extract.js';

const MAX_PHOTOS = 40;
const DOWNLOAD_BATCH = 4;

export class ImportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

class Gone extends Error {}

const newId = () => crypto.randomBytes(8).toString('hex');
// Fehlertexte landen in der Datenbank: angedeutete Keys unkenntlich machen.
const friendly = (error) => String(error?.message ?? error).replace(/sk-[A-Za-z0-9_*.-]{4,}/g, 'sk-…').slice(0, 300);
const hasAi = (llm) => Boolean(llm?.provider) && (llm.provider === 'ollama' || Boolean(llm.apiKey));
const modelOf = (llm) => llm.model || DEFAULT_MODELS[llm.provider] || '';
// Albumtitel ohne Preis als vorläufiger Name.
const titleName = (title) => String(title ?? '').replace(/[￥¥]\s*\d+([.,]\d+)?|\d+\s*元/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);

export function createImporter({ store, yupoo, uploadsDir, fetchImpl, cutout = null, now = () => new Date().toISOString(), maxPhotos = MAX_PHOTOS }) {
  const queue = [];
  let running = null;

  async function save(entry, changes) {
    const current = await store.getHistoryEntry(entry.id);
    if (!current) throw new Gone();
    const next = { ...current, ...changes, schemaVersion: SCHEMA_VERSION, updatedAt: now() };
    await store.saveHistoryEntry(next);
    return next;
  }

  const imp = (e) => e.import ?? {};

  async function photoImage(url, variant) {
    const photo = await yupoo.getPhoto(photoVariant(url, variant));
    return { mimeType: photo.mime, data: photo.buffer.toString('base64') };
  }

  function writeUpload(photo) {
    const name = `${crypto.randomBytes(8).toString('hex')}.${photo.type}`;
    fs.writeFileSync(path.join(uploadsDir, name), photo.buffer);
    return `/uploads/${name}`;
  }

  async function checkFor(entry) {
    const [wardrobe, profile] = await Promise.all([store.getWardrobe(), store.getProfile()]);
    return compactCheck(predictFit({ wardrobe, product: entry, prefs: { lengthPref: profile?.lengthPref }, profile: profile ?? {} }), now());
  }

  async function readAlbum(e) {
    const page = await yupoo.getPage(e.source.url);
    const album = parseAlbum(page.html, page.url);
    if (!album.photos.length) throw new ImportError('Im Album sind keine Fotos.', 422);
    return save(e, {
      name: e.name || titleName(album.title),
      productNote: e.productNote || [album.title, album.description].filter(Boolean).join('\n').slice(0, 4000),
      links: mergeLinks(e.links ?? [], album.links, extractShopLinks(album.description)),
      source: { ...e.source, title: album.title, description: album.description, photoUrls: album.photos.map((p) => p.big).slice(0, 80) },
      import: { ...imp(e), state: 'bilder', step: null, error: null },
    });
  }

  async function savePhotos(e) {
    const urls = e.source.photoUrls.slice(0, maxPhotos);
    const saved = [];
    for (let i = 0; i < urls.length; i += DOWNLOAD_BATCH) {
      const batch = urls.slice(i, i + DOWNLOAD_BATCH);
      const results = await Promise.allSettled(batch.map((u) => yupoo.getPhoto(photoVariant(u, 'medium'))));
      results.forEach((r, k) => {
        // photo merkt sich das Original, damit „Das ist die Größentabelle“
        // auch dann das richtige Foto scharf lädt, wenn eines gefehlt hat.
        if (r.status === 'fulfilled') saved.push({ url: writeUpload(r.value), photo: batch[k] });
        else if (i + k === 0) throw r.reason; // ohne Titelbild kein Eintrag
      });
      if (i + DOWNLOAD_BATCH < urls.length) e = await save(e, { import: { ...imp(e), step: `${Math.min(i + DOWNLOAD_BATCH, urls.length)}/${urls.length}` } });
    }
    if (!saved.length) throw new ImportError('Die Fotos ließen sich nicht laden.', 502);
    return save(e, { images: saved.map((img) => ({ ...img, kind: 'sonstiges', group: 'galerie' })), thumbnail: saved[0].url, import: { ...imp(e), step: null } });
  }

  // Titelbild freistellen. Läuft einmal (import.cutout), ohne Einrichtung
  // wird es übersprungen, ein Fehler bleibt am Eintrag stehen.
  async function cutoutCover(e) {
    if (!cutout?.status().available) return save(e, { import: { ...imp(e), cutout: 'aus' } });
    const cover = e.thumbnail ?? e.images?.[0]?.url;
    if (!cover?.startsWith('/uploads/')) return save(e, { import: { ...imp(e), cutout: 'aus' } });
    e = await save(e, { import: { ...imp(e), state: 'freistellen', step: null, error: null } });
    const name = `${newId()}.webp`;
    try {
      const r = await cutout.run(path.join(uploadsDir, path.basename(cover)), path.join(uploadsDir, name));
      const url = `/uploads/${name}`;
      const images = [{ url, kind: 'freigestellt', group: 'galerie', from: cover }, ...(e.images ?? [])].slice(0, maxPhotos);
      return save(e, { images, thumbnail: url, import: { ...imp(e), cutout: 'fertig', cutoutBy: r.provider ?? null } });
    } catch (error) {
      fs.rmSync(path.join(uploadsDir, name), { force: true });
      return save(e, { import: { ...imp(e), cutout: 'fehler', cutoutError: friendly(error) } });
    }
  }

  async function readWithAi(e, llm) {
    const urls = e.source.photoUrls.slice(0, maxPhotos);
    // Welche Albumposition steckt hinter jedem gesendeten Bild (fehlende
    // Vorschauen würden sonst die Nummern verschieben).
    const sent = [{ index: 0, img: await photoImage(urls[0], 'big') }];
    for (let i = 1; i < urls.length; i++) {
      try { sent.push({ index: i, img: await photoImage(urls[i], 'small') }); } catch { /* Vorschau fehlt: überspringen */ }
    }
    const found = await findInAlbum({ title: e.source.title, description: e.source.description, first: sent[0].img, thumbs: sent.slice(1).map((s) => s.img), settings: llm, fetchImpl });
    const chartAt = found.chartImages.map((i) => sent[i].index);
    const labelAt = found.labelImages.map((i) => sent[i].index);

    let chart = findTableInText(e.source.description, { category: found.category });
    let { material } = found;
    const wanted = [...(chart ? [] : chartAt), ...(material ? [] : labelAt)].slice(0, 3);
    if (wanted.length) {
      const images = [];
      for (const i of wanted) images.push(await photoImage(urls[i], 'big'));
      const read = await extractFromImages({ images, categoryHint: found.category, settings: llm, fetchImpl });
      chart = chart ?? read.chart;
      material = material || read.material;
    }
    return {
      category: found.category,
      brand: found.brand || e.brand || '',
      name: found.name || e.name || '',
      material: material || e.material || '',
      chart: chart ?? e.chart ?? null,
    };
  }

  async function runOne(id) {
    let e = await store.getHistoryEntry(id);
    if (!e?.source) return;
    try {
      if (!e.source.photoUrls?.length) e = await readAlbum(await save(e, { import: { ...imp(e), state: 'laedt', error: null } }));
      if (!(e.images ?? []).length) e = await savePhotos(await save(e, { import: { ...imp(e), state: 'bilder', error: null } }));
      if (!imp(e).cutout) e = await cutoutCover(e);
      const llm = (await store.getAppSettings()).llm ?? {};
      if (!imp(e).aiAt && hasAi(llm)) {
        e = await save(e, { import: { ...imp(e), state: 'ki', step: null, error: null } });
        const fields = await readWithAi(e, llm);
        e = await save(e, { ...fields, import: { ...imp(e), state: 'fertig', aiAt: now(), provider: llm.provider, model: modelOf(llm), error: null } });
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

  async function startFromAlbum(input) {
    const parsed = parseYupooUrl(input);
    if (!parsed || parsed.kind !== 'album') throw new ImportError('Das ist kein Yupoo-Album.', 400);
    const existing = (await store.getHistory()).find((h) => h.source?.seller === parsed.seller && h.source?.albumId === parsed.albumId);
    if (existing) return existing;
    const url = albumUrl(parsed.seller, parsed.albumId);
    const stamp = now();
    const entry = {
      id: newId(),
      schemaVersion: SCHEMA_VERSION,
      date: stamp,
      updatedAt: stamp,
      status: 'wunsch',
      category: 'Sonstiges',
      brand: '',
      name: '',
      material: '',
      productNote: '',
      links: [url],
      images: [],
      thumbnail: null,
      chart: null,
      check: null,
      source: { kind: 'yupoo', url, seller: parsed.seller, albumId: parsed.albumId, title: '', description: '', photoUrls: [] },
      import: { state: 'laedt' },
    };
    await store.saveHistoryEntry(entry);
    enqueue(entry.id);
    return entry;
  }

  // Wiederholt nur, was fehlt. Ohne Anbieter eingerichtet bleibt es „ohne KI“.
  async function retry(id) {
    const e = await store.getHistoryEntry(id);
    if (!e?.source) throw new ImportError('Eintrag nicht gefunden oder nicht von Yupoo.', 404);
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
    let image;
    const remote = e.images?.[index]?.photo;
    if (remote) image = await photoImage(remote, 'big');
    else {
      const local = e.images?.[index]?.url;
      if (!local) throw new ImportError('Dieses Foto gibt es nicht.', 400);
      const file = path.join(uploadsDir, path.basename(local));
      image = { mimeType: local.endsWith('.png') ? 'image/png' : local.endsWith('.webp') ? 'image/webp' : 'image/jpeg', data: fs.readFileSync(file).toString('base64') };
    }
    const read = await extractFromImages({ images: [image], categoryHint: e.category, settings: llm, fetchImpl });
    if (!read.chart) throw new ImportError('Auf diesem Foto war keine Größentabelle zu erkennen.', 422);
    const next = await save(e, { chart: read.chart, material: e.material || read.material || '' });
    return save(next, { check: await checkFor(next) });
  }

  async function resumeAll() {
    for (const e of await store.getHistory()) if (isImporting(e)) enqueue(e.id);
  }

  return {
    startFromAlbum,
    retry,
    readChart,
    resumeAll,
    idle: async () => { while (running) await running; },
  };
}
