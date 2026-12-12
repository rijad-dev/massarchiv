// Steckbrief: optionale Maßband-Werte, Längen-Vorliebe und die gelernten
// Komfortfenster. Speichert beim Verlassen eines Feldes.

import React, { useMemo, useState } from 'react';
import { useArchive } from '../../app/archive.jsx';
import { DisplayTitle, BracketLabel, Reveal } from '../../ui/parts.jsx';
import { CATEGORIES } from '../../../shared/categories.js';
import { fitWindows } from '../../../shared/fit/model.js';
import { decisiveRegions, regionAxes, REGION_LABELS, isModeled } from '../../../shared/fit/feedback.js';
import { cm, plural } from '../../lib/format.js';

const MEASURES = [
  ['groesse', 'Körpergröße', 'cm'],
  ['gewicht', 'Gewicht', 'kg'],
  ['brustumfang', 'Brustumfang', 'cm, Maßband'],
  ['taillenumfang', 'Taillenumfang', 'cm, Maßband'],
  ['hueftumfang', 'Hüftumfang', 'cm, Maßband'],
];
const LENGTH_PREFS = [
  ['kuerzer', 'Lieber etwas kürzer'],
  ['egal', 'Egal'],
  ['laenger', 'Lieber etwas länger'],
];

export default function ProfileView() {
  const { profile, saveProfile, wardrobe } = useArchive();
  // Ungespeicherte Eingaben liegen als Entwurf über dem gespeicherten Steckbrief.
  const [draft, setDraft] = useState({});
  const p = { ...(profile ?? {}), ...draft };
  const edit = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  const commit = (changes = {}) => {
    if (!Object.keys(draft).length && !Object.keys(changes).length) return;
    const next = { ...p, ...changes };
    if (Object.keys(changes).length) setDraft((d) => ({ ...d, ...changes }));
    // Nach dem Speichern nur die Werte aus dem Entwurf nehmen, die gesendet
    // wurden; was inzwischen weiter getippt wurde, bleibt stehen.
    saveProfile(next)
      .then(() => setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k, v]) => next[k] !== v))))
      .catch(() => {});
  };

  const windows = useMemo(() => CATEGORIES.filter(isModeled).map((category) => {
    const w = fitWindows(wardrobe, category);
    const axis = decisiveRegions(category).flatMap((r) => regionAxes(r, category)).find((a) => w[a]);
    return axis ? { category, region: REGION_LABELS[decisiveRegions(category)[0]], win: w[axis] } : null;
  }).filter(Boolean), [wardrobe]);

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[calc(var(--header-h)+24px)]">
      <div className="mb-5 grid grid-cols-2 items-end border-b border-line pb-3">
        <BracketLabel index="C">Steckbrief</BracketLabel>
        <div className="t-label text-right text-ink-2">Alles optional</div>
      </div>
      <DisplayTitle lines={['Steckbrief']} />
      <div className="mt-10 grid gap-12 lg:grid-cols-2">
        <section>
          <h2 className="t-h3 mb-1">Deine Maße</h2>
          <p className="mb-5 max-w-[56ch] text-[15px] text-ink-2">Nur nötig für Shops, die Körpermaße statt Kleidungsmaße angeben. Einmal mit dem Maßband messen reicht.</p>
          <div className="grid grid-cols-2 gap-3">
            {MEASURES.map(([key, label, unit]) => (
              <label key={key} className="field">
                <span className="t-label text-ink-2">{label} <span className="text-ink-3">({unit})</span></span>
                <input className="input t-mono" inputMode="decimal" value={p[key] ?? ''} onChange={(e) => edit(key, e.target.value)} onBlur={() => commit()} />
              </label>
            ))}
          </div>
          <div className="mt-6">
            <span className="t-label text-ink-2">Längen bei Oberteilen</span>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-pill border border-line bg-canvas p-1">
              {LENGTH_PREFS.map(([value, label]) => (
                <button key={value} type="button" onClick={() => commit({ lengthPref: value })} className={`h-9 rounded-md text-[14px] ${(p.lengthPref ?? 'egal') === value ? 'fit-passt' : 'text-ink-2 hover:text-ink'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="field mt-6">
            <span className="t-label text-ink-2">Notizen</span>
            <textarea className="input" value={p.notizen ?? ''} onChange={(e) => edit('notizen', e.target.value)} onBlur={() => commit()} />
          </label>
        </section>
        <section>
          <h2 className="t-h3 mb-1">Deine Komfortfenster</h2>
          <p className="mb-5 max-w-[56ch] text-[15px] text-ink-2">Aus deiner Garderobe gelernt. So weit sollte ein Teil am Leitmaß sein, damit es dir passt.</p>
          {windows.length === 0 ? (
            <p className="text-ink-3">Noch keine Fenster. Bewerte ein paar Teile unter „Wie es sitzt“.</p>
          ) : (
            <ul className="border-b border-line">
              {windows.map(({ category, region, win }, i) => (
                <Reveal as="li" key={category} index={i} className="grid grid-cols-[1fr_auto] items-baseline gap-4 border-t border-line py-4">
                  <div>
                    <div className="t-h3">{category}</div>
                    <div className="mt-1 text-[13px] text-ink-3">{win.transferred ? 'Geschätzt aus verwandten Kategorien' : `Aus ${plural(win.nSame, 'eigenem Teil', 'eigenen Teilen')}`}</div>
                  </div>
                  <div className="text-right">
                    <div className="t-mono text-[15px]">{region} {cm(win.lo).replace(' cm', '')} bis {cm(win.hi)}</div>
                    <div className="t-mono text-[12px] text-ink-3">Ideal {cm(win.ideal)} ± {cm(win.sd)}</div>
                  </div>
                </Reveal>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
