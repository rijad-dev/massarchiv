// Steckbrief: Datenform und Prompt-Aufbereitung.
// Bewusst frei von React/DOM/Netzwerk — profileToPromptLines wird sowohl vom
// Steckbrief-Dialog als auch vom Chat-Kontextbauer (utils/chatContext.js)
// gebraucht, und der muss ohne DOM testbar bleiben.

export const EMPTY_PROFILE = {
  groesse: '',
  gewicht: '',
  kfa: '',
  brustumfang: '',
  taillenumfang: '',
  hueftumfang: '',
  schulterbreite: '',
  aermellaenge: '',
  beininnenlaenge: '',
  schuhgroesse: '',
  passformPraeferenz: '',
  notizen: '',
  custom: []
};

// Deutsche Labels — auch für den Analyse-Prompt (siehe profileToPromptLines)
export const PROFILE_FIELDS = [
  { key: 'groesse', label: 'Körpergröße', unit: 'cm' },
  { key: 'gewicht', label: 'Gewicht', unit: 'kg' },
  { key: 'kfa', label: 'Körperfettanteil (KFA)', unit: '%' },
  { key: 'brustumfang', label: 'Brustumfang', unit: 'cm' },
  { key: 'taillenumfang', label: 'Taillenumfang', unit: 'cm' },
  { key: 'hueftumfang', label: 'Hüftumfang', unit: 'cm' },
  { key: 'schulterbreite', label: 'Schulterbreite', unit: 'cm' },
  { key: 'aermellaenge', label: 'Ärmellänge', unit: 'cm' },
  { key: 'beininnenlaenge', label: 'Beininnenlänge', unit: 'cm' },
  { key: 'schuhgroesse', label: 'Schuhgröße (EU)', unit: '' },
];

// Nicht-leere Profilwerte als Zeilen für den Analyse-Prompt
export function profileToPromptLines(profile) {
  if (!profile) return [];
  const lines = [];
  for (const f of PROFILE_FIELDS) {
    const v = String(profile[f.key] ?? '').trim();
    if (v) lines.push(`${f.label}: ${v}${f.unit ? ' ' + f.unit : ''}`);
  }
  if (profile.passformPraeferenz) lines.push(`Bevorzugte Passform: ${profile.passformPraeferenz}`);
  for (const c of profile.custom || []) {
    const label = String(c?.label ?? '').trim();
    const value = String(c?.value ?? '').trim();
    if (label && value) lines.push(`${label}: ${value}`);
  }
  const note = String(profile.notizen ?? '').trim();
  if (note) lines.push(`Notizen: ${note}`);
  return lines;
}
