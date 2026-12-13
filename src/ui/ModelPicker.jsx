// Modellwahl fürs Auslesen: Liste live vom Anbieter (mit gespeichertem Key)
// oder bekannte Modelle, eingestuft nach Nutzen fürs Tabellenlesen, mit
// Kosten pro Teil und einem Satz Begründung. Ein eigener Name bleibt möglich.

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Check, Search } from 'lucide-react';
import { api } from '../lib/api.js';
import { TIER_LABELS } from '../../shared/llm-catalog.js';
import { shortDate } from '../lib/format.js';

const TIER_STYLE = {
  empfohlen: 'bg-accent text-white',
  guenstig: 'fit-passt',
  lokal: 'fit-passt',
  reserve: 'fit-offen',
  teuer: 'fit-weit',
  weitere: 'fit-offen',
  'ohne-bilder': 'fit-offen',
  abgeschaltet: 'fit-eng',
};

const ONE_DECIMAL = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
// Suchfeld nur am Rechner automatisch fokussieren (mobil öffnet sonst die Tastatur).
const finePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;

export function costText(m) {
  if (!m) return '';
  if (m.cents === 0) return 'kostenlos';
  if (m.cents === null || m.cents === undefined) return 'Preis unbekannt';
  return m.cents < 0.1 ? '≈ < 0,1 Cent pro Teil' : `≈ ${ONE_DECIMAL.format(m.cents)} Cent pro Teil`;
}

function Badge({ tier }) {
  return <span className={`chip shrink-0 ${TIER_STYLE[tier] ?? 'fit-offen'}`}>{TIER_LABELS[tier] ?? tier}</span>;
}

export default function ModelPicker({ provider, value, onChange, placeholder, refreshKey, needsVision = true, label = 'Modell' }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState('');
  const ref = useRef(null);
  const id = useId();

  useEffect(() => {
    let alive = true;
    api.get(`/api/llm/models?provider=${encodeURIComponent(provider)}`)
      .then((r) => { if (alive) setList(r); })
      .catch((e) => { if (alive) setList({ source: 'fehler', error: e.message, models: [] }); });
    return () => { alive = false; };
  }, [provider, refreshKey]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const models = useMemo(() => list?.models ?? [], [list]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? models.filter((m) => m.id.toLowerCase().includes(q)) : models;
  }, [models, query]);
  const current = value || placeholder || '';
  const info = models.find((m) => m.id === current);
  const missing = list?.source === 'live' && current && !info;
  const blocked = (m) => m.tier === 'abgeschaltet' || (needsVision && m.tier === 'ohne-bilder');

  const choose = (modelId) => {
    onChange(modelId);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={ref} className="field relative">
      <span className="t-label text-ink-2" id={`${id}-l`}>{label}</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-l`}
        onClick={() => setOpen((o) => !o)}
        className="input flex h-auto min-h-10 items-center justify-between gap-3 py-2 text-left"
      >
        <span className="min-w-0">
          <span className="t-mono block truncate text-[14px]">{current || 'Modell wählen'}{!value && placeholder ? ' (Standard)' : ''}</span>
          {info && <span className="block text-[12px] text-ink-3">{costText(info)}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {info && <Badge tier={info.tier} />}
          <ChevronDown size={16} strokeWidth={1.5} className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {missing && <span className="text-[13px] text-loose">Dein Konto bietet dieses Modell nicht (mehr) an. Bitte eines aus der Liste wählen.</span>}
      {info?.tier === 'abgeschaltet' && <span className="text-[13px] text-tight">Dieses Modell ist abgeschaltet. Bitte ein anderes wählen.</span>}

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-card border border-line bg-surface shadow-[0_18px_40px_-18px_rgba(11,11,11,0.25)] sm:min-w-[520px]"
          >
            <div className="border-b border-line p-3">
              <p className="text-[12px] text-ink-3">
                {list?.source === 'live' ? 'Live von deinem Konto. ' : 'Bekannte Modelle. Mit gespeichertem Key siehst du genau die deines Kontos. '}
                Preise laut Anbieter, Stand {list?.date ? shortDate(`${list.date}T12:00:00Z`) : '–'}; Schätzung für ein typisches Album.
              </p>
              {list?.error && <p className="mt-1 text-[12px] text-tight">{list.error}</p>}
              <label className="relative mt-2 block">
                <Search size={14} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input className="input h-9 pl-8 text-[14px]" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Modell suchen…" aria-label="Modell suchen" autoComplete="off" spellCheck={false} autoFocus={finePointer()} />
              </label>
            </div>
            <ul role="listbox" aria-labelledby={`${id}-l`} className="scroll-soft max-h-[360px] overflow-y-auto overscroll-contain p-1.5" data-lenis-prevent>
              {!list && <li className="skeleton m-2 h-12" aria-hidden />}
              {list && shown.length === 0 && <li className="px-3 py-4 text-[14px] text-ink-3">Kein Modell gefunden.</li>}
              {shown.map((m) => {
                const off = blocked(m);
                const selected = m.id === current;
                return (
                  <li key={m.id} role="option" aria-selected={selected} aria-disabled={off}>
                    <button
                      type="button"
                      disabled={off}
                      onClick={() => choose(m.id)}
                      className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-lg px-3 py-2.5 text-left transition-colors ${selected ? 'bg-canvas shadow-[inset_2px_0_0_var(--ink)]' : 'hover:bg-canvas'} disabled:opacity-45 disabled:hover:bg-transparent`}
                    >
                      <span className="t-mono flex items-center gap-2 truncate text-[14px]" translate="no">{selected && <Check size={14} strokeWidth={1.75} className="shrink-0 text-ink" />}{m.id}</span>
                      <Badge tier={m.tier} />
                      <span className="text-[13px] text-ink-2">{m.note}{m.shutdown && m.tier !== 'abgeschaltet' ? ` Läuft am ${shortDate(`${m.shutdown}T12:00:00Z`)} aus.` : ''}</span>
                      <span className="t-mono self-start text-[12px] text-ink-3">{costText(m)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { choose(custom.trim()); setCustom(''); } }}>
              <input className="input t-mono h-9 text-[13px]" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Anderes Modell eintippen…" aria-label="Anderes Modell eintippen" maxLength={120} spellCheck={false} autoComplete="off" />
              <button type="submit" className="btn btn-sm" disabled={!custom.trim()}>Übernehmen</button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
