// Wunschliste: Teile, die du dir merkst, mit Urteil aus deiner Garderobe.
// Daneben die Liste „Aussortiert“: bleibt für immer, bis du selbst löschst.
// Das Urteil auf den Karten wird live berechnet und veraltet deshalb nie.

import React, { useEffect, useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useArchive } from '../../app/archive.jsx';
import { DisplayTitle, BracketLabel } from '../../ui/parts.jsx';
import FilterBar, { useViewFilters } from '../wardrobe/FilterBar.jsx';
import GarmentCard from '../wardrobe/GarmentCard.jsx';
import WishlistPanel from './WishlistPanel.jsx';
import { applyFilters, facets, sanitizeFilters } from '../../../shared/filter.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { predictFit } from '../../../shared/fit/predict.js';
import { verdictWord } from '../../../shared/fit/explain.js';
import { compactCheck } from '../../../shared/migrate.js';
import { wishStatus, isImporting, dismissLabel, DISMISS_REASONS } from '../../../shared/wishlist.js';
import { shortDate, plural } from '../../lib/format.js';
import { priceText } from './wish.js';

const DEFAULTS = { list: 'wunsch', category: '', brand: '', size: '', tab: 'alle', query: '', sort: 'neu' };
const VERDICT_TABS = ['alle', 'passt', 'knapp', 'passt-nicht', 'ohne'];
const VERDICT_LABELS = { alle: 'Alle', passt: 'Passt', knapp: 'Knapp', 'passt-nicht': 'Passt nicht', ohne: 'Ohne Urteil' };
const REASON_TABS = ['alle', ...Object.keys(DISMISS_REASONS)];
const REASON_LABELS = { alle: 'Alle', ...DISMISS_REASONS };
const GROUP = { passt: 'passt', knapp: 'weit', 'passt-nicht': 'eng' };

function verdictTab(entry, tab) {
  if (!tab || tab === 'alle') return true;
  const v = entry.check?.hasBasis ? entry.check.verdict : null;
  return tab === 'ohne' ? !v : v === tab;
}

function reasonTab(entry, tab) {
  return !tab || tab === 'alle' || (entry.dismissed?.reasons ?? []).includes(tab);
}

function badgeOf(entry) {
  const state = entry.import?.state;
  if (isImporting(entry)) return { group: 'offen', label: 'Liest aus…' };
  if (state === 'fehler') return { group: 'eng', label: 'Fehler beim Auslesen' };
  if (wishStatus(entry) === 'aussortiert') return { group: 'offen', label: dismissLabel(entry) };
  const v = entry.check?.hasBasis ? entry.check.verdict : null;
  return v ? { group: GROUP[v], label: `${entry.check.recommended} · ${verdictWord(v)}` } : { group: 'offen', label: 'Ohne Urteil' };
}

function ListSwitch({ value, counts, onChange }) {
  const id = useId();
  const items = [['wunsch', 'Wunschliste'], ['aussortiert', 'Aussortiert']];
  return (
    <div role="tablist" aria-label="Liste" className="inline-flex items-center gap-1 rounded-[10px] border border-line bg-surface p-1">
      {items.map(([key, label]) => {
        const active = value === key;
        return (
          <button key={key} type="button" role="tab" aria-selected={active} onClick={() => onChange(key)} className={`relative h-9 rounded-[7px] px-4 text-[15px] ${active ? 'text-white' : 'text-ink'}`}>
            {active && <motion.span layoutId={`list-${id}`} className="absolute inset-0 rounded-[7px] bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span className="relative">{label}<sup className="t-mono ml-0.5 text-[10px] opacity-70">{counts[key]}</sup></span>
          </button>
        );
      })}
    </div>
  );
}

export default function WishlistView({ onAdd, onAdded, onNavigate, onOpenAlbum }) {
  const { history, wardrobe, profile } = useArchive();
  const [filters, setFilters] = useViewFilters('wunschliste', DEFAULTS);
  const [selectedId, setSelectedId] = useState(null);

  // Live-Urteil für jede Karte (rechnet nur neu, wenn sich Daten ändern).
  const entries = useMemo(() => history.map((h) => {
    if (!h.chart && !h.check) return h;
    return { ...h, check: compactCheck(predictFit({ wardrobe, product: h, prefs: { lengthPref: profile?.lengthPref }, profile }), h.check?.at) };
  }), [history, wardrobe, profile]);

  const counts = useMemo(() => ({
    wunsch: entries.filter((h) => wishStatus(h) === 'wunsch').length,
    aussortiert: entries.filter((h) => wishStatus(h) === 'aussortiert').length,
  }), [entries]);
  const dismissedView = filters.list === 'aussortiert';
  const tabOf = dismissedView ? reasonTab : verdictTab;
  const tabs = dismissedView ? REASON_TABS : VERDICT_TABS;
  const labels = dismissedView ? REASON_LABELS : VERDICT_LABELS;
  const list = useMemo(() => entries.filter((h) => wishStatus(h) === filters.list), [entries, filters.list]);

  const fc = useMemo(() => facets(list, filters, { tabOf, tabs }), [list, filters, tabOf, tabs]);
  useEffect(() => {
    const clean = sanitizeFilters(filters, fc);
    if (clean.category !== filters.category || clean.brand !== filters.brand) setFilters(clean);
  }, [fc, filters, setFilters]);
  const items = useMemo(() => applyFilters(list, filters, { dateKey: 'date', tabOf }), [list, filters, tabOf]);
  const selected = entries.find((h) => h.id === selectedId) ?? null;

  const switchList = (next) => {
    setFilters((f) => ({ ...f, list: next, tab: 'alle' }));
    setSelectedId(null);
  };

  const dropdowns = [
    { key: 'category', label: 'Kategorie', allLabel: 'Alle Kategorien', options: CATEGORIES.filter((c) => fc.categories.get(c)).map((c) => ({ value: c, label: c, count: fc.categories.get(c) })) },
    { key: 'tab', label: dismissedView ? 'Grund' : 'Urteil', allLabel: dismissedView ? 'Jeder Grund' : 'Jedes Urteil', options: tabs.slice(1).map((t) => ({ value: t, label: labels[t], count: fc.tabs[t] })) },
    { key: 'brand', label: 'Marke', allLabel: 'Alle Marken', options: [...fc.brands.entries()].map(([b, n]) => ({ value: b, label: b, count: n })) },
  ];

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[calc(var(--header-h)+24px)]">
      <section className="mb-8">
        <div className="mb-5 grid grid-cols-2 items-end border-b border-line pb-3">
          <BracketLabel index="B">Wunschliste</BracketLabel>
          <div className="t-label text-right text-ink-2">{plural(counts.wunsch, 'Teil', 'Teile')} · {counts.aussortiert} aussortiert</div>
        </div>
        <div className="min-w-0">
          {/* Lange Wörter: kleinere Mindestgröße, damit sie mobil nicht abgeschnitten werden. */}
          <DisplayTitle key={filters.list} className="text-[clamp(40px,12.6vw,232px)]" lines={[dismissedView ? 'Aussortiert' : 'Wunschliste']} />
        </div>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-[52ch] text-[17px] leading-snug text-ink-2">
            {dismissedView
              ? 'Was nicht passt oder nicht gefällt. Bleibt hier, bis du es selbst löschst.'
              : 'Was du dir merkst. Das Urteil rechnet sich mit jeder neuen Rückmeldung neu.'}
          </p>
          <ListSwitch value={filters.list} counts={counts} onChange={switchList} />
        </div>
      </section>
      {list.length === 0 ? (
        <div className="grid gap-4 border-t border-line pt-8 md:grid-cols-2">
          <p className="t-h2 max-w-[20ch]">{dismissedView ? 'Noch nichts aussortiert.' : 'Noch nichts auf der Wunschliste.'}</p>
          {dismissedView ? (
            <p className="text-ink-2">Was dir nicht passt oder nicht gefällt, schiebst du im Panel mit „Will ich nicht“ hierher. Alle Infos bleiben erhalten.</p>
          ) : (
            <div>
              <p className="text-ink-2">Öffne einen Seller und tipp im Album auf den Stern. Oder zieh Screenshots eines Produkts in „Neues Teil“.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-accent btn-dot" onClick={() => onNavigate('seller')}>Zu den Sellern</button>
                <button type="button" className="btn" onClick={onAdd}>Produkt prüfen</button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <FilterBar filters={filters} setFilters={setFilters} dropdowns={dropdowns} tabs={tabs.map((t) => ({ value: t, label: labels[t], count: fc.tabs[t] ?? 0 }))} searchPlaceholder="Suchen: Marke, Produkt, Seller" />
          <div className={`mt-6 grid gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
            <div className={`grid content-start gap-3 ${selected ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'}`}>
              <AnimatePresence mode="popLayout">
                {items.map((h, i) => (
                  <GarmentCard
                    key={h.id}
                    index={i}
                    garment={h}
                    selected={h.id === selectedId}
                    busy={isImporting(h)}
                    onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
                    badge={badgeOf(h)}
                    meta={[priceText(h), shortDate(dismissedView ? h.dismissed?.at ?? h.date : h.date)].filter(Boolean).join(' · ')}
                  />
                ))}
              </AnimatePresence>
              {items.length === 0 && <p className="col-span-full py-10 text-ink-2">Nichts gefunden. Filter oder Suche lockern.</p>}
            </div>
            <AnimatePresence mode="wait">
              {selected && (
                <WishlistPanel
                  key={selected.id}
                  entry={selected}
                  onClose={() => setSelectedId(null)}
                  onAdded={onAdded}
                  onOpenAlbum={onOpenAlbum}
                  onNavigate={onNavigate}
                />
              )}
            </AnimatePresence>
          </div>
        </>
      )}
    </main>
  );
}
