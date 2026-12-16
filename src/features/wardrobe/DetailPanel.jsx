// Detail-Panel rechts (NoviQ): Bild mit Thumbnails, Kennzahlen, Akkordeons.
// Kein Speichern-Knopf: Änderungen speichern sich nach kurzer Pause selbst,
// mit „Rückgängig“ im Toast.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Ruler, Shirt, Table2, NotebookPen, Images, Trash2, Plus, ArrowLeftRight, Star } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useAutosave } from '../../app/useAutosave.js';
import { Accordion, FitChip } from '../../ui/parts.jsx';
import { FitRegions, ChartTable } from './FitParts.jsx';
import { GarmentPlaceholder } from './GarmentCard.jsx';
import CompareCard from '../compare/CompareCard.jsx';
import CutoutButton from './CutoutButton.jsx';
import { mergeServerChanges } from '../../app/merge.js';
import Lightbox from '../../ui/Lightbox.jsx';
import ImageStrip from '../../ui/ImageStrip.jsx';
import ExternalLink from '../../ui/ExternalLink.jsx';
import { fitBadge, leadMeasure, coverImage } from './garment.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { normalizeChart } from '../../../shared/fit/chart.js';
import { fitWindows } from '../../../shared/fit/model.js';
import { regionsFor, deriveOverallFit } from '../../../shared/fit/feedback.js';
import { parseFitNote } from '../../../shared/fit/notes.js';
import { parseTableText } from '../../../shared/tablepaste.js';
import { cm, hostOf } from '../../lib/format.js';
import { prepareImage, uploadImage } from '../../lib/images.js';

// Leitet die Gesamt-Passform aus der Rückmeldung pro Stelle ab.
const withFit = (g) => (g.feedback ? { ...g, fit: deriveOverallFit(g.feedback, g.category) } : g);

function Stat({ label, value, sub }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="t-label text-ink-3">{label}</span>
      <span className="text-[18px] leading-none">{value || '–'}</span>
      {sub && <span className="text-[12px] text-ink-3">{sub}</span>}
    </div>
  );
}

export default function DetailPanel({ garment, onClose }) {
  const { saveGarment, trashGarment, wardrobe } = useArchive();
  const persist = useCallback((next, undoFrom) => saveGarment(next, { undoFrom }), [saveGarment]);
  const { local, update, cancelPending } = useAutosave(garment, persist, { derive: withFit, reconcile: mergeServerChanges });
  const [openSection, setOpenSection] = useState('fit');
  // Das Panel öffnet beim Titelbild, nicht bei Bild 1.
  const [imageIndex, setImageIndex] = useState(() => Math.max(0, (garment.images ?? []).findIndex((i) => i.url === garment.thumbnail)));
  const [viewer, setViewer] = useState(null);
  const mainImg = useRef(null);
  const [pasteText, setPasteText] = useState('');
  const [newLink, setNewLink] = useState('');
  const [compareSize, setCompareSize] = useState(null);

  const images = local.images ?? [];
  const shown = Math.min(imageIndex, Math.max(images.length - 1, 0));
  const cover = images[shown]?.url ?? coverImage(local);
  const lead = leadMeasure(local);
  const badge = fitBadge(local);
  const windows = useMemo(() => fitWindows(wardrobe.filter((g) => g.id !== local.id), local.category), [wardrobe, local.id, local.category]);
  const win = lead ? windows[lead.axis] : null;
  const windowText = win && lead
    ? (lead.value < win.lo ? 'unter deinem Fenster' : lead.value > win.hi ? 'über deinem Fenster' : 'im Fenster')
    : null;

  const toggle = (key) => setOpenSection((s) => (s === key ? null : key));

  // Bild entfernen; liegt es vor dem gezeigten, rückt die Auswahl mit.
  const removeImage = (i) => {
    const img = images[i];
    update({ images: images.filter((x) => x.url !== img.url), thumbnail: local.thumbnail === img.url ? null : local.thumbnail });
    if (i < shown) setImageIndex(shown - 1);
  };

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
      className="scroll-soft fixed inset-0 z-[55] overflow-y-auto overscroll-contain bg-surface p-5 lg:pb-24 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:rounded-card"
      data-lenis-prevent
      aria-label="Details"
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="t-label text-ink-2">Details</span>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Details schließen">
          <X size={18} strokeWidth={1.5} />
        </button>
      </div>

      <div>
        <div className="mb-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[17px]">{local.name || 'Ohne Namen'}</div>
            <div className="t-mono truncate text-[12px] text-ink-2">{local.brand}</div>
          </div>
          <FitChip group={badge.group} label={badge.label} />
        </div>
        <div className={`relative overflow-hidden rounded-[9px] bg-surface ${cover ? 'aspect-[4/3]' : 'h-32'}`}>
          <AnimatePresence mode="popLayout" initial={false}>
            {cover ? (
              <motion.img
                ref={(el) => { if (el) mainImg.current = el; }}
                key={cover}
                src={cover}
                alt=""
                initial={{ opacity: 0, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
                className="absolute inset-0 h-full w-full object-contain p-4"
              />
            ) : (
              <GarmentPlaceholder garment={local} compact />
            )}
          </AnimatePresence>
          {cover && <button type="button" className="absolute inset-0 cursor-zoom-in" aria-label="Bild groß ansehen" onClick={() => setViewer({ el: mainImg.current })} />}
          {cover && (
            <div className="absolute bottom-2 right-2">
              <CutoutButton kind="wardrobe" entity={local} image={images[shown] ?? images.find((i) => i.url === cover) ?? { url: cover }} onDone={() => setImageIndex(0)} />
            </div>
          )}
        </div>
        <ImageStrip images={images} current={shown} onSelect={setImageIndex} />
        {viewer && (
          <Lightbox
            images={images.length ? images.map((i) => ({ src: i.url })) : [{ src: cover }]}
            startIndex={images.length ? Math.max(images.findIndex((i) => i.url === cover), 0) : 0}
            origin={viewer}
            onClose={() => setViewer(null)}
          />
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

      <Accordion title="Vergleichen" hint="Mit einem anderen Teil deiner Garderobe" icon={ArrowLeftRight} open={openSection === 'compare'} onToggle={() => toggle('compare')}>
        <CompareCard product={local} size={compareSize ?? local.ownedSize ?? local.chart?.sizes?.[0] ?? ''} onSize={setCompareSize} wardrobe={wardrobe} subject="dieses Teil" />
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
              <ExternalLink href={link} className="truncate text-accent underline-offset-4 hover:underline">{hostOf(link)}</ExternalLink>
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
        {/* Klick zeigt das Bild oben; Stern macht es zum Titel, die Schere
            stellt es frei (auch Bild 5, 6, …), das Kreuz entfernt es. */}
        <div className="grid grid-cols-3 gap-2">
          {images.map((img, i) => {
            const isTitle = local.thumbnail === img.url;
            return (
              <div key={img.url} className={`group relative aspect-square overflow-hidden rounded-lg border bg-surface ${i === shown ? 'border-ink shadow-[0_0_0_1px_var(--ink)]' : 'border-line'}`}>
                <button type="button" className="h-full w-full" onClick={() => setImageIndex(i)} aria-label={`Bild ${i + 1} oben zeigen`}>
                  <img src={img.url} alt="" loading="lazy" className="h-full w-full object-contain p-1" />
                </button>
                {isTitle && <span className="t-mono pointer-events-none absolute left-1 top-1 rounded-md bg-ink px-1.5 py-0.5 text-[10px] text-white">Titel</span>}
                <div className="absolute bottom-1 right-1 flex gap-1 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0">
                  {!isTitle && (
                    <button type="button" className="btn btn-sm btn-icon" onClick={() => { update({ thumbnail: img.url }); setImageIndex(i); }} aria-label="Als Titel" title="Als Titel">
                      <Star size={14} strokeWidth={1.5} aria-hidden />
                    </button>
                  )}
                  <CutoutButton compact kind="wardrobe" entity={local} image={img} onDone={() => setImageIndex(0)} />
                  <button type="button" className="btn btn-sm btn-icon" onClick={() => removeImage(i)} aria-label="Bild entfernen" title="Bild entfernen"><X size={14} strokeWidth={1.5} /></button>
                </div>
              </div>
            );
          })}
        </div>
        <label className="btn btn-sm mt-3 cursor-pointer">
          Bilder hinzufügen
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { addImages([...e.target.files]); e.target.value = ''; }} />
        </label>
      </Accordion>

      <div className="mt-6 pt-2">
        <button type="button" className="btn btn-ghost btn-sm text-tight" onClick={() => { cancelPending(); trashGarment(local); onClose(); }}>
          <Trash2 size={15} strokeWidth={1.5} /> In den Papierkorb
        </button>
      </div>
    </motion.aside>
  );
}
