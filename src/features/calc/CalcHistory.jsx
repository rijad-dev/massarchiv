// Verlauf neben dem Rechner: läuft beim Scrollen mit und klappt sich zu einer
// schmalen Leiste ein, die sichtbar bleibt (mobil: nur die Kopfzeile).
// Reiter „Alle“ und „Favoriten“, Stern pro Eintrag, ein Klick übernimmt das
// Ergebnis in den Rechner. „Verlauf leeren“ behält die Favoriten.

import React, { useId } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { PanelRightClose, PanelRightOpen, Star, X } from 'lucide-react';
import { clockTime, shortDate } from '../../lib/format.js';

const KIND = { 'cny-eur': '¥ → €', 'eur-cny': '€ → ¥' };

function when(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const today = new Date().toDateString() === new Date(t).toDateString();
  return today ? clockTime(t) : `${shortDate(iso)} ${clockTime(t)}`;
}

function Tabs({ value, onChange, counts }) {
  const id = useId();
  const items = [['alle', 'Alle'], ['favoriten', 'Favoriten']];
  return (
    <div role="tablist" aria-label="Verlauf filtern" className="inline-flex items-center gap-1 rounded-[10px] border border-line bg-surface p-1">
      {items.map(([key, label]) => {
        const active = value === key;
        return (
          <button key={key} type="button" role="tab" aria-selected={active} onClick={() => onChange(key)} className={`relative h-8 rounded-[7px] px-3 text-[14px] ${active ? 'text-white' : 'text-ink'}`}>
            {active && <motion.span layoutId={`calc-tab-${id}`} className="absolute inset-0 rounded-[7px] bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span className="relative">{label}<sup className="t-mono ml-0.5 text-[10px] opacity-70">{counts[key]}</sup></span>
          </button>
        );
      })}
    </div>
  );
}

function Entry({ entry, onUse, onToggleFavorite, onDelete }) {
  const fav = Boolean(entry.favorite);
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="group/entry relative rounded-[10px] hover:bg-canvas focus-within:bg-canvas"
    >
      <button type="button" className="block w-full rounded-[10px] py-2.5 pl-3 pr-20 text-left" onClick={() => onUse(entry)} title="Ergebnis in den Rechner übernehmen">
        <span className="t-mono block truncate text-[12px] text-ink-3">
          {KIND[entry.kind] && <span className="mr-1.5 text-ink-2">{KIND[entry.kind]}</span>}
          {entry.expr}{entry.kind === 'rechnung' ? ' =' : ''}
        </span>
        <span className="t-mono block truncate text-[19px] leading-tight tracking-[-0.02em]">{entry.result}</span>
        <span className="t-mono mt-0.5 block text-[11px] text-ink-3">
          {when(entry.at)}{entry.rate ? ` · Kurs ${String(entry.rate).replace('.', ',')}` : ''}
        </span>
      </button>
      <div className="absolute right-2 top-2 flex gap-0.5">
        <button
          type="button"
          aria-pressed={fav}
          aria-label={fav ? 'Aus den Favoriten nehmen' : 'Als Favorit merken'}
          title={fav ? 'Aus den Favoriten nehmen' : 'Als Favorit merken'}
          onClick={() => onToggleFavorite(entry)}
          className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${fav ? 'text-accent' : 'text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/entry:opacity-100 group-focus-within/entry:opacity-100'}`}
        >
          <motion.span key={String(fav)} initial={fav ? { scale: 0.4, rotate: -40 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 520, damping: 16 }}>
            <Star size={16} strokeWidth={1.5} fill={fav ? 'currentColor' : 'none'} />
          </motion.span>
        </button>
        <button
          type="button"
          aria-label="Aus dem Verlauf löschen"
          title="Aus dem Verlauf löschen"
          onClick={() => onDelete(entry)}
          className="grid h-8 w-8 place-items-center rounded-full text-ink-3 opacity-0 transition-colors hover:text-tight focus-visible:opacity-100 group-hover/entry:opacity-100 group-focus-within/entry:opacity-100"
        >
          <X size={15} strokeWidth={1.5} />
        </button>
      </div>
    </motion.li>
  );
}

export default function CalcHistory({ entries, status, open, onToggleOpen, tab, onTab, onUse, onToggleFavorite, onDelete, onClear }) {
  const favorites = entries.filter((e) => e.favorite);
  const list = tab === 'favoriten' ? favorites : entries;
  const clearable = entries.length - favorites.length;

  if (!open) {
    return (
      <aside aria-label="Verlauf (eingeklappt)" className="rounded-card bg-surface lg:sticky lg:top-4">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={false}
          className="flex w-full items-center justify-between gap-3 rounded-card px-4 py-3 text-left hover:bg-canvas lg:h-[min(420px,calc(100dvh-32px))] lg:flex-col lg:justify-start lg:gap-4 lg:px-0 lg:py-4"
        >
          <PanelRightOpen size={18} strokeWidth={1.5} className="order-last lg:order-first" aria-hidden />
          <span className="text-[15px] lg:[writing-mode:vertical-rl] lg:rotate-180">
            Verlauf <span className="t-mono text-[12px] text-ink-3">{entries.length}</span>
          </span>
          <span className="sr-only">ausklappen</span>
        </button>
      </aside>
    );
  }

  return (
    <aside aria-label="Verlauf" className="flex flex-col rounded-card bg-surface p-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-32px)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="t-h3">Verlauf</h2>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onToggleOpen} aria-expanded aria-label="Verlauf einklappen" title="Einklappen">
          <PanelRightClose size={18} strokeWidth={1.5} />
        </button>
      </div>
      <div className="mt-3">
        <Tabs value={tab} onChange={onTab} counts={{ alle: entries.length, favoriten: favorites.length }} />
      </div>
      <div className="-mx-1 mt-3 min-h-[120px] flex-1 overflow-y-auto overscroll-contain px-1">
        {status === 'loading' && <div className="skeleton h-16 w-full" aria-busy="true" />}
        {status === 'error' && <p className="py-4 text-[14px] text-tight">Verlauf nicht geladen. Läuft Maßarchiv vollständig?</p>}
        {status === 'ready' && list.length === 0 && (
          <p className="py-4 text-[14px] text-ink-2">
            {tab === 'favoriten' ? 'Noch keine Favoriten. Mit dem Stern merkst du dir eine Rechnung.' : 'Noch nichts gerechnet. Ergebnisse mit = und Umrechnungen landen hier.'}
          </p>
        )}
        <ul className="flex flex-col gap-0.5">
          <AnimatePresence initial={false}>
            {list.map((e) => <Entry key={e.id} entry={e} onUse={onUse} onToggleFavorite={onToggleFavorite} onDelete={onDelete} />)}
          </AnimatePresence>
        </ul>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#efefef] pt-3">
        <span className="text-[12px] text-ink-3">Favoriten bleiben beim Leeren.</span>
        <button type="button" className="btn btn-ghost btn-sm text-tight" disabled={!clearable} onClick={onClear}>Verlauf leeren</button>
      </div>
    </aside>
  );
}
