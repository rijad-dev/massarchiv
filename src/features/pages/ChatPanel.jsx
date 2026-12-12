// Fragen an die KI, mit den berechneten Zahlen als Kontext. Die KI erklärt,
// rechnet aber keine Größen selbst (das macht die App).

import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { X, ArrowUp } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { api } from '../../lib/api.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { fitWindows } from '../../../shared/fit/model.js';
import { decisiveRegions, regionAxes, REGION_LABELS, isModeled, valueLabel } from '../../../shared/fit/feedback.js';
import { cm, garmentTitle } from '../../lib/format.js';

function buildContext(wardrobe, focus) {
  const lines = ['Komfortfenster aus der Garderobe:'];
  CATEGORIES.filter(isModeled).forEach((category) => {
    const w = fitWindows(wardrobe, category);
    const axis = decisiveRegions(category).flatMap((r) => regionAxes(r, category)).find((a) => w[a]);
    if (axis) lines.push(`- ${category}: ${REGION_LABELS[decisiveRegions(category)[0]]} ${cm(w[axis].lo)} bis ${cm(w[axis].hi)} (Ideal ${cm(w[axis].ideal)})`);
  });
  if (focus) {
    lines.push(`Ausgewähltes Teil: ${garmentTitle(focus)} (${focus.category}), Größe ${focus.ownedSize || focus.sizeText || 'unbekannt'}.`);
    Object.entries(focus.feedback ?? {}).forEach(([r, v]) => { if (Number.isInteger(v)) lines.push(`- ${REGION_LABELS[r]}: ${valueLabel(r, v)}`); });
  }
  return lines.join('\n');
}

export default function ChatPanel({ onClose }) {
  const { wardrobe, focusId, settings } = useArchive();
  const focus = wardrobe.find((g) => g.id === focusId);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const context = useMemo(() => buildContext(wardrobe, focus), [wardrobe, focus]);
  const list = useRef(null);

  const send = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/api/llm/chat', { messages: next.slice(-19), context }, { timeout: 180_000 });
      setMessages((m) => [...m, { role: 'assistant', content: r.text }]);
    } catch (err) {
      setError(err.message);
      setMessages(messages);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight }));
    }
  };

  return createPortal(
    <motion.aside
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', stiffness: 260, damping: 32 }}
      className="fixed inset-y-0 right-0 z-[60] flex w-full max-w-[420px] flex-col border-l border-line bg-surface"
      aria-label="Fragen"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <div className="t-h3">Fragen</div>
          <div className="text-[13px] text-ink-3">{focus ? `Zu: ${garmentTitle(focus)}` : 'Zu deiner Garderobe'} · KI</div>
        </div>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Schließen"><X size={18} strokeWidth={1.5} /></button>
      </div>
      <div ref={list} className="flex-1 space-y-3 overflow-y-auto px-5 py-4" data-lenis-prevent>
        {!settings?.llm?.provider && <p className="text-[14px] text-ink-3">Für Fragen braucht es einen KI-Anbieter (Einstellungen). Die Größenrechnung selbst funktioniert ohne.</p>}
        {messages.length === 0 && settings?.llm?.provider && <p className="text-[14px] text-ink-3">Zum Beispiel: Warum ist M bei diesem Pulli knapp? Oder: Welche Marken fallen bei mir groß aus?</p>}
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[88%] whitespace-pre-wrap rounded-card px-3.5 py-2.5 text-[15px] ${m.role === 'user' ? 'ml-auto bg-ink text-white' : 'bg-canvas'}`}>{m.content}</div>
        ))}
        {busy && <div className="skeleton h-12 w-2/3" />}
        {error && <p className="text-[14px] text-tight" role="alert">{error}</p>}
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-line p-4">
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Frage stellen" aria-label="Frage" disabled={!settings?.llm?.provider} />
        <button type="submit" className="btn btn-accent btn-icon" disabled={!input.trim() || busy} aria-label="Senden"><ArrowUp size={17} strokeWidth={1.75} /></button>
      </form>
    </motion.aside>,
    document.body,
  );
}
