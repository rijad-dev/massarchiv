import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Vollbild-Anzeige eines Bildes. Liegt über allem (z-[70] > Modal z-50, Toast z-60).
// Schließen per Klick auf den Hintergrund, X-Button oder ESC. Der ESC-Listener
// läuft in der Capture-Phase mit stopImmediatePropagation, damit in einem Dialog
// nicht gleichzeitig der Modal-ESC feuert und den darunterliegenden Dialog schließt.
export default function Lightbox({ src, alt = '', onClose }) {
  useEffect(() => {
    if (!src) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [src, onClose]);

  if (!src) return null;

  // Über ein Portal an document.body — so kann kein transformierter Vorfahr
  // (z. B. animate-scale-up am Dialog-Panel) das fixed-Overlay einsperren.
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-8 bg-black/85 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bild in Vollbild"
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 text-white/80 hover:text-white bg-black/40 hover:bg-black/70 rounded-full p-2 transition-colors"
        title="Schließen (Esc)"
        type="button"
      >
        <X size={22} />
      </button>
      <img
        src={src}
        alt={alt}
        className="max-w-full max-h-full object-contain rounded-sm shadow-2xl select-none"
        onClick={e => e.stopPropagation()}
      />
    </div>,
    document.body
  );
}
