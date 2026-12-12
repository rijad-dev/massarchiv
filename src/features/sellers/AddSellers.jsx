// Viele Seller auf einmal: Links einfügen, wie sie kommen (eine pro Zeile,
// mit Text drumherum, doppelt). Yupoo-Seller werden erkannt, andere Links
// landen als einfache Links in der Liste.

import React, { useState } from 'react';
import Modal from '../../ui/Modal.jsx';
import { useArchive } from '../../app/archive.jsx';
import { plural } from '../../lib/format.js';

export default function AddSellers({ onClose }) {
  const { addSellers } = useArchive();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(await addSellers(text));
      setText('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const footer = result && !text.trim()
    ? <button type="button" className="btn btn-dark" onClick={onClose}>Fertig</button>
    : <button type="button" className="btn btn-accent btn-dot" disabled={!text.trim() || busy} onClick={submit}>{busy ? 'Füge hinzu…' : 'Hinzufügen'}</button>;

  return (
    <Modal title="Seller hinzufügen" subtitle="Links einfügen: einer pro Zeile oder alles durcheinander. Yupoo-Seller erkennt Maßarchiv selbst." onClose={onClose} footer={footer} width="max-w-[720px]">
      <div className="grid gap-4 p-6">
        <div className="field">
          <label className="t-label text-ink-2" htmlFor="add-sellers">Links</label>
          <textarea
            id="add-sellers"
            className="input t-mono min-h-[220px] text-[13px]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'https://name.x.yupoo.com/\nhttps://x.yupoo.com/photos/name/albums\nhttps://weidian.com/?userid=…'}
            spellCheck={false}
            autoComplete="off"
            autoFocus
          />
        </div>
        {error && <p className="text-[14px] text-tight" role="alert">{error}</p>}
        {result && (
          <div className="rounded-card border border-line bg-canvas p-4 text-[15px]" aria-live="polite">
            <p>
              {plural(result.added.length, 'neuer Seller', 'neue Seller')}
              {result.skipped > 0 && `, ${result.skipped} schon da`}
              {result.invalid.length > 0 && `, ${result.invalid.length} nicht erkannt`}
            </p>
            {result.invalid.length > 0 && (
              <ul className="t-mono mt-2 flex flex-col gap-1 text-[12px] text-ink-2">
                {result.invalid.map((u) => <li key={u}>{u}: kein Seller in der Adresse</li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
