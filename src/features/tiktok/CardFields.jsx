// Felder der Produktkarte unter einem Fund: Shop, Preis, Titel und, wenn der
// Shop Maßarchiv nicht hineinlässt, der Weg über den Browser plus Screenshot.

import React, { useRef, useState } from 'react';
import { ExternalLink, RotateCw, X } from 'lucide-react';
import { randomCardAngle } from '../../../shared/tiktok/layout.js';
import { MAX_TITLE } from '../../../shared/tiktok/schema.js';
import { SHOP_STYLE } from './logic.js';

const SOURCE = { wunschliste: 'von der Wunschliste', weidian: 'von Weidian', hand: 'von Hand' };
const round1 = (n) => Math.round(n * 10) / 10;

function parsePrice(text) {
  const n = Number(String(text).replace(/[¥\s]/g, '').replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100) / 100;
}

export default function CardFields({ slide, targeted, onChange, onFile, onTarget, onOpenUrl }) {
  const { card, link } = slide;
  const style = SHOP_STYLE[link.shop] ?? SHOP_STYLE.taobao;
  const [priceText, setPriceText] = useState(card.price ?? '');
  const picker = useRef(null);
  const needsPhoto = !card.photo;
  const setCard = (patch) => onChange({ ...slide, card: { ...card, ...patch } });

  return (
    <div className="grid gap-2 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <span className="rounded-[5px] px-1.5 py-0.5 text-[12px] text-white" style={{ background: style.color }}>{style.badge}</span>
          <span>{style.name}</span>
        </span>
        <span className="text-[12px] text-ink-3">{SOURCE[card.source] ?? ''}</span>
      </div>

      {needsPhoto && (
        <div className={`grid gap-1.5 rounded-lg border p-2.5 ${targeted ? 'border-accent bg-accent-tint' : 'border-line bg-surface'}`}>
          <p className="leading-snug text-ink-2">
            {card.source === 'hand' ? `${style.name} lässt Maßarchiv nicht hinein. ` : ''}
            Produktfoto als Screenshot (Win+Umschalt+S), dann hier Strg+V.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {card.source === 'hand' && (
              <button type="button" className="btn btn-sm" onClick={() => onOpenUrl(link.input)}>
                <ExternalLink size={13} strokeWidth={1.75} aria-hidden /> Im Browser öffnen
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => { onTarget({ slideId: slide.id, zone: 'card' }); picker.current?.click(); }}>Foto wählen</button>
          </div>
        </div>
      )}
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,.heic,.heif" className="sr-only" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f, { slideId: slide.id, zone: 'card' }); }} />

      <div className="grid grid-cols-[84px_1fr] gap-1.5">
        <label className="sr-only" htmlFor={`preis-${slide.id}`}>Preis in Yuan</label>
        <div className="relative">
          <span aria-hidden className="t-mono pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3">¥</span>
          <input
            id={`preis-${slide.id}`}
            className="input t-mono h-9 w-full pl-6 text-[13px]"
            inputMode="decimal"
            placeholder="Preis"
            value={priceText}
            onChange={(e) => {
              setPriceText(e.target.value);
              setCard({ price: parsePrice(e.target.value) });
            }}
          />
        </div>
        <label className="sr-only" htmlFor={`titel-${slide.id}`}>Titel auf der Karte</label>
        <input
          id={`titel-${slide.id}`}
          className="input h-9 min-w-0 text-[13px]"
          placeholder="Titel, kurz"
          maxLength={MAX_TITLE}
          value={card.title}
          onChange={(e) => setCard({ title: e.target.value })}
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-sm" onClick={() => setCard({ angle: round1(randomCardAngle()) })}>
          <RotateCw size={13} strokeWidth={1.75} aria-hidden /> Neigung
        </button>
        {card.photo && (
          <button type="button" className="btn btn-sm" onClick={() => { onTarget({ slideId: slide.id, zone: 'card' }); picker.current?.click(); }}>Foto ändern</button>
        )}
        <button type="button" className="btn btn-sm btn-ghost text-ink-3" onClick={() => onChange({ ...slide, link: null, card: null })}>
          <X size={13} strokeWidth={1.75} aria-hidden /> Link weg
        </button>
      </div>
    </div>
  );
}
