// Eine Zeile im Haul: Bild (öffnet die Bildansicht), Name (öffnet das
// Produkt), Größe, Gewicht (leer = Schätzung nach Kategorie), Preis mit
// Quelle, Preis holen, entfernen. Eingaben speichern beim Verlassen des Feldes.

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { RefreshCw, X } from 'lucide-react';
import { GarmentPlaceholder } from '../wardrobe/GarmentCard.jsx';
import { coverImage } from '../wardrobe/garment.js';
import { itemWeight, priceOf, MAX_WEIGHT_G } from '../../../shared/haul.js';
import { bestShopLink } from '../../../shared/shops.js';
import { shortDate, formatYuan } from '../../lib/format.js';

const SOURCE = { weidian: 'Weidian', yupoo: 'Albumtitel', hand: 'von Hand' };
const SHOP = { weidian: 'Weidian', taobao: 'Taobao', tmall: 'Tmall', 1688: '1688' };

function sourceText(p) {
  if (!p) return '';
  if (p.source === 'weidian' && p.at) return `${SOURCE.weidian}, ${shortDate(p.at)}${p.sku ? ` · ${p.sku}` : ''}`;
  return SOURCE[p.source] ?? '';
}

// Zahl aus einem Eingabefeld: leer heißt „nicht gesetzt“.
function parseNumber(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export default function HaulRow({ entry, busy, selected = false, onOpen, onSave, onFetchPrice, onRemove, onOpenImages }) {
  const img = coverImage(entry);
  const weight = itemWeight(entry);
  const price = priceOf(entry);
  const shop = bestShopLink(entry.links);
  const sizes = (entry.chart?.sizes ?? []).filter(Boolean);
  const size = entry.haul?.size ?? entry.check?.recommended ?? '';
  const [sizeText, setSizeText] = useState(size);
  const [weightText, setWeightText] = useState(entry.weightG ? String(entry.weightG) : '');
  const [priceText, setPriceText] = useState(price?.source === 'hand' ? String(price.cny).replace('.', ',') : '');
  const [weightError, setWeightError] = useState('');
  const [priceError, setPriceError] = useState('');

  const commitWeight = () => {
    const n = parseNumber(weightText);
    if (n === null) {
      setWeightError('');
      if (entry.weightG) onSave({ ...entry, weightG: null });
      return;
    }
    if (!Number.isInteger(n) || n < 1 || n > MAX_WEIGHT_G) {
      setWeightError(`Ganze Gramm, 1 bis ${MAX_WEIGHT_G}.`);
      return;
    }
    setWeightError('');
    if (n !== entry.weightG) onSave({ ...entry, weightG: n });
  };

  const commitPrice = () => {
    const n = parseNumber(priceText);
    if (n === null) {
      setPriceError('');
      if (entry.price?.source === 'hand') onSave({ ...entry, price: null });
      return;
    }
    if (!(n > 0 && n <= 100000)) {
      setPriceError('Preis in ¥, größer als 0.');
      return;
    }
    setPriceError('');
    const cny = Math.round(n * 100) / 100;
    if (entry.price?.source !== 'hand' || entry.price.cny !== cny) onSave({ ...entry, price: { cny, source: 'hand', at: new Date().toISOString() } });
  };

  const fetchTip = !shop ? 'Kein Shop-Link beim Teil' : shop.shop !== 'weidian' ? `${SHOP[shop.shop]} lässt den Preis nicht automatisch lesen` : 'Preis bei Weidian holen';

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className={`grid grid-cols-[64px_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 rounded-card bg-surface p-3 transition-shadow duration-200 md:grid-cols-[72px_minmax(0,1.3fr)_minmax(0,0.7fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] ${selected ? 'shadow-[0_0_0_1.5px_#0b0b0b]' : ''}`}
    >
      <button type="button" className="grid aspect-square w-full place-items-center overflow-hidden rounded-lg bg-surface md:self-center" onClick={(e) => onOpenImages(entry, e.currentTarget.querySelector('img'))} disabled={!img} aria-label={`Bilder von ${entry.name || 'diesem Teil'} öffnen`}>
        {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-contain" /> : <GarmentPlaceholder garment={entry} compact />}
      </button>

      <button type="button" className="group min-w-0 rounded-md text-left md:self-center" onClick={() => onOpen(entry)} aria-expanded={selected} aria-label={`${entry.name || entry.brand || 'Teil'} ansehen`}>
        <span className="block truncate text-[16px] leading-tight decoration-[1.5px] underline-offset-4 group-hover:underline">{entry.name || entry.brand || 'Ohne Namen'}</span>
        <span className="t-mono mt-1 block truncate text-[12px] text-ink-3">{[entry.brand, entry.category].filter(Boolean).join(' · ')}</span>
      </button>

      <button type="button" className="btn btn-ghost btn-icon col-start-3 row-start-1 self-start md:col-start-auto md:row-start-auto md:self-center" onClick={() => onRemove(entry)} aria-label={`${entry.name || 'Teil'} aus dem Haul nehmen`}>
        <X size={16} strokeWidth={1.5} />
      </button>

      <label className="field col-span-3 md:col-span-1">
        <span className="t-label text-ink-3">Größe</span>
        {sizes.length ? (
          <select className="input h-9" value={size} onChange={(e) => onSave({ ...entry, haul: { ...entry.haul, size: e.target.value } })}>
            {!sizes.includes(size) && <option value={size}>{size || 'wählen'}</option>}
            {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        ) : (
          <input
            className="input h-9"
            value={sizeText}
            maxLength={40}
            onChange={(e) => setSizeText(e.target.value)}
            onBlur={() => { if (sizeText.trim() !== (entry.haul?.size ?? '')) onSave({ ...entry, haul: { ...entry.haul, size: sizeText.trim() } }); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            placeholder="z. B. M"
          />
        )}
      </label>

      <label className="field col-span-3 md:col-span-1">
        <span className="t-label text-ink-3">Gewicht (g)</span>
        <input
          className={`input t-mono h-9 ${weightError ? 'border-tight' : ''}`}
          inputMode="numeric"
          value={weightText}
          onChange={(e) => setWeightText(e.target.value)}
          onBlur={commitWeight}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          placeholder={`≈ ${weight.estimated ? weight.grams : itemWeight({ category: entry.category }).grams}`}
          aria-invalid={Boolean(weightError)}
        />
        {weightError && <span className="text-[12px] text-tight">{weightError}</span>}
      </label>

      <div className="field col-span-3 md:col-span-1">
        <span className="t-label text-ink-3">Preis</span>
        <div className="flex items-center gap-2">
          <input
            className={`input t-mono h-9 ${priceError ? 'border-tight' : ''}`}
            inputMode="decimal"
            value={priceText}
            onChange={(e) => setPriceText(e.target.value)}
            onBlur={commitPrice}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            placeholder={price && price.source !== 'hand' ? formatYuan(price.cny) : '¥ von Hand'}
            aria-label="Preis in Yuan"
            aria-invalid={Boolean(priceError)}
          />
          <button type="button" className="btn btn-icon shrink-0" onClick={() => onFetchPrice(entry)} disabled={busy || shop?.shop !== 'weidian'} title={fetchTip} aria-label={fetchTip}>
            <RefreshCw size={15} strokeWidth={1.5} className={busy ? 'animate-spin' : ''} />
          </button>
        </div>
        <span className={`text-[12px] ${priceError ? 'text-tight' : 'text-ink-3'}`}>{priceError || (price ? `${formatYuan(price.cny)} · ${sourceText(price)}` : 'Noch kein Preis')}</span>
      </div>
    </motion.li>
  );
}
