// Rechner: Taschenrechner, Umrechner Yuan ↔ Euro und daneben der Verlauf.
// Tastatur: Ziffern, + − * / ( ) % , Enter oder =, Rücktaste, Esc. Getippt
// wird nur, solange kein Eingabefeld den Fokus hat. Der Verlauf liegt auf dem
// Server; Löschen und Leeren lassen sich rückgängig machen.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../../app/toast.jsx';
import { PageHead } from '../../ui/parts.jsx';
import { useViewFilters } from '../wardrobe/FilterBar.jsx';
import RateLine from '../haul/RateLine.jsx';
import Keypad from './Keypad.jsx';
import Converter from './Converter.jsx';
import CalcHistory from './CalcHistory.jsx';
import { api } from '../../lib/api.js';
import { uid } from '../../lib/format.js';
import { useFxRate } from '../../lib/fx.js';
import { INITIAL, pressKey, insertNumber, formatExpr, formatNumber } from '../../../shared/calc.js';

const LIMIT = 200;
const KEYMAP = {
  '+': '+', '-': '−', '*': '×', x: '×', '/': '÷', ':': '÷', ',': ',', '.': ',',
  '(': '(', ')': ')', '%': '%', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'C',
};
const DEFAULTS = { historyOpen: true, historyTab: 'alle' };

const newest = (a, b) => String(b.at).localeCompare(String(a.at));

// Wie der Server: Favoriten bleiben, sonst die neuesten 200.
function prune(list) {
  let rest = 0;
  return [...list].sort(newest).filter((e) => e.favorite || (rest += 1) <= LIMIT);
}

export default function CalcView() {
  const toast = useToast();
  const { rate } = useFxRate();
  const [view, setView] = useViewFilters('rechner', DEFAULTS);
  const [calc, setCalc] = useState(INITIAL);
  const calcRef = useRef(INITIAL);
  const [pressed, setPressed] = useState(null);
  const pressTimer = useRef(null);
  const [amounts, setAmounts] = useState({ 'cny-eur': '', 'eur-cny': '' });
  const [entries, setEntries] = useState([]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let alive = true;
    api.get('/api/calc')
      .then((list) => { if (alive) { setEntries(prune(Array.isArray(list) ? list : [])); setStatus('ready'); } })
      .catch(() => { if (alive) setStatus('error'); });
    return () => { alive = false; };
  }, []);

  const persist = useCallback((entry) => api.post('/api/calc', entry).catch((e) => {
    toast.show(`Verlauf nicht gespeichert: ${e.message}`, { tone: 'error', key: 'calc' });
  }), [toast]);

  const addEntry = useCallback((partial) => {
    const entry = { id: `c${Date.now().toString(36)}${uid()}`, at: new Date().toISOString(), favorite: false, ...partial };
    setEntries((list) => prune([entry, ...list]));
    persist(entry);
  }, [persist]);

  const apply = (next) => {
    calcRef.current = next;
    setCalc(next);
  };

  const press = useCallback((key) => {
    const prev = calcRef.current;
    const next = pressKey(prev, key);
    if (next === prev) return;
    calcRef.current = next;
    setCalc(next);
    if (key === '=' && next.done) addEntry({ kind: 'rechnung', expr: formatExpr(next.expr), result: formatNumber(next.result), value: next.result });
  }, [addEntry]);

  const flash = useCallback((key) => {
    clearTimeout(pressTimer.current);
    setPressed(key);
    pressTimer.current = setTimeout(() => setPressed(null), 130);
  }, []);
  useEffect(() => () => clearTimeout(pressTimer.current), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || el?.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      // Hat eine Taste per Tab den Fokus, löst Enter oder Leertaste sie selbst aus.
      if ((e.key === 'Enter' || e.key === ' ') && el?.tagName === 'BUTTON') return;
      const key = /^\d$/.test(e.key) ? e.key : KEYMAP[e.key];
      if (!key) return;
      e.preventDefault();
      press(key);
      flash(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, flash]);

  const restore = (list) => {
    setEntries((current) => prune([...list, ...current.filter((e) => !list.some((x) => x.id === e.id))]));
    list.forEach((e) => persist(e));
  };

  const toggleFavorite = (entry) => {
    const next = { ...entry, favorite: !entry.favorite };
    setEntries((list) => list.map((e) => (e.id === entry.id ? next : e)));
    persist(next);
  };

  const remove = (entry) => {
    setEntries((list) => list.filter((e) => e.id !== entry.id));
    api.del(`/api/calc/${encodeURIComponent(entry.id)}`).catch(() => {});
    toast.show('Aus dem Verlauf gelöscht', { key: 'calc-del', action: { label: 'Rückgängig', onClick: () => restore([entry]) } });
  };

  const clear = () => {
    const removed = entries.filter((e) => !e.favorite);
    if (!removed.length) return;
    setEntries((list) => list.filter((e) => e.favorite));
    api.del('/api/calc').catch(() => {});
    toast.show(`${removed.length} ${removed.length === 1 ? 'Eintrag' : 'Einträge'} gelöscht, Favoriten bleiben`, { key: 'calc-clear', action: { label: 'Rückgängig', onClick: () => restore(removed) } });
  };

  const use = (entry) => apply(insertNumber(calcRef.current, entry.value));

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
                onSave={addEntry}
              />
            ))}
          </div>
          <div className="-mt-2 text-[12px] text-ink-3"><RateLine /></div>
        </div>
        <CalcHistory
          entries={entries}
          status={status}
          open={open}
          onToggleOpen={() => setView((v) => ({ ...v, historyOpen: !v.historyOpen }))}
          tab={view.historyTab === 'favoriten' ? 'favoriten' : 'alle'}
          onTab={(t) => setView((v) => ({ ...v, historyTab: t }))}
          onUse={use}
          onToggleFavorite={toggleFavorite}
          onDelete={remove}
          onClear={clear}
        />
      </div>
    </main>
  );
}
