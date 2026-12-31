// KakoBuy-Affiliate: Code (oder ein Link, aus dem er gelesen wird) und
// freiwillig der eigene Einladungslink für geteilte Seiten.

import React, { useState } from 'react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { readAffCode } from '../../../shared/affiliate.js';

export default function AffiliateSection() {
  const { settings, saveSettings } = useArchive();
  const toast = useToast();
  const [code, setCode] = useState(settings?.share?.affCode ?? '');
  const [invite, setInvite] = useState(settings?.share?.inviteUrl ?? '');
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    const affCode = code.trim() ? readAffCode(code) : '';
    if (affCode === null) {
      setError('Darin steckt kein Code. Füg den Code selbst ein oder einen langen KakoBuy-Link mit „affcode=“; Kurzlinks vorher im Browser öffnen.');
      return;
    }
    setError('');
    try {
      await saveSettings({ share: { affCode, inviteUrl: invite.trim() } });
      setCode(affCode);
      toast.show(affCode ? `Affiliate-Code ${affCode} gespeichert` : 'Gespeichert');
    } catch (err) {
      setError(err.errors?.[0] ?? err.message);
    }
  };

  return (
    <form className="grid max-w-[560px] gap-4" onSubmit={save}>
      <label className="field">
        <span className="t-label text-ink-2">Affiliate-Code oder Affiliate-Link</span>
        <input className="input t-mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code oder https://www.kakobuy.com/…affcode=…" autoComplete="off" spellCheck={false} />
      </label>
      <label className="field">
        <span className="t-label text-ink-2">Einladungslink (freiwillig)</span>
        <input className="input t-mono" type="url" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="https://…" autoComplete="off" spellCheck={false} />
        <span className="text-[13px] text-ink-3">Steht als Knopf „Bei KakoBuy anmelden“ unter geteilten Seiten.</span>
      </label>
      {error && <p className="text-[14px] text-tight" role="alert">{error}</p>}
      <div><button type="submit" className="btn btn-accent">Speichern</button></div>
    </form>
  );
}
