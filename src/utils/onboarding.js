// Ablauf-Logik für den allerersten Start: die Maß-Frage, der Steckbrief und das
// Tutorial. Bewusst rein (keine React-, DOM- oder Netz-Abhängigkeit) — der
// gesamte Ablauf ist damit ohne DOM testbar und hat genau eine Quelle der
// Wahrheit: nextOnboardingStage().

// Version der Tutorial-Inhalte. Wird beim Abschluss mitgeschrieben, damit ein
// künftiger größerer Umbau des Tutorials gezielt erneut angeboten werden kann,
// ohne den Ablauf heute zu verändern.
export const TUTORIAL_VERSION = 1;

export const ONBOARDING_DEFAULTS = {
  measurementPromptDone: false, // „Kennst du deine Maße schon?" beantwortet
  knowsMeasurements: null,      // true | false | null (noch nicht gefragt)
  profileStepDone: false,       // Steckbrief-Schritt des Onboardings erledigt
  tutorialDone: false,
  tutorialVersion: 0,
  completedAt: null,
};

export const ONBOARDING_STAGES = ['measurement-prompt', 'profile', 'tutorial'];

function toBool(value) {
  return value === true;
}

// Führt gespeicherte Flags mit den Defaults zusammen und repariert kaputte Werte.
export function normalizeOnboarding(stored) {
  const s = stored && typeof stored === 'object' ? stored : {};
  return {
    measurementPromptDone: toBool(s.measurementPromptDone),
    knowsMeasurements: s.knowsMeasurements === true ? true : s.knowsMeasurements === false ? false : null,
    profileStepDone: toBool(s.profileStepDone),
    tutorialDone: toBool(s.tutorialDone),
    tutorialVersion: Number.isFinite(s.tutorialVersion) ? s.tutorialVersion : 0,
    completedAt: typeof s.completedAt === 'string' ? s.completedAt : null,
  };
}

// Migration für bestehende Installationen: Wer schon Daten angelegt hat, ist
// kein Erstnutzer — ihm würde das Onboarding sonst allein deshalb erscheinen,
// weil die Flags neu sind. In dem Fall gilt alles still als erledigt (jederzeit
// über die Einstellungen nachholbar).
export function migrateOnboarding(stored, { hasExistingData = false, now = new Date().toISOString() } = {}) {
  const hasFlags = stored && typeof stored === 'object' && Object.keys(stored).length > 0;
  if (!hasFlags && hasExistingData) {
    return {
      ...ONBOARDING_DEFAULTS,
      measurementPromptDone: true,
      profileStepDone: true,
      tutorialDone: true,
      tutorialVersion: TUTORIAL_VERSION,
      completedAt: now,
      migratedFromExistingData: true,
    };
  }
  return normalizeOnboarding(stored);
}

// Der nächste fällige Schritt — oder null, wenn nichts (mehr) ansteht.
// Reihenfolge: Maß-Frage → bei „Ja" der Steckbrief → Tutorial.
export function nextOnboardingStage(state) {
  const s = normalizeOnboarding(state);
  if (!s.measurementPromptDone) return 'measurement-prompt';
  if (s.knowsMeasurements === true && !s.profileStepDone) return 'profile';
  if (!s.tutorialDone) return 'tutorial';
  return null;
}

// --- Übergänge (jeder liefert den neuen Zustand, der sofort persistiert wird) --

// Antwort auf „Kennst du deine Maße schon?".
// Ja  → Steckbrief steht als Nächstes an. Nein → direkt ins Tutorial.
export function answerMeasurementPrompt(state, knowsMeasurements) {
  const s = normalizeOnboarding(state);
  return {
    ...s,
    measurementPromptDone: true,
    knowsMeasurements: knowsMeasurements === true,
    profileStepDone: knowsMeasurements === true ? false : true,
  };
}

// Steckbrief geschlossen (gespeichert oder abgebrochen) — danach das Tutorial.
export function completeProfileStep(state) {
  return { ...normalizeOnboarding(state), profileStepDone: true };
}

// Tutorial durchlaufen oder beendet.
export function completeTutorial(state, now = new Date().toISOString()) {
  return {
    ...normalizeOnboarding(state),
    tutorialDone: true,
    tutorialVersion: TUTORIAL_VERSION,
    completedAt: now,
  };
}

// „Tutorial erneut starten" aus den Einstellungen: startet ausschließlich die
// Tour neu — die Maß-Frage wird bewusst nicht noch einmal gestellt.
export function restartTutorial(state) {
  const s = normalizeOnboarding(state);
  return {
    ...s,
    measurementPromptDone: true,
    profileStepDone: true,
    tutorialDone: false,
  };
}
