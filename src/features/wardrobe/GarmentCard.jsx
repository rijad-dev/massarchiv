// Karte im Raster: Bild auf weißer Fläche (Freisteller verschmelzen mit der
// Karte), Passform-Badge, dann drei Zeilen fester Höhe: Name, Marke und Größe,
// Leitmaß. So schließen alle Karten einer Reihe bündig ab.
// Ausgewählt: schwarzer Rahmen. Neu hinzugefügt: blauer Rahmen mit „Neu“.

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

const RING = {
  selected: '0 0 0 2px var(--ink)',
  highlight: '0 0 0 2px var(--accent)',
  none: '0 0 0 0 rgba(0,0,0,0)',
};

const GarmentCard = forwardRef(function GarmentCard({ garment, selected, highlight, onSelect, index = 0, badge, meta, busy = false, actions = null }, ref) {
  const fit = badge ?? fitBadge(garment);
  const img = coverImage(garment);
  const review = meta === undefined && needsReview(garment).length > 0;
  const ring = selected ? RING.selected : highlight ? RING.highlight : RING.none;
  return (
    <motion.article
      ref={ref}
      layout
      initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)', boxShadow: ring }}
      exit={{ opacity: 0, scale: 0.97, filter: 'blur(4px)' }}
      whileHover={{ y: -3 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1], delay: Math.min(index, 12) * 0.035, boxShadow: { duration: 0.2 }, y: { type: 'spring', stiffness: 380, damping: 30 } }}
      className="group relative cursor-pointer rounded-card bg-surface p-2.5"
      onClick={() => onSelect(garment.id)}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(garment.id); } }}
      tabIndex={0}
      aria-label={[garment.brand, garment.name].filter(Boolean).join(' ') || 'Teil'}
      aria-pressed={selected}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-[9px] bg-surface">
        {img ? (
          <img
            src={img}
            alt=""
            loading="lazy"
            draggable={false}
            className="skew-media h-full w-full object-contain p-5 transition-transform duration-700 ease-out group-hover:scale-[1.035]"
          />
        ) : (
          <GarmentPlaceholder garment={garment} />
        )}
        {busy && <div className="skeleton absolute inset-0 rounded-none opacity-70" aria-hidden />}
        {/* Weißer Grund unter dem getönten Chip: lesbar auch auf Fotos. */}
        <span className="absolute left-2.5 top-2.5 rounded-md bg-surface"><FitChip group={fit.group} label={fit.label} /></span>
        {highlight && !selected && <span className="t-label absolute bottom-2.5 left-2.5 rounded-md bg-accent px-2 py-1 text-white">Neu</span>}
        {actions ? (
          <div className="card-actions absolute right-2 top-2 flex gap-1.5">{actions}</div>
        ) : (
          review && <span className="t-label absolute right-2.5 top-2.5 rounded-md bg-surface px-2 py-1 text-accent">Prüfen</span>
        )}
      </div>
      <div className="px-1.5 pb-1 pt-3">
        <div className="h-5 truncate text-[15px] leading-5">{garment.name || garment.brand || 'Ohne Namen'}</div>
        <div className="t-mono mt-1.5 flex h-4 items-center justify-between gap-3 text-[12px] leading-4 text-ink-2">
          <span className="truncate">{garment.brand}</span>
          <span className="shrink-0">{garment.ownedSize || garment.sizeText || ''}</span>
        </div>
        <div className="t-mono mt-1 h-4 truncate text-[12px] leading-4 text-ink-3">{meta ?? leadText(garment)}</div>
      </div>
    </motion.article>
  );
});

export default GarmentCard;
