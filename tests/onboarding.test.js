import { describe, it, expect } from 'vitest';
import {
  ONBOARDING_DEFAULTS,
  TUTORIAL_VERSION,
  normalizeOnboarding,
  migrateOnboarding,
  nextOnboardingStage,
  answerMeasurementPrompt,
  completeProfileStep,
  completeTutorial,
  restartTutorial,
} from '../src/utils/onboarding.js';
import { normalizeAppSettings, DEFAULT_APP_SETTINGS } from '../src/utils/appSettings.js';

describe('Defaults', () => {
  it('startet mit unbeantworteter Maß-Frage und ungesehenem Tutorial', () => {
    expect(ONBOARDING_DEFAULTS.measurementPromptDone).toBe(false);
    expect(ONBOARDING_DEFAULTS.knowsMeasurements).toBe(null);
    expect(ONBOARDING_DEFAULTS.tutorialDone).toBe(false);
  });

  it('App-Einstellungen: Standardbrowser und Onboarding-Defaults', () => {
    expect(DEFAULT_APP_SETTINGS.browser.mode).toBe('default');
    expect(DEFAULT_APP_SETTINGS.onboarding).toEqual(ONBOARDING_DEFAULTS);
  });
});

describe('normalizeOnboarding', () => {
  it('ergänzt fehlende Felder', () => {
    expect(normalizeOnboarding({ tutorialDone: true })).toEqual({
      ...ONBOARDING_DEFAULTS,
      tutorialDone: true,
    });
  });

  it('repariert kaputte Werte statt sie zu übernehmen', () => {
    const result = normalizeOnboarding({ knowsMeasurements: 'ja', tutorialVersion: 'x', measurementPromptDone: 1 });
    expect(result.knowsMeasurements).toBe(null);
    expect(result.tutorialVersion).toBe(0);
    expect(result.measurementPromptDone).toBe(false);
  });

  it('kommt mit null/undefined klar', () => {
    expect(normalizeOnboarding(null)).toEqual(ONBOARDING_DEFAULTS);
    expect(normalizeOnboarding(undefined)).toEqual(ONBOARDING_DEFAULTS);
  });
});

describe('normalizeAppSettings', () => {
  it('nimmt eine eigene Browser-Wahl unverändert an', () => {
    const s = normalizeAppSettings({ browser: { mode: 'custom', path: 'firefox', label: 'Firefox' } });
    expect(s.browser).toEqual({ mode: 'custom', path: 'firefox', label: 'Firefox' });
  });

  it('fällt bei unbekanntem Modus auf den Standardbrowser zurück', () => {
    expect(normalizeAppSettings({ browser: { mode: 'quatsch' } }).browser.mode).toBe('default');
  });

  it('behält bestehende Onboarding-Flags beim Ergänzen der Browser-Defaults', () => {
    const s = normalizeAppSettings({ onboarding: { tutorialDone: true, measurementPromptDone: true } });
    expect(s.onboarding.tutorialDone).toBe(true);
    expect(s.browser.mode).toBe('default');
  });
});

describe('migrateOnboarding (Bestandsdaten)', () => {
  it('markiert eine Installation mit vorhandenen Daten still als erledigt', () => {
    const state = migrateOnboarding(undefined, { hasExistingData: true, now: '2026-07-30T00:00:00.000Z' });
    expect(nextOnboardingStage(state)).toBe(null);
    expect(state.tutorialVersion).toBe(TUTORIAL_VERSION);
    expect(state.completedAt).toBe('2026-07-30T00:00:00.000Z');
  });

  it('startet bei einer leeren Installation das Onboarding', () => {
    const state = migrateOnboarding(undefined, { hasExistingData: false });
    expect(nextOnboardingStage(state)).toBe('measurement-prompt');
  });

  it('lässt bereits gespeicherte Flags unangetastet — auch mit Daten', () => {
    const stored = { measurementPromptDone: true, knowsMeasurements: false, profileStepDone: true, tutorialDone: false };
    const state = migrateOnboarding(stored, { hasExistingData: true });
    expect(nextOnboardingStage(state)).toBe('tutorial');
  });
});

describe('Ablauf beim allerersten Start', () => {
  const fresh = () => migrateOnboarding(undefined, { hasExistingData: false });

  it('zeigt zuerst die Maß-Frage', () => {
    expect(nextOnboardingStage(fresh())).toBe('measurement-prompt');
  });

  it('„Ja" führt in den Steckbrief und danach ins Tutorial', () => {
    const afterYes = answerMeasurementPrompt(fresh(), true);
    expect(nextOnboardingStage(afterYes)).toBe('profile');

    const afterProfile = completeProfileStep(afterYes);
    expect(nextOnboardingStage(afterProfile)).toBe('tutorial');

    const done = completeTutorial(afterProfile);
    expect(nextOnboardingStage(done)).toBe(null);
  });

  it('„Nein" überspringt den Steckbrief und startet direkt das Tutorial', () => {
    const afterNo = answerMeasurementPrompt(fresh(), false);
    expect(afterNo.knowsMeasurements).toBe(false);
    expect(nextOnboardingStage(afterNo)).toBe('tutorial');
  });

  it('erscheint nach dem Abschluss nie wieder', () => {
    const done = completeTutorial(answerMeasurementPrompt(fresh(), false));
    expect(nextOnboardingStage(done)).toBe(null);
    // Ein Neustart lädt genau diesen Stand — er muss stabil bleiben.
    expect(nextOnboardingStage(normalizeOnboarding(JSON.parse(JSON.stringify(done))))).toBe(null);
  });

  it('setzt beim Abschluss die Tutorial-Version und den Zeitpunkt', () => {
    const done = completeTutorial(fresh(), '2026-07-30T12:00:00.000Z');
    expect(done.tutorialVersion).toBe(TUTORIAL_VERSION);
    expect(done.completedAt).toBe('2026-07-30T12:00:00.000Z');
  });

  it('bricht der Nutzer die Maß-Frage ab (= Nein), geht es trotzdem weiter', () => {
    const afterEscape = answerMeasurementPrompt(fresh(), false);
    expect(afterEscape.measurementPromptDone).toBe(true);
    expect(nextOnboardingStage(afterEscape)).toBe('tutorial');
  });
});

describe('Tutorial-Neustart aus den Einstellungen', () => {
  const finished = completeTutorial(completeProfileStep(answerMeasurementPrompt(ONBOARDING_DEFAULTS, true)));

  it('startet nur das Tutorial — nicht die Maß-Frage', () => {
    const restarted = restartTutorial(finished);
    expect(nextOnboardingStage(restarted)).toBe('tutorial');
    expect(restarted.measurementPromptDone).toBe(true);
    expect(restarted.profileStepDone).toBe(true);
  });

  it('lässt sich beliebig oft wiederholen', () => {
    const again = completeTutorial(restartTutorial(finished));
    expect(nextOnboardingStage(again)).toBe(null);
    expect(nextOnboardingStage(restartTutorial(again))).toBe('tutorial');
  });

  it('funktioniert auch, wenn die Maß-Frage nie beantwortet wurde (Bestandsnutzer)', () => {
    const migrated = migrateOnboarding(undefined, { hasExistingData: true });
    const restarted = restartTutorial(migrated);
    expect(nextOnboardingStage(restarted)).toBe('tutorial');
  });
});
