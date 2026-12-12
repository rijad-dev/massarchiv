// Klebende Filterleiste (NoviQ-Aufbau): Dropdown-Pills, Suche, Sortierung,
// darunter Tabs mit Zählern. Filter bleiben pro Ansicht erhalten.

import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Search, X } from 'lucide-react';
import Dropdown from '../../ui/Dropdown.jsx';

const store = new Map();

// Filterzustand je Ansicht, überlebt Wechsel zwischen den Ansichten.
export function useViewFilters(key, defaults) {
  const [filters, setFilters] = useState(() => store.get(key) ?? defaults);
  useEffect(() => { store.set(key, filters); }, [key, filters]);
  return [filters, setFilters];
}

const SORTS = [
  { value: 'alt', label: 'Älteste zuerst' },
  { value: 'az', label: 'A bis Z' },
];

export function TabRow({ tabs, value, onChange }) {
  const id = useId();
  return (
    <div role="tablist" className="flex gap-6 overflow-x-auto border-b border-line">
      {tabs.map((t) => {
        const active = value === t.value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={`relative shrink-0 pb-3 pt-1 text-[15px] transition-colors ${active ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}
          >
            {t.label} <span className="t-mono text-[12px] text-ink-3">({t.count})</span>
            {active && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-0 -bottom-px h-[2px] bg-ink" />}
          </button>
        );
      })}
    </div>
  );
}

export default function FilterBar({ filters, setFilters, dropdowns, tabs, searchPlaceholder }) {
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
    <div className="sticky top-0 z-30 -mx-4 bg-[rgba(243,243,243,0.92)] px-4 pt-3 backdrop-blur-md">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.4fr)_auto]">
        {dropdowns.map((d) => (
          <Dropdown key={d.key} label={d.label} allLabel={d.allLabel} value={filters[d.key]} options={d.options} onChange={set(d.key)} />
        ))}
        <label className="relative col-span-2 md:col-span-1">
          <span className="sr-only">Suchen</span>
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            ref={input}
            value={filters.query}
            onChange={(e) => set('query')(e.target.value)}
            placeholder={searchPlaceholder}
            className="input h-9 pl-9 pr-9"
          />
          {filters.query && (
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink" onClick={() => set('query')('')} aria-label="Suche leeren">
              <X size={15} strokeWidth={1.5} />
            </button>
          )}
        </label>
        <Dropdown label="Sortierung" allLabel="Neueste zuerst" value={filters.sort === 'neu' ? '' : filters.sort} options={SORTS} onChange={(v) => set('sort')(v || 'neu')} className="col-span-2 md:col-span-1" />
      </div>
      <div className="mt-4">
        <TabRow tabs={tabs} value={filters.tab || tabs[0]?.value} onChange={set('tab')} />
      </div>
    </div>
  );
}
