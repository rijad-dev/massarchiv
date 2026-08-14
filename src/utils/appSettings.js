// App-Einstellungen, die NICHT browsergebunden sein dürfen: die Browser-Wahl
// (der Launcher muss sie lesen) und die Onboarding-Flags (ein Browserwechsel
// darf das Tutorial nicht erneut auslösen). Liegen deshalb im Server-Modus in
// SQLite (Tabelle app_settings) und nur im Fallback-Modus im localStorage.
//
// Die bestehenden LLM-Einstellungen bleiben unverändert unter localStorage
// 'settings' — hier wird nichts umgezogen.

import { api } from './api';
import { ONBOARDING_DEFAULTS, normalizeOnboarding } from './onboarding';

export const APP_SETTINGS_VERSION = 1;
export const APP_SETTINGS_STORAGE_KEY = 'appSettings';

export const DEFAULT_BROWSER_SETTING = {
  mode: 'default', // 'default' = Systemstandard (bzw. bisheriges App-Fenster), 'custom' = eigener Browser
  path: '',        // Pfad zur Programmdatei ODER bloßer Befehl (z. B. "firefox")
  label: '',       // Anzeigename, rein informativ
};

export const DEFAULT_APP_SETTINGS = {
  version: APP_SETTINGS_VERSION,
  browser: { ...DEFAULT_BROWSER_SETTING },
  onboarding: { ...ONBOARDING_DEFAULTS },
};

// Ergänzt fehlende Felder mit Defaults — auch bei einem älteren oder teilweise
// beschädigten Datensatz.
//
// ACHTUNG: Diese Funktion gibt AUSSCHLIESSLICH die hier aufgeführten Schlüssel
// zurück. Ein neues Flag muss also zwingend hier ergänzt werden — sonst wird es
// bei jedem Speichern still verworfen, ohne dass irgendwo ein Fehler auftaucht.
export function normalizeAppSettings(stored) {
  const s = stored && typeof stored === 'object' ? stored : {};
  const browser = s.browser && typeof s.browser === 'object' ? s.browser : {};
  return {
    version: APP_SETTINGS_VERSION,
    browser: {
      mode: browser.mode === 'custom' ? 'custom' : 'default',
      path: typeof browser.path === 'string' ? browser.path : '',
      label: typeof browser.label === 'string' ? browser.label : '',
    },
    onboarding: normalizeOnboarding(s.onboarding),
  };
}

// Lädt den Rohstand (ohne Defaults), damit der Aufrufer „noch nie gespeichert"
// von „gespeichert, aber leer" unterscheiden und migrieren kann.
export async function loadRawAppSettings(storageMode) {
  if (storageMode === 'sqlite') {
    return await api.get('/api/app-settings');
  }
  const stored = localStorage.getItem(APP_SETTINGS_STORAGE_KEY);
  return stored ? JSON.parse(stored) : {};
}

// Schreibt einen Teil-Patch (z. B. nur { onboarding }) und liefert den
// zusammengeführten Stand zurück.
export async function saveAppSettingsPatch(storageMode, patch, current = {}) {
  const merged = normalizeAppSettings({ ...current, ...patch });
  if (storageMode === 'sqlite') {
    await api.post('/api/app-settings', patch);
  } else {
    localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
  }
  return merged;
}
