// „Neues Teil“: ein Ablauf für alles. Screenshots ablegen oder einfügen, die
// KI liest Produktdaten und Tabelle aus, das Urteil erscheint live. Danach
// „Auf die Wunschliste“ oder „Gekauft“ (Garderobe). Ohne KI geht alles von Hand.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ImagePlus, Check, X, RotateCcw } from 'lucide-react';
import Modal from '../../ui/Modal.jsx';
import ChartEditor from './ChartEditor.jsx';
import VerdictCard from './VerdictCard.jsx';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { api } from '../../lib/api.js';
import { prepareImage, uploadImage, dominantColors } from '../../lib/images.js';
import { uid, garmentTitle } from '../../lib/format.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { normalizeChart } from '../../../shared/fit/chart.js';
import { predictFit } from '../../../shared/fit/predict.js';
import { isModeled } from '../../../shared/fit/feedback.js';
import { compactCheck } from '../../../shared/migrate.js';
import { getCutoutStatus } from '../../lib/cutout.js';

const ROLE_LABEL = { produkt: 'Produktfoto', tabelle: 'Tabelle', beschreibung: 'Beschreibung', sonstiges: 'Bild' };
const EMPTY_FIELDS = { brand: '', name: '', category: 'T-Shirt', material: '', productNote: '', links: [], colors: [] };

function Field({ label, children, loading }) {
  return (
    <div className="field">
      <span className="t-label text-ink-2">{label}</span>
      <div className="relative">
        {children}
        {loading && <div className="skeleton pointer-events-none absolute inset-0" />}
      </div>
    </div>
  );
}

export default function AddModal({ initialFiles = [], onClose, onOpenSettings, onAdded }) {
  const { wardrobe, profile, settings, saveGarment, saveHistory, cutoutImage } = useArchive();
  const toast = useToast();
  const [images, setImages] = useState([]);
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [touched, setTouched] = useState({});
  const [chart, setChart] = useState(null);
  const [chartTouched, setChartTouched] = useState(false);
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [buying, setBuying] = useState(false);
  const [buySize, setBuySize] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const abort = useRef(null);
  const started = useRef(false);
  const imagesRef = useRef([]);
  // Die Liste lebt doppelt: im State fürs Rendern, im Ref für Handler, die nach
  // einem await den aktuellen Stand brauchen. Geändert wird sie nur hier.
  const setImageList = useCallback((next) => {
    imagesRef.current = next;
    setImages(next);
  }, []);
  const llmReady = Boolean(settings?.llm?.provider);

  const setField = (key, value) => {
    setFields((f) => ({ ...f, [key]: value }));
    setTouched((t) => ({ ...t, [key]: true }));
    if (key === 'category' && chart) setChart((c) => normalizeChart(c, { category: value }));
  };

  const extract = useCallback(async (imgs, categoryHint) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setPhase('reading');
    setError('');
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 500);
    try {
      const r = await api.post('/api/llm/extract', { images: imgs.map((i) => ({ mimeType: i.mimeType, data: i.base64 })), categoryHint }, { signal: controller.signal, timeout: 620_000 });
      setFields((f) => ({
        ...f,
        brand: touched.brand ? f.brand : r.brand || f.brand,
        name: touched.name ? f.name : r.name || f.name,
        category: touched.category ? f.category : r.category || f.category,
        material: touched.material ? f.material : r.material || f.material,
      }));
      if (!chartTouched && r.chart) setChart(r.chart);
      const roleById = new Map(imgs.map((im, i) => [im.id, r.roles?.[i]]));
      setImageList(imagesRef.current.map((im) => ({ ...im, role: roleById.get(im.id) ?? im.role })));
      const product = imgs.find((_, i) => r.roles?.[i] === 'produkt') ?? imgs[0];
      if (product && !touched.colors) dominantColors(product.dataUrl).then((colors) => setFields((f) => ({ ...f, colors }))).catch(() => {});
      setPhase('done');
    } catch (e) {
      if (e.status === 499) return;
      setError(e.message);
      setPhase('error');
    } finally {
      clearInterval(tick);
    }
  }, [touched, chartTouched, setImageList]);

  const addFiles = useCallback(async (files) => {
    const prepared = [];
    for (const f of files) {
      try {
        prepared.push({ ...(await prepareImage(f)), role: 'sonstiges' });
      } catch (e) {
        toast.show(e.message, { tone: 'error' });
      }
    }
    if (!prepared.length) return;
    const next = [...imagesRef.current, ...prepared];
    setImageList(next);
    if (llmReady) extract(next, fields.category);
  }, [extract, llmReady, fields.category, toast, setImageList]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initialFiles.length) addFiles(initialFiles);
  }, [initialFiles, addFiles]);

  const close = useCallback(() => { abort.current?.abort(); onClose(); }, [onClose]);

  const onPaste = (e) => {
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  };

  const verdict = useMemo(() => {
    if (!chart || !isModeled(fields.category)) return null;
    return predictFit({ wardrobe, product: { ...fields, chart }, prefs: { lengthPref: profile?.lengthPref }, profile });
  }, [wardrobe, fields, chart, profile]);

  const uploadAll = async () => {
    const out = [];
    for (const img of images) {
      const url = await uploadImage(img);
      out.push({ url, kind: img.role === 'produkt' ? 'produkt' : 'sonstiges', group: img.role === 'tabelle' || img.role === 'beschreibung' ? 'analyse' : 'galerie' });
    }
    return { images: out, thumbnail: (out.find((i) => i.kind === 'produkt') ?? out.find((i) => i.group === 'galerie') ?? out[0])?.url ?? null };
  };

  const base = () => ({
    brand: fields.brand.trim(),
    name: fields.name.trim(),
    category: fields.category,
    material: fields.material.trim(),
    productNote: fields.productNote.trim(),
    links: fields.links,
    colors: fields.colors,
    chart,
  });

  // Im selben Schritt wie das Speichern: Ist ein Produktfoto dabei, bekommt
  // es im Hintergrund den Hintergrund entfernt (wenn eingerichtet).
  const autoCutout = async (kind, entity, media) => {
    const product = media.images.find((i) => i.kind === 'produkt');
    if (!product || !(await getCutoutStatus()).available) return;
    cutoutImage(kind, entity, product.url, { quiet: true });
  };

  const remember = async () => {
    setSaving(true);
    try {
      const media = await uploadAll();
      const entry = { id: uid(), schemaVersion: 2, date: new Date().toISOString(), ...base(), ...media, check: verdict ? compactCheck(verdict) : null };
      await saveHistory(entry);
      autoCutout('history', entry, media);
      onClose();
    } catch (e) {
      toast.show(e.message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const buy = async () => {
    setSaving(true);
    try {
      const media = await uploadAll();
      const now = new Date().toISOString();
      const rec = verdict?.sizes?.find((s) => s.size === verdict.recommended);
      const hasChart = Boolean(chart?.sizes?.length);
      const garment = {
        id: uid(),
        schemaVersion: 2,
        ...base(),
        ...media,
        ownedSize: hasChart ? buySize || null : null,
        sizeText: hasChart ? '' : buySize,
        feedback: null,
        feedbackConfirmed: false,
        fit: 'Ungetragen / unsicher',
        fitNote: '',
        flags: {},
        createdAt: now,
        ...(verdict?.hasBasis ? { origin: { predictedSize: verdict.recommended, verdict: rec?.verdict ?? null, confidence: verdict.confidence, engineVersion: verdict.engineVersion, at: now } } : {}),
      };
      await saveGarment(garment, { quiet: true });
      autoCutout('wardrobe', garment, media);
      setDone(true);
      setTimeout(() => {
        onClose();
        onAdded(garment.id);
        toast.show(`${garmentTitle(garment)} zur Garderobe hinzugefügt`);
      }, 650);
    } catch (e) {
      toast.show(e.message, { tone: 'error' });
      setSaving(false);
    }
  };

  const reading = phase === 'reading';
  const canSave = (fields.brand.trim() || fields.name.trim() || images.length) && !saving;

  const footer = buying ? (
    <>
      <span className="mr-auto text-[14px] text-ink-2">Welche Größe hast du gekauft?</span>
      {chart?.sizes?.length ? (
        <div className="flex flex-wrap gap-1.5">
          {chart.sizes.map((s) => (
            <button key={s} type="button" onClick={() => setBuySize(s)} className={`btn btn-sm t-mono ${buySize === s ? 'btn-dark' : ''}`}>{s}</button>
          ))}
        </div>
      ) : (
        <input className="input h-9 w-40" value={buySize} onChange={(e) => setBuySize(e.target.value)} placeholder="Größe" aria-label="Gekaufte Größe" />
      )}
      <button type="button" className="btn" onClick={() => setBuying(false)}>Zurück</button>
      <motion.button layout type="button" className="btn btn-accent" disabled={!buySize || saving} onClick={buy}>
        {done ? <><Check size={16} strokeWidth={1.75} /> Hinzugefügt</> : 'In die Garderobe'}
      </motion.button>
    </>
  ) : (
    <>
      <button type="button" className="btn mr-auto" onClick={close}>Abbrechen</button>
      <button type="button" className="btn" disabled={!canSave} onClick={remember}>Auf die Wunschliste</button>
      <button type="button" className="btn btn-accent" disabled={!canSave} onClick={() => { setBuySize(verdict?.recommended ?? ''); setBuying(true); }}>Gekauft: in Garderobe</button>
    </>
  );

  return (
    <Modal title="Neues Teil" subtitle="Screenshots rein, Urteil raus. Du prüfst nur noch." onClose={close} footer={footer}>
      <div className="grid gap-6 p-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" onPaste={onPaste}>
        <div className="flex flex-col gap-3">
          {images.length === 0 ? (
            <label
              className="flex min-h-[320px] cursor-pointer flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line-strong bg-canvas p-8 text-center transition-colors hover:border-accent"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))); }}
            >
              <ImagePlus size={28} strokeWidth={1.25} className="text-ink-2" />
              <span className="t-h3">Screenshots hierher ziehen</span>
              <span className="max-w-[34ch] text-[14px] text-ink-3">Produktfoto, Größentabelle, Beschreibung. Oder mit Strg+V einfügen.</span>
              <span className="btn btn-sm mt-2">Dateien auswählen</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
            </label>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {images.map((img) => (
                <figure key={img.id} className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-surface">
                  <img src={img.dataUrl} alt="" className="h-full w-full object-contain" />
                  <figcaption className="t-label absolute left-2 top-2 rounded bg-surface px-1.5 py-1">{ROLE_LABEL[img.role]}</figcaption>
                  <button type="button" className="btn btn-sm btn-icon absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" onClick={() => setImageList(imagesRef.current.filter((x) => x.id !== img.id))} aria-label="Bild entfernen">
                    <X size={14} strokeWidth={1.5} />
                  </button>
                </figure>
              ))}
              <label className="grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed border-line-strong text-[14px] text-ink-2 hover:border-accent">
                <span className="flex flex-col items-center gap-1"><ImagePlus size={20} strokeWidth={1.25} /> Weitere</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
              </label>
            </div>
          )}

          {reading && (
            <div className="flex items-center justify-between rounded-lg bg-accent-tint px-3 py-2.5 text-accent" role="status">
              <span className="t-label">Liest Screenshots aus</span>
              <span className="t-mono text-[12px]">{String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}</span>
            </div>
          )}
          {phase === 'error' && (
            <div className="rounded-lg bg-tight-tint px-3 py-2.5 text-[14px] text-tight" role="alert">
              {error}
              <button type="button" className="btn btn-sm ml-2" onClick={() => extract(images, fields.category)}><RotateCcw size={14} strokeWidth={1.5} /> Nochmal</button>
            </div>
          )}
          {!llmReady && (
            <p className="text-[13px] text-ink-3">
              Kein KI-Anbieter eingerichtet, deshalb liest niemand die Screenshots aus.{' '}
              <button type="button" className="text-accent underline underline-offset-4" onClick={onOpenSettings}>In den Einstellungen wählen</button>
              {' '}oder die Tabelle rechts als Text einfügen.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Marke" loading={reading && !touched.brand && !fields.brand}><input className="input" value={fields.brand} onChange={(e) => setField('brand', e.target.value)} /></Field>
            <Field label="Produktname" loading={reading && !touched.name && !fields.name}><input className="input" value={fields.name} onChange={(e) => setField('name', e.target.value)} /></Field>
            <Field label="Kategorie">
              <select className="input" value={fields.category} onChange={(e) => setField('category', e.target.value)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Material" loading={reading && !touched.material && !fields.material}><input className="input" value={fields.material} onChange={(e) => setField('material', e.target.value)} placeholder="z. B. 100 % Baumwolle" /></Field>
          </div>
          {fields.colors.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="t-label text-ink-2">Farben</span>
              {fields.colors.map((c) => <span key={c} className="h-5 w-5 rounded-full border border-line" style={{ background: c }} title={c} />)}
            </div>
          )}
          {isModeled(fields.category) && (
            <div>
              <div className="t-label mb-2 text-ink-2">Größentabelle</div>
              {reading && !chart ? (
                <div className="flex flex-col gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9" />)}</div>
              ) : (
                <ChartEditor chart={chart} category={fields.category} onChange={(c) => { setChart(c); setChartTouched(true); }} />
              )}
            </div>
          )}
          <VerdictCard verdict={verdict} pickedSize={buying ? buySize : undefined} onPickSize={buying ? setBuySize : undefined} />
        </div>
      </div>
    </Modal>
  );
}
