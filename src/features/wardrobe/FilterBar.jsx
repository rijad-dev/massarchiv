// Klebende Filterleiste: Suche und Sortierung, darunter die Kategorien als
// Tab-Reihe mit Zählern. Filter bleiben pro Ansicht erhalten.

import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Search, X } from 'lucide-react';
import Dropdown from '../../ui/Dropdown.jsx';

const store = new Map();

// Filterzustand je Ansicht, überlebt Wechsel zwischen den Ansichten.
export function useViewFilters(key, defaults) {
  const [filters, setFilters] = useState(() => ({ ...defaults, ...(store.get(key) ?? {}) }));
  useEffect(() => { store.set(key, filters); }, [key, filters]);
  return [filters, setFilters];
}

const SORTS = [
  { value: 'alt', label: 'Älteste zuerst' },
  { value: 'az', label: 'A bis Z' },
];

// Tabs als Pillen. Die aktive ist tiefschwarz, wie alle aktiven Zustände.
export function TabRow({ tabs, value, onChange, label }) {
  const id = useId();
  return (
    <div role="tablist" aria-label={label} className="scroll-soft -mx-4 flex gap-1 overflow-x-auto px-4 pb-1">
      {tabs.map((t) => {
        const active = value === t.value;
        return (
          <button
            key={t.value || 'alle'}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={`relative h-8 shrink-0 rounded-[7px] px-3 text-[14px] transition-colors duration-200 ${active ? 'text-white' : 'text-ink-2 hover:bg-[rgba(11,11,11,0.05)] hover:text-ink'}`}
          >
            {active && <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-[7px] bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span className="relative">
              {t.label} <span className={`t-mono text-[11px] ${active ? 'text-white/70' : 'text-ink-3'}`}>{t.count}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function FilterBar({ filters, setFilters, tabs, searchPlaceholder }) {
  const input = useRef(null);
  useEffect(() => {
    const onSlash = (e) => {
      if (e.key !== '/' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onSlash);
    return () => document.removeEventListener('keydown', onSlash);
  }, []);

  const set = (key) => (v) => setFilters((f) => ({ ...f, [key]: v }));

  return (
    <div className="sticky top-0 z-30 -mx-4 bg-[rgba(243,243,243,0.92)] px-4 py-3 backdrop-blur-md">
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1 md:max-w-[440px]">
          <span className="sr-only">Suchen</span>
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            ref={input}
            value={filters.query}
            onChange={(e) => set('query')(e.target.value)}
            placeholder={searchPlaceholder}
            className={`input h-9 pl-9 ${filters.query ? 'pr-9' : 'pr-3'}`}
          />
          {filters.query && (
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink" onClick={() => set('query')('')} aria-label="Suche leeren">
              <X size={15} strokeWidth={1.5} />
            </button>
          )}
        </label>
        <Dropdown label="Sortierung" allLabel="Neueste zuerst" value={filters.sort === 'neu' ? '' : filters.sort} options={SORTS} onChange={(v) => set('sort')(v || 'neu')} className="ml-auto w-[9.75rem] shrink-0 sm:w-[11.5rem]" />
      </div>
      {tabs.length > 2 && (
        <div className="mt-3">
          <TabRow tabs={tabs} value={filters.category} onChange={set('category')} label="Kategorie" />
        </div>
      )}
    </div>
  );
}
