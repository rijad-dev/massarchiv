// Das Urteil in Groß: empfohlene Größe, Konfidenz mit Grund, pro Größe die
// Stellen (Brust passt +1 cm, Länge etwas kurz −2 cm). Alles berechnet.

import React from 'react';
import { motion } from 'motion/react';
import { explainVerdict, verdictWord } from '../../../shared/fit/explain.js';
import { REGION_LABELS, valueLabel } from '../../../shared/fit/feedback.js';
import { FitChip, valueGroup } from '../../ui/parts.jsx';
import { signedCm } from '../../lib/format.js';

const CONF_GROUP = { hoch: 'passt', mittel: 'weit', niedrig: 'offen' };
const VERDICT_GROUP = { passt: 'passt', knapp: 'weit', 'passt-nicht': 'eng' };

export default function VerdictCard({ verdict, onPickSize, pickedSize }) {
  if (!verdict) return null;
  const e = explainVerdict(verdict);

  if (!verdict.hasBasis) {
    return (
      <section className="rounded-card border border-line bg-canvas p-5" aria-live="polite">
        <div className="t-label mb-2 text-ink-3">Urteil</div>
        <div className="t-h3">Keine Einschätzung</div>
        <p className="mt-1 max-w-[60ch] text-[15px] text-ink-2">{verdict.reason}</p>
      </section>
    );
  }

  const rec = verdict.sizes.find((s) => s.size === verdict.recommended);
  return (
    <section className="rounded-card border border-line p-5" aria-live="polite">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="t-label text-ink-3">Urteil, berechnet aus deiner Garderobe</span>
        <FitChip group={CONF_GROUP[verdict.confidence]} label={`Sicherheit ${verdict.confidence}`} />
      </div>
      <motion.div key={verdict.recommended} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} className="flex items-baseline gap-4">
        <span className="t-h1">{verdict.recommended}</span>
        <span className={`t-h3 ${rec?.verdict === 'passt' ? 'text-accent' : rec?.verdict === 'passt-nicht' ? 'text-tight' : 'text-loose'}`}>{verdictWord(rec?.verdict)}</span>
      </motion.div>
      {e.between && <p className="mt-2 text-[15px]">{e.between}</p>}
      <ul className="mt-3 flex flex-col gap-1 text-[14px] text-ink-2">
        {e.lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="mt-3 text-[13px] text-ink-3">{verdict.confidenceReason}{verdict.tip ? ` ${verdict.tip}` : ''}</p>

      <div className="mt-4 border-t border-line">
        {verdict.sizes.filter((s) => s.verdict).map((s) => (
          <button
            key={s.size}
            type="button"
            onClick={onPickSize ? () => onPickSize(s.size) : undefined}
            className={`flex w-full flex-wrap items-center gap-2 border-b border-line px-2 py-2.5 text-left ${onPickSize ? 'hover:bg-canvas' : 'cursor-default'} ${pickedSize === s.size ? 'bg-canvas shadow-[inset_3px_0_0_var(--ink)]' : ''}`}
          >
            <span className="t-mono w-14 shrink-0 text-[14px]">{s.size}</span>
            <FitChip group={VERDICT_GROUP[s.verdict]} label={verdictWord(s.verdict)} />
            <span className="flex flex-wrap gap-1.5">
              {s.axes.map((a) => (
                <span key={a.axis} className={`chip fit-${valueGroup(a.likely)} normal-case`}>
                  {REGION_LABELS[a.region]} {valueLabel(a.region, a.likely)} {signedCm(a.delta)}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>

      {(verdict.warnings.length > 0 || verdict.brandMemory.length > 0) && (
        <div className="mt-4 flex flex-col gap-1.5 text-[13px]">
          {verdict.brandMemory.map((b) => (
            <p key={b.garmentId} className="text-ink-2">Von dieser Marke hast du: {b.label} in {b.ownedSize || 'unbekannter Größe'}, {b.fit}.</p>
          ))}
          {verdict.warnings.map((w) => <p key={w} className="text-loose">{w}</p>)}
        </div>
      )}
    </section>
  );
}
