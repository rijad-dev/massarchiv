// Welche KI-Modelle sich fürs Auslesen lohnen. Tabellen und Produktfotos zu
// lesen ist keine schwere Aufgabe: Die kleinen aktuellen Modelle reichen,
// Spitzenmodelle kosten nur mehr. Preise in US-Dollar pro 1 Mio. Tokens laut
// den offiziellen Preisseiten (Stand CATALOG_DATE); die Liste der verfügbaren
// Modelle kommt live vom Anbieter, unbekannte Modelle bleiben ohne Einstufung.

export const CATALOG_DATE = '2026-12-12';

export const TIER_LABELS = {
  empfohlen: 'Empfohlen',
  guenstig: 'Günstiger',
  lokal: 'Lokal, kostenlos',
  reserve: 'Reserve',
  teuer: 'Unnötig teuer',
  weitere: 'Weitere',
  'ohne-bilder': 'Kann keine Bilder',
  abgeschaltet: 'Abgeschaltet',
};
const TIER_ORDER = Object.keys(TIER_LABELS);

// Ein typisches Album beim Stern: rund 6.000 Tokens hinein (Produktfoto,
// Vorschauen, Text, Tabellenfoto), rund 1.200 heraus. Ergebnis in US-Cent.
const TOKENS_IN = 6000;
const TOKENS_OUT = 1200;
export function centsPerItem(price) {
  if (!price) return null;
  return ((TOKENS_IN * price.input + TOKENS_OUT * price.output) / 1e6) * 100;
}

const p = (input, output) => ({ input, output });
const NOTE = {
  small: 'Kleines aktuelles Modell. Liest Tabellen sicher und kostet fast nichts.',
  older: 'Ältere Generation. Geht auch, ist aber nicht günstiger als das empfohlene.',
  reserve: 'Stärker. Nur nötig, wenn das empfohlene Modell eine Tabelle falsch liest.',
  costly: 'Spitzenmodell. Für Tabellen nicht nötig, kostet ein Vielfaches.',
};

// Reihenfolge zählt: spezifischere Muster zuerst.
const RULES = {
  openai: [
    { re: /^gpt-5(-mini|-nano)?(-\d{4}-\d{2}-\d{2})?$/, tier: 'teuer', shutdown: '2026-12-11', note: 'Von OpenAI abgeschaltet.' },
    { re: /^gpt-6(\.\d+)?-luna/, tier: 'empfohlen', price: p(0.1, 0.5), note: NOTE.small },
    { re: /^gpt-6(\.\d+)?-terra/, tier: 'reserve', price: p(1, 5), note: NOTE.reserve },
    { re: /^gpt-6(\.\d+)?-sol/, tier: 'teuer', price: p(2, 10), note: NOTE.costly },
    { re: /^gpt-6-astra/, tier: 'teuer', price: p(10, 50), note: NOTE.costly },
    { re: /^gpt-6(\.\d+)?-astra/, tier: 'teuer', price: p(8, 40), note: NOTE.costly },
    { re: /^gpt-5\.6-luna/, tier: 'guenstig', price: p(0.2, 1.2), note: 'Vorgänger von gpt-6-luna, etwas teurer.' },
    { re: /^gpt-5\.6-terra/, tier: 'reserve', price: p(2, 12), note: NOTE.reserve },
    { re: /^gpt-5\.6-sol/, tier: 'teuer', price: p(5, 30), note: NOTE.costly },
    { re: /^gpt-5\.\d+-pro/, tier: 'teuer', price: p(30, 180), note: NOTE.costly },
    { re: /^gpt-5\.4-nano/, tier: 'guenstig', price: p(0.2, 1.25), shutdown: '2027-04-01', note: 'Wird abgeschaltet; Nachfolger ist gpt-6-luna.' },
    { re: /^gpt-5\.4-mini/, tier: 'reserve', price: p(0.75, 4.5), note: NOTE.reserve },
    { re: /^gpt-5\.5/, tier: 'teuer', price: p(5, 30), note: NOTE.costly },
    { re: /^gpt-5\.4/, tier: 'teuer', price: p(2.5, 15), note: NOTE.costly },
    { re: /^gpt-5\.2/, tier: 'teuer', price: p(1.75, 14), note: NOTE.costly },
    { re: /^gpt-5\.1/, tier: 'teuer', price: p(1.25, 10), note: NOTE.costly },
    { re: /^gpt-4\.1-mini/, tier: 'guenstig', price: p(0.4, 1.6), shutdown: '2027-01-14', note: 'Wird abgeschaltet; Nachfolger ist gpt-6-luna.' },
    { re: /^gpt-4\.1/, tier: 'teuer', price: p(2, 8), shutdown: '2027-01-14', note: 'Ältere Generation und teurer als nötig.' },
    { re: /^gpt-4o-mini/, tier: 'guenstig', price: p(0.15, 0.6), shutdown: '2027-01-14', note: 'Wird abgeschaltet; Nachfolger ist gpt-6-luna.' },
    { re: /^gpt-4o/, tier: 'teuer', price: p(2.5, 10), shutdown: '2027-01-14', note: 'Ältere Generation und teurer als nötig.' },
    { re: /^o\d/, tier: 'teuer', note: 'Denkt lange nach. Fürs Auslesen nicht nötig.' },
    { re: /^(gpt-3\.5|gpt-4-|davinci|babbage)/, tier: 'ohne-bilder', vision: false, note: 'Alte Generation ohne Bildverständnis.' },
  ],
  anthropic: [
    { re: /^claude-haiku-5-5/, tier: 'empfohlen', price: p(0.1, 0.5), note: 'Reicht für Größentabellen und ist am günstigsten.' },
    { re: /^claude-haiku-4-5/, tier: 'teuer', price: p(1, 5), note: 'Ältere Generation, zehnmal so teuer wie Haiku 5.5.' },
    { re: /^claude-sonnet-5-5/, tier: 'reserve', price: p(2, 10), note: 'Stärker. Nur nötig, wenn Haiku eine Tabelle falsch liest.' },
    { re: /^claude-sonnet-5/, tier: 'reserve', price: p(2, 10), note: 'Vorgänger von Sonnet 5.5.' },
    { re: /^claude-sonnet-4/, tier: 'teuer', price: p(3, 15), note: 'Ältere Generation und teurer.' },
    { re: /^claude-opus-5-5/, tier: 'teuer', price: p(4, 20), note: NOTE.costly },
    { re: /^claude-opus/, tier: 'teuer', price: p(5, 25), note: NOTE.costly },
    { re: /^claude-(fable|mythos)-5-2/, tier: 'teuer', price: p(8, 40), note: NOTE.costly },
    { re: /^claude-(fable|mythos)/, tier: 'teuer', price: p(10, 50), note: NOTE.costly },
  ],
  gemini: [
    { re: /^gemini-3\.5-flash-lite/, tier: 'empfohlen', price: p(0.3, 2.5), note: 'Aktuell, günstig, liest Tabellen gut.' },
    { re: /^gemini-3\.1-flash-lite/, tier: 'empfohlen', price: p(0.25, 1.5), shutdown: '2027-05-07', note: 'Günstig; läuft im Mai 2027 aus.' },
    { re: /^gemini-2\.5-flash-lite/, tier: 'guenstig', price: p(0.1, 0.4), note: 'Am günstigsten, ältere Generation.' },
    { re: /^gemini-2\.5-(flash|pro)/, tier: 'teuer', shutdown: '2026-12-01', note: 'Von Google abgeschaltet.' },
    { re: /^gemini-4-hydrogen/, tier: 'reserve', price: p(1.5, 7.5), note: NOTE.reserve },
    { re: /^gemini-3(\.\d+)?-flash/, tier: 'reserve', price: p(0.75, 3.75), note: 'Stärker; ab Januar 2027 doppelt so teuer.' },
    { re: /^gemini-3(\.\d+)?-pro/, tier: 'teuer', price: p(2, 12), note: NOTE.costly },
    { re: /^gemini-4-neon/, tier: 'teuer', price: p(3, 15), note: NOTE.costly },
    { re: /^gemini-4-/, tier: 'teuer', price: p(4, 20), note: NOTE.costly },
  ],
};

// Lokale Modelle mit Bildverständnis (Familien, wie Ollama sie benennt).
const OLLAMA_VISION = /(vl\b|vl:|-vl|vision|llava|minicpm-v|gemma3|moondream|mistral-small3\.[12]|qwen2\.5vl|qwen3-vl)/i;

// Fürs Auslesen ungeeignet: Einbettungen, Audio, Bilderzeugung, Echtzeit usw.
const UNUSABLE = /(embed|realtime|audio|tts|transcribe|whisper|dall-e|image|nano-banana|moderation|search|computer-use|codex|live|robotics|decision|lyria|genie|veo|imagen|aqa|omni-)/i;

export function isUsefulModel(id) {
  return typeof id === 'string' && id.length > 0 && !UNUSABLE.test(id);
}

function past(date, now) {
  const t = typeof date === 'number' ? date * 1000 : Date.parse(date);
  return Number.isFinite(t) && t <= now;
}

// shutdownDate: Abschaltdatum aus der Live-Liste des Anbieters (falls geliefert).
export function describeModel(provider, id, { now = Date.now(), shutdownDate } = {}) {
  if (provider === 'ollama') {
    const vision = OLLAMA_VISION.test(id);
    return { id, tier: vision ? 'lokal' : 'ohne-bilder', label: TIER_LABELS[vision ? 'lokal' : 'ohne-bilder'], vision, price: null, cents: vision ? 0 : null, shutdown: null, note: vision ? 'Läuft auf deinem Rechner. Langsamer, liest kleine Tabellen öfter falsch.' : 'Versteht keine Bilder, taugt nicht zum Auslesen.' };
  }
  const rule = (RULES[provider] ?? []).find((r) => r.re.test(id));
  const shutdown = shutdownDate ?? rule?.shutdown ?? null;
  const gone = shutdown !== null && past(shutdown, now);
  const tier = gone ? 'abgeschaltet' : (rule?.tier ?? 'weitere');
  const price = rule?.price ?? null;
  return {
    id,
    tier,
    label: TIER_LABELS[tier],
    vision: rule?.vision ?? true,
    price,
    cents: centsPerItem(price),
    shutdown: typeof shutdown === 'string' ? shutdown.slice(0, 10) : shutdown,
    note: gone ? 'Abgeschaltet. Bitte ein anderes Modell wählen.' : (rule?.note ?? 'Nicht eingestuft. Preis beim Anbieter prüfen.'),
  };
}

export function rankModels(provider, ids, { now = Date.now(), shutdownDates = {} } = {}) {
  const seen = new Set();
  return ids
    .filter((id) => isUsefulModel(id) && !seen.has(id) && seen.add(id))
    .map((id) => describeModel(provider, id, { now, shutdownDate: shutdownDates[id] }))
    // Innerhalb einer Stufe: erst Modelle ohne Abschaltdatum, dann die günstigeren.
    .sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)
      || Number(Boolean(a.shutdown)) - Number(Boolean(b.shutdown))
      || (a.cents ?? 1e9) - (b.cents ?? 1e9)
      || a.id.localeCompare(b.id));
}

// Bekannte Modelle, wenn keine Live-Liste da ist (kein Key, Anbieter nicht erreichbar).
const KNOWN = {
  openai: ['gpt-6-luna', 'gpt-5.6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'],
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'],
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-pro-preview'],
  ollama: ['qwen2.5vl:7b', 'qwen3-vl:8b', 'gemma3:12b'],
};

export function catalogModels(provider, { now = Date.now() } = {}) {
  return rankModels(provider, KNOWN[provider] ?? [], { now });
}
