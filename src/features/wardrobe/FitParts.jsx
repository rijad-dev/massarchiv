// Regionen-Regler („Wie es sitzt“) und die kompakte Größentabelle.

import React from 'react';
import { Segmented } from '../../ui/parts.jsx';
import { regionsFor, REGION_LABELS, scaleFor, valueLabel } from '../../../shared/fit/feedback.js';
import { axisLabel, axisClassOf, AXIS_CLASS } from '../../../shared/fit/axes.js';
import { chartIssues } from '../../../shared/fit/chart.js';

const SCALE = {
  umfang: ['zu eng', 'eng', 'passt', 'weit', 'zu weit'],
  laenge: ['zu kurz', 'kurz', 'passt', 'lang', 'zu lang'],
};

export function FitRegions({ category, feedback, onChange }) {
  const regions = regionsFor(category);
  if (!regions.length) return <p className="text-[14px] text-ink-3">Für diese Kategorie gibt es keine Passform-Rechnung.</p>;
  return (
    <div className="flex flex-col gap-4">
      {regions.map((region) => {
        const v = feedback?.[region];
        return (
          <div key={region}>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[14px]">{REGION_LABELS[region]}</span>
              <span className="t-label text-ink-3">{valueLabel(region, Number.isInteger(v) ? v : null)}</span>
            </div>
            <Segmented
              value={Number.isInteger(v) ? v : null}
              labels={SCALE[scaleFor(region)]}
              ariaLabel={`${REGION_LABELS[region]}-${region}`}
              onChange={(nv) => onChange({ ...(feedback ?? {}), [region]: nv })}
            />
          </div>
        );
      })}
    </div>
  );
}

const KIND_TEXT = { umfang: 'Umfang', flach: 'flach ×2' };

export function ChartTable({ chart, ownedSize, onSelectSize, onToggleKind }) {
  if (!chart) return null;
  const issues = chartIssues(chart);
  const flagged = new Set(issues.filter((i) => i.size).map((i) => `${i.column}|${i.size}`));
  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-line" data-lenis-prevent>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-canvas text-left">
              <th className="t-label sticky left-0 bg-canvas px-3 py-2 font-normal text-ink-2">Größe</th>
              {chart.columns.map((col, ci) => (
                <th key={`${col.name}-${ci}`} className="px-3 py-2 align-top font-normal">
                  <div className="whitespace-nowrap text-[13px]">{col.name || 'Spalte'}</div>
                  <div className="t-label mt-0.5 text-ink-3">{col.axis ? axisLabel(col.axis) : col.bodyMeasure ? 'Körpermaß' : 'ignoriert'}</div>
                  {axisClassOf(col.axis) === AXIS_CLASS.UMFANG && onToggleKind && (
                    <button
                      type="button"
                      onClick={() => onToggleKind(ci)}
                      className={`chip mt-1 ${col.kindSource === 'unklar' || col.kindSource === 'korrigiert' ? 'fit-weit' : 'fit-offen'} hover:opacity-80`}
                      title="Umschalten: Umfang oder flach gemessen"
                    >
                      {col.kindSource === 'unklar' ? 'unklar ?' : KIND_TEXT[col.kind] ?? 'Umfang'}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chart.sizes.map((size, si) => {
              const own = size === ownedSize;
              return (
                <tr
                  key={`${size}-${si}`}
                  onClick={onSelectSize ? () => onSelectSize(size) : undefined}
                  className={`${onSelectSize ? 'cursor-pointer hover:bg-canvas' : ''} ${own ? 'bg-accent-tint text-accent' : ''} border-t border-line`}
                >
                  <td className={`t-mono sticky left-0 px-3 py-2 ${own ? 'bg-[#e9e8f4]' : 'bg-surface'}`}>{size}{own ? ' ·' : ''}</td>
                  {chart.columns.map((col, ci) => (
                    <td key={ci} className={`t-mono px-3 py-2 ${flagged.has(`${ci}|${size}`) ? 'bg-loose-tint text-loose' : ''} ${col.ignored ? 'text-ink-3' : ''}`}>
                      {chart.values?.[si]?.[ci] || ''}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {issues.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {issues.map((i, k) => (
            <li key={k} className="flex gap-2 text-[13px] text-loose">
              <span aria-hidden>·</span>
              <span>{i.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
