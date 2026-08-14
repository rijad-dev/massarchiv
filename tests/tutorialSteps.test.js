import { describe, it, expect } from 'vitest';
import { TUTORIAL_STEPS, TUTORIAL_TABS, TUTORIAL_SECTIONS } from '../src/utils/tutorialSteps.js';

// Jede Hauptfunktion der App muss in der Tour vorkommen — sonst erklärt das
// Tutorial nicht mehr „jeden Button". Diese Liste ist die Abnahmebedingung:
// kommt eine Funktion dazu, gehört sie hier und in die Schritte.
const REQUIRED_TARGETS = [
  'profile-button',
  'settings-button',
  'tab-wardrobe',
  'tab-analyze',
  'tab-history',
  'tab-trash',
  'wardrobe-add',
  'wardrobe-search',
  'wardrobe-filter',
  'wardrobe-sort',
  'wardrobe-grid',
  'analyze-images',
  'analyze-fields',
  'analyze-notes',
  'analyze-chart',
  'analyze-run',
  'analyze-result',
  'history-search',
  'history-filter',
  'history-list',
  'history-clear',
  'trash-info',
  'trash-list',
  'trash-empty-all',
];

describe('Tutorial-Schritte', () => {
  it('hat genug Schritte, um die ganze Oberfläche zu erklären', () => {
    expect(TUTORIAL_STEPS.length).toBeGreaterThanOrEqual(24);
  });

  it('vergibt eindeutige IDs', () => {
    const ids = TUTORIAL_STEPS.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('hat überall Titel, Text und Abschnitt', () => {
    for (const step of TUTORIAL_STEPS) {
      expect(step.title.trim().length, `Titel fehlt in ${step.id}`).toBeGreaterThan(0);
      expect(step.body.trim().length, `Text fehlt in ${step.id}`).toBeGreaterThan(20);
      expect(TUTORIAL_SECTIONS, `Unbekannter Abschnitt in ${step.id}`).toContain(step.section);
    }
  });

  it('verweist nur auf existierende Tabs', () => {
    for (const step of TUTORIAL_STEPS) {
      if (step.tab === null || step.tab === undefined) continue;
      expect(TUTORIAL_TABS, `Unbekannter Tab in ${step.id}`).toContain(step.tab);
    }
  });

  it('deckt jede Hauptfunktion der App ab', () => {
    const targets = new Set(TUTORIAL_STEPS.map(s => s.target).filter(Boolean));
    for (const required of REQUIRED_TARGETS) {
      expect(targets.has(required), `Kein Schritt erklärt „${required}"`).toBe(true);
    }
  });

  it('erklärt jeden Bereich in der Reihenfolge der Abschnitte (keine Sprünge)', () => {
    const seen = TUTORIAL_STEPS.map(s => s.section).filter((s, i, arr) => s !== arr[i - 1]);
    // Jeder Abschnitt taucht nur einmal am Stück auf — sonst springt die Tour hin und her.
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('nutzt für jeden Schritt mit Ziel auch einen passenden Tab', () => {
    // Ein Ziel in einem anderen Tab wäre unsichtbar; Kopfzeilen-Ziele (header-*,
    // profile-/settings-button, tab-*) sind immer sichtbar.
    const alwaysVisible = (t) => t.startsWith('tab-') || t.startsWith('header-') || t.endsWith('-button');
    for (const step of TUTORIAL_STEPS) {
      if (!step.target || alwaysVisible(step.target)) continue;
      const prefix = step.target.split('-')[0];
      const expectedTab = { wardrobe: 'wardrobe', analyze: 'analyze', history: 'history', trash: 'trash' }[prefix];
      if (!expectedTab) continue;
      expect(step.tab, `Schritt ${step.id} zeigt auf ${step.target}, aktiviert aber Tab ${step.tab}`).toBe(expectedTab);
    }
  });
});
