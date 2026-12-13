// Versandrechner der Agenten. Maßarchiv zeigt die echte Seite des Agenten,
// eingebettet, wo der Agent das erlaubt, sonst im Browser, und liest dort
// nichts aus. Die Adressen sind beim Bauen geprüft (Dezember 2026); embed ist
// der damalige Stand, die App prüft beim Öffnen der Auswahl neu.

export const AGENTS = [
  { id: 'kakobuy', name: 'KakoBuy', url: 'https://www.kakobuy.com/tools/estimate', embed: true },
  { id: 'acbuy', name: 'ACBuy', url: 'https://www.acbuy.com/estimation', embed: true },
  { id: 'oopbuy', name: 'Oopbuy', url: 'https://oopbuy.com/estimation', embed: true },
  { id: 'sugargoo', name: 'Sugargoo', url: 'https://www.sugargoo.com/freight-estimate', embed: true },
  { id: 'litbuy', name: 'Litbuy', url: 'https://www.litbuy.com/shipping-estimate', embed: false },
  { id: 'superbuy', name: 'Superbuy', url: 'https://www.superbuy.com/en/page/query/freight/', embed: false },
];

export const DEFAULT_AGENT = 'kakobuy';
export const AGENT_IDS = AGENTS.map((a) => a.id);
export const agentById = (id) => AGENTS.find((a) => a.id === id) ?? null;

// Erlaubt eine Antwort das Einbetten in Maßarchiv? Ausschlaggebend sind
// X-Frame-Options und die CSP-Richtlinie frame-ancestors. get(name) liefert
// eine Kopfzeile oder null.
export function allowsFraming(get) {
  const xfo = String(get('x-frame-options') ?? '').trim();
  if (xfo && /deny|sameorigin|allow-from/i.test(xfo)) return false;
  const csp = String(get('content-security-policy') ?? '');
  const directive = csp.split(';').map((d) => d.trim()).find((d) => /^frame-ancestors\b/i.test(d));
  if (!directive) return true;
  const sources = directive.split(/\s+/).slice(1);
  return sources.length === 1 && sources[0] === '*';
}
