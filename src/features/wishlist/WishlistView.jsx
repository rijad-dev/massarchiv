// Wunschliste: Teile, die du dir merkst, mit Urteil aus deiner Garderobe.
// Daneben die Liste „Aussortiert“: bleibt für immer, bis du selbst löschst.
// Das Urteil auf den Karten wird live berechnet und veraltet deshalb nie.

import React, { useEffect, useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link2, Share2, ShoppingBag, Trash2 } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { PageHead } from '../../ui/parts.jsx';
import FilterBar, { useViewFilters } from '../wardrobe/FilterBar.jsx';
import GarmentCard from '../wardrobe/GarmentCard.jsx';
import WishlistPanel from './WishlistPanel.jsx';
import LinkPaste from './LinkPaste.jsx';
import ShareWindow from '../share/ShareWindow.jsx';
import { useCopyLink } from '../share/useCopyLink.js';
import { useDoppelWindow } from '../doppel/useDoppelWindow.jsx';
import { doppelUrl } from '../../../shared/doppel.js';
import { bestShopLink } from '../../../shared/shops.js';
import { openExternal } from '../../lib/external.js';
import { applyFilters, facets, sanitizeFilters, basicFilters, categoryTabs } from '../../../shared/filter.js';
import { CATEGORIES } from '../../../shared/categories.js';
import { predictFit } from '../../../shared/fit/predict.js';
import { verdictWord } from '../../../shared/fit/explain.js';
import { compactCheck } from '../../../shared/migrate.js';
import { wishStatus, isImporting, dismissLabel } from '../../../shared/wishlist.js';
import { shortDate, formatCount } from '../../lib/format.js';
import { priceText } from './wish.js';
import { useFxRate } from '../../lib/fx.js';

const DEFAULTS = { list: 'wunsch', category: '', query: '', sort: 'neu' };
const GROUP = { passt: 'passt', knapp: 'weit', 'passt-nicht': 'eng' };

function badgeOf(entry) {
  const state = entry.import?.state;
  if (isImporting(entry)) return { group: 'offen', label: 'Liest aus…' };
  if (state === 'fehler') return { group: 'eng', label: 'Fehler beim Auslesen' };
  if (wishStatus(entry) === 'aussortiert') return { group: 'offen', label: dismissLabel(entry) };
  const v = entry.check?.hasBasis ? entry.check.verdict : null;
  return v ? { group: GROUP[v], label: `${entry.check.recommended} · ${verdictWord(v)}` } : { group: 'offen', label: 'Ohne Urteil' };
}

// Müll-Icon in der Kartenecke: auf der Wunschliste aussortieren, in
// „Aussortiert“ endgültig löschen; beides mit Rückgängig im Toast.
function TrashAction({ entry, dismissedView, onTrash }) {
  const verb = dismissedView ? 'Endgültig löschen' : 'Aussortieren';
  return (
    <button
      type="button"
      className="card-action"
      data-tone="danger"
      aria-label={`${verb}: ${entry.name || entry.brand || 'Teil'}`}
      title={verb}
      onClick={(e) => { e.stopPropagation(); onTrash(entry); }}
    >
      <Trash2 size={15} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

// Tasche in der Kartenecke: Teil in den Haul legen oder herausnehmen.
// Liegt es drin, bleibt die Tasche schwarz sichtbar.
function HaulAction({ entry, onToggle }) {
  const on = Boolean(entry.haul);
  const name = entry.name || entry.brand || 'Teil';
  return (
    <button
      type="button"
      className="card-action"
      aria-pressed={on}
      aria-label={on ? `Aus dem Haul nehmen: ${name}` : `In den Haul: ${name}`}
      title={on ? 'Aus dem Haul nehmen' : 'In den Haul'}
      onClick={(e) => { e.stopPropagation(); onToggle(entry); }}
    >
      <ShoppingBag size={15} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

// Kette in der Kartenecke: den eigenen KakoBuy-Affiliate-Link kopieren.
function CopyLinkAction({ entry, onCopy }) {
  return (
    <button
      type="button"
      className="card-action"
      aria-label={`Affiliate-Link kopieren: ${entry.name || entry.brand || 'Teil'}`}
      title="Affiliate-Link kopieren"
      onClick={(e) => { e.stopPropagation(); onCopy(entry); }}
    >
      <Link2 size={15} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

// „d“ in der Kartenecke: das Teil auf doppel.fit ansehen, im eingestellten
// Browser mit deiner Anmeldung dort; in der App geht es über das Panel. Mit
// bekannter Bildanzahl wird es zur Pille „d 994“.
function DoppelAction({ entry }) {
  const url = doppelUrl(entry.links);
  if (!url) return null;
  const name = entry.name || entry.brand || 'Teil';
  const count = entry.doppel?.count;
  const label = `Auf doppel.fit ansehen: ${name}${count !== undefined ? `, ${formatCount(count)} QC-Bilder` : ''}`;
  return (
    <button
      type="button"
      className="card-action"
      data-wide={count !== undefined || undefined}
      aria-label={label}
      title={count !== undefined ? `${formatCount(count)} QC-Bilder auf doppel.fit` : 'Auf doppel.fit ansehen'}
      onClick={(e) => { e.stopPropagation(); openExternal(url); }}
    >
      <span className="text-[16px] leading-none" aria-hidden>d</span>
      {count !== undefined && <span className="t-mono text-[11px] leading-none" aria-hidden>{formatCount(count)}</span>}
    </button>
  );
}

function ListSwitch({ value, counts, onChange }) {
  const id = useId();
  const items = [['wunsch', 'Wunschliste'], ['aussortiert', 'Aussortiert']];
  return (
    <div role="tablist" aria-label="Liste" className="inline-flex items-center gap-1 rounded-[10px] border border-line bg-surface p-1">
      {items.map(([key, label]) => {
        const active = value === key;
        return (
          <button key={key} type="button" role="tab" aria-selected={active} onClick={() => onChange(key)} className={`relative h-9 rounded-[7px] px-4 text-[15px] ${active ? 'text-white' : 'text-ink'}`}>
            {active && <motion.span layoutId={`list-${id}`} className="absolute inset-0 rounded-[7px] bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span className="relative">{label}<sup className="t-mono ml-0.5 text-[10px] opacity-70">{counts[key]}</sup></span>
          </button>
        );
      })}
    </div>
  );
}

export default function WishlistView({ onAdd, onAdded, onNavigate, onOpenAlbum }) {
  const { history, wardrobe, profile, dismissWish, deleteWish, unstarWish, toggleHaul } = useArchive();
  const [filters, setFilters] = useViewFilters('wunschliste', DEFAULTS);
  const [selectedId, setSelectedId] = useState(null);
  const { rate } = useFxRate();
  const [openDoppel, doppelWindow] = useDoppelWindow();
  const copyLink = useCopyLink(onNavigate);
  // null = zu, sonst die vorausgewählten IDs ('alle' = alle).
  const [sharing, setSharing] = useState(null);

  // Live-Urteil für jede Karte (rechnet nur neu, wenn sich Daten ändern).
  const entries = useMemo(() => history.map((h) => {
    if (!h.chart && !h.check) return h;
    return { ...h, check: compactCheck(predictFit({ wardrobe, product: h, prefs: { lengthPref: profile?.lengthPref }, profile }), h.check?.at) };
  }), [history, wardrobe, profile]);

  const counts = useMemo(() => ({
    wunsch: entries.filter((h) => wishStatus(h) === 'wunsch').length,
    aussortiert: entries.filter((h) => wishStatus(h) === 'aussortiert').length,
  }), [entries]);
  const dismissedView = filters.list === 'aussortiert';
  const list = useMemo(() => entries.filter((h) => wishStatus(h) === filters.list), [entries, filters.list]);

  const active = useMemo(() => basicFilters(filters), [filters]);
  const fc = useMemo(() => facets(list, active), [list, active]);
  useEffect(() => {
    const clean = sanitizeFilters(active, fc);
    if (clean.category !== active.category) setFilters((f) => ({ ...f, category: clean.category }));
  }, [fc, active, setFilters]);
  const items = useMemo(() => applyFilters(list, active, { dateKey: 'date' }), [list, active]);
  const selected = entries.find((h) => h.id === selectedId) ?? null;

  // Ein laufendes Auslesen lässt keine Änderung zu: dann wird der Eintrag
  // wie beim Stern zurückgenommen (Rückgängig setzt das Auslesen fort).
  const trash = (entry) => {
    if (dismissedView) deleteWish(entry);
    else if (isImporting(entry)) unstarWish(entry);
    else dismissWish(entry, [], '').catch(() => {});
  };

  const haul = (entry) => toggleHaul(entry, { size: entry.check?.recommended }).catch(() => {});

  const switchList = (next) => {
    setFilters((f) => ({ ...f, list: next }));
    setSelectedId(null);
  };

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead
        title={dismissedView ? 'Aussortiert' : 'Wunschliste'}
        text={dismissedView
          ? 'Was nicht passt oder nicht gefällt. Bleibt hier, bis du es selbst löschst.'
          : 'Was du dir merkst. Das Urteil rechnet sich mit jeder neuen Rückmeldung neu.'}
      >
        <div className="flex w-full flex-wrap items-start justify-end gap-2 md:w-auto">
          {!dismissedView && <LinkPaste onFound={(id) => setSelectedId(id)} onNavigate={onNavigate} />}
          {!dismissedView && counts.wunsch > 0 && <button type="button" className="btn h-[46px]" onClick={() => setSharing('alle')}><Share2 size={15} strokeWidth={1.5} aria-hidden /> Teilen</button>}
          <ListSwitch value={filters.list} counts={counts} onChange={switchList} />
        </div>
      </PageHead>
      {list.length === 0 ? (
        <div className="grid gap-4 pt-4 md:grid-cols-2">
          <p className="t-h2 max-w-[20ch]">{dismissedView ? 'Noch nichts aussortiert.' : 'Noch nichts auf der Wunschliste.'}</p>
          {dismissedView ? (
            <p className="text-ink-2">Was dir nicht passt oder nicht gefällt, schiebst du im Panel mit „Will ich nicht“ hierher. Alle Infos bleiben erhalten.</p>
          ) : (
            <div>
              <p className="text-ink-2">Öffne einen Seller und tipp im Album auf den Stern, füg oben einen Link ein (Yupoo, Weidian, Taobao, KakoBuy) oder zieh Screenshots eines Produkts in „Neues Teil“.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-accent" onClick={() => onNavigate('seller')}>Zu den Sellern</button>
                <button type="button" className="btn" onClick={onAdd}>Produkt prüfen</button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <FilterBar filters={filters} setFilters={setFilters} tabs={categoryTabs(CATEGORIES, fc.categories)} searchPlaceholder="Marke, Produkt, Seller …" />
          <div className={`mt-6 grid gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : ''}`}>
            <div className={`grid content-start gap-3 ${selected ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'}`}>
              <AnimatePresence mode="popLayout">
                {items.map((h, i) => (
                  <GarmentCard
                    key={h.id}
                    index={i}
                    garment={h}
                    selected={h.id === selectedId}
                    busy={isImporting(h)}
                    onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
                    badge={badgeOf(h)}
                    meta={[priceText(h, rate), shortDate(dismissedView ? h.dismissed?.at ?? h.date : h.date)].filter(Boolean).join(' · ')}
                    actions={h.id === selectedId ? null : (
                      <>
                        {!isImporting(h) && <DoppelAction entry={h} />}
                        {!dismissedView && !isImporting(h) && bestShopLink(h.links) && <CopyLinkAction entry={h} onCopy={copyLink} />}
                        {!dismissedView && !isImporting(h) && <HaulAction entry={h} onToggle={haul} />}
                        <TrashAction entry={h} dismissedView={dismissedView} onTrash={trash} />
                      </>
                    )}
                  />
                ))}
              </AnimatePresence>
              {items.length === 0 && <p className="col-span-full py-10 text-ink-2">Nichts gefunden. Kategorie wechseln oder Suche leeren.</p>}
            </div>
            <AnimatePresence mode="wait">
              {selected && (
                <WishlistPanel
                  key={selected.id}
                  entry={selected}
                  onClose={() => setSelectedId(null)}
                  onAdded={onAdded}
                  onOpenAlbum={onOpenAlbum}
                  onNavigate={onNavigate}
                  onOpenDoppel={openDoppel}
                  onShare={(id) => setSharing([id])}
                />
              )}
            </AnimatePresence>
          </div>
        </>
      )}
      {doppelWindow}
      <AnimatePresence>
        {sharing && (
          <ShareWindow
            key="share"
            kind="produkt"
            entries={history.filter((h) => wishStatus(h) === 'wunsch' && !isImporting(h))}
            initialIds={sharing === 'alle' ? null : sharing}
            onClose={() => setSharing(null)}
            onNavigate={onNavigate}
          />
        )}
      </AnimatePresence>
    </main>
  );
}
