// Kleines Menü für die Nebenseiten (Rechner, Steckbrief, Papierkorb, Einstellungen).
// Ein Eintrag kann rechts eine eigene Aktion tragen (Rechner als Fenster).
// Die Hauptbereiche stehen in der Leiste und hier nicht noch einmal. Ist eine
// Nebenseite offen, zeigt der Knopf ihren Namen in Schwarz.
// Tastatur: Pfeile, Pos1/Ende, Enter, Escape; Klick daneben schließt.

import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Check, PictureInPicture2 } from 'lucide-react';

export default function PageMenu({ items, route, onNavigate, up = false, className = '' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const id = useId();
  const current = items.find((i) => i.route === route) ?? null;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    const first = listRef.current?.querySelector('[aria-current="page"]') ?? listRef.current?.querySelector('button');
    first?.focus();
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const onKey = (e) => {
    if (!open) return;
    const buttons = [...(listRef.current?.querySelectorAll('button') ?? [])];
    const at = buttons.indexOf(document.activeElement);
    const go = (i) => { e.preventDefault(); buttons[(i + buttons.length) % buttons.length]?.focus(); };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); rootRef.current?.querySelector('button')?.focus(); }
    else if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(buttons.length - 1);
    else if (e.key === 'Tab') setOpen(false);
  };

  const choose = (r) => {
    setOpen(false);
    onNavigate(r);
  };

  return (
    <div ref={rootRef} className={`relative ${className}`} onKeyDown={onKey}>
      <button
        type="button"
        className={`btn ${current ? 'btn-dark' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {current ? current.label : 'Menü'}
        <ChevronDown size={15} strokeWidth={1.5} className={`transition-transform duration-300 ${(up ? !open : open) ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.nav
            id={id}
            ref={listRef}
            aria-label="Weitere Seiten"
            initial={{ opacity: 0, y: up ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: up ? 4 : -4, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={`absolute right-0 z-[70] w-60 rounded-card border border-line bg-surface p-1.5 shadow-[0_18px_40px_-18px_rgba(11,11,11,0.3)] ${up ? 'bottom-[calc(100%+8px)] origin-bottom-right' : 'top-[calc(100%+8px)] origin-top-right'}`}
          >
            <ul className="flex flex-col gap-0.5">
              {items.map((item) => {
                const active = item.route === route;
                return (
                  <li key={item.route} className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => choose(item.route)}
                      className={`flex h-10 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-3 text-left text-[15px] outline-offset-0 transition-colors ${active ? 'bg-ink text-white' : 'hover:bg-canvas focus-visible:bg-canvas'}`}
                    >
                      <span>{item.label}</span>
                      <span className="flex items-center gap-2">
                        {item.count !== undefined && <span className={`t-mono text-[12px] ${active ? 'text-white/70' : 'text-ink-3'}`}>{item.count}</span>}
                        {active && <Check size={15} strokeWidth={1.75} />}
                      </span>
                    </button>
                    {item.action && (
                      <button
                        type="button"
                        aria-label={item.action.label}
                        title={item.action.label}
                        aria-pressed={item.action.pressed}
                        onClick={() => { setOpen(false); item.action.onClick(); }}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg outline-offset-0 transition-colors ${item.action.pressed ? 'bg-accent-tint text-accent' : 'text-ink-2 hover:bg-canvas hover:text-ink focus-visible:bg-canvas'}`}
                      >
                        <PictureInPicture2 size={17} strokeWidth={1.5} aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </div>
  );
}
