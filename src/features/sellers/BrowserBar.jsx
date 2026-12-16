// Leiste der Leinwand: Schließen, Zurück, Vor, Neu laden, wo man gerade ist,
// die Tabs Yupoo und doppel.fit, Suche im Seller, im eingestellten Browser
// öffnen, der schwebende Rechner und der Stern.

import React, { useId, useState } from 'react';
import { motion } from 'motion/react';
import { X, ArrowLeft, ArrowRight, RotateCw, ArrowUpRight, Search, Star, Calculator } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { formatCount } from '../../lib/format.js';
import { openLabel } from '../../lib/external.js';
import ExternalLink from '../../ui/ExternalLink.jsx';
import { useFloatingCalc } from '../calc/floating.js';

// „Titel | Album | seller | Supplier Product Catalog“ → „Titel“
export function shortTitle(title) {
  return String(title ?? '').split(' | ')[0].trim();
}

function IconButton({ label, onClick, disabled, children }) {
  return (
    <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] text-ink transition-colors hover:bg-[rgba(255,255,255,0.7)] disabled:text-ink-3 disabled:hover:bg-transparent" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      {children}
    </button>
  );
}

// Yupoo oder dasselbe Produkt auf doppel.fit. Ohne Shop-Link im Album bleibt
// doppel.fit aus (aria-disabled, damit der Hinweis als Tooltip erscheint).
function SourceTabs({ tab, onTab, doppelEnabled, doppelCount }) {
  const id = useId();
  const items = [
    { key: 'yupoo', label: 'Yupoo' },
    { key: 'doppel', label: 'doppel.fit', off: !doppelEnabled, hint: 'Kein Taobao-, Weidian- oder 1688-Link im Album' },
  ];
  return (
    <div role="tablist" aria-label="Quelle" className="flex shrink-0 items-center gap-0.5 rounded-[10px] bg-[rgba(255,255,255,0.75)] p-0.5 shadow-[0_0_0_1px_rgba(11,11,11,0.06)]">
      {items.map((it) => {
        const active = tab === it.key;
        return (
          <button
            key={it.key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-disabled={it.off || undefined}
            title={it.off ? it.hint : undefined}
            onClick={() => { if (!it.off) onTab(it.key); }}
            className={`relative h-8 rounded-[8px] px-3 text-[14px] transition-colors ${active ? 'text-white' : it.off ? 'cursor-not-allowed text-ink-3' : 'text-ink hover:bg-[rgba(11,11,11,0.05)]'}`}
          >
            {active && <motion.span layoutId={`source-tab-${id}`} className="absolute inset-0 rounded-[8px] bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span className="relative">
              {it.label}
              {it.key === 'doppel' && Number.isInteger(doppelCount) && <sup className="t-mono ml-0.5 text-[10px] opacity-70">{formatCount(doppelCount)}</sup>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Öffnet oder schließt den schwebenden Rechner über der Leinwand.
function CalcToggle() {
  const { open, toggle } = useFloatingCalc();
  const label = open ? 'Rechner schließen' : 'Rechner öffnen';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={open}
      aria-label={label}
      title={label}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-[9px] transition-colors ${open ? 'bg-ink text-white' : 'text-ink hover:bg-[rgba(255,255,255,0.7)]'}`}
    >
      <Calculator size={17} strokeWidth={1.5} />
    </button>
  );
}

export default function BrowserBar({ meta, fallbackName, loading, canBack, canForward, onClose, onBack, onForward, onReload, onSearch, externalUrl, star, tab = 'yupoo', onTab = null, doppelEnabled = false, doppelCount = null }) {
  const [query, setQuery] = useState('');
  const { settings } = useArchive();
  const openText = openLabel(settings);
  const name = meta?.sellerName || meta?.seller || fallbackName;
  const place = meta?.kind === 'album' ? `Album · ${shortTitle(meta.title)}` : meta?.kind === 'fehler' ? 'Nicht geladen' : shortTitle(meta?.title) || 'Lädt…';

  const submit = (e) => {
    e.preventDefault();
    if (query.trim()) onSearch(query.trim());
  };

  return (
    <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 pb-2 pt-1 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,320px)_auto]">
      <div className="flex items-center gap-0.5">
        <IconButton label="Schließen" onClick={onClose}><X size={18} strokeWidth={1.5} /></IconButton>
        <span className="mx-1 h-5 w-px bg-[rgba(11,11,11,0.12)]" aria-hidden />
        <IconButton label="Zurück" onClick={onBack} disabled={!canBack}><ArrowLeft size={17} strokeWidth={1.5} /></IconButton>
        <IconButton label="Vor" onClick={onForward} disabled={!canForward}><ArrowRight size={17} strokeWidth={1.5} /></IconButton>
        <IconButton label="Neu laden" onClick={onReload}><RotateCw size={16} strokeWidth={1.5} /></IconButton>
      </div>
      <div className="flex min-w-0 items-center gap-3 px-2">
        <div className="min-w-0">
          <div className="truncate text-[15px] leading-tight">{name}</div>
          <div className="t-mono truncate text-[11px] text-ink-2">{place}</div>
        </div>
        {onTab && <SourceTabs tab={tab} onTab={onTab} doppelEnabled={doppelEnabled} doppelCount={doppelCount} />}
      </div>
      <form onSubmit={submit} className={`relative hidden ${tab === 'doppel' ? 'md:invisible md:block' : 'md:block'}`} role="search" aria-hidden={tab === 'doppel' || undefined}>
        <Search size={15} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="In diesem Seller suchen…" aria-label="In diesem Seller suchen" autoComplete="off" className="input h-9 bg-[rgba(255,255,255,0.75)] pl-9" />
      </form>
      <div className="flex items-center gap-1">
        {externalUrl && tab === 'doppel' && (
          <ExternalLink href={externalUrl} className="btn btn-sm bg-[rgba(255,255,255,0.75)]" title="Mit deiner Anmeldung bei doppel.fit">
            {openText} <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden />
          </ExternalLink>
        )}
        {externalUrl && tab !== 'doppel' && (
          <ExternalLink href={externalUrl} className="grid h-9 w-9 place-items-center rounded-[9px] hover:bg-[rgba(255,255,255,0.7)]" aria-label={openText} title={openText}>
            <ArrowUpRight size={18} strokeWidth={1.5} />
          </ExternalLink>
        )}
        <CalcToggle />
        {star}
      </div>
      {loading && (
        <motion.span
          aria-hidden
          className="absolute inset-x-3 bottom-0 h-[2px] origin-left rounded-full bg-accent"
          initial={{ scaleX: 0.05, opacity: 1 }}
          animate={{ scaleX: 0.85 }}
          transition={{ duration: 2.4, ease: [0.16, 1, 0.3, 1] }}
        />
      )}
    </div>
  );
}

export function CanvasStar({ enabled, on, busy, onToggle }) {
  const label = !enabled ? 'Öffne ein Album, um es zu merken' : on ? 'Von der Wunschliste nehmen' : 'Auf die Wunschliste';
  return (
    <motion.button
      type="button"
      whileTap={enabled ? { scale: 0.85 } : undefined}
      onClick={onToggle}
      disabled={!enabled || busy}
      aria-pressed={on}
      aria-label={label}
      title={label}
      className={`flex h-9 items-center gap-2 rounded-[10px] px-3 text-[14px] transition-colors ${on ? 'bg-accent text-white' : enabled ? 'bg-ink text-white hover:bg-[#222]' : 'bg-[rgba(11,11,11,0.06)] text-ink-3'}`}
    >
      <motion.span key={String(on)} initial={on ? { scale: 0.4, rotate: -40 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 520, damping: 16 }}>
        <Star size={16} strokeWidth={1.5} fill={on ? 'currentColor' : 'none'} />
      </motion.span>
      <span className="hidden sm:inline">{on ? 'Gemerkt' : 'Merken'}</span>
    </motion.button>
  );
}
