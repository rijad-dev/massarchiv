// Bisherige Posts: Nummer, Datum, Farbe und Person. Fertige lassen sich erneut
// laden; gelöschte und nachgetragene zählen weiter für Farbe und Person.

import React, { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Accordion } from '../../ui/parts.jsx';
import { shortDate } from '../../lib/format.js';

function ImportForm({ persons, onImport }) {
  const [hex, setHex] = useState('#1a0aa0');
  const [personId, setPersonId] = useState('');
  const [date, setDate] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const ok = await onImport({ hex, personId, date: date ? new Date(`${date}T12:00:00`).toISOString() : undefined });
    if (ok) setDate('');
  };
  return (
    <form className="grid max-w-[640px] gap-3 sm:grid-cols-[auto_1fr_auto_auto] sm:items-end" onSubmit={submit}>
      <label className="grid gap-1 text-[13px] text-ink-2">
        Farbe
        <span className="flex items-center gap-2">
          <input type="color" className="h-10 w-12 cursor-pointer rounded-md border border-line bg-surface p-1" value={hex} onChange={(e) => setHex(e.target.value)} aria-label="Farbe wählen" />
          <input className="input t-mono h-10 w-[96px]" value={hex} onChange={(e) => setHex(e.target.value)} aria-label="Farbe als Hex-Wert" />
        </span>
      </label>
      <label className="grid gap-1 text-[13px] text-ink-2">
        Person
        <select className="input h-10" value={personId} onChange={(e) => setPersonId(e.target.value)} required>
          <option value="">Bitte wählen</option>
          {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-[13px] text-ink-2">
        Datum
        <input type="date" className="input h-10" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-dark h-10" disabled={!personId}>Nachtragen</button>
    </form>
  );
}

export default function PostList({ posts, persons, onDownload, onDelete, onImport, busyId }) {
  const [open, setOpen] = useState(false);
  const names = new Map(persons.map((p) => [p.id, p.name]));

  return (
    <section className="mt-16" aria-labelledby="tiktok-posts">
      <h2 id="tiktok-posts" className="t-h3">Bisherige Posts</h2>
      {posts.length === 0 ? (
        <p className="mt-2 text-[14px] text-ink-2">Noch keiner. Hast du schon vor Maßarchiv gepostet, trag die Posts unten nach, damit Farbe und Person mitzählen.</p>
      ) : (
        <ul className="mt-4">
          {posts.map((p) => {
            const gone = Boolean(p.deletedAt);
            const finds = p.slides?.length ?? 0;
            return (
              <li key={p.id} className="grid grid-cols-[56px_1fr_auto] items-center gap-3 border-t border-line py-3 sm:grid-cols-[56px_110px_1fr_1fr_auto]">
                <span className="t-mono text-[15px]">#{p.number}</span>
                <span className="hidden text-[14px] text-ink-2 sm:block">{shortDate(p.finishedAt)}</span>
                <span className="flex min-w-0 items-center gap-2 text-[14px]">
                  <span aria-hidden className="h-4 w-4 shrink-0 rounded-[4px] border border-line" style={{ background: p.cover?.color?.hex }} />
                  <span className="truncate">{p.cover?.color?.name}</span>
                  <span className="t-mono hidden text-[12px] text-ink-3 md:inline">{p.cover?.color?.hex}</span>
                </span>
                <span className="hidden truncate text-[14px] text-ink-2 sm:block">
                  {names.get(p.cover?.promi?.personId) ?? 'Person entfernt'}
                  {p.imported ? ' · nachgetragen' : gone ? ' · gelöscht' : ` · ${finds} ${finds === 1 ? 'Fund' : 'Funde'}`}
                </span>
                <span className="flex justify-end gap-1">
                  {!p.imported && !gone && (
                    <button type="button" className="btn btn-sm" onClick={() => onDownload(p)} disabled={busyId === p.id}>
                      <Download size={13} strokeWidth={1.75} aria-hidden /> {busyId === p.id ? 'Lädt …' : 'Laden'}
                    </button>
                  )}
                  {!gone && (
                    <button type="button" className="btn btn-sm btn-ghost text-ink-3 hover:text-tight" onClick={() => onDelete(p)} aria-label={`Post ${p.number} löschen`}>
                      <Trash2 size={13} strokeWidth={1.75} aria-hidden />
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-6">
        <Accordion title="Früheren Post nachtragen" hint="Farbe und Person eines Posts von vor Maßarchiv, damit beides mitzählt." open={open} onToggle={() => setOpen((o) => !o)}>
          <ImportForm persons={persons} onImport={onImport} />
        </Accordion>
      </div>
    </section>
  );
}
