// Rechner-Karte: oben die Rechnung (klein) und das Ergebnis (groß), darunter
// das Tastenfeld. Ziffern weiß, Funktionen grau, Operatoren schwarz, „=“ im
// Akzent. Per Tastatur gedrückte Tasten leuchten kurz mit.

import React from 'react';
import { Delete } from 'lucide-react';
import { evaluate, formatExpr, formatNumber } from '../../../shared/calc.js';

const KEYS = [
  { k: 'C', kind: 'fn', aria: 'Alles löschen' },
  { k: '⌫', kind: 'fn', aria: 'Letztes Zeichen löschen', icon: true },
  { k: '%', kind: 'fn', aria: 'Prozent' },
  { k: '÷', kind: 'op', aria: 'geteilt durch' },
  { k: '(', kind: 'fn', aria: 'Klammer auf' },
  { k: ')', kind: 'fn', aria: 'Klammer zu' },
  { k: '±', kind: 'fn', aria: 'Vorzeichen wechseln' },
  { k: '×', kind: 'op', aria: 'mal' },
  { k: '7' }, { k: '8' }, { k: '9' },
  { k: '−', kind: 'op', aria: 'minus' },
  { k: '4' }, { k: '5' }, { k: '6' },
  { k: '+', kind: 'op', aria: 'plus' },
  { k: '1' }, { k: '2' }, { k: '3' },
  { k: '=', kind: 'eq', aria: 'Ergebnis', className: 'row-span-2 h-auto' },
  { k: '0', className: 'col-span-2' },
  { k: ',', aria: 'Komma' },
];

// Lange Rechnungen werden kleiner; was dann noch zu lang ist, wird links
// abgeschnitten, das Ende mit der letzten Eingabe bleibt sichtbar.
function sizeOf(text) {
  if (text.length <= 12) return 'text-[clamp(30px,4vw,48px)]';
  if (text.length <= 20) return 'text-[clamp(26px,3.2vw,38px)]';
  return 'text-[clamp(22px,2.6vw,30px)]';
}

const LOOK = {
  digit: 'border border-line bg-surface text-ink hover:border-line-strong',
  fn: 'bg-canvas text-ink-2 hover:bg-tile hover:text-ink',
  op: 'bg-ink text-white hover:bg-[#262626]',
  eq: 'bg-accent text-white hover:bg-accent-hover',
};

function Display({ state }) {
  const preview = !state.done && !state.error && /[+−×÷%]/.test(state.expr) ? evaluate(state.expr) : null;
  let small = '';
  let big = formatExpr(state.expr) || '0';
  if (state.done) {
    small = `${formatExpr(state.expr)} =`;
    big = formatNumber(state.result);
  } else if (state.error) {
    small = state.error;
  } else if (preview?.ok) {
    small = `= ${formatNumber(preview.value)}`;
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-[10px] bg-canvas px-4 pb-3 pt-3.5">
      <div className={`t-mono flex h-6 items-center justify-end overflow-hidden whitespace-nowrap text-[15px] ${state.error ? 'text-tight' : 'text-ink-3'}`}>
        {small}
      </div>
      <output
        className={`t-mono mt-1 flex h-[60px] min-w-0 items-center justify-end overflow-hidden whitespace-nowrap ${sizeOf(big)} leading-none tracking-[-0.03em] text-ink`}
        aria-live="polite"
        aria-label={state.done ? `Ergebnis ${big}` : `Rechnung ${big}`}
      >
        {big}
      </output>
    </div>
  );
}

export default function Keypad({ state, pressed, onPress }) {
  return (
    <div>
      <Display state={state} />
      <div className="mt-3 grid grid-cols-4 gap-2">
        {KEYS.map((key) => (
          <button
            key={key.k}
            type="button"
            aria-label={key.aria ?? key.k}
            data-pressed={pressed === key.k || undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPress(key.k)}
            className={`t-mono grid h-14 touch-manipulation select-none place-items-center rounded-[10px] text-[21px] transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] data-[pressed]:scale-[0.97] data-[pressed]:brightness-90 ${LOOK[key.kind ?? 'digit']} ${key.className ?? ''}`}
          >
            {key.icon ? <Delete size={21} strokeWidth={1.5} aria-hidden /> : key.k}
          </button>
        ))}
      </div>
    </div>
  );
}
