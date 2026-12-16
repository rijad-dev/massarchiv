// Eine Zeile der Seller-Liste (GoldFront-Liste: groß, Haarlinien, Nachbarn
// treten beim Überfahren zurück). Klick öffnet den Seller, der Stern macht
// ihn zum Favoriten, Bearbeiten klappt die Zeile zum Formular auf.

import React, { forwardRef, useState } from 'react';
import { motion } from 'motion/react';
import { Star, Pencil, Trash2, ArrowRight, ArrowUpRight } from 'lucide-react';
import { normalizeTags } from '../../../shared/sellers.js';
import { shortDate } from '../../lib/format.js';
import { usePrefetchOnHover } from '../../lib/web.js';
import ExternalLink from '../../ui/ExternalLink.jsx';

export function StarButton({ on, onToggle, label }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.82 }}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      aria-pressed={on}
      aria-label={label}
      className={`grid h-10 w-10 place-items-center rounded-full transition-colors ${on ? 'text-accent' : 'text-ink-3 hover:text-ink'}`}
    >
      <motion.span key={String(on)} initial={on ? { scale: 0.5, rotate: -30 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 520, damping: 18 }}>
        <Star size={20} strokeWidth={1.5} fill={on ? 'currentColor' : 'none'} />
      </motion.span>
    </motion.button>
  );
}

function EditForm({ seller, onSave, onCancel, onDelete }) {
  const [name, setName] = useState(seller.name);
  const [tags, setTags] = useState((seller.tags ?? []).join(', '));
  const [note, setNote] = useState(seller.note ?? '');
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ ...seller, name: name.trim().slice(0, 120), tags: normalizeTags(tags), note: note.trim().slice(0, 1000) });
  };
  return (
    <form className="grid gap-3 py-4 md:grid-cols-2" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
      <div className="field">
        <label className="t-label text-ink-2" htmlFor={`sn-${seller.id}`}>Name</label>
        <input id={`sn-${seller.id}`} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
      </div>
      <div className="field">
        <label className="t-label text-ink-2" htmlFor={`st-${seller.id}`}>Schlagworte, mit Komma getrennt</label>
        <input id={`st-${seller.id}`} className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Hosen, Jacken, Schuhe…" autoComplete="off" />
      </div>
      <div className="field md:col-span-2">
        <label className="t-label text-ink-2" htmlFor={`sx-${seller.id}`}>Notiz</label>
        <textarea id={`sx-${seller.id}`} className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="z. B. Größen fallen klein…" />
      </div>
      <div className="flex flex-wrap items-center gap-2 md:col-span-2">
        <button type="submit" className="btn btn-dark" disabled={!name.trim()}>Fertig</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
        <button type="button" className="btn btn-ghost btn-sm ml-auto text-tight" onClick={onDelete}><Trash2 size={15} strokeWidth={1.5} /> Seller löschen</button>
      </div>
    </form>
  );
}

const SellerRow = forwardRef(function SellerRow({ seller, onOpen, onToggleFavorite, onSave, onDelete }, ref) {
  const [editing, setEditing] = useState(false);
  const inApp = seller.kind === 'yupoo';
  const prefetch = usePrefetchOnHover(inApp ? seller.url : null);
  const Arrow = inApp ? ArrowRight : ArrowUpRight;

  return (
    <motion.li
      ref={ref}
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      data-seller-row={seller.id}
      className={`dim-item group border-t border-line ${editing ? '' : 'cursor-pointer'}`}
      onClick={(e) => { if (!editing) onOpen(seller, e.currentTarget.getBoundingClientRect()); }}
      {...prefetch}
    >
      {editing ? (
        <EditForm
          seller={seller}
          onSave={(next) => { onSave(next); setEditing(false); }}
          onCancel={() => setEditing(false)}
          onDelete={() => { setEditing(false); onDelete(seller); }}
        />
      ) : (
        <div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 py-3 md:grid-cols-[40px_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:gap-5">
          <StarButton on={Boolean(seller.favorite)} onToggle={() => onToggleFavorite(seller)} label={seller.favorite ? `${seller.name} ist Favorit` : `${seller.name} als Favorit markieren`} />
          <div className="min-w-0">
            <button type="button" className="block max-w-full truncate text-left text-[22px] leading-tight tracking-[-0.02em] md:text-[26px]" onClick={(e) => { e.stopPropagation(); onOpen(seller, e.currentTarget.closest('li')?.getBoundingClientRect()); }}>
              {seller.name}
            </button>
            <div className="t-mono truncate text-[12px] text-ink-3" translate="no">{seller.host}</div>
            {(seller.tags ?? []).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 md:hidden">{seller.tags.map((t) => <span key={t} className="chip fit-offen">{t}</span>)}</div>
            )}
          </div>
          <div className="hidden flex-wrap gap-1.5 md:flex">{(seller.tags ?? []).map((t) => <span key={t} className="chip fit-offen">{t}</span>)}</div>
          <div className="hidden min-w-0 md:block">
            {seller.note && <div className="truncate text-[14px] text-ink-2">{seller.note}</div>}
            <div className="t-label text-ink-3">{seller.lastOpenedAt ? `Zuletzt ${shortDate(seller.lastOpenedAt)}` : 'Noch nicht geöffnet'}</div>
          </div>
          <div className="flex items-center gap-1">
            <div className="flex items-center gap-1 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
              <button type="button" className="btn btn-ghost btn-icon" onClick={(e) => { e.stopPropagation(); setEditing(true); }} aria-label={`${seller.name} bearbeiten`}><Pencil size={16} strokeWidth={1.5} /></button>
              {inApp && (
                <ExternalLink href={seller.url} className="btn btn-ghost btn-icon" onClick={(e) => e.stopPropagation()} aria-label={`${seller.name} im Browser öffnen`}><ArrowUpRight size={16} strokeWidth={1.5} /></ExternalLink>
              )}
            </div>
            <span className="grid h-10 w-10 place-items-center text-ink-2 transition-transform duration-300 group-hover:translate-x-1" aria-hidden><Arrow size={22} strokeWidth={1.25} /></span>
          </div>
        </div>
      )}
    </motion.li>
  );
});

export default SellerRow;
