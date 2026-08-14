import { describe, it, expect } from 'vitest';
import { buildChatContext, buildChatPrompt, CHAT_SYSTEM_PROMPT, DEFAULT_LIMITS } from '../src/utils/chatContext.js';
import { computeSizeRecommendation } from '../src/utils/sizeMatch.js';

const garment = (over = {}) => ({
  id: 'g1',
  brand: 'Stüssy',
  name: "Big Ol' Short",
  category: 'Shorts',
  material: '100% Cotton',
  ownedSize: 'XL',
  fit: 'Perfekte Passform',
  fitNote: '',
  chart: { measurements: ['Bund'], sizes: ['M', 'L'], values: [['82'], ['86']] },
  ...over,
});

describe('CHAT_SYSTEM_PROMPT', () => {
  it('verbietet JSON und verlangt Deutsch', () => {
    expect(CHAT_SYSTEM_PROMPT).toMatch(/KEIN JSON/);
    expect(CHAT_SYSTEM_PROMPT).toMatch(/auf Deutsch/);
  });
});

describe('buildChatContext — Grundfälle', () => {
  it('liefert auch ohne jede Eingabe einen gültigen Block', () => {
    const { contextBlock, itemsTotal, itemsShown, focusLabel } = buildChatContext();
    expect(contextBlock).toBeTruthy();
    expect(contextBlock).not.toMatch(/undefined|NaN|\[object Object\]/);
    expect(itemsTotal).toBe(0);
    expect(itemsShown).toBe(0);
    expect(focusLabel).toBe('Garderobe');
  });

  it('nennt leere Garderobe und fehlende Körperdaten explizit', () => {
    const { contextBlock } = buildChatContext({ wardrobe: [], profile: {} });
    expect(contextBlock).toMatch(/noch leer/);
    expect(contextBlock).toMatch(/noch nicht hinterlegt/);
  });

  it('übernimmt Körpermaße aus dem Steckbrief', () => {
    const { contextBlock } = buildChatContext({ profile: { brustumfang: '98', notizen: 'breite Schultern' } });
    expect(contextBlock).toMatch(/Brustumfang: 98 cm/);
    expect(contextBlock).toMatch(/breite Schultern/);
  });

  it('listet Kleidungsstücke als Kurzzeilen mit Größe und Passform', () => {
    const { contextBlock } = buildChatContext({ wardrobe: [garment()] });
    expect(contextBlock).toMatch(/• Stüssy Big Ol' Short — Shorts, Größe XL, Passform: Perfekte Passform/);
  });

  it('wirft nicht bei unvollständigen Altbestand-Daten', () => {
    const legacy = [{ id: 'x' }, { id: 'y', chart: undefined, brand: null }];
    expect(() => buildChatContext({ wardrobe: legacy, focus: { kind: 'garment', data: legacy[1] } })).not.toThrow();
    const { contextBlock } = buildChatContext({ wardrobe: legacy });
    expect(contextBlock).toMatch(/Unbenanntes Teil/);
    expect(contextBlock).not.toMatch(/undefined/);
  });
});

describe('buildChatContext — Fokus', () => {
  it('schreibt das offene Kleidungsstück im Volltext samt Größentabelle', () => {
    const g = garment();
    const { contextBlock, focusLabel } = buildChatContext({ wardrobe: [g], focus: { kind: 'garment', data: g } });
    expect(focusLabel).toBe("Stüssy Big Ol' Short");
    expect(contextBlock).toMatch(/AKTUELL GEÖFFNET — Kleidungsstück im Detail/);
    expect(contextBlock).toMatch(/"groessentabelle_cm"/);
    expect(contextBlock).toMatch(/"Bund": 82/);
  });

  it('erhält Bereichsangaben als String (via chartToPlain)', () => {
    const g = garment({ chart: { measurements: ['Brust'], sizes: ['M'], values: [['96-101']] } });
    const { contextBlock } = buildChatContext({ focus: { kind: 'garment', data: g } });
    expect(contextBlock).toMatch(/"Brust": "96-101"/);
  });

  it('schreibt eine offene Analyse mit Ergebnis', () => {
    const entry = {
      brand: 'Carhartt', name: 'Single Knee', category: 'Hose / Jeans',
      chart: { measurements: ['Bund'], sizes: ['32'], values: [['84']] },
      result: { empfohleneGroesse: 'L', confidence: 'hoch' },
      date: '2026-07-30T12:00:00.000Z',
    };
    const { contextBlock, focusLabel } = buildChatContext({ focus: { kind: 'analysis', data: entry } });
    expect(focusLabel).toBe('Analyse: Carhartt Single Knee');
    expect(contextBlock).toMatch(/zuletzt geprüftes Produkt/);
    expect(contextBlock).toMatch(/"empfohleneGroesse": "L"/);
  });

  it('sagt bei der Gesamtübersicht, dass nichts Einzelnes offen ist', () => {
    const { contextBlock } = buildChatContext({ wardrobe: [garment()], focus: { kind: 'wardrobe' } });
    expect(contextBlock).toMatch(/Gesamtübersicht/);
  });

  it('erwähnt keinen Screenshot mehr — der Kontext ist jetzt strukturiert', () => {
    expect(buildChatContext({ wardrobe: [garment()] }).contextBlock).not.toMatch(/Screenshot/i);
  });

  it('legt bei einer gerechneten Analyse den kompletten Rechenweg bei', () => {
    // Genau das macht „warum hast du mir 80 statt 86 empfohlen?" beantwortbar.
    const entry = {
      brand: 'Carhartt', name: 'Single Knee', category: 'Hose / Jeans',
      chart: {
        measurements: ['Bund'], sizes: ['S', 'M'],
        values: [['80'], ['86']], measureKinds: ['umfang'],
      },
      date: '2026-08-01T12:00:00.000Z',
      result: {
        empfohleneGroesse: 'M',
        computed: computeSizeRecommendation({
          wardrobe: [garment({
            category: 'Hose / Jeans', ownedSize: 'M', fit: 'Perfekte Passform',
            chart: { measurements: ['Bund'], sizes: ['M'], values: [['86']], measureKinds: ['umfang'] },
          })],
          category: 'Hose / Jeans',
          chart: { measurements: ['Bund'], sizes: ['S', 'M'], values: [['80'], ['86']], measureKinds: ['umfang'] },
          material: '',
        }),
      },
    };
    const { contextBlock } = buildChatContext({ focus: { kind: 'analysis', data: entry } });
    expect(contextBlock).toMatch(/RECHENWEG DIESER EMPFEHLUNG/);
    expect(contextBlock).toMatch(/ZIELMASSE/);
    expect(contextBlock).toContain('86');
    expect(contextBlock).toContain('80');
    expect(contextBlock).toMatch(/AUSGESCHLOSSEN/);
  });

  it('kommt mit alten Verlaufseinträgen ohne Rechenweg weiter zurecht', () => {
    const legacy = {
      brand: 'Alt', name: 'Eintrag', category: 'Shorts',
      result: { empfohleneGroesse: 'L', begruendung: 'Passt.' },
    };
    const { contextBlock } = buildChatContext({ focus: { kind: 'analysis', data: legacy } });
    expect(contextBlock).toMatch(/AKTUELL GEÖFFNET/);
    expect(contextBlock).not.toMatch(/RECHENWEG/);
    expect(contextBlock).toMatch(/"empfohleneGroesse": "L"/);
  });
});

describe('buildChatContext — Kappung', () => {
  const many = (n) => Array.from({ length: n }, (_, i) =>
    garment({ id: `g${i}`, name: `Teil ${i}`, fit: 'Ungetragen / unsicher' }));

  it('zeigt höchstens maxWardrobeItems Zeilen und nennt den Rest', () => {
    const { contextBlock, itemsShown, itemsTotal, truncated } = buildChatContext({ wardrobe: many(200) });
    expect(itemsTotal).toBe(200);
    expect(itemsShown).toBe(DEFAULT_LIMITS.maxWardrobeItems);
    expect(truncated).toBe(true);
    expect(contextBlock).toMatch(/… und 120 weitere Stücke/);
    expect(contextBlock.match(/^• /gm)).toHaveLength(80);
  });

  it('behält das offene Teil, auch wenn die Kurzliste gekappt wurde', () => {
    const wardrobe = many(200);
    // Ans Ende der Prioritätenliste: andere Kategorie, schlechteste Passform
    const focusItem = garment({ id: 'zzz', name: 'Das Offene', category: 'Accessoires', fit: 'Ungetragen / unsicher' });
    wardrobe.push(focusItem);
    const { contextBlock } = buildChatContext({ wardrobe, focus: { kind: 'garment', data: focusItem } });
    expect(contextBlock).toMatch(/• Stüssy Das Offene/);
  });

  it('priorisiert Teile mit echter Passform-Rückmeldung', () => {
    const wardrobe = [
      ...many(80),
      garment({ id: 'perfekt', name: 'Perfektes Teil', fit: 'Perfekte Passform' }),
    ];
    const { contextBlock } = buildChatContext({ wardrobe });
    expect(contextBlock).toMatch(/Perfektes Teil/);
  });

  it('hält maxTotalChars ein und markiert die Kürzung', () => {
    const { contextBlock, truncated } = buildChatContext({
      wardrobe: many(200),
      limits: { maxTotalChars: 500 },
    });
    expect(contextBlock.length).toBeLessThanOrEqual(500);
    expect(truncated).toBe(true);
    expect(contextBlock).toMatch(/\[gekürzt\]$/);
  });

  it('kappt ein übergroßes Fokus-Objekt und markiert es', () => {
    const g = garment({ productNote: 'x'.repeat(9000) });
    const { contextBlock, truncated } = buildChatContext({ focus: { kind: 'garment', data: g } });
    expect(truncated).toBe(true);
    expect(contextBlock).toMatch(/\[gekürzt\]/);
  });
});

describe('buildChatPrompt', () => {
  it('stellt den Kontext der Frage voran', () => {
    const context = buildChatContext({ wardrobe: [garment()] });
    const prompt = buildChatPrompt('Passt mir die L?', context);
    expect(prompt.startsWith(context.contextBlock)).toBe(true);
    expect(prompt).toMatch(/FRAGE DES NUTZERS:\nPasst mir die L\?$/);
  });

  it('kappt überlange Fragen', () => {
    const context = buildChatContext();
    const prompt = buildChatPrompt('f'.repeat(5000), context, { maxQuestionChars: 100 });
    expect(prompt).toMatch(/\[gekürzt\]$/);
  });

  it('übersteht leere Fragen', () => {
    expect(() => buildChatPrompt(null, buildChatContext())).not.toThrow();
  });
});
