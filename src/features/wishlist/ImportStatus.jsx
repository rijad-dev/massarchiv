// Stand des einmaligen Auslesens nach dem Stern: läuft, fertig, ohne KI
// oder Fehler. Erneut ausgelesen wird nur auf Knopfdruck.

import React from 'react';
import { isImporting } from '../../../shared/wishlist.js';
import { shortDate } from '../../lib/format.js';

const BUSY_TEXT = {
  laedt: 'Liest das Album…',
  bilder: 'Speichert die Fotos…',
  freistellen: 'Stellt das Titelbild frei…',
  ki: 'KI liest Daten und Größentabelle…',
};

export default function ImportStatus({ entry, onRetry, aiReady = true, onSettings }) {
  const imp = entry.import;
  if (!imp) return null;

  if (isImporting(entry)) {
    return (
      <div className="mb-4 rounded-lg border border-line px-3 py-2.5" aria-live="polite">
        <div className="flex items-center justify-between gap-3 text-[14px]">
          <span>{BUSY_TEXT[imp.state]}{imp.step ? ` · ${imp.step}` : ''}</span>
          <span className="t-label text-ink-3">läuft</span>
        </div>
        <div className="skeleton mt-2 h-1.5 w-full" aria-hidden />
      </div>
    );
  }

  if (imp.state === 'fehler') {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-tight-tint px-3 py-2.5 text-[14px] text-tight" role="alert">
        <span>Auslesen fehlgeschlagen. {imp.error}</span>
        {onRetry && <button type="button" className="btn btn-sm" onClick={() => onRetry(entry)}>Erneut versuchen</button>}
      </div>
    );
  }

  if (imp.state === 'ohne-ki') {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2.5 text-[14px] text-ink-2">
        <span>{aiReady ? 'Fotos und Links sind da. Marke, Kategorie und Tabelle liest die KI auf Knopfdruck einmal aus.' : 'Fotos und Links sind da. Für Marke, Kategorie und Tabelle einen KI-Anbieter in den Einstellungen wählen.'}</span>
        {aiReady && onRetry && <button type="button" className="btn btn-sm" onClick={() => onRetry(entry)}>Jetzt auslesen</button>}
        {!aiReady && onSettings && <button type="button" className="btn btn-sm" onClick={onSettings}>Zu den Einstellungen</button>}
      </div>
    );
  }

  const cutoutNote = imp.cutout === 'fehler' ? <p className="mb-4 text-[13px] text-ink-3">Titelbild nicht freigestellt: {imp.cutoutError}</p> : null;
  if (imp.state === 'fertig' && imp.aiAt) {
    return (
      <>
        <p className="t-label mb-4 text-ink-3">Einmal ausgelesen{imp.model ? ` mit ${imp.model}` : ''} am {shortDate(imp.aiAt)}</p>
        {cutoutNote}
      </>
    );
  }
  return cutoutNote;
}
