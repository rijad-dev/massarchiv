// Die deterministische Größen-Empfehlung.
//
// Warum es das gibt: Vorher hat die Analyse die ganze Garderobe als JSON an die
// KI gegeben und deren Antwort ungeprüft übernommen. Das ging so lange gut, bis
// die KI zu einer perfekt sitzenden Hose mit 86 cm Bund eine Größe mit 80 cm
// empfahl — 6 cm zu klein. Sprachmodelle vergleichen Zahlenkolonnen unzuverlässig.
//
// Jetzt rechnet dieses Modul, und die KI begründet nur noch. Sie darf abweichen,
// aber niemals zu einer Größe, die hier als zu klein ausgeschlossen wurde.
//
// Bewusst rein (kein React/DOM/Netz) und vollständig testbar.

import { readChart, axisClassOf, axisLabel, AXIS_CLASS } from './measurements';
import {
  FIT_DELTA_CM,
  FIT_WEIGHT,
  USABLE_FITS,
  STRETCH_EASE_CM,
  TOLERANCE_CM,
  STRETCH_TOLERANCE_BONUS_CM,
  CONFLICT_SPREAD_CM,
  PRIMARY_AXIS,
  LIMITING_AXES,
  CATEGORY_WEIGHT,
  AXIS_WEIGHT,
  RANGE_PENALTY,
  ASSUMED_PENALTY,
  transferableAxes,
  stretchScore,
} from './fitModel';

const round1 = (n) => Math.round(n * 10) / 10;

// Gewichteter Median. Bewusst Median statt Mittelwert: Ein einziger falsch
// erfasster Wert (68 statt 86, oder eine nicht umgerechnete Flach-Spalte)
// verschiebt einen Mittelwert massiv — den Median kaum.
export function weightedMedian(entries) {
  const list = entries.filter(e => Number.isFinite(e.value) && e.weight > 0);
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, e) => sum + e.weight, 0);
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < sorted.length; i++) {
    acc += sorted[i].weight;
    // Genau auf der Hälfte liegt die Grenze zwischen zwei Einträgen — dann wie
    // beim echten Median mitteln, statt willkürlich den unteren zu nehmen.
    if (acc === half && i + 1 < sorted.length) return (sorted[i].value + sorted[i + 1].value) / 2;
    if (acc >= half) return sorted[i].value;
  }
  return sorted[sorted.length - 1].value;
}

// Spanne einer Referenzgruppe, ohne den größten Ausreißer.
//
// Warum nicht einfach max−min: Das Zielmaß ist bewusst ein Median, damit eine
// einzelne Fehlmessung es nicht verschiebt. Dann darf das Urteil DARÜBER — sind
// sich die Referenzen einig? — nicht an genau dieser einen Fehlmessung hängen.
// Sonst stempelt ein 130-cm-Hoodie drei einige T-Shirts als widersprüchlich ab.
//
// Ab drei Referenzen wird der am weitesten vom Median entfernte Wert übergangen.
// Bei zweien ist nicht entscheidbar, wer danebenliegt — dort zählt jede Abweichung.
export function robustSpread(values) {
  if (values.length < 3) return Math.max(...values) - Math.min(...values);
  const sorted = [...values].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  let worst = 0;
  sorted.forEach((v, i) => {
    if (Math.abs(v - med) > Math.abs(sorted[worst] - med)) worst = i;
  });
  const trimmed = sorted.filter((_, i) => i !== worst);
  return Math.max(...trimmed) - Math.min(...trimmed);
}

// Sammelt die Garderobenstücke, die als Referenz taugen: verwertbare
// Passform-Angabe, bekannte besessene Größe, lesbare Tabelle, und eine
// Kategorie, aus der sich überhaupt etwas übertragen lässt.
export function selectReferences(wardrobe, category) {
  const list = Array.isArray(wardrobe) ? wardrobe : [];
  const refs = [];

  for (const g of list) {
    if (!g || !USABLE_FITS.includes(g.fit)) continue;
    const ownedSize = String(g.ownedSize ?? '').trim();
    if (!ownedSize) continue;

    const allowed = transferableAxes(g.category, category);
    if (Array.isArray(allowed) && allowed.length === 0) continue; // nicht übertragbar

    const read = readChart(g.chart);
    if (!read.sizes.includes(ownedSize)) continue;

    const sameCategory = g.category === category;
    const axes = {};
    for (const [axis, perSize] of Object.entries(read.axes)) {
      if (allowed && !allowed.includes(axis)) continue;
      const cell = perSize[ownedSize];
      if (cell) axes[axis] = cell;
    }
    if (!Object.keys(axes).length) continue;

    refs.push({
      id: g.id,
      brand: g.brand,
      name: g.name,
      category: g.category,
      ownedSize,
      fit: g.fit,
      material: g.material,
      fitNote: g.fitNote,
      sameCategory,
      stretch: stretchScore(g.material),
      axes,
    });
  }

  return refs;
}

// Leitet je Achse ein Zielmaß ab: Was müsste ein neues Teil messen, damit es
// so sitzt, wie der Nutzer es möchte?
//
//   Ziel = Maß der besessenen Größe
//        + Passform-Korrektur ("etwas eng" → das ideale Teil ist weiter)
//        + Stretch-Ausgleich (starres Material braucht mehr Weite als dehnbares)
export function buildTargets(references, newStretch) {
  const perAxis = {};

  for (const ref of references) {
    for (const [axis, cell] of Object.entries(ref.axes)) {
      const cls = axisClassOf(axis);
      if (!cls) continue;
      const fitDelta = FIT_DELTA_CM[cls]?.[ref.fit] ?? 0;
      const stretchDelta = STRETCH_EASE_CM[cls] * (ref.stretch - newStretch);
      const target = cell.value + fitDelta + stretchDelta;

      let weight = (FIT_WEIGHT[ref.fit] ?? 0.5)
        * (ref.sameCategory ? CATEGORY_WEIGHT.same : CATEGORY_WEIGHT.related);
      if (cell.isRange) weight *= RANGE_PENALTY;
      if (cell.assumed) weight *= ASSUMED_PENALTY;

      (perAxis[axis] ||= []).push({
        value: target,
        weight,
        refId: ref.id,
        refLabel: [ref.brand, ref.name].filter(Boolean).join(' ') || 'Unbenanntes Teil',
        sourceValue: cell.value,
        fit: ref.fit,
      });
    }
  }

  const targets = {};
  for (const [axis, entries] of Object.entries(perAxis)) {
    const value = weightedMedian(entries);
    if (value === null) continue;

    // Die Widerspruchs-Spanne nur über BELASTBARE Referenzen rechnen (mindestens
    // halbes Höchstgewicht). Sonst reicht ein einziger schwacher Beitrag — eine
    // Shorts, die auf eine Hose überträgt, oder ein Teil mit nur geschätztem
    // Halb/Ganz-Wert — um jede Analyse als „widersprüchlich" und damit als
    // unsicher zu markieren. Zwei starke Referenzen, die sich uneins sind,
    // lösen die Warnung weiterhin aus.
    const maxWeight = Math.max(...entries.map(e => e.weight));
    const solid = entries.filter(e => e.weight >= maxWeight / 2);
    const values = (solid.length ? solid : entries).map(e => e.value);
    const spread = Math.max(...values) - Math.min(...values);
    const cls = axisClassOf(axis);
    targets[axis] = {
      axis,
      label: axisLabel(axis),
      axisClass: cls,
      value: round1(value),
      min: round1(Math.min(...values)),
      max: round1(Math.max(...values)),
      spread: round1(spread),
      // min/max/spread melden weiterhin die VOLLE Spanne — der Warntext soll die
      // echten Zahlen nennen. Nur das Urteil selbst übergeht einen Ausreißer.
      conflicting: robustSpread(values) > (CONFLICT_SPREAD_CM[cls] ?? Infinity),
      refCount: entries.length,
      contributions: entries.map(e => ({
        refId: e.refId, refLabel: e.refLabel, sourceValue: round1(e.sourceValue), fit: e.fit, target: round1(e.value),
      })),
    };
  }

  return targets;
}

// Bewertet jede Größe der neuen Tabelle gegen die Zielmaße.
export function scoreCandidates(chart, targets, { category, material }) {
  const read = readChart(chart);
  const primaryAxis = PRIMARY_AXIS[category] ?? null;
  const stretch = stretchScore(material);

  const candidates = read.sizes.map(size => {
    const deltas = [];
    let score = 0;
    let weightSum = 0;
    const blockers = [];

    for (const [axis, target] of Object.entries(targets)) {
      const cell = read.axes[axis]?.[size];
      if (!cell) continue;
      const cls = target.axisClass;
      const delta = cell.value - target.value;
      const isPrimary = axis === primaryAxis;

      // Nach unten darf dehnbares Material mehr verzeihen — nach oben nicht,
      // zu weit wird durch Stretch ja nicht besser.
      const underLimit = (TOLERANCE_CM.under[cls] ?? 2) + (cls === AXIS_CLASS.UMFANG ? STRETCH_TOLERANCE_BONUS_CM * stretch : 0);
      const overLimit = TOLERANCE_CM.over[cls] ?? 6;

      const tooSmall = delta < -underLimit;
      const tooLarge = delta > overLimit;
      // Harte Sperre nur bei Achsen, an denen „zu klein" nicht zu retten ist.
      const blocking = tooSmall && LIMITING_AXES.has(axis);
      if (blocking) {
        blockers.push({
          axis, label: target.label,
          text: `${target.label} ${round1(cell.value)} cm liegt ${round1(Math.abs(delta))} cm unter deinem Zielmaß ${target.value} cm`,
        });
      }

      const weight = isPrimary ? AXIS_WEIGHT.primary : (AXIS_WEIGHT[cls] ?? 1);
      // Zu klein wiegt doppelt so schwer wie zu weit.
      score += weight * Math.abs(delta) * (delta < 0 ? 2 : 1);
      weightSum += weight;

      deltas.push({
        axis, label: target.label, isPrimary,
        value: round1(cell.value), target: target.value, delta: round1(delta),
        isRange: cell.isRange, assumed: cell.assumed,
        status: tooSmall ? 'zu klein' : tooLarge ? 'zu weit' : 'passend',
      });
    }

    return {
      size,
      deltas,
      excluded: blockers.length > 0,
      blockers,
      score: weightSum ? round1(score / weightSum) : Infinity,
      covered: deltas.length,
    };
  });

  return { candidates, primaryAxis, assumedAxes: read.assumedAxes };
}

// Konfidenz aus der Datenlage — NICHT von der KI. Sie hat keinen Zugriff darauf,
// wie belastbar die Referenzen sind; der Code schon.
//
// Bewusst abgestuft statt mit Vetos. Vorher galt jeder Widerspruch auf JEDER
// Achse sofort als „niedrig". Mit einer gewachsenen Garderobe ist aber fast
// immer irgendeine Nebenachse uneins — Schulterbreite, Saumweite, Länge —, und
// damit war der „mittel"-Zweig unerreichbar: das Archiv zeigte nur noch
// „niedrig". Jetzt zählt ein Widerspruch nur dort als K.-o., wo die Größe
// wirklich hängt: am Leitmaß der Kategorie. Eine streitende Saumweite kostet
// die Bestnote, nicht das ganze Urteil.
function deriveConfidence({ references, targets, chosen, assumedAxes, anyValid, primaryAxis }) {
  if (!references.length || !chosen || !chosen.covered) return 'niedrig';
  if (!anyValid) return 'niedrig';

  const perfect = references.filter(r => r.fit === 'Perfekte Passform').length;
  const sameCat = references.filter(r => r.sameCategory).length;

  // Entscheidend ist das Leitmaß der Kategorie. Wo es keines gibt (Accessoires,
  // Sonstiges), treten die Achsen mit harter Sperre an seine Stelle.
  const decisive = (axis) => (primaryAxis ? axis === primaryAxis : LIMITING_AXES.has(axis));
  const decisiveUnclear = assumedAxes.some(decisive);

  if (Object.values(targets).some(t => t.conflicting && decisive(t.axis))) return 'niedrig';
  if (decisiveUnclear && !sameCat) return 'niedrig';
  if (!sameCat && !perfect) return 'niedrig';
  if (perfect >= 1 && sameCat >= 1 && chosen.covered >= 2 && !decisiveUnclear) return 'hoch';
  return 'mittel';
}

/**
 * Berechnet die Größenempfehlung für ein neues Produkt.
 *
 * Rückgabe:
 *   { recommended, primaryAxis, targets, candidates, references, warnings,
 *     confidence, hasBasis }
 * `hasBasis: false` heißt: keine verwertbare Referenz — die Oberfläche soll dann
 * gar keine Rechen-Empfehlung anzeigen, statt eine erfundene.
 */
export function computeSizeRecommendation({ wardrobe = [], category, chart, material = '' } = {}) {
  const warnings = [];
  const references = selectReferences(wardrobe, category);
  const newStretch = stretchScore(material);

  if (!references.length) {
    return {
      recommended: null, primaryAxis: PRIMARY_AXIS[category] ?? null,
      targets: {}, candidates: [], references: [], warnings: ['Keine vergleichbaren Kleidungsstücke mit Passform-Rückmeldung in der Garderobe.'],
      confidence: 'niedrig', hasBasis: false,
    };
  }

  const targets = buildTargets(references, newStretch);
  if (!Object.keys(targets).length) {
    return {
      recommended: null, primaryAxis: PRIMARY_AXIS[category] ?? null,
      targets: {}, candidates: [], references,
      warnings: ['Die Referenzstücke haben keine Maße, die sich mit diesem Produkt vergleichen lassen.'],
      confidence: 'niedrig', hasBasis: false,
    };
  }

  const { candidates, primaryAxis, assumedAxes } = scoreCandidates(chart, targets, { category, material });

  for (const t of Object.values(targets)) {
    if (t.conflicting) {
      warnings.push(`Deine Referenzen widersprechen sich beim Maß ${t.label} (${t.min}–${t.max} cm).`);
    }
  }
  if (assumedAxes.length) {
    const labels = [...new Set(assumedAxes.map(axisLabel))].join(', ');
    warnings.push(`Bei ${labels} ist unklar, ob die Tabelle den Umfang oder die flache Breite angibt — geschätzt. Im Größentabellen-Editor festlegen.`);
  }

  const valid = candidates.filter(c => !c.excluded && c.covered > 0);
  const anyValid = valid.length > 0;
  const pool = anyValid ? valid : candidates.filter(c => c.covered > 0);
  const chosen = pool.length ? pool.reduce((best, c) => (c.score < best.score ? c : best)) : null;

  if (!anyValid && chosen) {
    warnings.push('Keine angebotene Größe erreicht dein Zielmaß — die am wenigsten abweichende ist angegeben. Prüfe die Tabelle oder wähle ein anderes Produkt.');
  }
  if (!chosen) {
    warnings.push('Die Größentabelle des Produkts enthält keine vergleichbaren Maße.');
  }

  return {
    recommended: chosen?.size ?? null,
    primaryAxis,
    targets,
    candidates,
    references,
    warnings,
    confidence: deriveConfidence({ references, targets, chosen, assumedAxes, anyValid, primaryAxis }),
    hasBasis: Boolean(chosen),
  };
}

// ---------------------------------------------------------------------------
// Darstellung der Rechenbasis als Text
// ---------------------------------------------------------------------------

const cm = (n) => `${String(round1(n)).replace('.', ',')} cm`;
const signed = (n) => (n > 0 ? `+${String(round1(n)).replace('.', ',')}` : String(round1(n)).replace('.', ','));

/**
 * Formt das Rechenergebnis in lesbare Zeilen. Wird gleich zweifach gebraucht:
 * als Grundlage im Analyse-Prompt und als Kontext im Chat — damit die KI dort
 * „warum nicht S?" mit denselben Zahlen beantwortet, die die Oberfläche zeigt.
 */
export function buildEvidenceLines(computed) {
  if (!computed || !computed.hasBasis) {
    return ['(Keine Rechenbasis — es fehlen vergleichbare Kleidungsstücke in der Garderobe.)'];
  }
  const lines = [];

  lines.push('ZIELMASSE (aus der Garderobe abgeleitet):');
  for (const t of Object.values(computed.targets)) {
    const spread = t.refCount > 1 ? `, Spanne ${cm(t.min)}–${cm(t.max)}` : '';
    lines.push(`  ${t.label}: ${cm(t.value)} (aus ${t.refCount} Referenz${t.refCount === 1 ? '' : 'en'}${spread})`);
  }

  lines.push('REFERENZSTÜCKE:');
  computed.references.forEach((r, i) => {
    const masse = Object.entries(r.axes)
      .map(([axis, cell]) => `${axisLabel(axis)} ${cm(cell.value)}`)
      .join(', ');
    const label = [r.brand, r.name].filter(Boolean).join(' ') || 'Unbenanntes Teil';
    lines.push(`  ${i + 1}) ${label} — ${r.category}, Größe ${r.ownedSize}, „${r.fit}"${r.material ? `, ${r.material}` : ''} → ${masse}`);
  });

  lines.push('NEUES PRODUKT — Abweichung je Größe:');
  for (const c of computed.candidates) {
    if (!c.deltas.length) {
      lines.push(`  ${c.size}: keine vergleichbaren Maße`);
      continue;
    }
    const parts = c.deltas.map(d => `${d.label} ${cm(d.value)} (${signed(d.delta)})`).join(', ');
    const mark = c.excluded ? '  ✗ AUSGESCHLOSSEN' : '';
    lines.push(`  ${c.size}: ${parts}${mark}`);
    if (c.excluded) c.blockers.forEach(b => lines.push(`      Grund: ${b.text}`));
  }

  lines.push(`RECHNERISCHE EMPFEHLUNG: ${computed.recommended} (Konfidenz ${computed.confidence})`);
  if (computed.primaryAxis) lines.push(`LEITMASS DIESER KATEGORIE: ${axisLabel(computed.primaryAxis)}`);
  computed.warnings.forEach(w => lines.push(`HINWEIS: ${w}`));

  return lines;
}

// ---------------------------------------------------------------------------
// Prüfung der KI-Antwort
// ---------------------------------------------------------------------------

const CONFIDENCES = ['hoch', 'mittel', 'niedrig'];
const asText = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Bringt die Roh-Antwort der KI in Form und überstimmt sie, wo die Rechnung
 * eindeutig ist. Das ist die Stelle, die den 80-cm-Fall endgültig verhindert:
 * eine ausgeschlossene Größe kommt nicht durch, egal wie überzeugt die KI ist.
 */
export function normalizeAnalysis(raw, { chart, computed }) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const sizes = (chart?.sizes ?? []).map(s => String(s ?? '').trim()).filter(Boolean);
  const overrides = [];

  let size = asText(obj.empfohleneGroesse);
  const fallback = computed?.recommended ?? null;

  // 1. Halluzinierte Größe: steht gar nicht in der Tabelle.
  if (size && sizes.length && !sizes.includes(size)) {
    if (fallback) overrides.push(`Die KI nannte die Größe „${size}", die es in der Tabelle nicht gibt — ersetzt durch die berechnete Größe ${fallback}.`);
    size = fallback;
  }

  // 2. Ausgeschlossene Größe: rechnerisch zu klein.
  const candidate = computed?.candidates?.find(c => c.size === size);
  if (candidate?.excluded && fallback && fallback !== size) {
    const reason = candidate.blockers.map(b => b.text).join('; ');
    overrides.push(`Die KI schlug ${size} vor, das ist rechnerisch zu klein (${reason}). Empfohlen wird ${fallback}.`);
    size = fallback;
  }

  // 3. Gar keine brauchbare Antwort.
  if (!size) size = fallback;

  const begruendung = asText(obj.begruendung);

  return {
    empfohleneGroesse: size ?? '',
    // Konfidenz kommt aus der Rechnung — die KI kann die Datenlage nicht beurteilen.
    confidence: computed?.hasBasis
      ? computed.confidence
      : (CONFIDENCES.includes(obj.confidence) ? obj.confidence : 'niedrig'),
    referenzStuecke: Array.isArray(obj.referenzStuecke) ? obj.referenzStuecke.map(asText).filter(Boolean) : [],
    begruendung,
    materialHinweis: asText(obj.materialHinweis),
    tipp: asText(obj.tipp),
    overrides,
  };
}
