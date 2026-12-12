// Favoriten-Leiste oben im Seller-Tab: die bis zu fünf Lieblings-Seller mit
// ihren neuesten Drops. Neue Alben tragen einen blauen Punkt; ein Klick aufs
// Cover öffnet das Album direkt in der Leinwand und gilt als gesehen.

import React from 'react';
import { motion } from 'motion/react';
import { BracketLabel } from '../../ui/parts.jsx';
import { useWebOrigin, photoUrl } from '../../lib/web.js';
import { formatPrice } from '../../../shared/yupoo.js';
import { ago, clockTime } from '../../lib/format.js';

const NEXT_CHECK_MS = 20 * 60_000;

function statusOf(seller, unseen) {
  const w = seller.watch;
  if (w?.error) return `Yupoo nicht erreichbar, nächste Prüfung ${clockTime(Date.parse(w.checkedAt) + NEXT_CHECK_MS)}`;
  if (!w?.checkedAt) return 'Wird gleich geprüft';
  return unseen ? `geprüft ${ago(w.checkedAt)}` : `nichts Neues · geprüft ${ago(w.checkedAt)}`;
}

function Tile({ seller, drops, index, origin, onOpenSeller, onOpenAlbum, onSeen }) {
  const unseen = drops.filter((d) => !d.seenAt).length;
  const shown = [...drops].sort((a, b) => Number(Boolean(a.seenAt)) - Number(Boolean(b.seenAt))).slice(0, 4);
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
      className={`flex w-[78vw] shrink-0 snap-start flex-col rounded-card border bg-surface p-3 md:w-auto ${unseen ? 'border-[var(--accent-tint-2)]' : 'border-line'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <button type="button" className="min-w-0 text-left" onClick={(e) => onOpenSeller(seller, e.currentTarget.closest('article')?.getBoundingClientRect())}>
          <span className="block truncate text-[19px] leading-tight tracking-[-0.02em]">{seller.name}</span>
          <span className={`t-label block truncate ${seller.watch?.error ? 'text-tight' : 'text-ink-3'}`}>{statusOf(seller, unseen)}</span>
        </button>
        {unseen > 0 && <span className="t-mono shrink-0 rounded-md bg-accent px-2 py-1 text-[11px] text-white">{unseen} neu</span>}
      </div>
      {shown.length > 0 ? (
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {shown.map((d) => (
            <button
              key={d.id}
              type="button"
              className="group relative aspect-square overflow-hidden rounded-lg bg-tile"
              onClick={(e) => { onSeen({ ids: [d.id] }); onOpenAlbum(d.url, e.currentTarget.getBoundingClientRect()); }}
              aria-label={`${d.title || 'Album'} öffnen${d.seenAt ? '' : ', neu'}`}
              title={d.title}
            >
              {d.cover && origin && <img src={photoUrl(origin, d.cover)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
              {!d.seenAt && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-surface" aria-hidden />}
              {d.price && <span className="t-mono absolute inset-x-0 bottom-0 bg-[rgba(255,255,255,0.88)] px-1 text-[10px] leading-4">{formatPrice(d.price)}</span>}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[13px] text-ink-3">Noch keine neuen Alben seit dem Merken.</p>
      )}
      {unseen > 0 && (
        <button type="button" className="t-label mt-2 self-start text-ink-2 hover:text-ink" onClick={() => onSeen({ sellerId: seller.id })}>Alle gesehen</button>
      )}
    </motion.article>
  );
}

export default function Hotbar({ sellers, drops, onOpenSeller, onOpenAlbum, onSeen, onCheck }) {
  const { origin } = useWebOrigin();
  const favorites = sellers.filter((s) => s.favorite && s.kind === 'yupoo');
  const tiles = favorites
    .map((seller) => ({ seller, drops: drops.filter((d) => d.sellerId === seller.id) }))
    .sort((a, b) => b.drops.filter((d) => !d.seenAt).length - a.drops.filter((d) => !d.seenAt).length || a.seller.name.localeCompare(b.seller.name, 'de'));

  return (
    <section className="mb-10" aria-label="Favoriten und neue Drops">
      <div className="mb-3 flex items-end justify-between gap-3 border-b border-line pb-3">
        <BracketLabel index="F">Favoriten · neue Drops</BracketLabel>
        {favorites.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={onCheck}>Jetzt prüfen</button>}
      </div>
      {favorites.length === 0 ? (
        <p className="max-w-[60ch] text-[15px] text-ink-2">Markier bis zu 5 Seller mit dem Stern, dann siehst du hier ihre neuen Drops. Maßarchiv schaut alle 20 Minuten nach, solange es läuft.</p>
      ) : (
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 xl:grid-cols-5">
          {tiles.map(({ seller, drops: own }, i) => (
            <Tile key={seller.id} seller={seller} drops={own} index={i} origin={origin} onOpenSeller={onOpenSeller} onOpenAlbum={onOpenAlbum} onSeen={onSeen} />
          ))}
        </div>
      )}
    </section>
  );
}
