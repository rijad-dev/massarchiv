// Teilen als HTML-Datei: auswählen (einzeln oder alle sichtbaren), Info je
// Eintrag ergänzen, ansehen, speichern. Für die Seller-Liste und für Produkte
// der Wunschliste. Private Notizen gehen nur auf Knopfdruck mit.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Download, Share2 } from 'lucide-react';
import Modal from '../../ui/Modal.jsx';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { useFxRate } from '../../lib/fx.js';
import { thumbDataUrl } from '../../lib/images.js';
import { priceText } from '../wishlist/wish.js';
import { coverImage } from '../wardrobe/garment.js';
import { garmentTitle } from '../../lib/format.js';
import { matchesQuery } from '../../../shared/filter.js';
import { tagCounts } from '../../../shared/sellers.js';
import { affiliateUrl } from '../../../shared/affiliate.js';
import { MAX_SHARE_NOTE, sellerItem, productItem, setMany, selectionState, shareFileName } from '../../../shared/share.js';
import { buildSharePage } from './page/template.js';

const KINDS = {
  seller: { title: 'Seller teilen', heading: 'Meine Seller', noun: ['Seller', 'Seller'], note: (e) => e.note ?? '', name: (e) => e.name, sub: (e) => (e.tags ?? []).join(', ') || e.host },
  produkt: { title: 'Produkte teilen', heading: 'Meine Funde', noun: ['Teil', 'Teile'], note: (e) => e.productNote ?? '', name: garmentTitle, sub: (e) => e.category },
};

function Check({ checked, mixed = false, disabled = false, onChange, label, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.indeterminate = mixed; }, [mixed]);
  return (
    <label className={`flex min-h-[40px] items-center gap-3 ${disabled ? 'opacity-45' : 'cursor-pointer'}`}>
      <input ref={ref} type="checkbox" className="h-[18px] w-[18px] shrink-0 accent-[var(--accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      {children}
    </label>
  );
}

export default function ShareWindow({ kind, entries, initialIds = null, onClose, onNavigate }) {
  const k = KINDS[kind];
  const isSeller = kind === 'seller';
  const { settings, saveSeller, saveHistory } = useArchive();
  const toast = useToast();
  const { rate } = useFxRate();
  const code = settings?.share?.affCode ?? '';
  const inviteUrl = settings?.share?.inviteUrl ?? '';
  const canShare = (e) => isSeller || Boolean(affiliateUrl(e.links, code));

  const [title, setTitle] = useState(k.heading);
  const [selected, setSelected] = useState(() => new Set(initialIds ?? entries.map((e) => e.id)));
  const [infos, setInfos] = useState(() => Object.fromEntries(entries.map((e) => [e.id, e.shareNote ?? ''])));
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [withTags, setWithTags] = useState(true);
  const [withInvite, setWithInvite] = useState(true);
  const [withAd, setWithAd] = useState(true);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const tags = useMemo(() => (isSeller ? [...tagCounts(entries).keys()] : []), [entries, isSeller]);
  const visible = entries.filter((e) => (!tag || (e.tags ?? []).includes(tag)) && matchesQuery(query, [k.name(e), e.host ?? '', e.tags ?? [], infos[e.id] ?? '']));
  const visibleIds = visible.filter(canShare).map((e) => e.id);
  const state = selectionState(selected, visibleIds);
  const chosen = entries.filter((e) => selected.has(e.id) && canShare(e));
  const shareable = entries.filter(canShare).length;
  const invite = withInvite ? inviteUrl : '';
  const hasAffiliate = !isSeller || Boolean(invite);

  // Speichert geänderte Infos am Eintrag; beim nächsten Teilen stehen sie wieder da.
  const saveInfos = async (values = infos) => {
    for (const e of entries) {
      const shareNote = (values[e.id] ?? '').trim();
      if (shareNote === (e.shareNote ?? '')) continue;
      try {
        await (isSeller ? saveSeller({ ...e, shareNote }) : saveHistory({ ...e, shareNote }, { quiet: true }));
      } catch { return; /* Meldung kommt aus dem Speichern */ }
    }
  };
  const close = () => {
    saveInfos();
    onClose();
  };
  const setInfo = (id, value) => setInfos((m) => ({ ...m, [id]: value.slice(0, MAX_SHARE_NOTE) }));

  const missingNotes = chosen.filter((e) => k.note(e).trim() && !(infos[e.id] ?? '').trim());
  const takeAllNotes = () => {
    const next = { ...infos };
    for (const e of missingNotes) next[e.id] = k.note(e).trim().slice(0, MAX_SHARE_NOTE);
    setInfos(next);
    saveInfos(next);
  };

  const build = async () => {
    const { loadPageAssets } = await import('./page/assets.js');
    const pageAssets = await loadPageAssets();
    const items = await Promise.all(chosen.map(async (e) => (isSeller
      ? sellerItem(e, { info: infos[e.id], tags: withTags })
      : productItem(e, { code, info: infos[e.id], price: priceText(e, rate), image: await thumbDataUrl(coverImage(e)).catch(() => null) }))));
    return buildSharePage({ title: title.trim() || k.heading, noun: k.noun, items: items.filter(Boolean), invite, disclosure: withAd && hasAffiliate }, pageAssets);
  };
  const run = async (fn) => {
    setBusy(true);
    try {
      await fn(await build());
    } catch (e) {
      if (e.name !== 'AbortError') toast.show(e.message, { tone: 'error', key: 'teilen' });
    } finally {
      setBusy(false);
    }
  };
  const fileName = shareFileName(title.trim() || k.heading);
  const download = () => run((html) => {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast.show(`${fileName} gespeichert`, { key: 'teilen' });
  });
  const canSend = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'x.html', { type: 'text/html' })] });
  const send = () => run((html) => navigator.share({ files: [new File([html], fileName, { type: 'text/html' })], title }));

  const none = chosen.length === 0;
  const footer = (
    <>
      <span className="t-mono mr-auto text-[13px] text-ink-2" aria-live="polite">{chosen.length} von {shareable} ausgewählt</span>
      <button type="button" className="btn" disabled={busy || (none && !preview)} onClick={() => (preview ? setPreview(null) : run(setPreview))}>{preview ? 'Zurück zur Auswahl' : 'Vorschau'}</button>
      {canSend && <button type="button" className="btn" disabled={busy || none} onClick={send}><Share2 size={15} strokeWidth={1.5} aria-hidden /> Senden</button>}
      <button type="button" className="btn btn-accent" disabled={busy || none} onClick={download}><Download size={15} strokeWidth={1.5} aria-hidden /> HTML speichern</button>
    </>
  );

  return (
    <Modal title={k.title} subtitle="Als kleine HTML-Seite, die auf Handy, iPad und PC läuft." onClose={close} footer={footer} width={preview ? 'max-w-[1280px]' : 'max-w-[860px]'}>
      {preview ? (
        <iframe title="Vorschau" srcDoc={preview} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" allow="clipboard-write" className="block h-[70dvh] w-full border-0 bg-canvas" />
      ) : (
        <div className="p-6">
          {!isSeller && !code && (
            <div className="mb-5 flex flex-wrap items-center gap-3 rounded-card border border-line bg-canvas p-4 text-[15px]">
              <p className="min-w-0 flex-1">Trag zuerst deinen KakoBuy-Affiliate-Code ein. Produkte teilt Maßarchiv nur mit deinem Link.</p>
              <button type="button" className="btn btn-accent" onClick={() => { close(); onNavigate?.('einstellungen'); }}>Zu den Einstellungen</button>
            </div>
          )}
          <label className="field">
            <span className="t-label text-ink-2">Titel der Seite</span>
            <input className="input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="mt-3 flex flex-wrap gap-x-6">
            {isSeller && <Check checked={withTags} onChange={setWithTags}><span className="text-[15px]">Schlagworte zeigen</span></Check>}
            {inviteUrl && <Check checked={withInvite} onChange={setWithInvite}><span className="text-[15px]">KakoBuy-Einladung zeigen</span></Check>}
            {hasAffiliate && <Check checked={withAd} onChange={setWithAd}><span className="text-[15px]">Hinweis auf Affiliate-Links</span></Check>}
          </div>

          <div className="sticky top-0 z-10 -mx-6 mt-4 border-b border-line bg-surface px-6 py-3">
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-[180px] flex-1">
                <span className="sr-only">Suchen</span>
                <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input className="input h-9 pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen…" autoComplete="off" />
              </label>
              {tags.length > 0 && (
                <select className="input h-9 w-auto max-w-full" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Schlagwort">
                  <option value="">Alle Schlagworte</option>
                  {tags.map((t) => <option key={t}>{t}</option>)}
                </select>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
              <Check checked={state === 'alle'} mixed={state === 'manche'} disabled={!visibleIds.length} onChange={() => setSelected((s) => setMany(s, visibleIds, state !== 'alle'))}>
                <span className="text-[15px]">{state === 'alle' ? 'Alle abwählen' : 'Alle auswählen'}{visible.length < entries.length ? ` (${visibleIds.length} sichtbare)` : ''}</span>
              </Check>
              {missingNotes.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={takeAllNotes}>Meine Notizen übernehmen ({missingNotes.length})</button>}
            </div>
          </div>

          <ul>
            {visible.map((e) => {
              const ok = canShare(e);
              const on = ok && selected.has(e.id);
              const note = k.note(e).trim();
              return (
                <li key={e.id} className="border-b border-line py-2.5">
                  <Check checked={on} disabled={!ok} onChange={(v) => setSelected((s) => setMany(s, [e.id], v))}>
                    {!isSeller && coverImage(e) && <img src={coverImage(e)} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-md bg-canvas object-cover" />}
                    <span className="min-w-0">
                      <span className="block truncate text-[17px] leading-tight">{k.name(e)}</span>
                      <span className="t-mono block truncate text-[12px] text-ink-3">{ok || !code ? k.sub(e) : 'Kein Shop-Link, nicht teilbar'}</span>
                    </span>
                  </Check>
                  {on && (
                    <div className="flex flex-wrap items-start gap-2 pb-1 pl-[30px] pt-1">
                      <textarea className="input min-w-[200px] flex-1 text-[15px]" style={{ minHeight: 44, fieldSizing: 'content' }} rows={1} maxLength={MAX_SHARE_NOTE} value={infos[e.id] ?? ''} onChange={(ev) => setInfo(e.id, ev.target.value)} onBlur={() => saveInfos()} placeholder="Info für andere, z. B. fällt klein aus" aria-label={`Info zu ${k.name(e)}`} />
                      {note && note.slice(0, MAX_SHARE_NOTE) !== (infos[e.id] ?? '').trim() && <button type="button" className="btn btn-ghost btn-sm mt-1" title={note} onClick={() => setInfo(e.id, note)}>Notiz übernehmen</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {visible.length === 0 && <p className="py-8 text-ink-2">Nichts gefunden. Suche oder Schlagwort lockern.</p>}
        </div>
      )}
    </Modal>
  );
}
