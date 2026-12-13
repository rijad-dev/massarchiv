// Vergleichen: dieses Teil in einer Größe gegen ein Teil aus deiner
// Garderobe in deiner Größe. Rechnet nur mit den beiden Tabellen und sagt
// pro Maß, wie viel schmaler, weiter, kürzer oder länger es ist.

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { compareMeasures, compareSentence, comparableGarments } from '../../../shared/fit/compare.js';
import { axisRegion, valueLabel } from '../../../shared/fit/feedback.js';
import { coverImage } from '../wardrobe/garment.js';
import { GarmentPlaceholder } from '../wardrobe/GarmentCard.jsx';

// Ab diesem Unterschied ist der Balken voll ausgeschlagen.
const FULL_BAR_CM = 8;
const num = (n) => String(Math.round(Math.abs(n) * 10) / 10).replace('.', ',');
const BASIS = { flach: ' flach', umfang: ' rundum' };

function CompareRow({ row, refCategory }) {
  const share = Math.min(Math.abs(row.delta) / FULL_BAR_CM, 1) * 50;
  const region = axisRegion(row.axis, refCategory);
  const fit = row.refFit && region ? valueLabel(region, row.refFit) : null;
  const left = row.delta < 0;
  return (
    <li className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1">
      <span className="truncate text-[14px]">{row.label}</span>
      <span className="relative h-2 rounded-full bg-canvas" aria-hidden>
        <span className="absolute -inset-y-1 left-1/2 w-px bg-line-strong" />
        {!row.same && (
          <motion.span
            className="absolute inset-y-0 rounded-full bg-ink"
            style={{ width: `${share}%`, [left ? 'right' : 'left']: '50%', originX: left ? 1 : 0 }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 30 }}
          />
        )}
      </span>
      <span className="t-mono col-start-2 text-[12px] leading-4 text-ink-2">
        <span className={row.same ? 'text-ink-3' : 'text-ink'}>{row.same ? 'gleich' : `${num(row.delta)} cm ${row.word}`}</span>
        {` · ${num(row.a)} statt ${num(row.b)}${BASIS[row.basis] ?? ''}`}
        {fit && <span className="text-ink-3">{` · deins sitzt hier ${fit}`}</span>}
      </span>
    </li>
  );
}

export default function CompareCard({ product, size, onSize, wardrobe, subject }) {
  const options = useMemo(() => comparableGarments(product, wardrobe), [product, wardrobe]);
  const [refId, setRefId] = useState(null);
  const ref = options.find((o) => o.garment.id === refId)?.garment ?? options[0]?.garment ?? null;
  const sizes = (product.chart?.sizes ?? []).filter(Boolean);
  const result = useMemo(() => (ref ? compareMeasures({ product, size, reference: ref }) : null), [product, size, ref]);

  if (!product.chart) return <p className="text-[14px] text-ink-2">Mit einer Größentabelle kannst du dieses Teil mit deiner Garderobe vergleichen.</p>;
  if (!options.length) {
    return <p className="text-[14px] text-ink-2">In deiner Garderobe gibt es noch kein Teil mit Tabelle, eingetragener Größe und denselben Maßen.</p>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="min-w-0">
        <span className="t-label text-ink-2">Vergleichen mit</span>
        <ul className="scroll-soft mt-2 flex gap-2 overflow-x-auto pb-1" data-lenis-prevent aria-label="Teile aus deiner Garderobe">
          {options.map(({ garment }) => {
            const on = garment.id === ref.id;
            const img = coverImage(garment);
            return (
              <li key={garment.id} className="shrink-0">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setRefId(garment.id)}
                  className={`flex w-44 items-center gap-2 rounded-lg border bg-surface p-1.5 text-left transition-colors ${on ? 'border-ink shadow-[0_0_0_1px_var(--ink)]' : 'border-line hover:border-line-strong'}`}
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-surface">
                    {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-contain" /> : <GarmentPlaceholder garment={garment} compact />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] leading-4">{garment.name || garment.brand || 'Ohne Namen'}</span>
                    <span className="t-mono block truncate text-[11px] leading-4 text-ink-3">{garment.ownedSize} · {garment.category}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {onSize && sizes.length > 1 && (
        <div role="radiogroup" aria-label="Größe dieses Teils" className="flex flex-wrap gap-1.5">
          {sizes.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === size}
              onClick={() => onSize(s)}
              className={`t-mono h-8 min-w-[2.5rem] rounded-md border px-2.5 text-[13px] transition-colors ${s === size ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-line-strong'}`}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {result && (result.rows.length ? (
        <div aria-live="polite">
          <p className="text-[16px] leading-snug">{compareSentence(result, { refName: ref.name || ref.brand, subject })}</p>
          <ul className="mt-4 flex flex-col gap-3">
            {result.rows.map((row) => <CompareRow key={row.axis} row={row} refCategory={ref.category} />)}
          </ul>
        </div>
      ) : (
        <p className="text-[14px] text-ink-2">{result.reason}</p>
      ))}
    </div>
  );
}
