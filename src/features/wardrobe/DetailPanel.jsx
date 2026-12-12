// Detail-Panel rechts (NoviQ): Bild mit Thumbnails, Kennzahlen, Akkordeons.
// Kein Speichern-Knopf: Änderungen speichern sich nach kurzer Pause selbst,
// mit „Rückgängig“ im Toast.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Ruler, Shirt, Table2, NotebookPen, Images, Trash2, Plus } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { Accordion, FitChip } from '../../ui/parts.jsx';
import { FitRegions, ChartTable } from './FitParts.jsx';
import { GarmentPlaceholder } from './GarmentCard.jsx';
import { fitBadge, leadMeasure, coverImage } from './garment.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { normalizeChart } from '../../../shared/fit/chart.js';
import { fitWindows } from '../../../shared/fit/model.js';
import { regionsFor, deriveOverallFit } from '../../../shared/fit/feedback.js';
import { parseFitNote } from '../../../shared/fit/notes.js';
import { parseTableText } from '../../../shared/tablepaste.js';
import { cm, hostOf } from '../../lib/format.js';
import { prepareImage, uploadImage } from '../../lib/images.js';

const SAVE_DELAY = 650;

function Stat({ label, value, sub }) {
  return (
    <div className="flex flex-col gap-1 border-l border-line pl-3 first:border-l-0 first:pl-0">
      <span className="t-label text-ink-3">{label}</span>
      <span className="text-[18px] leading-none">{value || '–'}</span>
      {sub && <span className="text-[12px] text-ink-3">{sub}</span>}
    </div>
  );
}

export default function DetailPanel({ garment, onClose }) {
  const { saveGarment, trashGarment, wardrobe } = useArchive();
  const [local, setLocal] = useState(garment);
  const [openSection, setOpenSection] = useState('fit');
  const [imageIndex, setImageIndex] = useState(0);
  const [pasteText, setPasteText] = useState('');
  const [newLink, setNewLink] = useState('');
  const [pending, setPending] = useState(false);
  const [syncedAt, setSyncedAt] = useState(garment.updatedAt);
  const timer = useRef(null);
  const queued = useRef(null);
  const undoBase = useRef(null);

  // Von außen geänderte Daten übernehmen (Rückgängig, zweites Fenster), außer
  // der Nutzer hat gerade ungespeicherte Änderungen. Das Panel ist per ID
  // verschlüsselt, ein anderes Teil bekommt also ein frisches Panel.
  if (!pending && garment.updatedAt !== syncedAt) {
    setSyncedAt(garment.updatedAt);
    setLocal(garment);
  }

  const save = async (next) => {
    try {
      const saved = await saveGarment(next, { undoFrom: undoBase.current });
      setSyncedAt(saved.updatedAt);
    } catch { /* Toast kommt aus saveGarment */ }
    if (!timer.current) setPending(false);
  };

  // Beim Schließen nichts verlieren: eine noch wartende Änderung sofort speichern.
  useEffect(() => () => {
    clearTimeout(timer.current);
    timer.current = null;
    const next = queued.current;
    queued.current = null;
    if (next) saveGarment(next, { undoFrom: undoBase.current }).catch(() => {});
  }, [saveGarment]);

  const update = (changes) => {
    const next = { ...local, ...changes };
    if (next.feedback) next.fit = deriveOverallFit(next.feedback, next.category);
    // Rückgängig führt auf den Stand vor der ganzen Tipp-Serie zurück.
    if (!timer.current) undoBase.current = local;
    setLocal(next);
    setPending(true);
    queued.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      queued.current = null;
      save(next);
    }, SAVE_DELAY);
  };

  const images = local.images ?? [];
  const cover = images[imageIndex]?.url ?? coverImage(local);
  const lead = leadMeasure(local);
  const badge = fitBadge(local);
  const windows = useMemo(() => fitWindows(wardrobe.filter((g) => g.id !== local.id), local.category), [wardrobe, local.id, local.category]);
  const win = lead ? windows[lead.axis] : null;
  const windowText = win && lead
    ? (lead.value < win.lo ? 'unter deinem Fenster' : lead.value > win.hi ? 'über deinem Fenster' : 'im Fenster')
    : null;

  const toggle = (key) => setOpenSection((s) => (s === key ? null : key));

  const setCategory = (category) => {
    const allowed = new Set(regionsFor(category));
    const feedback = local.feedback ? Object.fromEntries(Object.entries(local.feedback).filter(([r]) => allowed.has(r))) : null;
    update({ category, feedback, chart: local.chart ? normalizeChart(local.chart, { category }) : null });
  };

  const toggleKind = (ci) => {
    const columns = local.chart.columns.map((c, i) => (i === ci ? { ...c, kind: c.kind === 'umfang' ? 'flach' : 'umfang', kindSource: 'user' } : c));
    update({ chart: normalizeChart({ ...local.chart, columns }, { category: local.category }) });
  };

  const applyPaste = () => {
    const chart = parseTableText(pasteText, { category: local.category });
    if (chart) {
      update({ chart });
      setPasteText('');
    }
  };

  const addImages = async (files) => {
    const urls = [];
    for (const file of files) {
      try {
        const prepared = await prepareImage(file);
        urls.push({ url: await uploadImage(prepared), kind: 'sonstiges', group: 'galerie' });
      } catch { /* einzelnes Bild überspringen */ }
    }
    if (urls.length) update({ images: [...images, ...urls], thumbnail: local.thumbnail ?? urls[0].url });
  };

  const isBottom = local.category === 'Shorts' || local.category === 'Hose / Jeans';

  return (
    <motion.aside
      key={local.id}
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[55] overflow-y-auto bg-surface p-5 lg:pb-24 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:rounded-card lg:border lg:border-line"
      data-lenis-prevent
      aria-label="Details"
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="t-label text-ink-2">Details</span>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Details schließen">
          <X size={18} strokeWidth={1.5} />
        </button>
      </div>

      <div className="rounded-card border border-line p-3">
        <div className="mb-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[17px]">{local.name || 'Ohne Namen'}</div>
            <div className="t-mono truncate text-[12px] text-ink-2">{local.brand}</div>
          </div>
          <FitChip group={badge.group} label={badge.label} />
        </div>
        <div className={`relative overflow-hidden rounded-[9px] bg-tile ${cover ? 'aspect-[4/3]' : 'h-32'}`}>
          <AnimatePresence mode="popLayout" initial={false}>
            {cover ? (
              <motion.img
                key={cover}
                src={cover}
                alt=""
                initial={{ opacity: 0, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
                className="absolute inset-0 h-full w-full object-contain p-4 mix-blend-multiply"
              />
            ) : (
              <GarmentPlaceholder garment={local} compact />
            )}
          </AnimatePresence>
        </div>
        {images.length > 1 && (
          <div className="mt-2 grid grid-cols-5 gap-2">
            {images.slice(0, 4).map((img, i) => (
              <button
                key={img.url}
                type="button"
                onClick={() => setImageIndex(i)}
                className={`aspect-square overflow-hidden rounded-lg border bg-tile ${i === imageIndex ? 'border-accent shadow-[0_0_0_1px_var(--accent)]' : 'border-line'}`}
                aria-label={`Bild ${i + 1}`}
              >
                <img src={img.url} alt="" className="h-full w-full object-contain mix-blend-multiply" />
              </button>
            ))}
            {images.length > 4 && (
              <button type="button" className="t-mono grid aspect-square place-items-center rounded-lg border border-line text-[14px]" onClick={() => { setOpenSection('images'); }}>
                +{images.length - 4}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="my-5 grid grid-cols-3 gap-3">
        <Stat label="Größe" value={local.ownedSize || local.sizeText} />
        <Stat label={lead?.label ?? 'Leitmaß'} value={lead ? cm(lead.value) : null} />
        <Stat label="Fenster" value={win ? cm(win.ideal) : null} sub={windowText} />
      </div>

      <Accordion title="Wie es sitzt" hint={local.feedbackConfirmed ? 'Bestätigt' : 'Vorschlag, bitte kurz bestätigen'} icon={Ruler} open={openSection === 'fit'} onToggle={() => toggle('fit')}>
        <FitRegions category={local.category} feedback={local.feedback} onChange={(feedback) => update({ feedback })} />
        <div className="mt-4 flex flex-wrap gap-2">
          {regionsFor(local.category).length > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => update({ feedback: Object.fromEntries(regionsFor(local.category).map((r) => [r, 0])), feedbackConfirmed: true })}>
              Alles passt
            </button>
          )}
          {!local.feedbackConfirmed && local.feedback && (
            <button type="button" className="btn btn-sm btn-accent" onClick={() => update({ feedbackConfirmed: true })}>Bestätigen</button>
          )}
        </div>
        {isBottom && (
          <label className="mt-4 flex items-center gap-3 text-[14px]">
            <input type="checkbox" checked={Boolean(local.flags?.elasticWaist)} onChange={(e) => update({ flags: { ...local.flags, elasticWaist: e.target.checked, elasticSuggested: false } })} className="h-4 w-4 accent-[var(--accent)]" />
            Gummizug am Bund {local.flags?.elasticSuggested && local.flags?.elasticWaist === undefined && <span className="t-label text-accent">vermutet</span>}
          </label>
        )}
        <div className="field mt-4">
          <label className="t-label text-ink-2" htmlFor={`note-${local.id}`}>Notiz zur Passform</label>
          <textarea id={`note-${local.id}`} className="input" value={local.fitNote ?? ''} onChange={(e) => update({ fitNote: e.target.value })} placeholder="z. B. Brust etwas weit, Ärmel passen" />
          {local.fitNote && (
            <button type="button" className="btn btn-sm self-start" onClick={() => update({ feedback: { ...(local.feedback ?? {}), ...parseFitNote(local.fitNote, local.category, { ownedSize: local.ownedSize }) } })}>
              Aus Notiz übernehmen
            </button>
          )}
        </div>
      </Accordion>

      <Accordion title="Größentabelle" hint={local.chart ? `${local.chart.sizes.length} Größen, Zeile antippen = deine Größe` : 'Noch keine Tabelle'} icon={Table2} open={openSection === 'chart'} onToggle={() => toggle('chart')}>
        {local.flags?.sizeUnmatched && <p className="mb-3 text-[13px] text-loose">Deine Größe „{local.sizeText}“ steht so nicht in der Tabelle. Tipp die richtige Zeile an.</p>}
        {local.chart && (
          <ChartTable
            chart={local.chart}
            ownedSize={local.ownedSize}
            onSelectSize={(size) => update({ ownedSize: size, flags: { ...local.flags, sizeUnmatched: false } })}
            onToggleKind={toggleKind}
          />
        )}
        <div className="field mt-4">
          <label className="t-label text-ink-2" htmlFor={`paste-${local.id}`}>Tabelle als Text einfügen</label>
          <textarea id={`paste-${local.id}`} className="input t-mono text-[12px]" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={'Größe\tBrust\tLänge\nS\t52\t70'} />
          <button type="button" className="btn btn-sm self-start" disabled={!pasteText.trim()} onClick={applyPaste}>Übernehmen</button>
        </div>
      </Accordion>

      <Accordion title="Produkt" hint="Marke, Name, Kategorie, Material" icon={Shirt} open={openSection === 'product'} onToggle={() => toggle('product')}>
        <div className="grid grid-cols-2 gap-3">
          <div className="field"><label className="t-label text-ink-2">Marke</label><input className="input" value={local.brand ?? ''} onChange={(e) => update({ brand: e.target.value })} /></div>
          <div className="field"><label className="t-label text-ink-2">Produktname</label><input className="input" value={local.name ?? ''} onChange={(e) => update({ name: e.target.value })} /></div>
          <div className="field">
            <label className="t-label text-ink-2">Kategorie</label>
            <select className="input" value={local.category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field"><label className="t-label text-ink-2">Material</label><input className="input" value={local.material ?? ''} onChange={(e) => update({ material: e.target.value })} /></div>
        </div>
      </Accordion>

      <Accordion title="Notizen & Links" hint={`${(local.links ?? []).length} Links`} icon={NotebookPen} open={openSection === 'notes'} onToggle={() => toggle('notes')}>
        <textarea className="input" value={local.productNote ?? ''} onChange={(e) => update({ productNote: e.target.value })} placeholder="Notizen zum Produkt" aria-label="Notizen zum Produkt" />
        <ul className="mt-3 flex flex-col gap-1.5">
          {(local.links ?? []).map((link) => (
            <li key={link} className="flex items-center justify-between gap-2 text-[14px]">
              <a href={link} target="_blank" rel="noreferrer noopener" className="truncate text-accent underline-offset-4 hover:underline">{hostOf(link)}</a>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => update({ links: local.links.filter((l) => l !== link) })} aria-label="Link entfernen"><X size={14} strokeWidth={1.5} /></button>
            </li>
          ))}
        </ul>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (/^https?:\/\//i.test(newLink.trim())) { update({ links: [...(local.links ?? []), newLink.trim()] }); setNewLink(''); } }}>
          <input className="input h-9" value={newLink} onChange={(e) => setNewLink(e.target.value)} placeholder="https://" aria-label="Neuer Link" />
          <button type="submit" className="btn btn-icon" aria-label="Link hinzufügen"><Plus size={16} strokeWidth={1.5} /></button>
        </form>
      </Accordion>

      <Accordion title="Bilder" hint={`${images.length} Bilder`} icon={Images} open={openSection === 'images'} onToggle={() => toggle('images')}>
        <div className="grid grid-cols-3 gap-2">
          {images.map((img) => (
            <div key={img.url} className="group relative aspect-square overflow-hidden rounded-lg bg-tile">
              <img src={img.url} alt="" className="h-full w-full object-contain mix-blend-multiply" />
              <div className="absolute inset-x-1 bottom-1 flex justify-between opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                <button type="button" className="btn btn-sm" onClick={() => update({ thumbnail: img.url })}>{local.thumbnail === img.url ? 'Titel' : 'Als Titel'}</button>
                <button type="button" className="btn btn-sm btn-icon" onClick={() => update({ images: images.filter((x) => x.url !== img.url), thumbnail: local.thumbnail === img.url ? null : local.thumbnail })} aria-label="Bild entfernen"><X size={14} strokeWidth={1.5} /></button>
              </div>
            </div>
          ))}
        </div>
        <label className="btn btn-sm mt-3 cursor-pointer">
          Bilder hinzufügen
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { addImages([...e.target.files]); e.target.value = ''; }} />
        </label>
      </Accordion>

      <div className="mt-6 border-t border-line pt-4">
        <button type="button" className="btn btn-ghost btn-sm text-tight" onClick={() => { trashGarment(local); onClose(); }}>
          <Trash2 size={15} strokeWidth={1.5} /> In den Papierkorb
        </button>
      </div>
    </motion.aside>
  );
}
