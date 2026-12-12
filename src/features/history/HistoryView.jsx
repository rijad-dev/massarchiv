// Verlauf: geprüfte Produkte. Das Urteil wird beim Öffnen neu berechnet,
// weil die Garderobe sich seitdem verändert haben kann.

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Trash2 } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { DisplayTitle, BracketLabel } from '../../ui/parts.jsx';
import FilterBar, { useViewFilters } from '../wardrobe/FilterBar.jsx';
import GarmentCard from '../wardrobe/GarmentCard.jsx';
import { ChartTable } from '../wardrobe/FitParts.jsx';
import VerdictCard from '../add/VerdictCard.jsx';
import { coverImage } from '../wardrobe/garment.js';
import { applyFilters, facets, sanitizeFilters } from '../../../shared/filter.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { predictFit } from '../../../shared/fit/predict.js';
import { verdictWord } from '../../../shared/fit/explain.js';
import { compactCheck } from '../../../shared/migrate.js';
import { shortDate, uid, garmentTitle, plural } from '../../lib/format.js';

const DEFAULTS = { category: '', brand: '', size: '', tab: 'alle', query: '', sort: 'neu' };
const TABS = ['alle', 'passt', 'knapp', 'passt-nicht', 'ohne'];
const TAB_LABELS = { alle: 'Alle', passt: 'Passt', knapp: 'Knapp', 'passt-nicht': 'Passt nicht', ohne: 'Ohne Urteil' };
const GROUP = { passt: 'passt', knapp: 'weit', 'passt-nicht': 'eng' };

function tabOf(entry, tab) {
  if (!tab || tab === 'alle') return true;
  const v = entry.check?.hasBasis ? entry.check.verdict : null;
  return tab === 'ohne' ? !v : v === tab;
}

function HistoryPanel({ entry, onClose, onAdded }) {
  const { wardrobe, profile, saveHistory, deleteHistory, saveGarment } = useArchive();
  const toast = useToast();
  // null = noch nichts gewählt: dann gilt die aktuelle Empfehlung.
  const [picked, setSize] = useState(null);
  const live = useMemo(() => predictFit({ wardrobe, product: entry, prefs: { lengthPref: profile?.lengthPref }, profile }), [wardrobe, entry, profile]);
  const changed = entry.check && live.hasBasis && (live.recommended !== entry.check.recommended || live.confidence !== entry.check.confidence);
  const size = picked ?? live.recommended ?? '';
  const img = coverImage(entry);

  const buy = async () => {
    const now = new Date().toISOString();
    const rec = live.sizes?.find((s) => s.size === live.recommended);
    const garment = {
      id: uid(), schemaVersion: 2, brand: entry.brand ?? '', name: entry.name ?? '', category: entry.category, material: entry.material ?? '',
      productNote: entry.productNote ?? '', links: entry.links ?? [], colors: entry.colors ?? [], chart: entry.chart ?? null,
      images: entry.images ?? [], thumbnail: entry.thumbnail ?? null, ownedSize: entry.chart ? size || null : null, sizeText: entry.chart ? '' : size,
      feedback: null, feedbackConfirmed: false, fit: 'Ungetragen / unsicher', fitNote: '', flags: {}, createdAt: now,
      ...(live.hasBasis ? { origin: { historyId: entry.id, predictedSize: live.recommended, verdict: rec?.verdict ?? null, confidence: live.confidence, engineVersion: live.engineVersion, at: now } } : {}),
    };
    try {
      await saveGarment(garment, { quiet: true });
      await deleteHistory(entry.id);
      onClose();
      onAdded(garment.id);
      toast.show(`${garmentTitle(garment)} zur Garderobe hinzugefügt`);
    } catch { /* Toast kommt aus saveGarment */ }
  };

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[55] overflow-y-auto bg-surface p-5 lg:pb-24 lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:rounded-card lg:border lg:border-line"
      data-lenis-prevent
      aria-label="Analyse"
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="t-label text-ink-2">Analyse vom {shortDate(entry.date)}</span>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Schließen"><X size={18} strokeWidth={1.5} /></button>
      </div>
      <div className="mb-4 flex gap-4">
        {img && <div className="h-28 w-24 shrink-0 overflow-hidden rounded-lg bg-tile"><img src={img} alt="" className="h-full w-full object-contain p-2 mix-blend-multiply" /></div>}
        <div className="min-w-0">
          <div className="t-h3">{entry.name || entry.brand || 'Ohne Namen'}</div>
          <div className="t-mono text-[12px] text-ink-2">{entry.brand} · {entry.category}</div>
        </div>
      </div>
      {changed && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent-tint px-3 py-2 text-[14px] text-accent">
          <span>Neu berechnet: vorher {entry.check.recommended}, {entry.check.confidence}.</span>
          <button type="button" className="btn btn-sm" onClick={() => saveHistory({ ...entry, check: compactCheck(live) }, { quiet: true })}>Urteil speichern</button>
        </div>
      )}
      <VerdictCard verdict={live} onPickSize={setSize} pickedSize={size} />
      {entry.chart && <div className="mt-5"><div className="t-label mb-2 text-ink-2">Größentabelle</div><ChartTable chart={entry.chart} /></div>}
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {!entry.chart && <input className="input h-9 w-32" value={size} onChange={(e) => setSize(e.target.value)} placeholder="Größe" aria-label="Gekaufte Größe" />}
        <button type="button" className="btn btn-accent btn-dot" disabled={!size} onClick={buy}>Gekauft in {size || '…'}: in Garderobe</button>
        <button type="button" className="btn btn-ghost btn-sm ml-auto text-tight" onClick={() => { deleteHistory(entry.id); onClose(); }}><Trash2 size={15} strokeWidth={1.5} /> Löschen</button>
      </div>
    </motion.aside>
  );
}

export default function HistoryView({ onAdd, onAdded }) {
  const { history } = useArchive();
  const [filters, setFilters] = useViewFilters('verlauf', DEFAULTS);
  const [selectedId, setSelectedId] = useState(null);
  const fc = useMemo(() => facets(history, filters, { tabOf, tabs: TABS }), [history, filters]);
  useEffect(() => {
    const clean = sanitizeFilters(filters, fc);
    if (clean.category !== filters.category || clean.brand !== filters.brand) setFilters(clean);
  }, [fc, filters, setFilters]);
  const items = useMemo(() => applyFilters(history, filters, { dateKey: 'date', tabOf }), [history, filters]);
  const selected = history.find((h) => h.id === selectedId) ?? null;

  const dropdowns = [
    { key: 'category', label: 'Kategorie', allLabel: 'Alle Kategorien', options: CATEGORIES.filter((c) => fc.categories.get(c)).map((c) => ({ value: c, label: c, count: fc.categories.get(c) })) },
    { key: 'tab', label: 'Urteil', allLabel: 'Jedes Urteil', options: TABS.slice(1).map((t) => ({ value: t, label: TAB_LABELS[t], count: fc.tabs[t] })) },
    { key: 'brand', label: 'Marke', allLabel: 'Alle Marken', options: [...fc.brands.entries()].map(([b, n]) => ({ value: b, label: b, count: n })) },
  ];

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[calc(var(--header-h)+24px)]">
      <section className="mb-8">
        <div className="mb-5 grid grid-cols-2 items-end border-b border-line pb-3">
          <BracketLabel index="B">Verlauf</BracketLabel>
          <div className="t-label text-right text-ink-2">{plural(history.length, 'Analyse', 'Analysen')}</div>
        </div>
        <div className="grid items-end gap-6 lg:grid-cols-[1fr_minmax(0,420px)]">
          <DisplayTitle lines={['Verlauf']} />
          <p className="max-w-[46ch] pb-3 text-[17px] leading-snug text-ink-2">Produkte, die du geprüft hast. Das Urteil rechnet sich mit jeder neuen Rückmeldung neu.</p>
        </div>
      </section>
      {history.length === 0 ? (
        <div className="grid gap-4 border-t border-line pt-8 md:grid-cols-2">
          <p className="t-h2 max-w-[20ch]">Noch nichts geprüft.</p>
          <div><p className="text-ink-2">Zieh Screenshots eines Produkts in „Neues Teil“ und tipp auf „Merken“.</p><button type="button" className="btn btn-accent btn-dot mt-4" onClick={onAdd}>Produkt prüfen</button></div>
        </div>
      ) : (
        <>
          <FilterBar filters={filters} setFilters={setFilters} dropdowns={dropdowns} tabs={TABS.map((t) => ({ value: t, label: TAB_LABELS[t], count: fc.tabs[t] ?? 0 }))} searchPlaceholder="Suchen: Marke, Produkt" />
          <div className={`mt-6 grid gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_440px]' : ''}`}>
            <div className={`grid content-start gap-3 ${selected ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'}`}>
              <AnimatePresence mode="popLayout">
                {items.map((h, i) => {
                  const v = h.check?.hasBasis ? h.check.verdict : null;
                  return (
                    <GarmentCard
                      key={h.id}
                      index={i}
                      garment={h}
                      selected={h.id === selectedId}
                      onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
                      badge={v ? { group: GROUP[v], label: `${h.check.recommended} · ${verdictWord(v)}` } : { group: 'offen', label: 'Ohne Urteil' }}
                      meta={`${shortDate(h.date)}${h.check?.confidence && v ? ` · ${h.check.confidence}` : ''}`}
                    />
                  );
                })}
              </AnimatePresence>
            </div>
            <AnimatePresence mode="wait">
              {selected && <HistoryPanel key={selected.id} entry={selected} onClose={() => setSelectedId(null)} onAdded={onAdded} />}
            </AnimatePresence>
          </div>
        </>
      )}
    </main>
  );
}
