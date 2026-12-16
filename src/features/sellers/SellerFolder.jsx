// Ordner eines Lieblings-Sellers. Er füllt sich mit den Covern neuer Drops:
// Ruht der Zeiger darauf, kippt die Vorderseite nach vorn und die Dateien
// heben sich; ein Klick öffnet den Ordner und fächert sie auf, ein Klick auf
// eine Datei öffnet das Album. Ein leerer Ordner öffnet direkt den Seller.
// Der schwarze Knopf öffnet immer den Seller.

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import './folder.css';
import { photoUrl, usePrefetchOnHover } from '../../lib/web.js';
import { formatPrice } from '../../../shared/yupoo.js';

// Formen in Zeichen-Einheiten: Rückwand mit Reiter rechts, Vorderseite mit
// Reiter links.
const BACK = 'M0 62A22 22 0 0 1 22 40L150 40C174 40 176 0 202 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z';
const FRONT = 'M0 22A22 22 0 0 1 22 0L112 0C138 0 142 30 168 30L318 30A22 22 0 0 1 340 52L340 176A22 22 0 0 1 318 198L22 198A22 22 0 0 1 0 176Z';
const MAX_FILES = 4;

// Kleine, feste Unordnung pro Datei (aus der Album-Nummer, nie zufällig).
function jitterOf(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const a = ((h & 0xffff) / 0xffff - 0.5) * 10;
  const b = (((h >>> 16) & 0xffff) / 0xffff - 0.5) * 3;
  return { jx: `${a.toFixed(2)}px`, jr: `${b.toFixed(2)}deg` };
}

const slotOf = (i, n) => (n <= 1 ? 0 : (i / (n - 1)) * 2 - 1);

export default function SellerFolder({ seller, drops, origin, webKey, status, onOpenSeller, onOpenAlbum, onSeen, delay = 0 }) {
  // wrapRef umfasst auch „Alle gesehen“ unter dem Ordner.
  const wrapRef = useRef(null);
  const rootRef = useRef(null);
  const filesRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const prefetch = usePrefetchOnHover(seller.url);
  const shown = drops.slice(0, MAX_FILES);
  // Die neueste Datei liegt vorn, direkt hinter dem Glas.
  const stack = [...shown].reverse();
  const unseen = drops.filter((d) => !d.seenAt).length;

  // Erscheinen beim ersten Sichtbarwerden, gestaffelt pro Ordner.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      const t = setTimeout(() => setEntered(true), 0);
      return () => clearTimeout(t);
    }
    let t = 0;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      t = window.setTimeout(() => setEntered(true), delay);
    }, { threshold: 0.25 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(t); };
  }, [delay]);

  // Licht und leichte Neigung folgen dem Zeiger, ohne neu zu rendern.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    let raf = 0;
    let px = 0;
    let py = 0;
    const write = () => {
      raf = 0;
      el.style.setProperty('--px', px.toFixed(3));
      el.style.setProperty('--py', py.toFixed(3));
    };
    const move = (e) => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      px = ((e.clientX - r.left) / r.width) * 2 - 1;
      py = ((e.clientY - r.top) / r.height) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(write);
    };
    const leave = () => {
      px = 0;
      py = 0;
      if (!raf) raf = requestAnimationFrame(write);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Geschlossene Dateien sind nicht per Tab erreichbar.
  useEffect(() => {
    filesRef.current?.toggleAttribute('inert', !open);
  }, [open]);

  // Esc und ein Klick daneben schließen den offenen Ordner. „Alle gesehen“
  // zählt nicht als daneben: Sonst schlösse schon das Drücken den Ordner, der
  // Knopf verschwände vor dem Klick und nichts würde als gesehen markiert.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector('.sf-hit')?.focus();
    };
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const rectOf = (el) => el?.getBoundingClientRect() ?? null;
  const openSeller = () => onOpenSeller(seller, rectOf(rootRef.current));
  const onFolder = () => {
    if (!shown.length) openSeller();
    else setOpen((o) => !o);
  };
  const openDrop = (d, el) => {
    onSeen({ ids: [d.id] });
    onOpenAlbum(d.url, rectOf(el));
  };

  const label = shown.length
    ? `${open ? 'Ordner schließen' : 'Ordner öffnen'}: ${seller.name}, ${unseen ? `${unseen} neu` : 'nichts Neues'}`
    : `${seller.name} öffnen, noch keine neuen Drops`;

  return (
    <div ref={wrapRef} className="flex flex-col items-center gap-2">
      <div ref={rootRef} className="sf" data-open={open || undefined} data-entered={entered || undefined} {...prefetch}>
        <div className="sf-stage">
          <div className="sf-tilt">
            <div className="sf-shadow" aria-hidden />
            <div className="sf-back" style={{ clipPath: `path('${BACK}')` }} aria-hidden />

            <div ref={filesRef} className="sf-files" role="list" aria-label={`Neue Drops von ${seller.name}`}>
              {stack.map((d, i) => {
                const { jx, jr } = jitterOf(d.albumId ?? d.id);
                const src = d.cover && origin ? photoUrl(origin, d.cover, webKey) : null;
                return (
                  <div key={d.id} role="listitem" style={{ display: 'contents' }}>
                    <button
                      type="button"
                      className="sf-file"
                      style={{ '--slot': slotOf(i, stack.length), '--depth': stack.length - 1 - i, '--jx': jx, '--jr': jr, zIndex: i + 1 }}
                      onClick={(e) => openDrop(d, e.currentTarget)}
                      aria-label={`${d.title || 'Album'} öffnen${d.seenAt ? '' : ', neu'}${d.price ? `, ${formatPrice(d.price)}` : ''}`}
                      title={d.title}
                    >
                      {src && <img src={src} alt="" loading="lazy" decoding="async" draggable={false} />}
                      {!d.seenAt && <span className="sf-file-dot" aria-hidden />}
                      {d.price && <span className="sf-file-price">{formatPrice(d.price)}</span>}
                    </button>
                  </div>
                );
              })}
            </div>
            {unseen > 0 && <span className="sf-back-count t-mono rounded-md bg-accent px-2 py-1 text-[12px] text-white" aria-hidden>{unseen} neu</span>}

            <div className="sf-front" style={{ clipPath: `path('${FRONT}')` }}>
              <svg className="sf-rim" width="340" height="198" viewBox="0 0 340 198" aria-hidden>
                <path d={FRONT} />
              </svg>
              <button type="button" className="sf-hit" aria-expanded={shown.length ? open : undefined} aria-label={label} onClick={onFolder} />
              <div className="sf-label">
                <span className="sf-name">{seller.name}</span>
                <span className="sf-status" data-tone={status.tone} title={status.text}>{status.text}</span>
              </div>
            </div>

            <button type="button" className="sf-key" onClick={openSeller} aria-label={`${seller.name} öffnen`}>
              <ArrowUpRight size={26} strokeWidth={1.5} aria-hidden />
            </button>
          </div>
        </div>
      </div>
      <div className="h-7">
        {open && unseen > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSeen({ sellerId: seller.id })}>Alle gesehen</button>
        )}
      </div>
    </div>
  );
}
