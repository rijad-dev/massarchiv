// Kopfzeile, Bottom-Bar und Fortschrittslinie. Wie bei GoldFront verschwindet
// der Header beim Runterscrollen, dann übernimmt eine kompakte Leiste unten.

import React, { useId } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { useScrollState, scrollToTop } from '../../app/scroll.js';
import PageMenu from './PageMenu.jsx';

const NAV = [
  { route: 'garderobe', label: 'Garderobe', countKey: 'wardrobe' },
  { route: 'wunschliste', label: 'Wunschliste', countKey: 'wishlist' },
  { route: 'seller', label: 'Seller', countKey: 'sellers', dotKey: 'newDrops' },
  { route: 'haul', label: 'Haul', countKey: 'haul' },
];

function Wordmark({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="group flex items-baseline gap-2 text-left" aria-label="Zur Garderobe">
      <span className="text-[24px] leading-none tracking-[-0.03em]">Maßarchiv</span>
      <span className="t-label text-ink-3 transition-colors group-hover:text-accent">v2</span>
    </button>
  );
}

export function NavPills({ route, onNavigate, counts }) {
  // Die Navigation steht zweimal im DOM (Desktop und Mobil). Eine gemeinsame
  // layoutId ließe Motion beide als ein Element behandeln und eines ausblenden.
  const id = useId();
  return (
    <nav aria-label="Hauptnavigation" className="dim-group flex items-center gap-1 rounded-[10px] border border-line bg-surface p-1">
      {NAV.map((item) => {
        const active = route === item.route;
        return (
          <button
            key={item.route}
            type="button"
            onClick={() => onNavigate(item.route)}
            aria-current={active ? 'page' : undefined}
            className={`dim-item relative h-8 rounded-[7px] px-2.5 text-[14px] sm:px-3.5 sm:text-[15px] ${active ? 'text-white' : 'text-ink'}`}
          >
            {active && <motion.span layoutId={`nav-active-${id}`} className="absolute inset-0 rounded-[7px] bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span className="relative">
              {item.label}
              <sup className="t-mono ml-0.5 text-[10px] opacity-70">{counts[item.countKey] ?? 0}</sup>
              {item.dotKey && counts[item.dotKey] > 0 && (
                <span className={`ml-1 inline-block h-[7px] w-[7px] -translate-y-[5px] rounded-full ${active ? 'bg-white' : 'bg-accent ring-2 ring-surface'}`} role="img" aria-label={`${counts[item.dotKey]} neue Drops`} />
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export function Header({ route, onNavigate, counts, menuItems, onAdd }) {
  const { hidden } = useScrollState();
  return (
    <header
      className="fixed inset-x-0 top-0 z-50 border-b border-transparent bg-[rgba(243,243,243,0.86)] backdrop-blur-md transition-transform duration-500 ease-out"
      style={{ transform: hidden ? 'translateY(-100%)' : 'none' }}
    >
      <div className="mx-auto grid h-[var(--header-h)] max-w-[1680px] grid-cols-[auto_1fr] items-center gap-4 px-4 md:grid-cols-[1fr_auto_1fr]">
        <Wordmark onClick={() => onNavigate('garderobe')} />
        <div className="hidden md:block">
          <NavPills route={route} onNavigate={onNavigate} counts={counts} />
        </div>
        <div className="flex items-center justify-end gap-2">
          <PageMenu items={menuItems} route={route} onNavigate={onNavigate} />
          <button type="button" className="btn btn-accent max-sm:w-9 max-sm:px-0" onClick={onAdd} aria-label="Neues Teil">
            <Plus size={17} strokeWidth={1.75} className="sm:hidden" aria-hidden />
            <span className="max-sm:sr-only">Neues Teil</span>
          </button>
        </div>
      </div>
      <div className="flex justify-center pb-2 md:hidden">
        <NavPills route={route} onNavigate={onNavigate} counts={counts} />
      </div>
    </header>
  );
}

export function BottomBar({ route, menuItems, onNavigate, onAdd, onChat }) {
  const { hidden } = useScrollState();
  return (
    <AnimatePresence>
      {hidden && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex items-end justify-between px-4"
        >
          <button
            type="button"
            onClick={scrollToTop}
            aria-label="Nach oben"
            className="btn btn-icon pointer-events-auto text-[17px] tracking-[-0.04em]"
          >
            M
          </button>
          <div className="pointer-events-auto flex gap-2">
            <button type="button" className="btn" onClick={onChat}>Fragen</button>
            <PageMenu items={menuItems} route={route} onNavigate={onNavigate} up />
            <button type="button" className="btn btn-accent" onClick={onAdd}>Neues Teil</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Blaue Linie unten links, wächst mit dem Scroll-Fortschritt (CSS-Variable).
export function ProgressLine() {
  return (
    <div aria-hidden className="pointer-events-none fixed bottom-0 left-0 z-50 h-[3px] w-full">
      <div className="h-full origin-left bg-accent" style={{ transform: 'scaleX(var(--progress, 0))', width: '100%' }} />
    </div>
  );
}
