// Vollflächiges Menü im GoldFront-Stil: große Einträge, beim Überfahren
// treten die anderen zurück.

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { ArrowRight, X } from 'lucide-react';
import { useScrollLock } from '../../app/scroll.js';

export default function MenuOverlay({ items, onNavigate, onClose }) {
  useScrollLock(true);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[60] flex flex-col bg-canvas"
      initial={{ clipPath: 'inset(0 0 100% 0)' }}
      animate={{ clipPath: 'inset(0 0 0% 0)' }}
      exit={{ clipPath: 'inset(0 0 100% 0)' }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      role="dialog"
      aria-modal="true"
      aria-label="Menü"
    >
      <div className="flex h-[var(--header-h)] items-center justify-between px-4">
        <span className="t-label text-ink-2">[M] Menü</span>
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Schließen <X size={16} strokeWidth={1.5} />
        </button>
      </div>
      <nav className="dim-group mt-auto flex flex-col px-4 pb-10" aria-label="Menü">
        {items.map((item, i) => (
          <motion.button
            key={item.route}
            type="button"
            className="dim-item group flex items-center justify-between border-t border-line py-4 text-left"
            onClick={() => { onNavigate(item.route); onClose(); }}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 + i * 0.05, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          >
            <span className="flex items-baseline gap-4">
              <span className="t-label w-8 text-ink-3">{String(i + 1).padStart(2, '0')}</span>
              <span className="t-h1">{item.label}</span>
              {item.count !== undefined && <sup className="t-mono text-sm text-ink-3">{item.count}</sup>}
            </span>
            <ArrowRight size={28} strokeWidth={1.25} className="transition-transform duration-300 group-hover:translate-x-1" />
          </motion.button>
        ))}
      </nav>
    </motion.div>,
    document.body,
  );
}
