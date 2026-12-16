// Garderobe: kompakter Kopf, klebende Filterleiste (Suche, Sortierung,
// Kategorien), Kartenraster und Detail-Panel rechts. Filterwechsel animieren
// das Raster (raus und rein).

import React, { useEffect, useMemo } from 'react';
import { AnimatePresence } from 'motion/react';
import { useArchive } from '../../app/archive.jsx';
import { PageHead, Reveal } from '../../ui/parts.jsx';
import FilterBar, { useViewFilters } from './FilterBar.jsx';
import GarmentCard from './GarmentCard.jsx';
import DetailPanel from './DetailPanel.jsx';
import { applyFilters, facets, sanitizeFilters, basicFilters, categoryTabs } from '../../../shared/filter.js';
import { CATEGORIES } from '../../../shared/categories.js';

const DEFAULTS = { category: '', query: '', sort: 'neu' };

function EmptyWardrobe({ onAdd }) {
  const steps = [
    ['Screenshot reinziehen', 'Produktfoto und Größentabelle. Die KI liest beides aus, du prüfst nur.'],
    ['Sagen, wie es sitzt', 'Pro Stelle: Brust, Länge, Bund. Ein Tipp pro Zeile.'],
    ['Neue Teile prüfen', 'Maßarchiv rechnet aus deinen Teilen, welche Größe dir passt.'],
  ];
  return (
    <section className="grid gap-10 pt-4 md:grid-cols-[1fr_1.2fr]">
      <p className="t-h2 max-w-[18ch]">Dein Archiv ist noch leer. Fang mit einem Teil an, das dir gut passt.</p>
      <div className="flex flex-col gap-6">
        {steps.map(([title, text], i) => (
          <Reveal key={title} index={i}>
            <div className="t-h3">{title}</div>
            <p className="mt-1 max-w-[52ch] text-ink-2">{text}</p>
          </Reveal>
        ))}
        <button type="button" className="btn btn-accent self-start" onClick={onAdd}>Erstes Teil hinzufügen</button>
      </div>
    </section>
  );
}

export default function WardrobeView({ onAdd }) {
  const { wardrobe, focusId, setFocusId, highlightId } = useArchive();
  const [filters, setFilters] = useViewFilters('garderobe', DEFAULTS);

  const active = useMemo(() => basicFilters(filters), [filters]);
  const fc = useMemo(() => facets(wardrobe, active), [wardrobe, active]);
  useEffect(() => {
    const clean = sanitizeFilters(active, fc);
    if (clean.category !== active.category) setFilters((f) => ({ ...f, category: clean.category }));
  }, [fc, active, setFilters]);

  const items = useMemo(() => applyFilters(wardrobe, active), [wardrobe, active]);
  const selected = wardrobe.find((g) => g.id === focusId) ?? null;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && selected && !document.querySelector('[role="dialog"]:not([data-floating])')) setFocusId(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected, setFocusId]);

  const tabs = categoryTabs(CATEGORIES, fc.categories);

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead title="Garderobe" text="Jedes Teil mit Tabelle und dem Gefühl, wie es sitzt. Daraus rechnet Maßarchiv, welche Größe dir bei neuer Kleidung passt." />

      {wardrobe.length === 0 ? (
        <EmptyWardrobe onAdd={onAdd} />
      ) : (
        <>
          <FilterBar filters={filters} setFilters={setFilters} tabs={tabs} searchPlaceholder="Marke, Modell, Notiz …" />
          <div className={`mt-6 grid gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_440px]' : ''}`}>
            <div>
              {items.length === 0 ? (
                <div className="grid place-items-center rounded-card bg-surface py-20 text-center">
                  <p className="t-h3">Nichts gefunden.</p>
                  <p className="mt-1 text-ink-3">Kategorie wechseln oder Suche leeren.</p>
                  <button type="button" className="btn mt-4" onClick={() => setFilters(DEFAULTS)}>Zurücksetzen</button>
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
