// Favoriten oben im Seller-Tab: die bis zu sechs Lieblings-Seller als Ordner,
// gefüllt mit den Covern ihrer neuesten Drops. Neue Alben tragen einen blauen
// Punkt; eine Datei öffnet das Album direkt in der Leinwand und gilt als
// gesehen, der schwarze Knopf öffnet den Seller.

import React, { useState } from 'react';
import { useWebOrigin } from '../../lib/web.js';
import { ago, clockTime } from '../../lib/format.js';
import SellerFolder from './SellerFolder.jsx';
import { MAX_FAVORITES } from '../../../shared/sellers.js';

const NEXT_CHECK_MS = 20 * 60_000;

function statusOf(seller, unseen) {
  const w = seller.watch;
  if (w?.error) return { text: `Yupoo nicht erreichbar, nächste Prüfung ${clockTime(Date.parse(w.checkedAt) + NEXT_CHECK_MS)}`, tone: 'fehler' };
  if (!w?.checkedAt) return { text: 'Wird gleich geprüft', tone: null };
  if (unseen) return { text: `${unseen} neu · geprüft ${ago(w.checkedAt)}`, tone: 'neu' };
  return { text: `nichts Neues · geprüft ${ago(w.checkedAt)}`, tone: null };
}

// Neueste zuerst: höhere Album-Nummer, sonst später gefunden.
const newestFirst = (a, b) => (Number(b.albumId) || 0) - (Number(a.albumId) || 0) || String(b.firstSeenAt ?? '').localeCompare(String(a.firstSeenAt ?? ''));

export default function Hotbar({ sellers, drops, onOpenSeller, onOpenAlbum, onSeen, onCheck }) {
  const { origin, key } = useWebOrigin();
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try {
      await onCheck();
    } finally {
      setChecking(false);
    }
  };
  const favorites = sellers.filter((s) => s.favorite && s.kind === 'yupoo');
  const folders = favorites
    .map((seller) => {
      const own = drops.filter((d) => d.sellerId === seller.id).sort(newestFirst);
      return { seller, drops: own, unseen: own.filter((d) => !d.seenAt).length };
    })
    .sort((a, b) => b.unseen - a.unseen || a.seller.name.localeCompare(b.seller.name, 'de'));

  return (
    <section className="mb-10" aria-label="Favoriten und neue Drops">
      <div className="mb-1 flex items-end justify-between gap-3">
        <h2 className="t-h3">Favoriten und neue Drops</h2>
        {favorites.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={check} disabled={checking} aria-busy={checking}>
            {checking ? 'Prüft …' : 'Jetzt prüfen'}
          </button>
        )}
      </div>
      {favorites.length === 0 ? (
        <p className="max-w-[60ch] text-[15px] text-ink-2">Markier bis zu {MAX_FAVORITES} Seller mit dem Stern, dann siehst du hier ihre neuen Drops. Maßarchiv schaut alle 20 Minuten nach, solange es läuft.</p>
      ) : (
        <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pt-8 md:mx-0 md:grid md:grid-cols-[repeat(auto-fill,minmax(264px,1fr))] md:justify-items-center md:overflow-visible md:px-0 md:pt-4">
          {folders.map(({ seller, drops: own, unseen }, i) => (
            <div key={seller.id} className="shrink-0 snap-start">
              <SellerFolder
                seller={seller}
                drops={own}
                origin={origin}
                webKey={key}
                status={statusOf(seller, unseen)}
                onOpenSeller={onOpenSeller}
                onOpenAlbum={onOpenAlbum}
                onSeen={onSeen}
                delay={i * 70}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
