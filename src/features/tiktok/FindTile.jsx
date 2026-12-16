// Ein Fund: Foto als Hintergrund, darunter der Shop-Link, auf der Folie die
// schräge Produktkarte. Ziehen auf der Karte verschiebt sie, Ziehen auf dem
// Foto den Ausschnitt; Pfeiltasten tun dasselbe in kleinen Schritten.
// Ein Klick vergrößert die Folie.

import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2, ImagePlus } from 'lucide-react';
import { W, H, clampCard, panFocus } from '../../../shared/tiktok/layout.js';
import SlideCanvas from './SlideCanvas.jsx';
import CardFields from './CardFields.jsx';
import { cardHit } from './logic.js';
import { imageSize } from './render.js';
import { isImageFile } from './files.js';

const DRAG_PX = 6;

function LinkField({ slide, onLink }) {
  const [value, setValue] = useState(slide.link?.input ?? '');
  const [busy, setBusy] = useState(false);
  const submit = async (text) => {
    const t = String(text ?? '').trim();
    if (!t || busy || t === slide.link?.input) return;
    setBusy(true);
    try {
      await onLink(slide.id, t);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); submit(value); }}>
      <label className="sr-only" htmlFor={`link-${slide.id}`}>Shop-Link für Fund</label>
      <input
        id={`link-${slide.id}`}
        className="input h-9 min-w-0 flex-1 text-[13px]"
        placeholder="Shop-Link einfügen"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onPaste={(e) => {
          const text = e.clipboardData?.getData('text');
          if (text && !value) {
            e.preventDefault();
            setValue(text.trim());
            submit(text);
          }
        }}
        aria-busy={busy}
      />
      <button type="submit" className="btn btn-sm h-9" disabled={busy || !value.trim()}>{busy ? '…' : 'OK'}</button>
    </form>
  );
}

export default function FindTile({ slide, index, count, target, onTarget, onChange, onRemove, onMove, onLink, onFile, onOpen, onOpenUrl }) {
  const [size, setSize] = useState(null);
  const [dragging, setDragging] = useState(null);
  const drag = useRef(null);
  const picker = useRef(null);
  const spec = { kind: 'find', image: slide.image, focus: slide.focus, link: slide.link, card: slide.card };
  const hasCard = Boolean(slide.link && slide.card);
  const targeted = target?.slideId === slide.id ? target.zone : null;

  useEffect(() => {
    let alive = true;
    if (slide.image) imageSize(slide.image).then((s) => { if (alive) setSize(s); });
    return () => { alive = false; };
  }, [slide.image]);

  const point = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, perPx: W / r.width };
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    const p = point(e);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { mode: hasCard && cardHit(p, slide.card) ? 'card' : 'pan', start: p, moved: false, card: slide.card, focus: slide.focus };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_PX * p.perPx) return;
      d.moved = true;
      setDragging(d.mode);
    }
    if (d.mode === 'card') onChange({ ...slide, card: { ...slide.card, ...clampCard({ x: d.card.x + dx / W, y: d.card.y + dy / H }) } });
    else if (size) onChange({ ...slide, focus: panFocus(d.focus, dx, dy, size) });
  };
  const onPointerUp = (e) => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (!d || d.moved) return;
    if (d.mode === 'card' && !slide.card?.photo) onTarget({ slideId: slide.id, zone: 'card' });
    else onOpen(spec, e.currentTarget);
  };
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Enter') { e.preventDefault(); onOpen(spec, e.currentTarget); return; }
    if (!dir) return;
    e.preventDefault();
    if (hasCard) onChange({ ...slide, card: { ...slide.card, ...clampCard({ x: slide.card.x + dir[0] * step, y: slide.card.y + dir[1] * step }) } });
    else if (size) onChange({ ...slide, focus: { x: Math.min(1, Math.max(0, slide.focus.x + dir[0] * step * 5)), y: Math.min(1, Math.max(0, slide.focus.y + dir[1] * step * 5)) } });
  };
  const onDrop = (e) => {
    e.preventDefault();
    const file = [...(e.dataTransfer?.files ?? [])].find(isImageFile);
    if (!file) return;
    const zone = slide.image && hasCard && !slide.card.photo && cardHit(point(e), slide.card) ? 'card' : 'bg';
    onFile(file, { slideId: slide.id, zone });
  };

  return (
    <figure className="flex w-[216px] shrink-0 flex-col gap-2.5">
      <figcaption className="flex h-7 items-center justify-between gap-1">
        <span className="t-label">Fund {index + 1}</span>
        <span className="flex items-center">
          <button type="button" className="btn btn-ghost h-7 w-7 justify-center px-0" onClick={() => onMove(slide.id, -1)} disabled={index === 0} aria-label={`Fund ${index + 1} nach links`}>
            <ChevronLeft size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button type="button" className="btn btn-ghost h-7 w-7 justify-center px-0" onClick={() => onMove(slide.id, 1)} disabled={index === count - 1} aria-label={`Fund ${index + 1} nach rechts`}>
            <ChevronRight size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button type="button" className="btn btn-ghost h-7 w-7 justify-center px-0 text-ink-3 hover:text-tight" onClick={() => onRemove(slide.id)} aria-label={`Fund ${index + 1} entfernen`}>
            <Trash2 size={14} strokeWidth={1.75} aria-hidden />
          </button>
        </span>
      </figcaption>

      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,.heic,.heif" className="sr-only" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f, { slideId: slide.id, zone: 'bg' }); }} />
      {slide.image ? (
        <div onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
          <SlideCanvas
            spec={spec}
            label={`Fund ${index + 1}: Foto${hasCard ? ' mit Produktkarte' : ''}`}
            className={targeted ? 'ring-2 ring-accent ring-offset-2' : ''}
            canvasProps={{
              tabIndex: 0,
              className: `block aspect-[9/16] h-auto w-full touch-none select-none outline-none ${dragging === 'card' ? 'cursor-grabbing' : 'cursor-grab'}`,
              onPointerDown, onPointerMove, onPointerUp, onPointerCancel: () => { drag.current = null; setDragging(null); }, onKeyDown,
              onFocus: () => onTarget({ slideId: slide.id, zone: hasCard && !slide.card.photo ? 'card' : 'bg' }),
            }}
          >
            {dragging === 'card' && (
              <>
                <span aria-hidden className="pointer-events-none absolute inset-y-0 right-[15%] border-l border-dashed border-white/90 mix-blend-difference" />
                <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[20%] border-t border-dashed border-white/90 mix-blend-difference" />
              </>
            )}
          </SlideCanvas>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => picker.current?.click()}
          onFocus={() => onTarget({ slideId: slide.id, zone: 'bg' })}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className={`flex aspect-[9/16] w-full flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed bg-surface px-4 text-center text-ink-2 transition-colors hover:border-ink hover:text-ink ${targeted ? 'border-accent text-accent' : 'border-line-strong'}`}
        >
          <ImagePlus size={26} strokeWidth={1.25} aria-hidden />
          <span className="text-[14px]">Foto für den Hintergrund</span>
          <span className="text-[12px] text-ink-3">hierher ziehen, mit Strg+V einfügen oder klicken</span>
        </button>
      )}

      <LinkField key={slide.link?.input ?? 'leer'} slide={slide} onLink={onLink} />
      {slide.link && slide.card && (
        <CardFields key={slide.link.input} slide={slide} targeted={targeted === 'card'} onChange={onChange} onFile={onFile} onTarget={onTarget} onOpenUrl={onOpenUrl} />
      )}
    </figure>
  );
}
