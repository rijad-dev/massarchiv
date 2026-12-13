// Knopf „Freistellen“: entfernt den Hintergrund eines Bildes (lokal, auf der
// GPU). Erscheint nur, wenn das Freistellen eingerichtet ist und das Bild noch
// kein Freisteller ist. compact: nur die Schere, für die Bildkacheln.

import React, { useState } from 'react';
import { Scissors } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useCutoutStatus } from '../../lib/cutout.js';

export default function CutoutButton({ kind, entity, image, onDone, compact = false }) {
  const status = useCutoutStatus();
  const { cutoutImage } = useArchive();
  const [busy, setBusy] = useState(false);
  if (!status?.available || !image?.url || image.kind === 'freigestellt') return null;

  const run = async (e) => {
    e.stopPropagation();
    setBusy(true);
    const saved = await cutoutImage(kind, entity, image.url);
    setBusy(false);
    if (saved) onDone?.(saved);
  };

  if (compact) {
    return (
      <button type="button" className="btn btn-sm btn-icon" onClick={run} disabled={busy} aria-busy={busy} aria-label="Freistellen" title="Hintergrund entfernen">
        <Scissors size={14} strokeWidth={1.5} className={busy ? 'animate-pulse' : ''} aria-hidden />
      </button>
    );
  }

  return (
    <button type="button" className="btn btn-sm" onClick={run} disabled={busy} aria-busy={busy} title="Hintergrund entfernen">
      <Scissors size={14} strokeWidth={1.5} className={busy ? 'animate-pulse' : ''} aria-hidden />
      {busy ? 'Stellt frei …' : 'Freistellen'}
    </button>
  );
}
