// Vorschau einer Folie im Format 9:16. Gezeichnet wird mit denselben
// Funktionen wie beim Export, nur kleiner.

import React, { useEffect, useRef } from 'react';
import { W, H } from '../../../shared/tiktok/layout.js';
import { paint } from './render.js';

export const PREVIEW_SCALE = 0.4;

export default function SlideCanvas({ spec, label, className = '', children, canvasProps = {} }) {
  const ref = useRef(null);
  const token = useRef(0);
  const key = JSON.stringify(spec);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const mine = ++token.current;
    paint(canvas, PREVIEW_SCALE, JSON.parse(key), { isCurrent: () => mine === token.current }).catch(() => {});
  }, [key]);

  return (
    <div className={`relative overflow-hidden rounded-[10px] border border-line bg-tile ${className}`}>
      <canvas
        ref={ref}
        width={W * PREVIEW_SCALE}
        height={H * PREVIEW_SCALE}
        role="img"
        aria-label={label}
        className="block aspect-[9/16] h-auto w-full touch-none select-none"
        {...canvasProps}
      />
      {children}
    </div>
  );
}
