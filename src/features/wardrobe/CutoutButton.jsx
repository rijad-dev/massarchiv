// Knopf „Freistellen“ über dem Hauptbild: entfernt den Hintergrund des
// gezeigten Bildes (lokal, auf der GPU). Erscheint nur, wenn das Freistellen
// eingerichtet ist und das Bild noch kein Freisteller ist.

import React, { useState } from 'react';
import { Scissors } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useCutoutStatus } from '../../lib/cutout.js';

export default function CutoutButton({ kind, entity, image, onDone }) {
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

  return (
    <button type="button" className="btn btn-sm" onClick={run} disabled={busy} aria-busy={busy} title="Hintergrund entfernen">
      <Scissors size={14} strokeWidth={1.5} className={busy ? 'animate-pulse' : ''} aria-hidden />
      {busy ? 'Stellt frei …' : 'Freistellen'}
    </button>
  );
}
