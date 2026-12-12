// Leiste der Leinwand: Schließen, Zurück, Vor, Neu laden, wo man gerade ist,
// Suche im Seller, im normalen Browser öffnen und der Stern.

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, ArrowLeft, ArrowRight, RotateCw, ArrowUpRight, Search, Star } from 'lucide-react';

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

export default function BrowserBar({ meta, fallbackName, loading, canBack, canForward, onClose, onBack, onForward, onReload, onSearch, externalUrl, star }) {
  const [query, setQuery] = useState('');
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
      <div className="min-w-0 px-2">
        <div className="truncate text-[15px] leading-tight">{name}</div>
        <div className="t-mono truncate text-[11px] text-ink-2">{place}</div>
      </div>
      <form onSubmit={submit} className="relative hidden md:block" role="search">
        <Search size={15} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="In diesem Seller suchen…" aria-label="In diesem Seller suchen" autoComplete="off" className="input h-9 bg-[rgba(255,255,255,0.75)] pl-9" />
      </form>
      <div className="flex items-center gap-1">
        {externalUrl && (
          <a href={externalUrl} target="_blank" rel="noopener noreferrer" className="grid h-9 w-9 place-items-center rounded-[9px] hover:bg-[rgba(255,255,255,0.7)]" aria-label="Im normalen Browser öffnen" title="Im normalen Browser öffnen">
            <ArrowUpRight size={18} strokeWidth={1.5} />
          </a>
        )}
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
