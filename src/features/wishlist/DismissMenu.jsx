// „Will ich nicht“: Gründe sind freiwillig, ein Tipp auf „Aussortieren“
// reicht. Die Gründe tauchen später als Filter in „Aussortiert“ auf.

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { DISMISS_REASONS } from '../../../shared/wishlist.js';

export default function DismissMenu({ onDismiss, onCancel }) {
  const [reasons, setReasons] = useState([]);
  const [note, setNote] = useState('');
  const toggle = (key) => setReasons((r) => (r.includes(key) ? r.filter((x) => x !== key) : [...r, key]));

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-card border border-line bg-canvas p-4"
    >
      <div className="t-label text-ink-2">Warum nicht? Freiwillig</div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Gründe">
        {Object.entries(DISMISS_REASONS).map(([key, label]) => {
          const on = reasons.includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(key)}
              className={`btn btn-sm transition-colors ${on ? 'border-ink bg-ink text-white' : ''}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <input
        className="input mt-3 h-9"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Notiz, z. B. Schritt zu tief…"
        aria-label="Notiz zum Aussortieren"
        maxLength={500}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-dark" onClick={() => onDismiss(reasons, note)}>Aussortieren</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
      </div>
    </motion.div>
  );
}
