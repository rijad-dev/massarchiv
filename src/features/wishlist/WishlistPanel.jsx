// Panel der Wunschliste: Fotos, Urteil, Größentabelle, Produktdaten, Links.
// Speichert sich selbst (mit Rückgängig). Aktionen: Gekauft (in die
// Garderobe), Will ich nicht (Aussortiert), zurückholen, endgültig löschen.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X, Table2, Shirt, NotebookPen, Trash2, Undo2, Plus, ArrowLeftRight, ShoppingBag, Link2, Share2 } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { useAutosave } from '../../app/useAutosave.js';
import { Accordion } from '../../ui/parts.jsx';
import VerdictCard from '../add/VerdictCard.jsx';
import ChartEditor from '../add/ChartEditor.jsx';
import { GarmentPlaceholder } from '../wardrobe/GarmentCard.jsx';
import DismissMenu from './DismissMenu.jsx';
import CutoutButton from '../wardrobe/CutoutButton.jsx';
import { mergeServerChanges } from '../../app/merge.js';
import Lightbox from '../../ui/Lightbox.jsx';
import ImageStrip from '../../ui/ImageStrip.jsx';
import CompareCard from '../compare/CompareCard.jsx';
import ImportStatus from './ImportStatus.jsx';
import { CATEGORIES } from '../../../shared/categories.js';
import { normalizeChart } from '../../../shared/fit/chart.js';
import { predictFit } from '../../../shared/fit/predict.js';
import { compactCheck } from '../../../shared/migrate.js';
import { wishStatus, isImporting, DISMISS_REASONS } from '../../../shared/wishlist.js';
import { parseYupooUrl } from '../../../shared/yupoo.js';
import { shortDate, uid, garmentTitle, formatCount } from '../../lib/format.js';
import { priceText, linkLabel } from './wish.js';
import { useFxRate } from '../../lib/fx.js';
import { openLabel } from '../../lib/external.js';
import ExternalLink from '../../ui/ExternalLink.jsx';
import { doppelUrl } from '../../../shared/doppel.js';
import { useCopyLink } from '../share/useCopyLink.js';

function Gallery({ entry, renderAction, renderCorner }) {
  const images = entry.images ?? [];
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(null);
  const mainImg = useRef(null);
  const current = Math.min(index, Math.max(images.length - 1, 0));
  const cover = images[current]?.url ?? entry.thumbnail ?? null;
  const all = images.length ? images.map((i) => ({ src: i.url })) : [{ src: cover }];
  return (
    <div>
      <div className={`relative overflow-hidden rounded-[9px] bg-surface ${cover ? 'aspect-[4/3]' : 'h-32'}`}>
        {cover ? (
          <motion.img ref={(el) => { if (el) mainImg.current = el; }} key={cover} src={cover} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="absolute inset-0 h-full w-full object-contain p-3" />
        ) : (
          <GarmentPlaceholder garment={entry} compact />
        )}
        {cover && <button type="button" className="absolute inset-0 cursor-zoom-in" aria-label="Bild groß ansehen" onClick={() => setViewer({ el: mainImg.current })} />}
        {images.length > 1 && <span className="t-mono absolute right-2 top-2 rounded-md bg-surface px-2 py-0.5 text-[12px]">{current + 1}/{images.length}</span>}
        {cover && renderAction && <div className="absolute bottom-2 left-2">{renderAction(current)}</div>}
        {cover && renderCorner && <div className="absolute bottom-2 right-2">{renderCorner(images[current], () => setIndex(0))}</div>}
      </div>
      <ImageStrip images={images} current={current} onSelect={setIndex} label="Foto" />
      {viewer && <Lightbox images={all} startIndex={images.length ? current : 0} origin={viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}

export default function WishlistPanel({ entry, onClose, onAdded, onOpenAlbum, onNavigate, onOpenDoppel, onShare }) {
  const { wardrobe, profile, settings, saveHistory, deleteHistory, saveGarment, dismissWish, restoreWish, retryImport, readChart, toggleHaul } = useArchive();
  const aiReady = Boolean(settings?.llm?.provider);
  const toast = useToast();
  const prefs = useMemo(() => ({ lengthPref: profile?.lengthPref }), [profile?.lengthPref]);
  const persist = useCallback((next, undoFrom) => saveHistory(next, { undoFrom }), [saveHistory]);
  const derive = (n) => ({ ...n, check: compactCheck(predictFit({ wardrobe, product: n, prefs, profile })) });
  const { local, update, cancelPending } = useAutosave(entry, persist, { derive, reconcile: mergeServerChanges });
  const [open, setOpen] = useState(entry.chart ? null : 'chart');
  const [picked, setSize] = useState(null);
  const [dismissing, setDismissing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newLink, setNewLink] = useState('');
  const { rate } = useFxRate();
  const copyLink = useCopyLink(onNavigate);
  const doppelLink = doppelUrl(local.links);
  const hasDoppel = Boolean(doppelLink);
  const openText = openLabel(settings);
  const live = useMemo(() => predictFit({ wardrobe, product: local, prefs, profile }), [wardrobe, local, prefs, profile]);
  const size = picked ?? live.recommended ?? '';
  const status = wishStatus(local);
  // Während des Auslesens schreibt nur der Server.
  const busy = isImporting(local);
  const toggle = (key) => setOpen((o) => (o === key ? null : key));

  const setCategory = (category) => update({ category, chart: local.chart ? normalizeChart(local.chart, { category }) : null });

  const buy = async () => {
    cancelPending();
    const now = new Date().toISOString();
    const rec = live.sizes?.find((s) => s.size === live.recommended);
    const garment = {
      id: uid(), schemaVersion: 2, brand: local.brand ?? '', name: local.name ?? '', category: local.category, material: local.material ?? '',
      productNote: local.productNote ?? '', links: local.links ?? [], colors: local.colors ?? [], chart: local.chart ?? null,
      images: local.images ?? [], thumbnail: local.thumbnail ?? null, ownedSize: local.chart ? size || null : null, sizeText: local.chart ? '' : size,
      feedback: null, feedbackConfirmed: false, fit: 'Ungetragen / unsicher', fitNote: '', flags: {}, createdAt: now,
      ...(Number.isInteger(local.weightG) ? { weightG: local.weightG } : {}),
      ...(live.hasBasis ? { origin: { historyId: local.id, predictedSize: live.recommended, verdict: rec?.verdict ?? null, confidence: live.confidence, engineVersion: live.engineVersion, at: now } } : {}),
    };
    try {
      await saveGarment(garment, { quiet: true });
      await deleteHistory(local.id);
      onClose();
      onAdded(garment.id);
      toast.show(`${garmentTitle(garment)} zur Garderobe hinzugefügt`);
    } catch { /* Toast kommt aus saveGarment */ }
  };

  const dismiss = (reasons, note) => {
    cancelPending();
    onClose();
    dismissWish(local, reasons, note).catch(() => {});
  };
  const restore = () => {
    cancelPending();
    onClose();
    restoreWish(local).catch(() => {});
  };
  const remove = async () => {
    cancelPending();
    onClose();
    await deleteHistory(local.id);
    toast.show('Endgültig gelöscht');
  };

  const addLink = (e) => {
    e.preventDefault();
    const url = newLink.trim();
    if (!/^https?:\/\//i.test(url) || (local.links ?? []).includes(url)) return;
    update({ links: [...(local.links ?? []), url] });
    setNewLink('');
  };

  const reasons = (local.dismissed?.reasons ?? []).map((r) => DISMISS_REASONS[r]).filter(Boolean);

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="scroll-soft fixed inset-0 z-[55] overflow-y-auto overscroll-contain bg-surface p-5 lg:pb-24 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:rounded-card"
      data-lenis-prevent
      aria-label="Wunschliste-Eintrag"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="t-label text-ink-2">{status === 'aussortiert' ? `Aussortiert am ${shortDate(local.dismissed?.at ?? local.date)}` : `Auf der Wunschliste seit ${shortDate(local.date)}`}</span>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Schließen"><X size={18} strokeWidth={1.5} /></button>
      </div>
      {status === 'aussortiert' && (reasons.length > 0 || local.dismissed?.note) && (
        <p className="mb-4 rounded-lg bg-canvas px-3 py-2 text-[14px] text-ink-2">{[reasons.join(', '), local.dismissed?.note].filter(Boolean).join(' · ')}</p>
      )}

      <Gallery
        entry={local}
        renderAction={aiReady && !busy && !local.chart && (local.images ?? []).length ? (i) => <button type="button" className="btn btn-sm" onClick={() => readChart(local, i)}>Das ist die Größentabelle</button> : null}
        renderCorner={busy ? null : (image, reset) => <CutoutButton kind="history" entity={local} image={image} onDone={reset} />}
      />

      <div className="mb-4 mt-4 min-w-0">
        <div className="t-h3 truncate">{local.name || local.brand || 'Ohne Namen'}</div>
        <div className="t-mono truncate text-[12px] text-ink-2">{[local.brand, local.category, priceText(local, rate)].filter(Boolean).join(' · ')}</div>
        {hasDoppel && (
          <div className="mt-2 flex max-w-full items-center gap-3 text-[13px]">
            <ExternalLink href={doppelLink} className="inline-flex min-w-0 items-center gap-2 text-accent underline-offset-4 hover:underline" title={openText}>
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-tint text-[13px] leading-none no-underline" aria-hidden>d</span>
              <span className="truncate">{entry.doppel ? `${formatCount(entry.doppel.count)} QC-Bilder auf doppel.fit · Stand ${shortDate(entry.doppel.at)}` : 'Auf doppel.fit ansehen'}</span>
            </ExternalLink>
            {onOpenDoppel && (
              <button type="button" className="shrink-0 text-ink-2 underline-offset-4 hover:text-ink hover:underline" onClick={(e) => onOpenDoppel(entry, e.currentTarget.getBoundingClientRect())}>
                In der App
              </button>
            )}
          </div>
        )}
      </div>

      <ImportStatus entry={local} onRetry={retryImport} aiReady={aiReady} onSettings={onNavigate ? () => onNavigate('einstellungen') : undefined} />

      <VerdictCard verdict={live} onPickSize={setSize} pickedSize={size} />

      <fieldset disabled={busy} className="mt-5 min-w-0 disabled:opacity-60">
        <Accordion title="Größentabelle" hint={local.chart ? `${local.chart.sizes.length} Größen, korrigierbar` : 'Noch keine Tabelle'} icon={Table2} open={open === 'chart'} onToggle={() => toggle('chart')}>
          <ChartEditor chart={local.chart} category={local.category} onChange={(chart) => update({ chart })} />
        </Accordion>
        <Accordion title="Vergleichen" hint="Mit einem Teil aus deiner Garderobe" icon={ArrowLeftRight} open={open === 'compare'} onToggle={() => toggle('compare')}>
          <CompareCard product={local} size={size} onSize={setSize} wardrobe={wardrobe} />
        </Accordion>
        <Accordion title="Produkt" hint="Marke, Name, Kategorie, Material" icon={Shirt} open={open === 'product'} onToggle={() => toggle('product')}>
          <div className="grid grid-cols-2 gap-3">
            <div className="field"><label className="t-label text-ink-2" htmlFor={`wb-${local.id}`}>Marke</label><input id={`wb-${local.id}`} className="input" value={local.brand ?? ''} onChange={(e) => update({ brand: e.target.value })} /></div>
            <div className="field"><label className="t-label text-ink-2" htmlFor={`wn-${local.id}`}>Produktname</label><input id={`wn-${local.id}`} className="input" value={local.name ?? ''} onChange={(e) => update({ name: e.target.value })} /></div>
            <div className="field">
              <label className="t-label text-ink-2" htmlFor={`wc-${local.id}`}>Kategorie</label>
              <select id={`wc-${local.id}`} className="input" value={local.category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="field"><label className="t-label text-ink-2" htmlFor={`wm-${local.id}`}>Material</label><input id={`wm-${local.id}`} className="input" value={local.material ?? ''} onChange={(e) => update({ material: e.target.value })} /></div>
          </div>
        </Accordion>
        <Accordion title="Notizen & Links" hint={`${(local.links ?? []).length} Links`} icon={NotebookPen} open={open === 'notes'} onToggle={() => toggle('notes')}>
          <textarea className="input" value={local.productNote ?? ''} onChange={(e) => update({ productNote: e.target.value })} placeholder="Notizen zum Produkt" aria-label="Notizen zum Produkt" />
          <ul className="mt-3 flex flex-wrap gap-2">
            {hasDoppel && (
              <li className="flex items-center rounded-pill border border-line bg-surface px-3 py-1 text-[14px]">
                <ExternalLink href={doppelLink} className="text-accent underline-offset-4 hover:underline" title={openText}>doppel.fit</ExternalLink>
              </li>
            )}
            {(local.links ?? []).map((link) => {
              const album = onOpenAlbum && parseYupooUrl(link);
              return (
                <li key={link} className="flex items-center gap-1 rounded-pill border border-line bg-surface py-1 pl-3 pr-1 text-[14px]">
                  {album ? (
                    <button type="button" className="text-accent underline-offset-4 hover:underline" onClick={() => onOpenAlbum(link)}>{linkLabel(link)}</button>
                  ) : (
                    <ExternalLink href={link} className="text-accent underline-offset-4 hover:underline">{linkLabel(link)}</ExternalLink>
                  )}
                  <button type="button" className="rounded-full p-1 text-ink-3 hover:text-tight" onClick={() => update({ links: local.links.filter((l) => l !== link) })} aria-label={`${linkLabel(link)} entfernen`}><X size={13} strokeWidth={1.5} /></button>
                </li>
              );
            })}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={addLink}>
            <input className="input h-9" type="url" value={newLink} onChange={(e) => setNewLink(e.target.value)} placeholder="https://…" aria-label="Neuer Link" spellCheck={false} autoComplete="off" />
            <button type="submit" className="btn btn-icon" aria-label="Link hinzufügen"><Plus size={16} strokeWidth={1.5} /></button>
          </form>
        </Accordion>
      </fieldset>

      <fieldset disabled={busy} className="mt-6 min-w-0 pt-2">
        {status === 'wunsch' ? (
          dismissing ? (
            <DismissMenu onDismiss={dismiss} onCancel={() => setDismissing(false)} />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {!local.chart && <input className="input h-9 w-28" value={size} onChange={(e) => setSize(e.target.value)} placeholder="Größe" aria-label="Gekaufte Größe" />}
              <button type="button" className="btn btn-accent" disabled={!size} onClick={buy}>Gekauft in {size || '…'}: in Garderobe</button>
              <button type="button" className="btn" onClick={() => setDismissing(true)}>Will ich nicht</button>
              <button type="button" className={local.haul ? 'btn btn-dark' : 'btn'} aria-pressed={Boolean(local.haul)} onClick={() => toggleHaul(local, { size }).catch(() => {})}>
                <ShoppingBag size={15} strokeWidth={1.5} aria-hidden /> {local.haul ? 'Im Haul' : 'In den Haul'}
              </button>
              <button type="button" className="btn" onClick={() => copyLink(local)}><Link2 size={15} strokeWidth={1.5} aria-hidden /> Affiliate-Link kopieren</button>
              {onShare && <button type="button" className="btn" onClick={() => onShare(local.id)}><Share2 size={15} strokeWidth={1.5} aria-hidden /> Als HTML teilen</button>}
            </div>
          )
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-dark" onClick={restore}><Undo2 size={15} strokeWidth={1.5} /> Zurück auf die Wunschliste</button>
            {confirmDelete ? (
              <button type="button" className="btn btn-sm ml-auto border-tight text-tight" onClick={remove}>Wirklich endgültig löschen</button>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm ml-auto text-tight" onClick={() => setConfirmDelete(true)}><Trash2 size={15} strokeWidth={1.5} /> Endgültig löschen</button>
            )}
          </div>
        )}
      </fieldset>
    </motion.aside>
  );
}
