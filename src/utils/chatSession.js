// Reine Logik für Chat-Sitzungen: anlegen, ergänzen, Titel ableiten, Verlauf für
// den LLM-Aufruf aufbereiten, Aufbewahrungsfrist prüfen.
//
// Bewusst frei von React, DOM und Netzwerk — analog zu utils/onboarding.js. Der
// gesamte Ablauf ist damit ohne DOM testbar, und es gibt genau eine Quelle der
// Wahrheit dafür, was die KI als Gesprächsverlauf zu sehen bekommt.

import { uid } from './helpers';

// Analog zum Papierkorb (helpers.js): nach dieser Frist verschwinden Chats
// automatisch. Die Frist läuft ab der LETZTEN Nachricht (updatedAt), nicht ab
// dem Beginn — ein fortgeführter Chat soll nicht mitten im Gespräch ablaufen.
export const CHAT_RETENTION_DAYS = 30;

// Höchstzahl aufbewahrter Sitzungen (auch serverseitig, siehe pruneChatCount).
export const MAX_STORED_CHATS = 30;

// Wie viele frühere Runden (User + Antwort) mitgeschickt werden. Bewusst knapp:
// Ollama läuft mit num_ctx 16384, und der Garderoben-Kontext braucht den Platz.
export const MAX_HISTORY_TURNS = 8;

const MAX_TITLE_LENGTH = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export function createSession(contextLabel = '') {
  const now = new Date().toISOString();
  return {
    id: uid(),
    createdAt: now,
    updatedAt: now,
    title: 'Neuer Chat',
    contextLabel,
    messages: []
  };
}

export function createMessage(role, content, extra = {}) {
  return {
    id: uid(),
    role,
    content,
    at: new Date().toISOString(),
    error: false,
    ...extra
  };
}

// Hängt eine Nachricht an und hebt updatedAt — dadurch verlängert sich die
// 30-Tage-Frist mit jedem weiteren Wortwechsel.
export function appendMessage(session, message) {
  return {
    ...session,
    updatedAt: message.at || new Date().toISOString(),
    messages: [...session.messages, message]
  };
}

// Ersetzt eine Nachricht (z. B. Platzhalter → echte Antwort oder Fehler).
export function replaceMessage(session, id, patch) {
  return {
    ...session,
    messages: session.messages.map(m => (m.id === id ? { ...m, ...patch } : m))
  };
}

// Kurztitel aus der ersten Frage — an der Wortgrenze gekappt, damit die Liste
// lesbar bleibt. Leere/whitespace-Eingaben behalten den Standardtitel.
export function deriveTitle(text) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Neuer Chat';
  if (clean.length <= MAX_TITLE_LENGTH) return clean;
  const cut = clean.slice(0, MAX_TITLE_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

// Bereitet die gespeicherten Nachrichten als LLM-Verlauf auf.
//
// Drei Dinge müssen stimmen, sonst lehnt vor allem Anthropic die Anfrage ab:
//   1. Fehlgeschlagene UND lokal abgelehnte Antworten fliegen raus — jeweils
//      samt zugehöriger Nutzerfrage, sonst stünden zwei 'user'-Nachrichten
//      hintereinander. Bei Ablehnungen zusätzlich wichtig: Sonst übernimmt das
//      Modell den Ablehnungston und verweigert auch fachlich richtige Fragen.
//   2. Strikte Abwechslung, beginnend mit 'user'.
//   3. Kappung auf die letzten MAX_HISTORY_TURNS Runden.
// Der laufende Turn ist NICHT enthalten — den hängt callLLM selbst an.
export function buildChatHistory(messages = [], maxTurns = MAX_HISTORY_TURNS) {
  const list = Array.isArray(messages) ? messages : [];

  // 1. Fehler- und Ablehnungs-Antworten samt vorangehender Frage entfernen
  const kept = [];
  for (const msg of list) {
    if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
    if (msg.role !== 'user' && msg.role !== 'assistant') continue;
    if (msg.role === 'assistant' && (msg.error || msg.refused)) {
      if (kept.length && kept[kept.length - 1].role === 'user') kept.pop();
      continue;
    }
    kept.push({ role: msg.role, content: msg.content });
  }

  // 2. Abwechslung erzwingen: alles verwerfen, was die Reihenfolge bricht
  const alternating = [];
  for (const msg of kept) {
    const expected = alternating.length % 2 === 0 ? 'user' : 'assistant';
    if (msg.role === expected) alternating.push(msg);
  }
  // Eine offene Frage ohne Antwort am Ende gehört nicht in den Verlauf
  if (alternating.length % 2 === 1) alternating.pop();

  // 3. Auf die letzten `maxTurns` Runden kappen. Der Slice beginnt garantiert
  //    bei einem 'user'-Eintrag, weil hier immer Paare vorliegen.
  //    maxMessages === 0 muss getrennt behandelt werden: slice(-0) ist slice(0)
  //    und gäbe die GESAMTE Liste zurück statt einer leeren.
  const maxMessages = Math.max(0, maxTurns) * 2;
  if (maxMessages === 0) return [];
  return alternating.length > maxMessages ? alternating.slice(-maxMessages) : alternating;
}

// Verbleibende Tage bis zur automatischen Löschung (nie negativ). `now` ist für
// Tests injizierbar. Fehlt/ungültig das Datum, wird die volle Frist angezeigt.
export function daysLeftForChat(session, now = Date.now()) {
  const stamp = Date.parse(session?.updatedAt || session?.createdAt);
  if (Number.isNaN(stamp)) return CHAT_RETENTION_DAYS;
  return Math.max(0, Math.ceil((stamp + CHAT_RETENTION_DAYS * DAY_MS - now) / DAY_MS));
}

// True, sobald die Aufbewahrungsfrist überschritten ist. Ein ungültiges Datum
// gilt bewusst NICHT als abgelaufen — lieber behalten als versehentlich löschen
// (gleiche Regel wie isTrashExpired in helpers.js).
export function isChatExpired(session, now = Date.now()) {
  const stamp = Date.parse(session?.updatedAt || session?.createdAt);
  if (Number.isNaN(stamp)) return false;
  return now - stamp >= CHAT_RETENTION_DAYS * DAY_MS;
}

// Behält die `limit` zuletzt genutzten Sitzungen (neueste zuerst sortiert).
export function capSessions(sessions = [], limit = MAX_STORED_CHATS) {
  const list = Array.isArray(sessions) ? [...sessions] : [];
  list.sort((a, b) => String(b?.updatedAt ?? '').localeCompare(String(a?.updatedAt ?? '')));
  return list.slice(0, Math.max(0, limit));
}
