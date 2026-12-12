// Toast-Pille oben (wie im NoviQ-Video): kurze Bestätigung, optional mit
// „Rückgängig“. Fehler bleiben länger stehen.

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, AlertCircle } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);

  // Mit `key` ersetzt ein Toast seinen Vorgänger statt sich zu stapeln: so gibt
  // es pro Teil nur ein „Rückgängig“, und das gilt der letzten Änderung.
  const show = useCallback((text, { action, tone = 'ok', duration, key } = {}) => {
    const id = key ? `key:${key}` : Math.random().toString(36).slice(2);
    clearTimeout(timers.current.get(id));
    setToasts((list) => [...list.filter((t) => t.id !== id).slice(-2), { id, text, action, tone }]);
    const ms = duration ?? (tone === 'error' ? 7000 : action ? 6000 : 3200);
    timers.current.set(id, setTimeout(() => dismiss(id), ms));
    return id;
  }, [dismiss]);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex flex-col items-center gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              className="pointer-events-auto flex items-center gap-3 rounded-pill bg-ink px-4 py-2.5 text-[15px] text-white shadow-[0_12px_30px_-12px_rgba(11,11,11,0.45)]"
              role={t.tone === 'error' ? 'alert' : 'status'}
            >
              {t.tone === 'error' ? <AlertCircle size={16} strokeWidth={1.5} /> : <Check size={16} strokeWidth={1.5} />}
              <span>{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  className="ml-1 rounded-md px-2 py-1 text-white/80 underline-offset-4 hover:text-white hover:underline"
                  onClick={() => { t.action.onClick(); dismiss(t.id); }}
                >
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
