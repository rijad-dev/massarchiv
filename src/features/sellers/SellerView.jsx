// Seller: alle Seller-Links untereinander, durchsuchbar und filterbar.
// Oben die Favoriten (höchstens sechs) mit ihren neuen Drops. Ein Klick auf
// einen Seller öffnet ihn in der Leinwand.

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Search, X, Star, Share2 } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { PageHead } from '../../ui/parts.jsx';
import Dropdown from '../../ui/Dropdown.jsx';
import { useViewFilters } from '../wardrobe/FilterBar.jsx';
import SellerRow from './SellerRow.jsx';
import AddSellers from './AddSellers.jsx';
import Hotbar from './Hotbar.jsx';
import ShareWindow from '../share/ShareWindow.jsx';
import { filterSellers, tagCounts, favoriteCount, MAX_FAVORITES } from '../../../shared/sellers.js';

const DEFAULTS = { query: '', tag: '', sort: 'name', onlyFavorites: false };
const SORTS = [
  { value: 'geoeffnet', label: 'Zuletzt geöffnet' },
  { value: 'neu', label: 'Neu hinzugefügt' },
];

export default function SellerView({ onOpen, onOpenAlbum }) {
  const { sellers, drops, saveSeller, deleteSeller, checkDrops, markDropsSeen } = useArchive();
  const toast = useToast();
  const [filters, setFilters] = useViewFilters('seller', DEFAULTS);
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState(false);
  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));

  const tags = useMemo(() => tagCounts(sellers), [sellers]);
  const tag = tags.has(filters.tag) ? filters.tag : '';
  const items = useMemo(() => filterSellers(sellers, { ...filters, tag }), [sellers, filters, tag]);
  const favorites = favoriteCount(sellers);

  // Beim Öffnen des Tabs veraltete Favoriten prüfen lassen (läuft im Hintergrund).
  useEffect(() => { checkDrops(); }, [checkDrops]);

  const toggleFavorite = (seller) => {
    if (!seller.favorite && favorites >= MAX_FAVORITES) {
      toast.show(`Höchstens ${MAX_FAVORITES} Favoriten. Nimm erst einen raus.`, { tone: 'error', key: 'favoriten' });
      return;
    }
    saveSeller({ ...seller, favorite: !seller.favorite }).catch(() => {});
  };

  const open = (seller, rect) => {
    saveSeller({ ...seller, lastOpenedAt: new Date().toISOString() }).catch(() => {});
    onOpen(seller, rect);
  };

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead title="Seller" text="Deine Yupoo-Seiten an einem Ort. Ein Klick öffnet sie hier in Maßarchiv, der Stern im Album legt ein Teil auf die Wunschliste.">
        <div className="flex flex-wrap gap-2">
          {sellers.length > 0 && <button type="button" className="btn" onClick={() => setSharing(true)}><Share2 size={15} strokeWidth={1.5} aria-hidden /> Liste teilen</button>}
          <button type="button" className="btn btn-accent" onClick={() => setAdding(true)}>Seller hinzufügen</button>
        </div>
      </PageHead>

      <Hotbar sellers={sellers} drops={drops} onOpenSeller={(seller, rect) => open(seller, rect)} onOpenAlbum={onOpenAlbum} onSeen={markDropsSeen} onCheck={() => checkDrops({ force: true })} />

      {sellers.length === 0 ? (
        <div className="grid gap-4 pt-4 md:grid-cols-2">
          <p className="t-h2 max-w-[20ch]">Noch keine Seller.</p>
          <div>
            <p className="text-ink-2">Füg deine Yupoo-Links ein, gern alle auf einmal. Maßarchiv erkennt die Seller und legt sie hier an.</p>
            <button type="button" className="btn btn-accent mt-4" onClick={() => setAdding(true)}>Links einfügen</button>
          </div>
        </div>
      ) : (
        <>
          <div className="sticky top-0 z-30 -mx-4 bg-[rgba(243,243,243,0.92)] px-4 py-3 backdrop-blur-md">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,1fr))_auto]">
              <label className="relative col-span-2 md:col-span-1">
                <span className="sr-only">Seller suchen</span>
                <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input value={filters.query} onChange={(e) => set('query')(e.target.value)} placeholder="Suchen: Name, Schlagwort, Notiz…" autoComplete="off" className="input h-9 pl-9 pr-9" />
                {filters.query && (
                  <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink" onClick={() => set('query')('')} aria-label="Suche leeren"><X size={15} strokeWidth={1.5} /></button>
                )}
              </label>
              <Dropdown label="Schlagwort" allLabel="Alle Schlagworte" value={tag} options={[...tags.entries()].map(([t, n]) => ({ value: t, label: t, count: n }))} onChange={set('tag')} />
              <Dropdown label="Sortierung" allLabel="Name" value={filters.sort === 'name' ? '' : filters.sort} options={SORTS} onChange={(v) => set('sort')(v || 'name')} />
              <button type="button" aria-pressed={filters.onlyFavorites} onClick={() => set('onlyFavorites')(!filters.onlyFavorites)} className={`btn col-span-2 md:col-span-1 ${filters.onlyFavorites ? 'btn-dark' : ''}`}>
                <Star size={15} strokeWidth={1.5} fill={filters.onlyFavorites ? 'currentColor' : 'none'} /> Nur Favoriten
              </button>
            </div>
          </div>
          <ul className="dim-group mt-4 border-b border-line" aria-label="Seller">
            <AnimatePresence initial={false}>
              {items.map((s) => (
                <SellerRow
                  key={s.id}
                  seller={s}
                  onOpen={open}
                  onToggleFavorite={toggleFavorite}
                  onSave={(next) => saveSeller(next, { quiet: false, undoFrom: s }).catch(() => {})}
                  onDelete={deleteSeller}
                />
              ))}
            </AnimatePresence>
          </ul>
          {items.length === 0 && <p className="py-10 text-ink-2">Kein Seller passt. Suche oder Filter lockern.</p>}
        </>
      )}
      <AnimatePresence>{adding && <AddSellers key="add-sellers" onClose={() => setAdding(false)} />}</AnimatePresence>
      <AnimatePresence>{sharing && <ShareWindow key="share" kind="seller" entries={filterSellers(sellers)} onClose={() => setSharing(false)} />}</AnimatePresence>
    </main>
  );
}
