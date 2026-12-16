// Umrechner Yuan → Euro oder Euro → Yuan zum wirksamen Kurs (derselbe wie im
// Haul). Enter oder „In den Verlauf“ legt die Umrechnung mit Kurs ab. bare:
// ohne Karte und Überschrift, für das schwebende Fenster.

import React, { useId } from 'react';
import { History } from 'lucide-react';
import { parseAmount } from '../../../shared/calc.js';
import { formatYuan, formatEuro } from '../../lib/format.js';

const SIDES = {
  'cny-eur': { title: 'Yuan in Euro', tag: '¥ → €', symbol: '¥', name: 'betrag-yuan', input: 'Betrag in Yuan', from: formatYuan, to: formatEuro, convert: (n, r) => n / r },
  'eur-cny': { title: 'Euro in Yuan', tag: '€ → ¥', symbol: '€', name: 'betrag-euro', input: 'Betrag in Euro', from: formatEuro, to: formatYuan, convert: (n, r) => n * r },
};

const round2 = (n) => Math.round(n * 100) / 100;

export function convert(direction, amount, rate) {
  const side = SIDES[direction];
  if (!side || amount === null || !(rate?.cnyPerEur > 0)) return null;
  return round2(side.convert(amount, rate.cnyPerEur));
}

export default function Converter({ direction, rate, value, onChange, onSave, bare = false, autoFocus = false }) {
  const side = SIDES[direction];
  const id = useId();
  const amount = parseAmount(value);
  const out = convert(direction, amount, rate);
  const save = () => {
    if (out === null) return;
    onSave({ kind: direction, expr: side.from(amount), result: side.to(out), value: out, rate: rate.cnyPerEur });
  };

  return (
    <section className={bare ? '' : 'rounded-card bg-surface p-5'} aria-labelledby={bare ? undefined : `${id}-t`} aria-label={bare ? side.title : undefined}>
      {!bare && (
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={`${id}-t`} className="t-h3">{side.title}</h2>
          <span className="t-label text-ink-3">{side.tag}</span>
        </div>
      )}
      <form className={`${bare ? '' : 'mt-4'} flex gap-2`} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label htmlFor={`${id}-in`} className="sr-only">{side.input}</label>
        <div className="relative min-w-0 flex-1">
          <span className="t-mono pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[17px] text-ink-3" aria-hidden>{side.symbol}</span>
          <input
            id={`${id}-in`}
            name={side.name}
            className="input t-mono h-12 pl-9 text-[18px]"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            placeholder="0"
            value={value}
            autoFocus={autoFocus}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-icon h-12 w-12 shrink-0" disabled={out === null} aria-label="In den Verlauf" title="In den Verlauf (Enter)">
          <History size={17} strokeWidth={1.5} aria-hidden />
        </button>
      </form>
      <div className="mt-4">
        <div className="t-label text-ink-3">Ergebnis</div>
        <div className="t-mono truncate text-[28px] leading-tight tracking-[-0.02em]" aria-live="polite">
          {out === null ? <span className="text-ink-3">–</span> : `≈ ${side.to(out)}`}
        </div>
      </div>
    </section>
  );
}
