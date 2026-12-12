// Editierbare Größentabelle: Spaltennamen, Größen, Werte. Jede Änderung
// läuft sofort durch die Tabellenprüfung (Achse, flach/Umfang, Einheit).

import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { normalizeChart, chartIssues } from '../../../shared/fit/chart.js';
import { axisLabel, axisClassOf, AXIS_CLASS } from '../../../shared/fit/axes.js';
import { emptyChart } from '../../../shared/categories.js';
import { parseTableText } from '../../../shared/tablepaste.js';

export default function ChartEditor({ chart, category, onChange }) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [text, setText] = useState('');
  const commit = (next) => onChange(normalizeChart(next, { category }));

  if (!chart) {
    return (
      <div className="rounded-card border border-dashed border-line p-5">
        <p className="text-[15px]">Noch keine Größentabelle.</p>
        <p className="mt-1 text-[13px] text-ink-3">Kommt automatisch aus dem Screenshot. Oder selbst anlegen beziehungsweise als Text einfügen.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn btn-sm" onClick={() => onChange(emptyChart(category) ?? normalizeChart({ sizes: ['S', 'M', 'L'], columns: [{ name: 'Maß' }], values: [[''], [''], ['']] }, { category }))}>Tabelle anlegen</button>
          <button type="button" className="btn btn-sm" onClick={() => setPasteOpen((o) => !o)}>Als Text einfügen</button>
        </div>
        {pasteOpen && <PasteBox text={text} setText={setText} onApply={() => { const c = parseTableText(text, { category }); if (c) { onChange(c); setPasteOpen(false); setText(''); } }} />}
      </div>
    );
  }

  const issues = chartIssues(chart);
  const flagged = new Set(issues.filter((i) => i.size).map((i) => `${i.column}|${i.size}`));
  const setCell = (si, ci, v) => commit({ ...chart, values: chart.values.map((row, i) => (i === si ? row.map((c, j) => (j === ci ? v : c)) : row)) });
  const setSize = (si, v) => commit({ ...chart, sizes: chart.sizes.map((s, i) => (i === si ? v : s)) });
  const setName = (ci, v) => commit({ ...chart, columns: chart.columns.map((c, i) => (i === ci ? { ...c, name: v, axisSource: 'auto' } : c)) });
  const toggleKind = (ci) => commit({ ...chart, columns: chart.columns.map((c, i) => (i === ci ? { ...c, kind: c.kind === 'umfang' ? 'flach' : 'umfang', kindSource: 'user' } : c)) });
  const addSize = () => commit({ ...chart, sizes: [...chart.sizes, ''], values: [...chart.values, chart.columns.map(() => '')] });
  const addColumn = () => commit({ ...chart, columns: [...chart.columns, { name: '' }], values: chart.values.map((r) => [...r, '']) });
  const removeSize = (si) => commit({ ...chart, sizes: chart.sizes.filter((_, i) => i !== si), values: chart.values.filter((_, i) => i !== si) });
  const removeColumn = (ci) => commit({ ...chart, columns: chart.columns.filter((_, i) => i !== ci), values: chart.values.map((r) => r.filter((_, i) => i !== ci)) });

  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-line" data-lenis-prevent>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="bg-canvas">
              <th className="t-label px-2 py-2 text-left font-normal text-ink-2">Größe</th>
              {chart.columns.map((col, ci) => (
                <th key={ci} className="min-w-[96px] px-1.5 py-1.5 text-left align-top font-normal">
                  <div className="flex items-center gap-1">
                    <input className="input h-8 px-2 text-[13px]" value={col.name} onChange={(e) => setName(ci, e.target.value)} aria-label={`Spalte ${ci + 1}`} placeholder="Maß" />
                    <button type="button" className="rounded p-1 text-ink-3 hover:text-tight" onClick={() => removeColumn(ci)} aria-label="Spalte entfernen"><X size={13} strokeWidth={1.5} /></button>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span className="t-label text-ink-3">{col.axis ? axisLabel(col.axis) : col.bodyMeasure ? 'Körpermaß' : 'ignoriert'}</span>
                    {axisClassOf(col.axis) === AXIS_CLASS.UMFANG && (
                      <button type="button" onClick={() => toggleKind(ci)} className={`chip ${col.kindSource === 'unklar' || col.kindSource === 'korrigiert' ? 'fit-weit' : 'fit-offen'}`} title="Umfang oder flach gemessen">
                        {col.kindSource === 'unklar' ? 'unklar ?' : col.kind === 'flach' ? 'flach ×2' : 'Umfang'}
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {chart.sizes.map((size, si) => (
              <tr key={si} className="border-t border-line">
                <td className="px-1.5 py-1"><input className="input t-mono h-8 w-20 px-2 text-[13px]" value={size} onChange={(e) => setSize(si, e.target.value)} aria-label={`Größe ${si + 1}`} /></td>
                {chart.columns.map((_, ci) => (
                  <td key={ci} className="px-1.5 py-1">
                    <input
                      className={`input t-mono h-8 px-2 text-[13px] ${flagged.has(`${ci}|${size}`) ? 'border-[var(--loose-fill)] bg-loose-tint' : ''}`}
                      value={chart.values[si]?.[ci] ?? ''}
                      onChange={(e) => setCell(si, ci, e.target.value)}
                      aria-label={`${size} ${chart.columns[ci].name}`}
                      inputMode="decimal"
                    />
                  </td>
                ))}
                <td><button type="button" className="rounded p-1 text-ink-3 hover:text-tight" onClick={() => removeSize(si)} aria-label="Größe entfernen"><X size={13} strokeWidth={1.5} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm" onClick={addSize}><Plus size={14} strokeWidth={1.5} /> Größe</button>
        <button type="button" className="btn btn-sm" onClick={addColumn}><Plus size={14} strokeWidth={1.5} /> Spalte</button>
        <button type="button" className="btn btn-sm" onClick={() => setPasteOpen((o) => !o)}>Als Text einfügen</button>
      </div>
      {pasteOpen && <PasteBox text={text} setText={setText} onApply={() => { const c = parseTableText(text, { category }); if (c) { onChange(c); setPasteOpen(false); setText(''); } }} />}
      {issues.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {issues.map((i, k) => <li key={k} className="text-[13px] text-loose">{i.message}</li>)}
        </ul>
      )}
    </div>
  );
}

function PasteBox({ text, setText, onApply }) {
  return (
    <div className="field mt-3">
      <label className="t-label text-ink-2" htmlFor="paste-table">Tabelle aus dem Shop kopieren und hier einfügen</label>
      <textarea id="paste-table" className="input t-mono text-[12px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Größe\tBrust\tLänge\nS\t52\t70\nM\t55\t72'} />
      <button type="button" className="btn btn-sm self-start" onClick={onApply} disabled={!text.trim()}>Übernehmen</button>
    </div>
  );
}
