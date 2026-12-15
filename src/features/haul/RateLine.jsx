// Kurszeile für Haul und Rechner: der wirksame Kurs ¥ je € mit Quelle.
// „ändern“ setzt einen Kurs von Hand, der überall gilt; „EZB-Kurs nutzen“
// nimmt ihn zurück.

import React, { useId, useState } from 'react';
import { useArchive } from '../../app/archive.jsx';
import { useFxRate, refreshFx } from '../../lib/fx.js';
import { shortDate } from '../../lib/format.js';

const rateText = (r) => String(r).replace('.', ',');

export function rateLabel(rate) {
  if (!rate) return '';
  const source = rate.source === 'hand' ? 'Kurs von Hand' : `EZB-Kurs vom ${shortDate(`${rate.date}T12:00:00Z`)}`;
  return `${source}: 1 € = ${rateText(rate.cnyPerEur)} ¥${rate.stale ? ' (zuletzt bekannt)' : ''}`;
}

export default function RateLine() {
  const { settings, saveSettings } = useArchive();
  const { rate, error } = useFxRate();
  const [draft, setDraft] = useState(null);
  const id = useId();

  const commit = async () => {
    const n = Number(String(draft ?? '').trim().replace(',', '.'));
    setDraft(null);
    if (!(n > 1 && n < 20)) return;
    const next = { cnyPerEur: Math.round(n * 10000) / 10000, date: new Date().toISOString().slice(0, 10), source: 'hand' };
    await saveSettings({ haul: { ...settings?.haul, rate: next } }).catch(() => {});
    refreshFx();
  };

  const backToEzb = async () => {
    await saveSettings({ haul: { ...settings?.haul, rate: null } }).catch(() => {});
    refreshFx();
  };

  if (draft !== null) {
    return (
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); commit(); }}>
        <label htmlFor={id}>1 € =</label>
        <input id={id} className="input t-mono h-8 w-24" inputMode="decimal" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
        <span>¥</span>
        <button type="submit" className="btn btn-sm">Übernehmen</button>
      </form>
    );
  }
  return (
    <p>
      {rate ? rateLabel(rate) : error || 'Kurs wird geladen …'}
      {' '}
      <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setDraft(rate ? rateText(rate.cnyPerEur) : '')}>ändern</button>
      {rate?.source === 'hand' && <> · <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={backToEzb}>EZB-Kurs nutzen</button></>}
    </p>
  );
}
