// Dropdown-Pill wie im NoviQ-Dashboard: aktiver Filter blau getönt, Liste
// mit Häkchen, Tastatur (Pfeile, Enter, Escape), Klick außerhalb schließt.

import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';

export default function Dropdown({ label, value, options, onChange, allLabel, className = '' }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const ref = useRef(null);
  const id = useId();
  const items = [{ value: '', label: allLabel, count: null }, ...options];
  const current = items.find((o) => o.value === value) ?? items[0];
  const active = Boolean(value) && current.value !== '';

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const choose = (v) => {
    onChange(v);
    setOpen(false);
  };

  const onKey = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setOpen(true);
      setCursor(Math.max(0, items.indexOf(current)));
      return;
    }
    if (!open) return;
    if (e.key === 'Escape') setOpen(false);
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(items.length - 1, c + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); choose(items[cursor].value); }
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKey}
        className={`btn w-full justify-between ${active ? 'border-[var(--accent-tint-2)] bg-accent-tint text-accent' : ''}`}
      >
        <span className="truncate">{active ? current.label : allLabel}</span>
        <ChevronDown size={16} strokeWidth={1.5} className={`shrink-0 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            id={id}
            role="listbox"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            data-lenis-prevent
            className="absolute left-0 top-[calc(100%+6px)] z-40 max-h-80 min-w-full overflow-auto rounded-card border border-line bg-surface p-1.5 shadow-[0_18px_40px_-18px_rgba(11,11,11,0.25)]"
          >
            {items.map((o, i) => (
              <li
                key={o.value || 'alle'}
                role="option"
                aria-selected={o.value === value}
                onMouseEnter={() => setCursor(i)}
                onClick={() => choose(o.value)}
                className={`flex cursor-pointer items-center justify-between gap-6 rounded-lg px-3 py-2 text-[15px] ${i === cursor ? 'bg-canvas' : ''}`}
              >
                <span className="whitespace-nowrap">{o.label}</span>
                <span className="flex items-center gap-2">
                  {o.count !== null && o.count !== undefined && <span className="t-mono text-xs text-ink-3">{o.count}</span>}
                  {o.value === value && <Check size={15} strokeWidth={1.5} className="text-accent" />}
                </span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
