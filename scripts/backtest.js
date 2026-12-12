// Backtest: alte gegen neue Größen-Engine auf einer Kopie der echten Daten.
//
//   npm run backtest -- --db dev-data/wardrobe.db [--labels datei.local.json] [--table] [--write-labels datei.local.json]
//
// Liest die Datenbank nur schreibgeschützt. Leave-one-out: Jedes Teil mit
// Rückmeldung wird herausgenommen und aus dem Rest vorhergesagt.
//   Größentest: passt → eigene Größe, eng → größere, weit → kleinere Größe.
//   Regionentest (nur neu): Label an der eigenen Größe exakt oder benachbart.
// Läuft über vite-node, weil die alte Engine Importe ohne Dateiendung nutzt.

import fs from 'node:fs';
import sqlite3 from 'sqlite3';
import { computeSizeRecommendation } from './legacy-engine/sizeMatch';
import {
  predictFit,
  suggestFeedback,
  normalizeChart,
  matchOwnedSize,
  decisiveRegions,
  regionsFor,
  isModeled,
  valueLabel,
  findDuplicates,
} from '../shared/fit/index.js';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return null;
  const next = process.argv[i + 1];
  return next && !next.startsWith('--') ? next : true;
}

function readRows(dbPath, table) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (e) => e && reject(e));
    db.all(`SELECT data FROM ${table}`, (e, rows) => {
      db.close();
      if (e) reject(e);
      else resolve(rows.map((r) => JSON.parse(r.data)));
    });
  });
}

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : 'n/a');
const label = (g) => [g.brand, g.name].filter(Boolean).join(' ').slice(0, 34);

// Wahrheit für den Größentest: schlechteste entscheidende Region.
function truthValue(feedback, category) {
  const vals = decisiveRegions(category).map((r) => feedback?.[r]).filter(Number.isInteger);
  if (!vals.length) return null;
  return vals.reduce((w, v) => (Math.abs(v) > Math.abs(w) || (Math.abs(v) === Math.abs(w) && v < w) ? v : w));
}

// Streng (wie im Plan): passt → eigene Größe, eng → größer, weit → kleiner.
function sizeHit(rec, owned, sizes, truth) {
  if (!rec) return null;
  const ri = sizes.indexOf(rec);
  const oi = sizes.indexOf(owned);
  if (ri < 0 || oi < 0) return null;
  if (truth === 0) return ri === oi;
  return truth < 0 ? ri > oi : ri < oi;
}

// Tolerant: „etwas eng/weit“ ist tragbar, also zählen die eigene Größe und
// ein Schritt in die richtige Richtung. Bei „zu eng/weit“ muss es wechseln.
function sizeOk(rec, owned, sizes, truth) {
  if (!rec) return null;
  const ri = sizes.indexOf(rec);
  const oi = sizes.indexOf(owned);
  if (ri < 0 || oi < 0) return null;
  const step = ri - oi;
  if (truth === 0) return step === 0;
  const dir = truth < 0 ? 1 : -1;
  if (Math.abs(truth) === 1) return step === 0 || step === dir;
  return Math.sign(step) === dir;
}

async function main() {
  const dbPath = arg('db');
  if (!dbPath || dbPath === true) {
    console.error('Bitte --db <pfad> angeben (eine Kopie, nie die echte Datenbank).');
    process.exit(1);
  }
  const wardrobeRaw = await readRows(dbPath, 'wardrobe');
  const history = await readRows(dbPath, 'history');
  const labelsPath = arg('labels');
  const labels = labelsPath && labelsPath !== true && fs.existsSync(labelsPath) ? JSON.parse(fs.readFileSync(labelsPath, 'utf8')).labels ?? {} : null;

  const feedbackOf = (g) => (labels && labels[g.id]) || suggestFeedback(g);
  const wardrobe = wardrobeRaw.map((g) => ({ ...g, feedback: feedbackOf(g) }));
  const dups = findDuplicates(wardrobeRaw);

  const writePath = arg('write-labels');
  if (writePath && writePath !== true) {
    const out = { quelle: labels ? 'labels' : 'notiz-vorschlag', bestaetigt: false, labels: Object.fromEntries(wardrobe.map((g) => [g.id, g.feedback])) };
    fs.writeFileSync(writePath, JSON.stringify(out, null, 2));
    console.log(`Labels geschrieben: ${writePath}`);
  }

  if (arg('table')) {
    console.log('| Teil | Kategorie | Größe | alte Angabe | Regionen (Vorschlag) | Notiz |');
    console.log('|---|---|---|---|---|---|');
    for (const g of wardrobe) {
      const regions = Object.entries(g.feedback ?? {}).filter(([, v]) => v !== null)
        .map(([r, v]) => `${r}: ${valueLabel(r, v)}`).join(', ');
      console.log(`| ${label(g)} | ${g.category} | ${g.ownedSize || '-'} | ${g.fit} | ${regions || '-'} | ${String(g.fitNote || '').replace(/\|/g, '/')} |`);
    }
    return;
  }

  const sizeTest = { old: { hit: 0, ok: 0, n: 0, none: 0 }, neu: { hit: 0, ok: 0, n: 0, none: 0 } };
  const details = [];
  const regionTest = { exact: 0, adjacent: 0, n: 0, covered: 0 };
  const conf = { old: {}, neu: {} };
  const rows = [];

  for (const g of wardrobe) {
    if (!isModeled(g.category) || dups.has(g.id)) continue;
    const chart = normalizeChart(g.chart, { category: g.category });
    if (!chart || chart.chartType !== 'kleidung') continue;
    const owned = matchOwnedSize(g.ownedSize, chart.sizes);
    const truth = truthValue(g.feedback, g.category);
    if (!owned || truth === null) continue;

    const othersRaw = wardrobeRaw.filter((x) => x.id !== g.id && dups.get(x.id) !== g.id && dups.get(g.id) !== x.id);
    const others = wardrobe.filter((x) => othersRaw.some((o) => o.id === x.id));

    const oldRes = computeSizeRecommendation({ wardrobe: othersRaw, category: g.category, chart: g.chart, material: g.material });
    const newRes = predictFit({ wardrobe: others, product: { category: g.category, chart: g.chart, brand: g.brand } });

    const oldRec = oldRes.hasBasis ? oldRes.recommended : null;
    const newRec = newRes.hasBasis ? newRes.recommended : null;
    const oldHit = sizeHit(oldRec, owned, chart.sizes, truth);
    const newHit = sizeHit(newRec, owned, chart.sizes, truth);
    for (const [key, rec, hit] of [['old', oldRec, oldHit], ['neu', newRec, newHit]]) {
      sizeTest[key].n++;
      if (hit === null) sizeTest[key].none++;
      else if (hit) sizeTest[key].hit++;
      if (sizeOk(rec, owned, chart.sizes, truth)) sizeTest[key].ok++;
    }
    conf.old[oldRes.hasBasis ? oldRes.confidence : 'keine'] = (conf.old[oldRes.hasBasis ? oldRes.confidence : 'keine'] ?? 0) + 1;
    conf.neu[newRes.hasBasis ? newRes.confidence : 'keine'] = (conf.neu[newRes.hasBasis ? newRes.confidence : 'keine'] ?? 0) + 1;

    const ownedSize = newRes.sizes?.find((s) => s.size === owned);
    for (const region of regionsFor(g.category)) {
      const truthLabel = g.feedback?.[region];
      if (!Number.isInteger(truthLabel)) continue;
      const axisPred = ownedSize?.axes.find((a) => a.region === region);
      regionTest.n++;
      if (!axisPred) continue;
      regionTest.covered++;
      if (axisPred.likely === truthLabel) regionTest.exact++;
      if (Math.abs(axisPred.likely - truthLabel) <= 1) regionTest.adjacent++;
      const p = axisPred.probs.map((x) => Math.round(x * 100)).join('/');
      details.push(`| ${label(g)} | ${region} | ${Math.round(axisPred.value * 10) / 10} | ${Math.round(axisPred.ideal * 10) / 10} | ${valueLabel(region, truthLabel)} | ${valueLabel(region, axisPred.likely)} | ${p} |`);
    }

    rows.push(`| ${label(g)} | ${g.category} | ${owned} | ${valueLabel(decisiveRegions(g.category)[0], truth)} | ${oldRes.hasBasis ? `${oldRes.recommended} (${oldRes.confidence})` : 'keine'} ${oldHit === null ? '' : oldHit ? '✓' : '✗'} | ${newRes.hasBasis ? `${newRes.recommended} (${newRes.confidence})` : 'keine'} ${newHit === null ? '' : newHit ? '✓' : '✗'} |`);
  }

  console.log(`# Backtest (${labels ? 'Labels aus Datei' : 'Notiz-Vorschläge als vorläufige Wahrheit'})\n`);
  console.log('| Teil | Kategorie | eigene Größe | Wahrheit (Leitmaß) | alt | neu |');
  console.log('|---|---|---|---|---|---|');
  rows.forEach((r) => console.log(r));
  console.log('\n## Größentest (Leave-one-out)');
  for (const key of ['old', 'neu']) {
    const t = sizeTest[key];
    console.log(`- ${key === 'old' ? 'Alt' : 'Neu'}: streng ${t.hit} von ${t.n} (${pct(t.hit, t.n)}), tolerant ${t.ok} von ${t.n} (${pct(t.ok, t.n)}), ohne Empfehlung: ${t.none}`);
  }
  if (arg('details')) {
    console.log('\n## Regionen im Detail (neu)');
    console.log('| Teil | Region | Maß | Ideal | Wahrheit | Vorhersage | Wahrscheinlichkeiten −2/−1/0/+1/+2 |');
    console.log('|---|---|---|---|---|---|---|');
    details.forEach((d) => console.log(d));
  }
  console.log('\n## Regionentest (neu, an der eigenen Größe)');
  console.log(`- Abgedeckt: ${regionTest.covered} von ${regionTest.n}`);
  console.log(`- Exakt: ${regionTest.exact} (${pct(regionTest.exact, regionTest.covered)}), höchstens eine Stufe daneben: ${regionTest.adjacent} (${pct(regionTest.adjacent, regionTest.covered)})`);
  console.log('\n## Konfidenz-Verteilung');
  console.log(`- Alt: ${JSON.stringify(conf.old)}`);
  console.log(`- Neu: ${JSON.stringify(conf.neu)}`);

  console.log('\n## Gespeicherte Analysen neu berechnet');
  console.log('| Datum | Produkt | Kategorie | alt | neu | Urteil |');
  console.log('|---|---|---|---|---|---|');
  for (const h of history) {
    const res = predictFit({ wardrobe, product: { category: h.category, chart: h.chart, brand: h.brand } });
    const rec = res.sizes?.find((s) => s.size === res.recommended);
    const between = res.alternative ? ` (oder ${res.alternative})` : '';
    const neu = res.hasBasis ? `${res.recommended}${between}, ${res.confidence}` : `keine: ${res.reason}`;
    console.log(`| ${String(h.date).slice(0, 10)} | ${label(h)} | ${h.category} | ${h.result?.empfohleneGroesse ?? '-'}, ${h.result?.confidence ?? '-'} | ${neu} | ${rec?.verdict ?? '-'} |`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
