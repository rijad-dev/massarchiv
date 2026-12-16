// Promis: Personen mit ihren Pool-Fotos und dem Stand bei Wikimedia. Fotos
// kommen per Ziehen oder Auswahl; Maßarchiv stellt sie frei und erkennt
// doppelte. Benutzte Fotos bleiben sichtbar, mit dem Post, auf dem sie waren.

import React, { useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { isImageFile } from './files.js';

function WikimediaLine({ person, onUpdate }) {
  const wm = person.wikimedia ?? {};
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(wm.category ?? '');
  const text = {
    gefunden: wm.category ? `Wikimedia: ${wm.label && wm.label !== person.name ? `${wm.label}, ` : ''}${wm.description || 'gefunden'}` : 'Wikimedia: gefunden',
    'ohne-kategorie': 'Wikimedia kennt die Person, aber keine Fotokategorie.',
    'nicht-gefunden': 'Auf Wikimedia nicht gefunden. Pool-Fotos gehen trotzdem.',
    fehler: 'Wikimedia war nicht erreichbar.',
  }[wm.state] ?? 'Wikimedia: noch nicht geprüft.';

  if (editing) {
    return (
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); onUpdate(person.id, { category: value }); setEditing(false); }}>
        <label className="sr-only" htmlFor={`kat-${person.id}`}>Commons-Kategorie</label>
        <input id={`kat-${person.id}`} className="input h-8 min-w-0 flex-1 text-[13px]" placeholder="Commons-Kategorie" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        <button type="submit" className="btn btn-sm h-8">Speichern</button>
      </form>
    );
  }
  return (
    <p className="text-[12px] leading-snug text-ink-3">
      {text}{' '}
      {wm.state === 'fehler' ? (
        <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => onUpdate(person.id, { recheck: true })}>erneut prüfen</button>
      ) : (
        <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setEditing(true)}>{wm.category ? 'Kategorie ändern' : 'Kategorie eintragen'}</button>
      )}
    </p>
  );
}

function Photo({ promi, postNumber, onRetry, onRemove }) {
  const src = promi.cutout ?? promi.original;
  const used = Boolean(promi.usedAt);
  return (
    <li className="group relative h-[112px] w-[76px] shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
      {promi.state === 'freistellen' ? (
        <div className="skeleton h-full w-full" role="status" aria-label="Wird freigestellt" />
      ) : (
        <img src={src} alt="" className={`h-full w-full object-contain ${used ? 'opacity-45' : ''}`} loading="lazy" />
      )}
      {used && <span className="t-mono absolute inset-x-0 bottom-0 bg-surface/90 py-0.5 text-center text-[11px] text-ink-2">Post {postNumber ?? '–'}</span>}
      {promi.source === 'wikimedia' && !used && <span className="absolute left-1 top-1 rounded bg-surface/90 px-1 text-[10px] text-ink-2" title={promi.credit ? `${promi.credit.artist}, ${promi.credit.license}` : ''}>W</span>}
      {promi.state === 'fehler' && (
        <button type="button" className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-surface/90 p-1 text-center text-[11px] text-tight" onClick={() => onRetry(promi.id)} title={promi.error ?? ''}>
          <RotateCcw size={14} strokeWidth={1.75} aria-hidden /> Freistellen erneut
        </button>
      )}
      {!used && promi.state !== 'freistellen' && (
        <button type="button" className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md bg-surface/95 text-ink-3 opacity-0 transition-opacity hover:text-tight focus-visible:opacity-100 group-hover:opacity-100" onClick={() => onRemove(promi.id)} aria-label="Foto aus dem Pool nehmen">
          <Trash2 size={13} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    </li>
  );
}

function PersonRow({ person, photos, postNumbers, onAddPhotos, onUpdate, onRemove, onRetry, onRemovePhoto }) {
  const picker = useRef(null);
  const [over, setOver] = useState(false);
  const free = photos.filter((p) => !p.usedAt && p.state === 'fertig').length;
  return (
    <li
      className={`grid gap-3 border-t border-line py-4 md:grid-cols-[240px_1fr] ${over ? 'bg-accent-tint' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = [...(e.dataTransfer?.files ?? [])].filter(isImageFile);
        if (files.length) onAddPhotos(person.id, files);
      }}
    >
      <div className="grid content-start gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[16px]">{person.name}</span>
          <span className="t-mono text-[12px] text-ink-3">{free} frei</span>
        </div>
        <WikimediaLine person={person} onUpdate={onUpdate} />
        <button type="button" className="mt-1 justify-self-start text-[12px] text-ink-3 underline-offset-2 hover:text-tight hover:underline" onClick={() => onRemove(person.id)}>Person entfernen</button>
      </div>
      <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={`Fotos von ${person.name}`}>
        {photos.map((p) => <Photo key={p.id} promi={p} postNumber={postNumbers.get(p.usedInPost)} onRetry={onRetry} onRemove={onRemovePhoto} />)}
        <li className="shrink-0">
          <button type="button" className="flex h-[112px] w-[76px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong text-[12px] text-ink-2 hover:border-ink hover:text-ink" onClick={() => picker.current?.click()}>
            <Plus size={18} strokeWidth={1.5} aria-hidden /> Fotos
          </button>
          <input ref={picker} type="file" multiple accept="image/jpeg,image/png,image/webp,.heic,.heif" className="sr-only" tabIndex={-1} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onAddPhotos(person.id, files); }} />
        </li>
      </ul>
    </li>
  );
}

export default function Promis({ persons, promis, posts, stats, cutout, onAddPerson, onUpdatePerson, onRemovePerson, onAddPhotos, onRetry, onRemovePhoto, sectionRef }) {
  const [name, setName] = useState('');
  const postNumbers = new Map(posts.map((p) => [p.id, p.number]));
  const visible = (p) => !p.removedAt && !p.rejectedAt;

  return (
    <section ref={sectionRef} className="mt-16 scroll-mt-24" aria-labelledby="tiktok-promis">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="tiktok-promis" className="t-h3">Promis</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            <span className="t-mono">{stats.free}</span> {stats.free === 1 ? 'freies Foto' : 'freie Fotos'}, <span className="t-mono">{stats.used}</span> benutzt.
            {stats.warn && ' Der Pool wird knapp; ist er leer, sucht Maßarchiv bei Wikimedia.'}
          </p>
        </div>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await onAddPerson(name)) setName(''); }}>
          <label className="sr-only" htmlFor="tiktok-person">Name der Person</label>
          <input id="tiktok-person" className="input h-10 w-[220px]" placeholder="Name, etwa ein Schauspieler" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <button type="submit" className="btn btn-dark" disabled={!name.trim()}>Person anlegen</button>
        </form>
      </div>
      {!cutout?.available && (
        <p className="mt-3 max-w-[70ch] text-[13px] text-ink-2">Freistellen ist nicht eingerichtet: Fotos mit transparentem Hintergrund (etwa iPhone „Motiv kopieren“) gehen trotzdem, alle anderen warten. Einrichten unter Einstellungen › Abhängigkeiten.</p>
      )}
      {persons.length === 0 ? (
        <p className="mt-6 max-w-[62ch] border-t border-line pt-4 text-[14px] text-ink-2">Noch keine Promis. Leg mindestens zwei an, damit nie zweimal hintereinander dieselbe Person auf dem Cover steht. Fotos ziehst du danach einfach auf die Zeile der Person.</p>
      ) : (
        <ul className="mt-6">
          {persons.map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              photos={promis.filter((p) => p.personId === person.id && visible(p))}
              postNumbers={postNumbers}
              onAddPhotos={onAddPhotos}
              onUpdate={onUpdatePerson}
              onRemove={onRemovePerson}
              onRetry={onRetry}
              onRemovePhoto={onRemovePhoto}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
