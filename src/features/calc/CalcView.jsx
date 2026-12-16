// Rechner: Taschenrechner, Umrechner Yuan ↔ Euro und daneben der Verlauf.
// Tastatur: Ziffern, + − * / ( ) % , Enter oder =, Rücktaste, Esc. Getippt
// wird nur, solange kein Eingabefeld und nicht das schwebende Fenster den
// Fokus hat. Der Verlauf liegt auf dem Server und ist derselbe wie im Fenster.

import React, { useEffect, useState } from 'react';
import { PageHead } from '../../ui/parts.jsx';
import { useViewFilters } from '../wardrobe/FilterBar.jsx';
import RateLine from '../haul/RateLine.jsx';
import Keypad from './Keypad.jsx';
import Converter from './Converter.jsx';
import CalcHistory from './CalcHistory.jsx';
import { useCalcHistory, useCalcActions } from './history.js';
import { useCalculator, keyOf } from './useCalculator.js';
import { useFxRate } from '../../lib/fx.js';

const DEFAULTS = { historyOpen: true, historyTab: 'alle' };

export default function CalcView() {
  const { rate } = useFxRate();
  const [view, setView] = useViewFilters('rechner', DEFAULTS);
  const { entries, status } = useCalcHistory();
  const actions = useCalcActions();
  const { calc, pressed, press, flash, use } = useCalculator({ onResult: actions.add });
  const [amounts, setAmounts] = useState({ 'cny-eur': '', 'eur-cny': '' });

  useEffect(() => {
    const onKey = (e) => {
      const el = document.activeElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || el?.isContentEditable) return;
      if (el?.closest?.('[data-floating]') || document.querySelector('[role="dialog"]:not([data-floating])')) return;
      // Hat eine Taste per Tab den Fokus, löst Enter oder Leertaste sie selbst aus.
      if ((e.key === 'Enter' || e.key === ' ') && el?.tagName === 'BUTTON') return;
      const key = keyOf(e);
      if (!key) return;
      e.preventDefault();
      press(key);
      flash(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, flash]);

  const open = Boolean(view.historyOpen);
  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead title="Rechner" text="Rechnen und zwischen Yuan und Euro umrechnen, zum selben Kurs wie im Haul." />
      <div className={`grid items-start gap-6 transition-[grid-template-columns] duration-300 ease-out ${open ? 'lg:grid-cols-[minmax(0,640px)_380px]' : 'lg:grid-cols-[minmax(0,640px)_56px]'}`}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
          <section className="min-w-0 rounded-card bg-surface p-4 sm:p-5" aria-label="Taschenrechner">
            <Keypad state={calc} pressed={pressed} onPress={press} />
          </section>
          <div className="grid gap-6 sm:grid-cols-2">
            {['cny-eur', 'eur-cny'].map((direction) => (
              <Converter
                key={direction}
                direction={direction}
                rate={rate}
                value={amounts[direction]}
                onChange={(v) => setAmounts((a) => ({ ...a, [direction]: v }))}
                onSave={actions.add}
              />
            ))}
          </div>
          <div className="-mt-2 text-[12px] text-ink-3"><RateLine /></div>
        </div>
        <CalcHistory
          entries={entries}
          status={status === 'idle' ? 'loading' : status}
          open={open}
          onToggleOpen={() => setView((v) => ({ ...v, historyOpen: !v.historyOpen }))}
          tab={view.historyTab === 'favoriten' ? 'favoriten' : 'alle'}
          onTab={(t) => setView((v) => ({ ...v, historyTab: t }))}
          onUse={(entry) => use(entry.value)}
          onToggleFavorite={actions.toggleFavorite}
          onDelete={actions.remove}
          onClear={actions.clear}
        />
      </div>
    </main>
  );
}
