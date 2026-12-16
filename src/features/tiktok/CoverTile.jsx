// Cover: Farbe, schräger weißer Kasten, Promi. Würfeln verbraucht nichts.

import React from 'react';
import { Palette, Shuffle, RotateCw } from 'lucide-react';
import SlideCanvas from './SlideCanvas.jsx';

export default function CoverTile({ cover, promi, person, onReroll, onOpen, onShowPromis }) {
  const state = cover.promi?.state;
  const spec = { kind: 'cover', color: cover.color.hex, angle: cover.angle, promiUrl: state === 'fertig' ? promi?.cutout ?? null : null };
  const credit = promi?.source === 'wikimedia' ? promi.credit : null;

  return (
    <figure className="flex w-[216px] shrink-0 flex-col gap-2.5">
      <figcaption className="flex h-7 items-center justify-between gap-2">
        <span className="t-label">Cover</span>
        <span className="t-mono text-[12px] text-ink-3">{cover.color.hex}</span>
      </figcaption>
      <button type="button" className="block rounded-[11px] text-left outline-offset-2" onClick={(e) => onOpen(spec, e.currentTarget)} aria-label="Cover groß ansehen">
        <SlideCanvas spec={spec} label={`Cover in ${cover.color.name}`}>
          {state === 'suche' && (
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-lg bg-surface/95 px-3 py-2 text-[13px]" role="status">
              <span className="skeleton h-2 w-2 rounded-full" aria-hidden />
              Suche einen Promi …
            </div>
          )}
        </SlideCanvas>
      </button>
      <div className="grid gap-0.5 text-[13px]">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-3.5 w-3.5 rounded-[4px] border border-line" style={{ background: cover.color.hex }} />
          {cover.color.name}
        </span>
        <span className="text-ink-2">
          {state === 'fertig' ? person?.name ?? 'Promi' : state === 'suche' ? 'Promi wird gesucht' : 'Noch kein Promi'}
          {state === 'fertig' && promi?.source === 'wikimedia' && <span className="text-ink-3"> · Wikimedia</span>}
        </span>
        {credit && <span className="text-[12px] leading-snug text-ink-3">Foto: {credit.artist || 'unbekannt'}, {credit.license}</span>}
      </div>
      {state === 'fehler' && (
        <p className="text-[13px] leading-snug text-tight">
          {cover.promi.error}{' '}
          <button type="button" className="underline underline-offset-2" onClick={onShowPromis}>Zu den Promis</button>
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-sm" onClick={() => onReroll('farbe')}>
          <Palette size={14} strokeWidth={1.75} aria-hidden /> Farbe
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onReroll('promi')} disabled={state === 'suche'}>
          <Shuffle size={14} strokeWidth={1.75} aria-hidden /> Promi
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onReroll('winkel')}>
          <RotateCw size={14} strokeWidth={1.75} aria-hidden /> Neigung
        </button>
      </div>
    </figure>
  );
}
