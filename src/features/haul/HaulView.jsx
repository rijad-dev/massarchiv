// Haul: Teile von der Wunschliste zusammenstellen, die zusammen bestellt
// werden. Gewicht pro Teil (oder geschätzt) plus Verpackung, Preis in ¥ und €.
// Preise kommen von Weidian, aus dem Albumtitel oder von Hand; der Kurs von
// der EZB oder von Hand. Ein Klick auf den Namen zeigt das Produkt im Panel
// der Wunschliste, solange steht es rechts statt der Summe.

import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Truck } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { PageHead } from '../../ui/parts.jsx';
import Lightbox from '../../ui/Lightbox.jsx';
import HaulRow from './HaulRow.jsx';
import ShippingWindow from './ShippingWindow.jsx';
import WishlistPanel from '../wishlist/WishlistPanel.jsx';
import { useDoppelWindow } from '../doppel/useDoppelWindow.jsx';
import { DEFAULT_AGENT } from '../../../shared/agents.js';
import { haulTotals, cnyToEur, formatWeight, inHaul, DEFAULT_PACKAGING_G } from '../../../shared/haul.js';
import { bestShopLink } from '../../../shared/shops.js';
import { wishStatus } from '../../../shared/wishlist.js';
import { formatYuan, formatEuro } from '../../lib/format.js';
import { useFxRate } from '../../lib/fx.js';
import RateLine from './RateLine.jsx';


function Line({ label, value, sub, strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className="text-[14px] text-ink-2">{label}</span>
      <span className="text-right">
        <span className={`t-mono ${strong ? 'text-[20px]' : 'text-[15px]'}`}>{value}</span>
        {sub && <span className="block text-[12px] text-ink-3">{sub}</span>}
      </span>
    </div>
  );
}

export default function HaulView({ onNavigate, onAdded, onOpenAlbum }) {
  const { history, settings, saveHistory, saveSettings, fetchHaulPrice } = useArchive();
  const toast = useToast();
  const items = useMemo(() => history.filter((h) => inHaul(h) && wishStatus(h) === 'wunsch'), [history]);
  // Verlässt das Teil den Haul (gekauft, aussortiert), schließt das Panel von selbst.
  const [selectedId, setSelectedId] = useState(null);
  const selected = items.find((e) => e.id === selectedId) ?? null;
  const [openDoppel, doppelWindow] = useDoppelWindow();
  const packagingG = settings?.haul?.packagingG ?? DEFAULT_PACKAGING_G;
  const totals = useMemo(() => haulTotals(items, { packagingG }), [items, packagingG]);
  const { rate } = useFxRate();
  const [packDraft, setPackDraft] = useState(null);
  const [busy, setBusy] = useState({});
  const [all, setAll] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [shipping, setShipping] = useState(null);

  const save = (next) => saveHistory(next, { quiet: true }).catch(() => {});

  const fetchPrice = async (entry) => {
    setBusy((b) => ({ ...b, [entry.id]: true }));
    try {
      await fetchHaulPrice(entry);
      return true;
    } catch {
      return false;
    } finally {
      setBusy((b) => ({ ...b, [entry.id]: false }));
    }
  };

  // Nacheinander, mit Fortschritt. Von Hand eingetragene Preise bleiben.
  const fetchAll = async () => {
    const byHand = items.filter((e) => e.price?.source === 'hand').length;
    const todo = items.filter((e) => e.price?.source !== 'hand' && bestShopLink(e.links)?.shop === 'weidian');
    let ok = 0;
    for (let i = 0; i < todo.length; i++) {
      setAll({ done: i, total: todo.length });
      if (await fetchPrice(todo[i])) ok += 1;
    }
    setAll(null);
    const noLink = items.length - todo.length - byHand;
    const notes = [byHand && `${byHand} von Hand`, noLink && `${noLink} ohne Weidian-Link`].filter(Boolean).join(', ');
    toast.show(`${ok} von ${todo.length} Preisen bei Weidian geholt${notes ? `; ${notes}` : ''}`, { key: 'haul-preise' });
  };

  const remove = (entry) => {
    save({ ...entry, haul: null });
    toast.show('Aus dem Haul genommen', { key: `haul:${entry.id}`, action: { label: 'Rückgängig', onClick: () => save(entry) } });
  };

  const clear = () => {
    const before = items;
    before.forEach((e) => save({ ...e, haul: null }));
    toast.show(`${before.length} Teile aus dem Haul genommen`, { key: 'haul-leeren', action: { label: 'Rückgängig', onClick: () => before.forEach((e) => save(e)) } });
  };

  const commitPacking = () => {
    const n = Number(String(packDraft ?? '').trim());
    setPackDraft(null);
    if (!Number.isInteger(n) || n < 0 || n > 5000 || n === packagingG) return;
    saveSettings({ haul: { ...settings?.haul, packagingG: n } }).catch(() => {});
  };

  const openImages = (entry, el) => {
    const images = (entry.images ?? []).map((i) => ({ src: i.url }));
    if (!images.length) return;
    const start = Math.max(0, images.findIndex((i) => i.src === (entry.thumbnail ?? images[0].src)));
    setViewer({ images, start, origin: el ? { el } : null });
  };

  const eur = rate ? cnyToEur(totals.cny, rate.cnyPerEur) : null;

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead title="Haul" text="Was du zusammen bestellst: Gewicht samt Verpackung und der Preis in Yuan und Euro." />
      {items.length === 0 ? (
        <div className="grid gap-4 pt-4 md:grid-cols-2">
          <p className="t-h2 max-w-[20ch]">Noch nichts im Haul.</p>
          <div>
            <p className="text-ink-2">Leg Teile auf der Wunschliste mit dem Taschen-Symbol in den Haul. Gewicht und Preis rechnet Maßarchiv dann hier zusammen.</p>
            <button type="button" className="btn btn-accent mt-4" onClick={() => onNavigate('wunschliste')}>Zur Wunschliste</button>
          </div>
        </div>
      ) : (
        <div className={`grid items-start gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : 'lg:grid-cols-[minmax(0,1fr)_380px]'}`}>
          <ul className="flex flex-col gap-2" aria-label="Teile im Haul">
            <AnimatePresence initial={false}>
              {items.map((e) => (
                <HaulRow
                  key={e.id}
                  entry={e}
                  busy={Boolean(busy[e.id])}
                  selected={e.id === selectedId}
                  onOpen={(entry) => setSelectedId((id) => (id === entry.id ? null : entry.id))}
                  onSave={save}
                  onFetchPrice={fetchPrice}
                  onRemove={remove}
                  onOpenImages={openImages}
                />
              ))}
            </AnimatePresence>
          </ul>

          {selected ? (
            <AnimatePresence mode="wait">
              <WishlistPanel
                key={selected.id}
                entry={selected}
                onClose={() => setSelectedId(null)}
                onAdded={onAdded}
                onOpenAlbum={onOpenAlbum}
                onNavigate={onNavigate}
                onOpenDoppel={openDoppel}
              />
            </AnimatePresence>
          ) : (
          <aside className="order-first rounded-card bg-surface p-5 lg:sticky lg:top-4 lg:order-none" aria-label="Summe">
            <h2 className="t-h3 mb-3">Zusammen</h2>
            <Line label="Teile" value={totals.count} />
            <Line label="Warengewicht" value={formatWeight(totals.goodsG)} sub={totals.estimated ? `${totals.estimated} davon geschätzt` : null} />
            <div className="flex items-center justify-between gap-4 py-1.5">
              <label htmlFor="haul-pack" className="text-[14px] text-ink-2">Verpackung</label>
              <span className="flex items-center gap-1.5">
                <span className="t-mono text-[15px]">+</span>
                <input
                  id="haul-pack"
                  className="input t-mono h-8 w-20 text-right"
                  inputMode="numeric"
                  value={packDraft ?? String(packagingG)}
                  onChange={(e) => setPackDraft(e.target.value)}
                  onBlur={commitPacking}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                />
                <span className="t-mono text-[15px]">g</span>
              </span>
            </div>
            <Line label="Gesamtgewicht" value={formatWeight(totals.totalG)} strong />
            <div className="my-3 h-px bg-[#efefef]" />
            <Line label="Warenwert" value={formatYuan(totals.cny)} sub={totals.unpriced ? `${totals.unpriced} ohne Preis` : null} strong />
            <Line label="In Euro" value={eur !== null ? `≈ ${formatEuro(eur)}` : '–'} strong />
            <div className="mt-2 text-[12px] text-ink-3">
              <RateLine />
              <p className="mt-1">Ohne Versand und Gebühren des Agenten.</p>
            </div>
            <button type="button" className="btn btn-accent mt-4 w-full justify-center" onClick={(e) => setShipping({ rect: e.currentTarget.getBoundingClientRect() })}>
              <Truck size={16} strokeWidth={1.5} aria-hidden /> Versand schätzen
            </button>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn btn-dark" onClick={fetchAll} disabled={Boolean(all)}>
                {all ? `Preise holen ${all.done + 1}/${all.total}` : 'Alle Preise holen'}
              </button>
              <button type="button" className="btn btn-ghost text-tight" onClick={clear}>Haul leeren</button>
            </div>
          </aside>
          )}
        </div>
      )}
      {viewer && <Lightbox images={viewer.images} startIndex={viewer.start} origin={viewer.origin} onClose={() => setViewer(null)} />}
      {doppelWindow}
      <AnimatePresence>
        {shipping && (
          <ShippingWindow
            key="versand"
            rect={shipping.rect}
            weightG={totals.totalG}
            box={settings?.haul?.box ?? null}
            agentId={settings?.haul?.agent ?? DEFAULT_AGENT}
            onClose={() => setShipping(null)}
            onSetDefault={(agent) => saveSettings({ haul: { ...settings?.haul, agent } }).catch(() => {})}
            onSaveBox={(box) => saveSettings({ haul: { ...settings?.haul, box } }).catch(() => {})}
          />
        )}
      </AnimatePresence>
    </main>
  );
}
