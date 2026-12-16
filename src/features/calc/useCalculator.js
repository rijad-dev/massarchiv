// Zustand eines Taschenrechners: Rechnung, Ergebnis und die kurz aufleuchtende
// Taste beim Tippen. Ein „=“ mit Ergebnis geht an onResult (den Verlauf). Für
// die Rechner-Seite und das schwebende Fenster gleich.

import { useCallback, useEffect, useRef, useState } from 'react';
import { INITIAL, pressKey, insertNumber, formatExpr, formatNumber } from '../../../shared/calc.js';

const KEYMAP = {
  '+': '+', '-': '−', '*': '×', x: '×', '/': '÷', ':': '÷', ',': ',', '.': ',',
  '(': '(', ')': ')', '%': '%', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'C',
};

// Taste der Tastatur → Taste des Rechners, sonst null.
export function keyOf(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  return /^\d$/.test(e.key) ? e.key : KEYMAP[e.key] ?? null;
}

export function useCalculator({ initial = INITIAL, onResult, onChange } = {}) {
  const [calc, setCalc] = useState(initial);
  const calcRef = useRef(initial);
  const [pressed, setPressed] = useState(null);
  const timer = useRef(null);

  const apply = useCallback((next) => {
    calcRef.current = next;
    setCalc(next);
    onChange?.(next);
  }, [onChange]);

  const press = useCallback((key) => {
    const prev = calcRef.current;
    const next = pressKey(prev, key);
    if (next === prev) return;
    apply(next);
    if (key === '=' && next.done) onResult?.({ kind: 'rechnung', expr: formatExpr(next.expr), result: formatNumber(next.result), value: next.result });
  }, [apply, onResult]);

  const flash = useCallback((key) => {
    clearTimeout(timer.current);
    setPressed(key);
    timer.current = setTimeout(() => setPressed(null), 130);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Zahl aus dem Verlauf übernehmen.
  const use = useCallback((value) => apply(insertNumber(calcRef.current, value)), [apply]);

  return { calc, calcRef, pressed, press, flash, use };
}
