// Garderobe: GoldFront-Hero, klebende Filterleiste mit Tabs, Kartenraster und
// Detail-Panel rechts. Filterwechsel animieren das Raster (raus und rein).

import React, { useEffect, useMemo } from 'react';
import { AnimatePresence } from 'motion/react';
import { useArchive } from '../../app/archive.jsx';
import { DisplayTitle, BracketLabel, Reveal } from '../../ui/parts.jsx';
import FilterBar, { useViewFilters } from './FilterBar.jsx';
import GarmentCard from './GarmentCard.jsx';
import DetailPanel from './DetailPanel.jsx';
import { applyFilters, facets, sanitizeFilters, needsReview } from '../../../shared/filter.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { plural } from '../../lib/format.js';

const DEFAULTS = { category: '', brand: '', size: '', tab: 'alle', query: '', sort: 'neu' };
const TAB_LABELS = { alle: 'Alle', passt: 'Passt', eng: 'Eng', weit: 'Weit', offen: 'Offen' };
const FIT_FILTER = [
  { value: 'passt', label: 'Passt' },
  { value: 'eng', label: 'Eng' },
  { value: 'weit', label: 'Weit' },
  { value: 'offen', label: 'Offen' },
];

function EmptyWardrobe({ onAdd }) {
  const steps = [
    ['01', 'Screenshot reinziehen', 'Produktfoto und Größentabelle. Die KI liest beides aus, du prüfst nur.'],
    ['02', 'Sagen, wie es sitzt', 'Pro Stelle: Brust, Länge, Bund. Ein Tipp pro Zeile.'],
    ['03', 'Neue Teile prüfen', 'Maßarchiv rechnet aus deinen Teilen, welche Größe dir passt.'],
  ];
  return (
    <section className="grid gap-10 border-t border-line pt-8 md:grid-cols-[1fr_1.2fr]">
      <p className="t-h2 max-w-[18ch]">Dein Archiv ist noch leer. Fang mit einem Teil an, das dir gut passt.</p>
      <div className="flex flex-col">
        {steps.map(([n, title, text], i) => (
          <Reveal key={n} index={i} className="grid grid-cols-[3rem_1fr] gap-4 border-t border-line py-5">
            <span className="t-label text-ink-3">[{n}]</span>
            <div>
              <div className="t-h3">{title}</div>
              <p className="mt-1 max-w-[52ch] text-ink-2">{text}</p>
            </div>
          </Reveal>
        ))}
        <button type="button" className="btn btn-accent btn-dot mt-6 self-start" onClick={onAdd}>Erstes Teil hinzufügen</button>
      </div>
    </section>
  );
}

export default function WardrobeView({ onAdd }) {
  const { wardrobe, focusId, setFocusId, highlightId } = useArchive();
  const [filters, setFilters] = useViewFilters('garderobe', DEFAULTS);

  const fc = useMemo(() => facets(wardrobe, filters), [wardrobe, filters]);
  useEffect(() => {
    const clean = sanitizeFilters(filters, fc);
    if (clean.category !== filters.category || clean.brand !== filters.brand || clean.size !== filters.size) setFilters(clean);
  }, [fc, filters, setFilters]);

  const items = useMemo(() => applyFilters(wardrobe, filters), [wardrobe, filters]);
  const selected = wardrobe.find((g) => g.id === focusId) ?? null;
  const openCount = useMemo(() => wardrobe.filter((g) => needsReview(g).length > 0).length, [wardrobe]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && selected && !document.querySelector('[role="dialog"]')) setFocusId(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected, setFocusId]);

  const dropdowns = [
    { key: 'category', label: 'Kategorie', allLabel: 'Alle Kategorien', options: CATEGORIES.filter((c) => fc.categories.get(c)).map((c) => ({ value: c, label: c, count: fc.categories.get(c) })) },
    { key: 'tab', label: 'Passform', allLabel: 'Jede Passform', options: FIT_FILTER.map((o) => ({ ...o, count: fc.tabs[o.value] })) },
    { key: 'brand', label: 'Marke', allLabel: 'Alle Marken', options: [...fc.brands.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([b, n]) => ({ value: b, label: b, count: n })) },
    { key: 'size', label: 'Größe', allLabel: 'Alle Größen', options: [...fc.sizes.entries()].map(([s, n]) => ({ value: s, label: s, count: n })) },
  ];
  const tabs = Object.keys(TAB_LABELS).map((t) => ({ value: t, label: TAB_LABELS[t], count: fc.tabs[t] ?? 0 }));

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[calc(var(--header-h)+24px)]">
      <section className="mb-8">
        <div className="mb-5 grid grid-cols-2 items-end border-b border-line pb-3">
          <BracketLabel index="A">Garderobe</BracketLabel>
          <div className="t-label text-right text-ink-2">
            {plural(wardrobe.length, 'Teil', 'Teile')}{openCount ? ` · ${openCount} offen` : ''}
          </div>
        </div>
        <div className="grid items-end gap-6 lg:grid-cols-[1fr_minmax(0,420px)]">
          <DisplayTitle lines={['Garderobe']} />
          <p className="max-w-[46ch] pb-3 text-[17px] leading-snug text-ink-2">
            Jedes Teil mit Tabelle und dem Gefühl, wie es sitzt. Daraus rechnet Maßarchiv dein Komfortfenster und sagt dir bei neuer Kleidung, welche Größe passt.
          </p>
        </div>
      </section>

      {wardrobe.length === 0 ? (
        <EmptyWardrobe onAdd={onAdd} />
      ) : (
        <>
          <FilterBar filters={filters} setFilters={setFilters} dropdowns={dropdowns} tabs={tabs} searchPlaceholder="Suchen: Marke, Modell, Notiz" />
          <div className={`mt-6 grid gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_440px]' : ''}`}>
            <div>
              {items.length === 0 ? (
                <div className="grid place-items-center rounded-card border border-dashed border-line py-20 text-center">
                  <p className="t-h3">Nichts gefunden.</p>
                  <p className="mt-1 text-ink-3">Filter lockern oder Suche leeren.</p>
                  <button type="button" className="btn mt-4" onClick={() => setFilters(DEFAULTS)}>Filter zurücksetzen</button>
                </div>
              ) : (
                <div className={`grid gap-3 ${selected ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'}`}>
                  <AnimatePresence mode="popLayout">
                    {items.map((g, i) => (
                      <GarmentCard
                        key={g.id}
                        index={i}
                        garment={g}
                        selected={g.id === focusId}
                        highlight={g.id === highlightId}
                        onSelect={(id) => setFocusId(id === focusId ? null : id)}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
            <AnimatePresence mode="wait">
              {selected && <DetailPanel key={selected.id} garment={selected} onClose={() => setFocusId(null)} />}
            </AnimatePresence>
          </div>
        </>
      )}
    </main>
  );
}
