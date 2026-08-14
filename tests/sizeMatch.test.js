import { describe, it, expect } from 'vitest';
import {
  weightedMedian,
  robustSpread,
  selectReferences,
  buildTargets,
  computeSizeRecommendation,
  normalizeAnalysis,
} from '../src/utils/sizeMatch.js';
import { stretchScore } from '../src/utils/fitModel.js';

// Perfekt sitzende Hose mit 86 cm Bund — der Fall aus dem Fehlerbericht.
const perfekteHose = {
  id: 'h1',
  brand: 'Carhartt',
  name: 'Single Knee',
  category: 'Hose / Jeans',
  ownedSize: '34',
  fit: 'Perfekte Passform',
  material: '100% Cotton Denim',
  chart: {
    measurements: ['Bund', 'Hüfte'],
    sizes: ['32', '34', '36'],
    values: [['80', '98'], ['86', '104'], ['92', '110']],
    measureKinds: ['umfang', 'umfang'],
  },
};

// Neue Hose: S=80, M=86, L=92 — die KI hatte hier S empfohlen.
const neueHose = {
  measurements: ['Bund', 'Hüfte'],
  sizes: ['S', 'M', 'L'],
  values: [['80', '98'], ['86', '104'], ['92', '110']],
  measureKinds: ['umfang', 'umfang'],
};

// Ein T-Shirt der Garderobe. `brust`/`schulter` in cm, Passform wählbar.
const shirt = (id, brust, { schulter = null, fit = 'Perfekte Passform', category = 'T-Shirt' } = {}) => ({
  id, brand: 'Marke ' + id, name: 'Shirt ' + id, category, ownedSize: 'M', fit, material: '',
  chart: schulter === null
    ? { measurements: ['Brustumfang'], sizes: ['M'], values: [[String(brust)]], measureKinds: ['umfang'] }
    : { measurements: ['Brustumfang', 'Schulterbreite'], sizes: ['M'], values: [[String(brust), String(schulter)]], measureKinds: ['umfang', null] },
});

// Eine Produkttabelle GENAU so, wie die App sie anlegt: emptyChart und der
// Bild-Import schreiben measureKinds voll mit null. Genau diese Datenform fehlte
// in den Fixtures — deshalb blieb der Konfidenz-Fehler unbemerkt.
const appChart = (measurements, sizes, values) => ({
  measurements, sizes, values, measureKinds: measurements.map(() => null),
});

describe('weightedMedian', () => {
  it('nimmt den gewichteten Mittelwert der Verteilung', () => {
    expect(weightedMedian([{ value: 80, weight: 1 }, { value: 86, weight: 1 }, { value: 90, weight: 1 }])).toBe(86);
  });

  it('lässt sich von einem Ausreißer nicht verschieben — anders als ein Mittelwert', () => {
    const entries = [
      { value: 86, weight: 1 }, { value: 87, weight: 1 }, { value: 85, weight: 1 },
      { value: 40, weight: 1 }, // nicht umgerechnete Flach-Spalte
    ];
    const mittelwert = entries.reduce((s, e) => s + e.value, 0) / entries.length;
    expect(mittelwert).toBeLessThan(78);          // Mittelwert wäre unbrauchbar
    expect(weightedMedian(entries)).toBe(85.5);   // Median bleibt im richtigen Bereich
  });

  it('folgt dem Gewicht', () => {
    expect(weightedMedian([{ value: 80, weight: 10 }, { value: 90, weight: 1 }])).toBe(80);
  });

  it('gibt ohne verwertbare Einträge null zurück', () => {
    expect(weightedMedian([])).toBeNull();
    expect(weightedMedian([{ value: NaN, weight: 1 }])).toBeNull();
    expect(weightedMedian([{ value: 80, weight: 0 }])).toBeNull();
  });
});

describe('robustSpread', () => {
  it('übergeht ab drei Werten den größten Ausreißer', () => {
    expect(robustSpread([106, 108, 110, 130])).toBe(4);
    expect(robustSpread([86, 86, 86, 59.5])).toBe(0);
  });

  it('zählt bei nur zwei Werten jede Abweichung — wer danebenliegt, ist nicht entscheidbar', () => {
    expect(robustSpread([74, 86])).toBe(12);
  });

  it('bleibt groß, wenn sich MEHRERE Werte uneins sind — ein Ausreißer weniger rettet nichts', () => {
    expect(robustSpread([71, 86, 86, 90, 59.5])).toBe(19);
  });
});

describe('selectReferences', () => {
  it('nimmt passende Teile mit den Maßen der besessenen Größe', () => {
    const refs = selectReferences([perfekteHose], 'Hose / Jeans');
    expect(refs).toHaveLength(1);
    expect(refs[0].axes.bund.value).toBe(86);
    expect(refs[0].sameCategory).toBe(true);
  });

  it('schließt „Ungetragen / unsicher" aus', () => {
    const refs = selectReferences([{ ...perfekteHose, fit: 'Ungetragen / unsicher' }], 'Hose / Jeans');
    expect(refs).toEqual([]);
  });

  it('überspringt Teile ohne besessene Größe oder ohne passende Tabellenzeile', () => {
    expect(selectReferences([{ ...perfekteHose, ownedSize: '' }], 'Hose / Jeans')).toEqual([]);
    expect(selectReferences([{ ...perfekteHose, ownedSize: '99' }], 'Hose / Jeans')).toEqual([]);
  });

  it('überträgt von Shorts auf Hosen nur Bund und Hüfte', () => {
    const shorts = {
      ...perfekteHose, id: 's1', category: 'Shorts',
      chart: {
        measurements: ['Bund', 'Schrittlänge'],
        sizes: ['34'], values: [['86', '24']], measureKinds: ['umfang', null],
      },
    };
    const refs = selectReferences([shorts], 'Hose / Jeans');
    expect(Object.keys(refs[0].axes)).toEqual(['bund']);
    expect(refs[0].sameCategory).toBe(false);
  });

  it('überträgt nie zwischen Schuhen und Kleidung', () => {
    const schuh = {
      ...perfekteHose, id: 'sc1', category: 'Schuhe',
      chart: { measurements: ['Innensohlenlänge'], sizes: ['34'], values: [['28']], measureKinds: [null] },
    };
    expect(selectReferences([schuh], 'Hose / Jeans')).toEqual([]);
  });

  it('rechnet eine flach gemessene Referenz auf den Vollumfang hoch', () => {
    const flach = {
      ...perfekteHose,
      chart: { measurements: ['Bund'], sizes: ['34'], values: [['43']], measureKinds: ['flach'] },
    };
    expect(selectReferences([flach], 'Hose / Jeans')[0].axes.bund.value).toBe(86);
  });

  it('übersteht kaputte Eingaben', () => {
    expect(selectReferences(null, 'Shorts')).toEqual([]);
    expect(selectReferences([null, undefined, {}], 'Shorts')).toEqual([]);
  });
});

describe('buildTargets', () => {
  it('übernimmt bei perfekter Passform das Maß unverändert', () => {
    const targets = buildTargets(selectReferences([perfekteHose], 'Hose / Jeans'), 0);
    expect(targets.bund.value).toBe(86);
    expect(targets.bund.refCount).toBe(1);
  });

  it('schlägt bei „Etwas eng" eine halbe Größenstufe auf', () => {
    const eng = { ...perfekteHose, fit: 'Etwas eng' };
    expect(buildTargets(selectReferences([eng], 'Hose / Jeans'), 0).bund.value).toBe(88.5);
  });

  it('zieht bei „Zu weit" entsprechend ab', () => {
    const weit = { ...perfekteHose, fit: 'Zu weit' };
    expect(buildTargets(selectReferences([weit], 'Hose / Jeans'), 0).bund.value).toBe(81);
  });

  it('korrigiert Längen nicht anhand der Passform', () => {
    const shirt = {
      id: 't1', category: 'T-Shirt', ownedSize: 'M', fit: 'Etwas eng', material: 'Baumwolle',
      chart: { measurements: ['Brustumfang', 'Länge'], sizes: ['M'], values: [['104', '70']], measureKinds: ['umfang', null] },
    };
    const targets = buildTargets(selectReferences([shirt], 'T-Shirt'), 0);
    expect(targets.brust.value).toBe(106.5); // Umfang korrigiert
    expect(targets.laenge.value).toBe(70);   // Länge unverändert
  });

  it('lässt eine schwache Referenz allein KEINEN Widerspruch auslösen', () => {
    // Eine Shorts überträgt auf eine Hose nur mit halbem Gewicht, und ohne
    // Halb/Ganz-Kennzeichen kommt ein weiterer Abschlag dazu. So ein Beitrag darf
    // eine perfekte Referenz gleicher Kategorie nicht als „unsicher" abstempeln.
    const schwach = {
      id: 'sh1', category: 'Shorts', ownedSize: 'M', fit: 'Zu weit', material: '',
      chart: { measurements: ['Bund'], sizes: ['M'], values: [['64']] },
    };
    const targets = buildTargets(selectReferences([perfekteHose, schwach], 'Hose / Jeans'), 0);
    expect(targets.bund.value).toBe(86);
    expect(targets.bund.conflicting).toBe(false);
  });

  it('lässt einen EINZELNEN Ausreißer keinen Widerspruch auslösen', () => {
    // Drei einige T-Shirts und ein per Kategorie-Transfer übertragener Hoodie.
    // Der Median (108) ist robust — das Urteil darüber muss es auch sein.
    const targets = buildTargets(selectReferences(
      [shirt('a', 106), shirt('b', 108), shirt('c', 110), shirt('d', 130, { category: 'Hoodie / Pullover' })],
      'T-Shirt',
    ), 0);
    expect(targets.brust.value).toBe(108);
    expect(targets.brust.conflicting).toBe(false);
  });

  it('meldet im Warntext weiterhin die VOLLE Spanne, auch wenn der Ausreißer übergangen wird', () => {
    const targets = buildTargets(selectReferences(
      [shirt('a', 106), shirt('b', 108), shirt('c', 110), shirt('d', 130, { category: 'Hoodie / Pullover' })],
      'T-Shirt',
    ), 0);
    expect(targets.brust.min).toBe(106);
    expect(targets.brust.max).toBe(130);
    expect(targets.brust.spread).toBe(24);
  });

  it('meldet widersprüchliche Referenzen', () => {
    const zweite = { ...perfekteHose, id: 'h2', chart: { ...perfekteHose.chart, values: [['74', '92'], ['74', '92'], ['74', '92']] } };
    const targets = buildTargets(selectReferences([perfekteHose, zweite], 'Hose / Jeans'), 0);
    expect(targets.bund.conflicting).toBe(true);
    expect(targets.bund.spread).toBe(12);
  });

  it('behält die Herkunft jedes Beitrags für die Begründung', () => {
    const targets = buildTargets(selectReferences([perfekteHose], 'Hose / Jeans'), 0);
    expect(targets.bund.contributions[0]).toMatchObject({
      refId: 'h1', refLabel: 'Carhartt Single Knee', sourceValue: 86, fit: 'Perfekte Passform',
    });
  });
});

describe('computeSizeRecommendation — die 86/80-Regression', () => {
  const result = computeSizeRecommendation({
    wardrobe: [perfekteHose],
    category: 'Hose / Jeans',
    chart: neueHose,
    material: '100% Cotton Denim',
  });

  it('empfiehlt M (Bund 86), nicht S (Bund 80)', () => {
    expect(result.recommended).toBe('M');
  });

  it('schließt S ausdrücklich aus und nennt den Grund mit Zahlen', () => {
    const s = result.candidates.find(c => c.size === 'S');
    expect(s.excluded).toBe(true);
    expect(s.blockers[0].text).toContain('80');
    expect(s.blockers[0].text).toContain('6');
    expect(s.blockers[0].text).toContain('86');
  });

  it('lässt L zu — zu weit ist tragbar, zu eng nicht', () => {
    expect(result.candidates.find(c => c.size === 'L').excluded).toBe(false);
  });

  it('weist die Abweichung je Größe aus', () => {
    const byName = Object.fromEntries(result.candidates.map(c => [c.size, c]));
    expect(byName.S.deltas.find(d => d.axis === 'bund').delta).toBe(-6);
    expect(byName.M.deltas.find(d => d.axis === 'bund').delta).toBe(0);
    expect(byName.L.deltas.find(d => d.axis === 'bund').delta).toBe(6);
  });

  it('kennt Bund als Leitmaß der Kategorie', () => {
    expect(result.primaryAxis).toBe('bund');
  });

  it('meldet hohe Konfidenz bei einer perfekten Referenz gleicher Kategorie', () => {
    expect(result.confidence).toBe('hoch');
    expect(result.hasBasis).toBe(true);
    expect(result.warnings).toEqual([]);
  });
});

describe('computeSizeRecommendation — weitere Fälle', () => {
  it('lässt bei viel Stretch etwas mehr Untermaß zu', () => {
    const chart = { ...neueHose, sizes: ['S', 'M'], values: [['83', '98'], ['86', '104']] };
    const starr = computeSizeRecommendation({ wardrobe: [perfekteHose], category: 'Hose / Jeans', chart, material: '100% Baumwolle' });
    const dehnbar = computeSizeRecommendation({ wardrobe: [perfekteHose], category: 'Hose / Jeans', chart, material: '95% Baumwolle, 5% Elasthan' });
    expect(starr.candidates.find(c => c.size === 'S').excluded).toBe(true);   // −3 cm bei 2 cm Toleranz
    expect(dehnbar.candidates.find(c => c.size === 'S').excluded).toBe(false); // Toleranz auf 5 cm
  });

  it('warnt, wenn KEINE Größe das Zielmaß erreicht, empfiehlt aber die beste', () => {
    const zuKlein = { ...neueHose, sizes: ['S', 'M'], values: [['70', '90'], ['74', '92']] };
    const r = computeSizeRecommendation({ wardrobe: [perfekteHose], category: 'Hose / Jeans', chart: zuKlein, material: '' });
    expect(r.recommended).toBe('M');
    expect(r.confidence).toBe('niedrig');
    expect(r.warnings.join(' ')).toMatch(/Keine angebotene Größe erreicht/);
  });

  it('gibt ohne verwertbare Referenz keine Empfehlung aus', () => {
    const r = computeSizeRecommendation({ wardrobe: [], category: 'Hose / Jeans', chart: neueHose });
    expect(r.hasBasis).toBe(false);
    expect(r.recommended).toBeNull();
    expect(r.warnings[0]).toMatch(/Keine vergleichbaren Kleidungsstücke/);
  });

  it('warnt bei ungeklärtem Halb-/Ganzumfang', () => {
    const ohneKennzeichen = { ...perfekteHose, chart: { ...perfekteHose.chart, measureKinds: undefined } };
    const r = computeSizeRecommendation({ wardrobe: [ohneKennzeichen], category: 'Hose / Jeans', chart: { ...neueHose, measureKinds: undefined } });
    expect(r.warnings.join(' ')).toMatch(/unklar/);
  });

  it('empfiehlt trotz einer falsch erfassten Referenz weiter richtig', () => {
    const tippfehler = { ...perfekteHose, id: 'h3', chart: { ...perfekteHose.chart, values: [['68', '98'], ['68', '104'], ['68', '110']] } };
    const dritte = { ...perfekteHose, id: 'h4' };
    const r = computeSizeRecommendation({
      wardrobe: [perfekteHose, tippfehler, dritte],
      category: 'Hose / Jeans', chart: neueHose, material: '',
    });
    expect(r.recommended).toBe('M');
  });

  it('übersteht eine leere Produkttabelle', () => {
    const r = computeSizeRecommendation({ wardrobe: [perfekteHose], category: 'Hose / Jeans', chart: { measurements: [], sizes: [], values: [] } });
    expect(r.recommended).toBeNull();
    expect(() => JSON.stringify(r)).not.toThrow();
  });
});

// Die eigentliche Regression: Nach der Umstellung auf die berechnete Konfidenz
// zeigte das Archiv nur noch „niedrig". Ursache war eine Kette aus zwei Vetos —
// jeder Widerspruch auf JEDER Achse galt sofort als K.-o., und ein einzelner
// Ausreißer reichte, um so einen Widerspruch zu erzeugen. Der „mittel"-Zweig
// war damit toter Code.
describe('computeSizeRecommendation — Konfidenz-Stufen', () => {
  it('erreicht „mittel" mit einer App-typischen Tabelle ohne Halb/Ganz-Kennzeichen', () => {
    // Genau der Fall aus dem Archiv: mehrere einige T-Shirts, ein übertragener
    // Hoodie als Ausreißer, und eine Produkttabelle wie emptyChart sie erzeugt.
    // Vor dem Fix: „niedrig", weil die Spanne 106–130 als Widerspruch galt.
    const r = computeSizeRecommendation({
      wardrobe: [shirt('a', 106), shirt('b', 108), shirt('c', 110), shirt('d', 130, { category: 'Hoodie / Pullover' })],
      category: 'T-Shirt',
      chart: appChart(['Brustumfang'], ['S', 'M', 'L'], [['104'], ['110'], ['116']]),
      material: '',
    });
    expect(r.hasBasis).toBe(true);
    expect(r.confidence).toBe('mittel');
  });

  it('erreicht „hoch", wenn nur eine NEBENachse streitet', () => {
    // Brustumfang (Leitmaß) einig, Schulterbreite uneins. Eine streitende
    // Schulterbreite darf die Bestnote kosten — aber nicht das ganze Urteil.
    const r = computeSizeRecommendation({
      wardrobe: [shirt('a', 106, { schulter: 46 }), shirt('b', 108, { schulter: 54 })],
      category: 'T-Shirt',
      chart: {
        measurements: ['Brustumfang', 'Schulterbreite'], sizes: ['M', 'L'],
        values: [['107', '50'], ['113', '53']], measureKinds: ['umfang', null],
      },
      material: '',
    });
    expect(r.targets.schulterbreite.conflicting).toBe(true);
    expect(r.targets.brust.conflicting).toBe(false);
    expect(r.confidence).toBe('hoch');
  });

  it('bleibt „niedrig", wenn das LEITMASS selbst streitet', () => {
    // Zwei perfekt sitzende Hosen mit 71 und 90 cm Bund — der reale Fall aus der
    // Garderobe. Zwei Referenzen, also ist nicht entscheidbar, wer danebenliegt.
    const r = computeSizeRecommendation({
      wardrobe: [
        { ...perfekteHose, id: 'w1', chart: { measurements: ['Bund'], sizes: ['34'], values: [['71']], measureKinds: ['umfang'] } },
        { ...perfekteHose, id: 'w2', chart: { measurements: ['Bund'], sizes: ['34'], values: [['90']], measureKinds: ['umfang'] } },
      ],
      category: 'Hose / Jeans',
      chart: { measurements: ['Bund'], sizes: ['M', 'L'], values: [['80'], ['86']], measureKinds: ['umfang'] },
      material: '',
    });
    expect(r.targets.bund.conflicting).toBe(true);
    expect(r.confidence).toBe('niedrig');
  });

  it('bleibt „niedrig" bei unklarem Leitmaß ohne Referenz aus der Kategorie', () => {
    // Eine Shorts überträgt den Bund auf eine Hose. Ohne gleichkategorisches
    // Stück UND mit geschätztem Halb/Ganz ist die Rechnung zu wackelig.
    const shorts = {
      id: 'sh1', brand: 'X', name: 'Y', category: 'Shorts', ownedSize: 'M',
      fit: 'Perfekte Passform', material: '',
      chart: { measurements: ['Bund'], sizes: ['M'], values: [['86']], measureKinds: ['umfang'] },
    };
    const r = computeSizeRecommendation({
      wardrobe: [shorts], category: 'Hose / Jeans',
      chart: appChart(['Bund'], ['M', 'L'], [['86'], ['92']]), material: '',
    });
    expect(r.hasBasis).toBe(true);
    expect(r.confidence).toBe('niedrig');
  });
});

describe('normalizeAnalysis', () => {
  const computed = computeSizeRecommendation({
    wardrobe: [perfekteHose], category: 'Hose / Jeans', chart: neueHose, material: '',
  });

  it('überstimmt eine KI, die die ausgeschlossene Größe S nennt', () => {
    const out = normalizeAnalysis(
      { empfohleneGroesse: 'S', confidence: 'hoch', begruendung: 'S passt schon.' },
      { chart: neueHose, computed }
    );
    expect(out.empfohleneGroesse).toBe('M');
    expect(out.overrides[0]).toMatch(/rechnerisch zu klein/);
    expect(out.overrides[0]).toContain('80');
  });

  it('ersetzt eine Größe, die es in der Tabelle gar nicht gibt', () => {
    const out = normalizeAnalysis({ empfohleneGroesse: 'XXL' }, { chart: neueHose, computed });
    expect(out.empfohleneGroesse).toBe('M');
    expect(out.overrides[0]).toMatch(/nicht gibt/);
  });

  it('lässt eine zulässige abweichende Größe stehen', () => {
    const out = normalizeAnalysis(
      { empfohleneGroesse: 'L', begruendung: 'Die Marke fällt klein aus.' },
      { chart: neueHose, computed }
    );
    expect(out.empfohleneGroesse).toBe('L');
    expect(out.overrides).toEqual([]);
  });

  it('nimmt die Konfidenz aus der Rechnung, nicht von der KI', () => {
    const out = normalizeAnalysis({ empfohleneGroesse: 'M', confidence: 'niedrig' }, { chart: neueHose, computed });
    expect(out.confidence).toBe('hoch');
  });

  it('räumt Müll-Antworten auf, ohne zu werfen', () => {
    for (const raw of [null, undefined, 'text', 42, { empfohleneGroesse: 123, referenzStuecke: 'keins' }]) {
      const out = normalizeAnalysis(raw, { chart: neueHose, computed });
      expect(out.empfohleneGroesse).toBe('M');
      expect(out.referenzStuecke).toEqual([]);
      expect(typeof out.begruendung).toBe('string');
    }
  });

  it('reicht ALLE drei Stufen aus der Rechnung durch — nicht nur „niedrig"', () => {
    // `confidence` ist genau das Feld, das AnalyzeTab und HistoryTab anzeigen.
    // Dass hier „mittel" und „hoch" ankommen, ist der Nachweis für die Anzeige.
    const stufen = {
      hoch: computed,
      mittel: computeSizeRecommendation({
        wardrobe: [shirt('a', 106), shirt('b', 108), shirt('c', 110), shirt('d', 130, { category: 'Hoodie / Pullover' })],
        category: 'T-Shirt',
        chart: appChart(['Brustumfang'], ['S', 'M', 'L'], [['104'], ['110'], ['116']]),
        material: '',
      }),
      niedrig: computeSizeRecommendation({
        wardrobe: [perfekteHose], category: 'Hose / Jeans',
        chart: { ...neueHose, sizes: ['S', 'M'], values: [['70', '90'], ['74', '92']] }, material: '',
      }),
    };
    for (const [erwartet, comp] of Object.entries(stufen)) {
      expect(comp.confidence).toBe(erwartet);
      // Die KI behauptet jedes Mal etwas anderes — die Rechnung gewinnt.
      const out = normalizeAnalysis({ empfohleneGroesse: comp.recommended, confidence: 'niedrig' }, { chart: neueHose, computed: comp });
      expect(out.confidence).toBe(erwartet);
    }
  });

  it('behält ohne Rechenbasis die Angaben der KI', () => {
    const leer = computeSizeRecommendation({ wardrobe: [], category: 'Hose / Jeans', chart: neueHose });
    const out = normalizeAnalysis({ empfohleneGroesse: 'M', confidence: 'mittel' }, { chart: neueHose, computed: leer });
    expect(out.empfohleneGroesse).toBe('M');
    expect(out.confidence).toBe('mittel');
  });
});

describe('stretchScore', () => {
  it.each([
    ['100% Cotton Denim', 0],
    ['', 0],
    ['98% Baumwolle, 2% Elasthan', 0.4],
    ['95% Baumwolle, 5% Elasthan', 1],
    ['Baumwolle mit Elasthan', 0.6],
    ['Stretch-Twill', 0.5],
    ['Rippstrick', 0.3],
  ])('bewertet „%s" mit %s', (material, expected) => {
    expect(stretchScore(material)).toBeCloseTo(expected, 2);
  });
});
