// Karte im Raster: Bild auf grauer Kachel, Passform-Badge, Name, Marke,
// Größe und Leitmaß. Neue Teile pulsieren kurz in Blau.

import React, { forwardRef } from 'react';
import { motion } from 'motion/react';
import { FitChip } from '../../ui/parts.jsx';
import { fitBadge, leadText, coverImage } from './garment.js';
import { needsReview } from '../../../shared/filter.js';

// Ohne Foto: Farbtupfer des Teils (leer, wenn keine Farbe bekannt) und die
// Kategorie. Sagt mehr als ein Symbol, das für Gürtel und Schuhe nicht passt.
export function GarmentPlaceholder({ garment, compact = false }) {
  const color = garment.colors?.[0];
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-ink-3">
      <span
        className={`${compact ? 'h-9 w-9' : 'h-14 w-14'} rounded-full border ${color ? 'border-line' : 'border-line-strong'}`}
        style={color ? { background: color } : undefined}
        aria-hidden
      />
      <span className="t-label">{garment.category || 'Ohne Kategorie'}</span>
    </div>
  );
}

const GarmentCard = forwardRef(function GarmentCard({ garment, selected, highlight, onSelect, index = 0, badge, meta, busy = false }, ref) {
  const fit = badge ?? fitBadge(garment);
  const img = coverImage(garment);
  const review = meta === undefined && needsReview(garment).length > 0;
  return (
    <motion.article
      ref={ref}
      layout
      initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 0.97, filter: 'blur(4px)' }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1], delay: Math.min(index, 12) * 0.035 }}
      className={`group relative cursor-pointer rounded-card border bg-surface p-2.5 transition-colors duration-300 ${selected ? 'border-accent shadow-[0_0_0_1px_var(--accent)]' : 'border-line hover:border-line-strong'}`}
      style={highlight ? { animation: 'pulse-ring 1.1s ease-out 3' } : undefined}
      onClick={() => onSelect(garment.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(garment.id); } }}
      tabIndex={0}
      aria-label={[garment.brand, garment.name].filter(Boolean).join(' ') || 'Teil'}
      aria-pressed={selected}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-[9px] bg-tile">
        {img ? (
          <img
            src={img}
            alt=""
            loading="lazy"
            draggable={false}
            className="skew-media h-full w-full object-contain p-5 mix-blend-multiply transition-transform duration-700 ease-out group-hover:scale-[1.035]"
          />
        ) : (
          <GarmentPlaceholder garment={garment} />
        )}
        {busy && <div className="skeleton absolute inset-0 rounded-none opacity-70" aria-hidden />}
        {/* Weißer Grund unter dem getönten Chip: lesbar auch auf Fotos. */}
        <span className="absolute left-2.5 top-2.5 rounded-md bg-surface"><FitChip group={fit.group} label={fit.label} /></span>
        {review && <span className="t-label absolute right-2.5 top-2.5 rounded-md bg-surface px-2 py-1 text-accent">Prüfen</span>}
      </div>
      <div className="px-1.5 pb-1 pt-3">
        <div className="truncate text-[15px] leading-tight">{garment.name || garment.brand || 'Ohne Namen'}</div>
        <div className="t-mono mt-1.5 flex items-center justify-between gap-3 text-[12px] text-ink-2">
          <span className="truncate">{garment.brand || ' '}</span>
          <span className="shrink-0">{garment.ownedSize || garment.sizeText || ''}</span>
        </div>
        <div className="t-mono mt-1 h-4 truncate text-[12px] text-ink-3">{meta ?? leadText(garment)}</div>
      </div>
    </motion.article>
  );
});

export default GarmentCard;
