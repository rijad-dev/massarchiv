// Versand-Fenster: zeigt den echten Versandrechner eines Agenten in Maßarchiv
// (eingebettet, wo der Agent das erlaubt, sonst ein Knopf für den Browser).
// Oben stehen Gewicht und Paketmaße des Hauls zum Kopieren. Maßarchiv liest
// beim Agenten nichts aus und trägt nichts ein: Die Rechner übernehmen keine
// Werte von außen, und ihre Schnittstellen sind gegen Abrufe geschützt.

import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, X, ChevronDown, Check, Star } from 'lucide-react';
import SheetWindow from '../../ui/SheetWindow.jsx';
import { useToast } from '../../app/toast.jsx';
import { api } from '../../lib/api.js';
import { AGENTS, agentById } from '../../../shared/agents.js';

const DIMS = [['length', 'Länge'], ['width', 'Breite'], ['height', 'Höhe']];
const grams = (g) => `${new Intl.NumberFormat('de-DE').format(g)} g`;

function CopyChip({ label, value, onCopy }) {
  return (
    <button type="button" className="btn btn-sm gap-1.5" onClick={() => onCopy(value, label)} title={`${label} kopieren`}>
      <span className="text-ink-2">{label}</span>
      <span className="t-mono">{value}</span>
      <Copy size={13} strokeWidth={1.5} aria-hidden />
    </button>
  );
}

function BoxEditor({ box, onSave, onDone }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(DIMS.map(([k]) => [k, box?.[k] ? String(box[k]) : ''])));
  const commit = (e) => {
    e.preventDefault();
    const values = DIMS.map(([k]) => draft[k].trim());
    if (values.every((v) => !v)) {
      onSave(null);
      onDone();
      return;
    }
    const nums = values.map(Number);
    if (!nums.every((n) => Number.isInteger(n) && n >= 1 && n <= 200)) return;
    onSave(Object.fromEntries(DIMS.map(([k], i) => [k, nums[i]])));
    onDone();
  };
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={commit}>
      {DIMS.map(([k, label]) => (
        <label key={k} className="flex items-center gap-1 text-[13px] text-ink-2">
          {label}
          <input className="input t-mono h-8 w-16" inputMode="numeric" value={draft[k]} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} aria-label={`${label} in cm`} />
        </label>
      ))}
      <span className="text-[13px] text-ink-3">cm</span>
      <button type="submit" className="btn btn-sm btn-dark">Übernehmen</button>
    </form>
  );
}

export default function ShippingWindow({ rect, weightG, box, agentId, onClose, onSetDefault, onSaveBox }) {
  const toast = useToast();
  const [agent, setAgent] = useState(() => agentById(agentId) ?? AGENTS[0]);
  const [checked, setChecked] = useState(null);
  const [listOpen, setListOpen] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [editBox, setEditBox] = useState(false);

  const live = checked?.find((a) => a.id === agent.id);
  const embed = live ? live.frameable : agent.embed;

  // Esc schließt, solange der Fokus nicht im fremden Rechner steckt.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (listOpen) setListOpen(false);
      else onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, listOpen]);

  // Die anderen Agenten werden erst geprüft, wenn die Auswahl aufgeht.
  const toggleList = async () => {
    setListOpen((o) => !o);
    if (checked || loadingList) return;
    setLoadingList(true);
    try {
      setChecked((await api.get('/api/shipping/agents', { timeout: 30_000 })).agents);
    } catch {
      setChecked([]);
    } finally {
      setLoadingList(false);
    }
  };

  const choose = (next) => {
    setListOpen(false);
    if (next.id === agent.id) return;
    setAgent(next);
    setLoaded(false);
  };

  const copy = async (value, label) => {
    try {
      await navigator.clipboard.writeText(String(value));
      toast.show(`${label} kopiert: ${value}`, { key: 'ship-copy' });
    } catch {
      toast.show('Kopieren ging nicht; bitte von Hand übertragen.', { tone: 'error', key: 'ship-copy' });
    }
  };

  const openExternal = () => {
    api.post('/api/open-external', { url: agent.url }).catch(() => window.open(agent.url, '_blank', 'noopener'));
  };

  const statusOf = (a) => {
    const c = checked?.find((x) => x.id === a.id);
    if (!c) return loadingList ? 'wird geprüft …' : '';
    if (!c.reachable) return 'gerade nicht erreichbar';
    return c.frameable ? 'hier im Fenster' : 'öffnet im Browser';
  };

  return (
    <SheetWindow rect={rect} label={`Versand bei ${agent.name}`}>
      <div className="flex flex-col gap-2 px-1 pb-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Schließen">
            <X size={18} strokeWidth={1.5} />
          </button>
          <h2 className="mr-auto text-[17px] leading-tight">
            Versand · {agent.name} <span className="text-ink-3">→ Deutschland</span>
          </h2>
          <div className="relative">
            <button type="button" className="btn btn-sm" onClick={toggleList} aria-haspopup="listbox" aria-expanded={listOpen}>
              {agent.name}
              <ChevronDown size={14} strokeWidth={1.5} aria-hidden />
            </button>
            {listOpen && (
              <ul role="listbox" aria-label="Agent wählen" className="scroll-soft absolute right-0 top-full z-10 mt-1 max-h-[60vh] w-64 overflow-auto rounded-[10px] border border-line bg-surface p-1 shadow-[0_18px_40px_-18px_rgba(11,11,11,0.45)]">
                {AGENTS.map((a) => (
                  <li key={a.id} role="option" aria-selected={a.id === agent.id}>
                    <button type="button" className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-3 py-2 text-left text-[14px] ${a.id === agent.id ? 'bg-ink text-white' : 'hover:bg-[rgba(11,11,11,0.05)]'}`} onClick={() => choose(a)}>
                      <span className="flex flex-col">
                        <span>{a.name}{a.id === agentId ? <span className="ml-1.5 text-[11px] opacity-70">Standard</span> : null}</span>
                        <span className={`text-[12px] ${a.id === agent.id ? 'text-white/70' : 'text-ink-3'}`}>{statusOf(a)}</span>
                      </span>
                      {a.id === agent.id && <Check size={14} strokeWidth={1.75} aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {agent.id !== agentId && (
            <button type="button" className="btn btn-sm" onClick={() => { onSetDefault(agent.id); toast.show(`${agent.name} ist jetzt Standard`, { key: 'ship-default' }); }}>
              <Star size={14} strokeWidth={1.5} aria-hidden /> Als Standard
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={openExternal}>
            <ExternalLink size={14} strokeWidth={1.5} aria-hidden /> Im Browser
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyChip label="Gewicht (g)" value={weightG} onCopy={copy} />
          {editBox ? (
            <BoxEditor box={box} onSave={onSaveBox} onDone={() => setEditBox(false)} />
          ) : box ? (
            <>
              {DIMS.map(([k, label]) => <CopyChip key={k} label={`${label} (cm)`} value={box[k]} onCopy={copy} />)}
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditBox(true)}>Maße ändern</button>
            </>
          ) : (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditBox(true)}>Paketmaße eintragen</button>
          )}
          <span className="text-[12px] text-ink-3">{grams(weightG)} inklusive Verpackung. Der Rechner übernimmt keine Werte von außen: kopieren, dort Deutschland wählen und einfügen.</span>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-[14px] bg-surface shadow-[0_1px_0_rgba(255,255,255,0.8),0_0_0_1px_rgba(11,11,11,0.06)]">
        {embed ? (
          <>
            {!loaded && <p className="absolute inset-x-0 top-6 text-center text-[14px] text-ink-3">Lädt den Rechner von {agent.name} …</p>}
            <iframe
              key={agent.id}
              src={agent.url}
              title={`Versandrechner von ${agent.name}`}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full border-0 bg-white"
              onLoad={() => setLoaded(true)}
            />
          </>
        ) : (
          <div className="grid h-full place-items-center p-6 text-center">
            <div className="max-w-[46ch]">
              <p className="t-h3">{agent.name} lässt sich nicht einbetten.</p>
              <p className="mt-2 text-ink-2">Der Rechner öffnet sich im Browser. Gewicht und Maße stehen oben zum Kopieren bereit.</p>
              <button type="button" className="btn btn-dark mt-4" onClick={openExternal}>
                <ExternalLink size={15} strokeWidth={1.5} aria-hidden /> Rechner von {agent.name} öffnen
              </button>
            </div>
          </div>
        )}
      </div>
    </SheetWindow>
  );
}
