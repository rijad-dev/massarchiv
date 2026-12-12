// Papierkorb: gelöschte Teile bleiben 30 Tage. Endgültiges Löschen braucht
// einen zweiten Klick.

import React, { useState } from 'react';
import { useArchive } from '../../app/archive.jsx';
import { DisplayTitle, BracketLabel } from '../../ui/parts.jsx';
import { coverImage } from '../wardrobe/garment.js';
import { shortDate, garmentTitle, plural } from '../../lib/format.js';

const DAY = 86_400_000;
const daysLeft = (iso) => Math.max(0, 30 - Math.floor((Date.now() - Date.parse(iso)) / DAY));

export default function TrashView() {
  const { trash, restoreTrash, deleteTrash } = useArchive();
  const [confirm, setConfirm] = useState(null);

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[calc(var(--header-h)+24px)]">
      <div className="mb-5 grid grid-cols-2 items-end border-b border-line pb-3">
        <BracketLabel index="D">Papierkorb</BracketLabel>
        <div className="t-label text-right text-ink-2">{plural(trash.length, 'Teil', 'Teile')} · 30 Tage</div>
      </div>
      <DisplayTitle lines={['Papierkorb']} />
      <div className="mt-10">
        {trash.length === 0 ? (
          <p className="t-h2 max-w-[24ch] border-t border-line pt-8 text-ink-2">Leer. Gelöschte Teile landen hier und bleiben 30 Tage.</p>
        ) : (
          <>
            <ul className="border-b border-line">
              {trash.map((g) => (
                <li key={g.id} className="grid grid-cols-[64px_1fr_auto] items-center gap-4 border-t border-line py-3">
                  <div className="h-16 w-16 overflow-hidden rounded-lg bg-tile">{coverImage(g) && <img src={coverImage(g)} alt="" className="h-full w-full object-contain p-1.5 mix-blend-multiply" />}</div>
                  <div className="min-w-0">
                    <div className="truncate text-[16px]">{garmentTitle(g)}</div>
                    <div className="t-mono text-[12px] text-ink-3">Gelöscht am {shortDate(g.deletedAt)} · noch {plural(daysLeft(g.deletedAt), 'Tag', 'Tage')}</div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className="btn btn-sm" onClick={() => restoreTrash(g.id)}>Wiederherstellen</button>
                    {confirm === g.id ? (
                      <button type="button" className="btn btn-sm btn-dark" onClick={() => { deleteTrash(g.id); setConfirm(null); }}>Wirklich löschen</button>
                    ) : (
                      <button type="button" className="btn btn-sm btn-ghost text-tight" onClick={() => setConfirm(g.id)}>Löschen</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              {confirm === 'all' ? (
                <button type="button" className="btn btn-dark" onClick={() => { deleteTrash(null); setConfirm(null); }}>Alles endgültig löschen</button>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirm('all')}>Papierkorb leeren</button>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
