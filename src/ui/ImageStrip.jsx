// Waagrecht wischbare Leiste mit allen Bildern eines Teils. Die Auswahl ist
// schwarz umrandet und rückt beim Wechsel ins Sichtfeld, und zwar nur
// waagrecht innerhalb der Leiste, damit das Panel selbst nicht springt.

import React, { useEffect, useRef } from 'react';

export default function ImageStrip({ images, current, onSelect, label = 'Bild' }) {
  const listRef = useRef(null);
  const first = useRef(true);

  useEffect(() => {
    const box = listRef.current;
    const el = box?.children[current];
    if (!box || !el) return;
    const quiet = first.current || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    first.current = false;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const behavior = quiet ? 'auto' : 'smooth';
    if (r.left < b.left) box.scrollBy({ left: r.left - b.left - 8, behavior });
    else if (r.right > b.right) box.scrollBy({ left: r.right - b.right + 8, behavior });
  }, [current, images.length]);

  if (images.length < 2) return null;
  return (
    <div ref={listRef} className="scroll-soft mt-2 flex snap-x gap-2 overflow-x-auto pb-1" data-lenis-prevent role="group" aria-label="Alle Bilder">
      {images.map((img, i) => (
        <button
          key={img.url}
          type="button"
          onClick={() => onSelect(i)}
          className={`h-14 w-14 shrink-0 snap-start overflow-hidden rounded-lg border bg-surface ${i === current ? 'border-ink shadow-[0_0_0_1px_var(--ink)]' : 'border-line'}`}
          aria-label={`${label} ${i + 1} von ${images.length}`}
          aria-current={i === current}
        >
          <img src={img.url} alt="" loading="lazy" className="h-full w-full object-contain p-0.5" />
        </button>
      ))}
    </div>
  );
}
