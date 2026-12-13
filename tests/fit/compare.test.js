import { describe, it, expect } from 'vitest';
import { compareMeasures, compareSentence, comparableGarments } from '../../shared/fit/compare.js';
import { parseTableText } from '../../shared/tablepaste.js';

const chart = (rows, category) => parseTableText(rows.map((r) => r.join('\t')).join('\n'), { category });

const newTee = (over = {}) => ({
  id: 'neu',
  category: 'T-Shirt',
  name: 'Boxy Tee',
  chart: chart([['Größe', 'Brust flach', 'Länge', 'Schulterbreite'], ['M', 55, 70, 50], ['L', 57.5, 72, 52]], 'T-Shirt'),
  ...over,
});

const ownTee = (over = {}) => ({
  id: 'alt',
  category: 'T-Shirt',
  name: 'Heavy Tee',
  ownedSize: 'L',
  createdAt: '2026-11-01T10:00:00.000Z',
  chart: chart([['Größe', 'Brust flach', 'Länge', 'Schulterbreite', 'Ärmellänge'], ['L', 57, 75, 50.5, 22]], 'T-Shirt'),
  feedback: { brust: -1, laenge: 0, schultern: 0, aermel: null },
  ...over,
});

describe('Vergleichen: Maße neu gegen alt', () => {
  it('vergleicht die Brust so, wie die Tabelle sie angibt (flach), mit dem Umfang dazu', () => {
    const r = compareMeasures({ product: newTee(), size: 'M', reference: ownTee() });
    const brust = r.rows.find((x) => x.axis === 'brust');
    expect(brust).toMatchObject({ label: 'Brust', basis: 'flach', a: 55, b: 57, delta: -2, word: 'schmaler', same: false });
    expect(brust.alt).toEqual({ basis: 'umfang', delta: -4 });
  });

  it('nennt Längen kürzer oder länger und Unterschiede unter 1 cm gleich', () => {
    const r = compareMeasures({ product: newTee(), size: 'M', reference: ownTee() });
    expect(r.rows.find((x) => x.axis === 'laenge')).toMatchObject({ delta: -5, word: 'kürzer', same: false });
    expect(r.rows.find((x) => x.axis === 'schulterbreite')).toMatchObject({ delta: -0.5, word: 'gleich', same: true });
  });

  it('nimmt nur Maße, die beide Tabellen haben, Leitmaß zuerst', () => {
    const r = compareMeasures({ product: newTee(), size: 'M', reference: ownTee() });
    expect(r.rows.map((x) => x.axis)).toEqual(['brust', 'laenge', 'schulterbreite']);
    expect(r.size).toBe('M');
    expect(r.refSize).toBe('L');
  });

  it('merkt sich, wie das alte Teil an der Stelle sitzt', () => {
    const r = compareMeasures({ product: newTee(), size: 'M', reference: ownTee() });
    expect(r.rows.find((x) => x.axis === 'brust').refFit).toBe(-1);
    expect(r.rows.find((x) => x.axis === 'laenge').refFit).toBe(0);
  });

  it('rechnet Umfang gegen flach richtig um', () => {
    const product = newTee({ chart: chart([['Größe', 'Brustumfang', 'Länge'], ['M', 110, 70]], 'T-Shirt') });
    const brust = compareMeasures({ product, size: 'M', reference: ownTee() }).rows.find((x) => x.axis === 'brust');
    expect(brust).toMatchObject({ basis: 'umfang', a: 110, b: 114, delta: -4, word: 'schmaler' });
    expect(brust.alt).toEqual({ basis: 'flach', delta: -2 });
  });

  it('nennt Bund und Hüfte enger oder weiter', () => {
    const pants = (size, bund, huefte) => ({
      id: size, category: 'Hose / Jeans', ownedSize: size,
      chart: chart([['Größe', 'Bund flach', 'Hüfte flach', 'Innenbeinlänge'], [size, bund, huefte, 80]], 'Hose / Jeans'),
    });
    const r = compareMeasures({ product: pants('32', 42, 52), size: '32', reference: pants('31', 40.5, 52) });
    expect(r.rows[0]).toMatchObject({ axis: 'bund', delta: 1.5, word: 'weiter' });
  });

  it('begründet, wenn nichts zu vergleichen ist', () => {
    expect(compareMeasures({ product: newTee({ chart: null }), size: 'M', reference: ownTee() })).toMatchObject({ rows: [], reason: expect.any(String) });
    expect(compareMeasures({ product: newTee(), size: 'XXL', reference: ownTee() }).reason).toMatch(/XXL/);
    expect(compareMeasures({ product: newTee(), size: 'M', reference: ownTee({ ownedSize: null }) }).reason).toMatch(/Größe/);
  });
});

describe('Vergleichen: Satz', () => {
  it('fasst die Unterschiede in einem Satz zusammen', () => {
    const r = compareMeasures({ product: newTee(), size: 'M', reference: ownTee() });
    expect(compareSentence(r, { refName: 'Heavy Tee' })).toBe('Gegenüber „Heavy Tee“ in L ist das neue Teil in M an der Brust 2 cm schmaler und insgesamt 5 cm kürzer.');
  });

  it('nutzt Komma als Dezimaltrenner und einen eigenen Namen für das Teil', () => {
    const product = newTee({ chart: chart([['Größe', 'Brust flach', 'Länge'], ['M', 54.5, 75]], 'T-Shirt') });
    const r = compareMeasures({ product, size: 'M', reference: ownTee() });
    expect(compareSentence(r, { refName: 'Heavy Tee', subject: 'dieses Teil' })).toBe('Gegenüber „Heavy Tee“ in L ist dieses Teil in M an der Brust 2,5 cm schmaler.');
  });

  it('sagt es, wenn alles fast gleich ist', () => {
    const product = newTee({ chart: chart([['Größe', 'Brust flach', 'Länge'], ['M', 57.5, 75.5]], 'T-Shirt') });
    const r = compareMeasures({ product, size: 'M', reference: ownTee() });
    expect(compareSentence(r, { refName: 'Heavy Tee' })).toBe('Gegenüber „Heavy Tee“ in L sind alle vergleichbaren Maße in M fast gleich (weniger als 1 cm Unterschied).');
  });
});

describe('Vergleichen: passende Teile aus der Garderobe', () => {
  it('nimmt nur Teile mit Tabelle, eigener Größe und gemeinsamen Maßen; gleiche Kategorie zuerst', () => {
    const hoodie = { id: 'h', category: 'Hoodie / Pullover', ownedSize: 'L', createdAt: '2026-12-01T10:00:00.000Z',
      chart: chart([['Größe', 'Brust flach', 'Länge', 'Schulterbreite', 'Ärmellänge'], ['L', 60, 72, 55, 62]], 'Hoodie / Pullover') };
    const tee2 = { id: 't2', category: 'T-Shirt', ownedSize: 'M', createdAt: '2026-10-01T10:00:00.000Z',
      chart: chart([['Größe', 'Brust flach'], ['M', 54]], 'T-Shirt') };
    const pants = { id: 'p', category: 'Hose / Jeans', ownedSize: '32', chart: chart([['Größe', 'Bund flach'], ['32', 41]], 'Hose / Jeans') };
    const noSize = ownTee({ id: 'x', ownedSize: null });
    const self = newTee({ ownedSize: 'M' });
    const list = comparableGarments(newTee(), [hoodie, tee2, pants, noSize, self, ownTee()]);
    expect(list.map((x) => x.garment.id)).toEqual(['alt', 't2', 'h']);
    expect(list.map((x) => x.shared)).toEqual([3, 1, 3]);
  });
});
