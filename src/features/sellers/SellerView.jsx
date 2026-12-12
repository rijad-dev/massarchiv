// Seller: alle Seller-Links untereinander, durchsuchbar und filterbar.
// Oben die Favoriten (höchstens fünf) mit ihren neuen Drops. Ein Klick auf
// einen Seller öffnet ihn in der Leinwand.

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Search, X, Star } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { DisplayTitle, BracketLabel } from '../../ui/parts.jsx';
import Dropdown from '../../ui/Dropdown.jsx';
import { useViewFilters } from '../wardrobe/FilterBar.jsx';
import SellerRow from './SellerRow.jsx';
import AddSellers from './AddSellers.jsx';
import Hotbar from './Hotbar.jsx';
import { filterSellers, tagCounts, favoriteCount, MAX_FAVORITES } from '../../../shared/sellers.js';
import { plural } from '../../lib/format.js';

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
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[calc(var(--header-h)+24px)]">
      <section className="mb-8">
        <div className="mb-5 grid grid-cols-2 items-end border-b border-line pb-3">
          <BracketLabel index="C">Seller</BracketLabel>
          <div className="t-label text-right text-ink-2">{plural(sellers.length, 'Seller', 'Seller')} · {favorites} von {MAX_FAVORITES} Favoriten</div>
        </div>
        <DisplayTitle lines={['Seller']} />
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-[52ch] text-[17px] leading-snug text-ink-2">Deine Yupoo-Seiten an einem Ort. Ein Klick öffnet sie hier in Maßarchiv, der Stern im Album legt ein Teil auf die Wunschliste.</p>
          <button type="button" className="btn btn-accent btn-dot" onClick={() => setAdding(true)}>Seller hinzufügen</button>
        </div>
      </section>

      <Hotbar sellers={sellers} drops={drops} onOpenSeller={(seller, rect) => open(seller, rect)} onOpenAlbum={onOpenAlbum} onSeen={markDropsSeen} onCheck={checkDrops} />

      {sellers.length === 0 ? (
        <div className="grid gap-4 border-t border-line pt-8 md:grid-cols-2">
          <p className="t-h2 max-w-[20ch]">Noch keine Seller.</p>
          <div>
            <p className="text-ink-2">Füg deine Yupoo-Links ein, gern alle auf einmal. Maßarchiv erkennt die Seller und legt sie hier an.</p>
            <button type="button" className="btn btn-accent btn-dot mt-4" onClick={() => setAdding(true)}>Links einfügen</button>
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
              <button type="button" aria-pressed={filters.onlyFavorites} onClick={() => set('onlyFavorites')(!filters.onlyFavorites)} className={`btn col-span-2 md:col-span-1 ${filters.onlyFavorites ? 'border-[var(--accent-tint-2)] bg-accent-tint text-accent' : ''}`}>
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
    </main>
  );
}
