// doppel.fit für ein Teil der Wunschliste, in der App und im Fensterstil der
// Leinwand: steigt aus dem Panel auf, oben Schließen, Neu laden, Name mit
// Bildanzahl und „In Chrome öffnen“ (der eingestellte Browser). Liest die
// Erweiterung die Anzahl ab, wird sie am Teil gespeichert.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, RotateCw, ArrowUpRight } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import SheetWindow from '../../ui/SheetWindow.jsx';
import ExternalLink from '../../ui/ExternalLink.jsx';
import DoppelFrame from './DoppelFrame.jsx';
import { doppelUrl } from '../../../shared/doppel.js';
import { formatCount } from '../../lib/format.js';
import { openLabel } from '../../lib/external.js';

const barButton = 'grid h-9 w-9 shrink-0 place-items-center rounded-[9px] text-ink transition-colors hover:bg-[rgba(255,255,255,0.7)]';

export default function DoppelWindow({ entry, rect, onClose }) {
  const { saveDoppelCount, settings } = useArchive();
  const url = doppelUrl(entry.links);
  const frame = useRef(null);
  const [count, setCount] = useState(entry.doppel?.count ?? null);
  const name = entry.name || entry.brand || 'Teil';

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onCount = useCallback((n) => {
    setCount(n);
    saveDoppelCount(entry, n);
  }, [entry, saveDoppelCount]);

  return (
    <SheetWindow rect={rect} label={`doppel.fit: ${name}`}>
      <div className="flex items-center gap-0.5 px-2 pb-2 pt-1">
        <button type="button" className={barButton} onClick={onClose} aria-label="Schließen" title="Schließen"><X size={18} strokeWidth={1.5} /></button>
        <span className="mx-1 h-5 w-px bg-[rgba(11,11,11,0.12)]" aria-hidden />
        <button type="button" className={barButton} onClick={() => frame.current?.reload()} aria-label="Neu laden" title="Neu laden"><RotateCw size={16} strokeWidth={1.5} /></button>
        <div className="min-w-0 flex-1 px-2">
          <div className="truncate text-[15px] leading-tight">doppel.fit</div>
          <div className="t-mono truncate text-[11px] text-ink-2">{name}{count !== null ? ` · ${formatCount(count)} QC-Bilder` : ''}</div>
        </div>
        {url && (
          <ExternalLink href={url} className="btn btn-sm shrink-0 bg-[rgba(255,255,255,0.75)]" title="Mit deiner Anmeldung bei doppel.fit">
            {openLabel(settings)} <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden />
          </ExternalLink>
        )}
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-[14px] bg-surface shadow-[0_1px_0_rgba(255,255,255,0.8),0_0_0_1px_rgba(11,11,11,0.06)]">
        {url ? (
          <DoppelFrame ref={frame} url={url} refKey={`wish:${entry.id}`} onCount={onCount} />
        ) : (
          <p className="p-6 text-[15px] text-ink-2">Dieses Teil hat keinen Taobao-, Weidian- oder 1688-Link. Ohne ihn findet doppel.fit nichts.</p>
        )}
      </div>
    </SheetWindow>
  );
}
