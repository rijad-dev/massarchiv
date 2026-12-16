// „+“ am Ende der Leiste: neuer Fund, auch per abgelegtem Bild.

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { isImageFile } from './files.js';

export default function AddTile({ onAdd, onDropFile, disabled }) {
  const [over, setOver] = useState(false);
  return (
    <div className="flex w-[216px] shrink-0 flex-col gap-2.5">
      <span className="t-label flex h-7 items-center text-ink-3">Weiterer Fund</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onAdd}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = [...(e.dataTransfer?.files ?? [])].find(isImageFile);
          if (file) onDropFile(file);
        }}
        className={`flex aspect-[9/16] w-full flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed text-ink-2 transition-colors disabled:opacity-40 ${over ? 'border-accent bg-accent-tint text-accent' : 'border-line-strong hover:border-ink hover:text-ink'}`}
      >
        <Plus size={28} strokeWidth={1.25} aria-hidden />
        <span className="text-[14px]">Fund hinzufügen</span>
        <span className="max-w-[16ch] text-center text-[12px] text-ink-3">oder ein Bild hierher ziehen</span>
      </button>
    </div>
  );
}
