import { describe, it, expect } from 'vitest';
import {
  createSession,
  createMessage,
  appendMessage,
  replaceMessage,
  deriveTitle,
  buildChatHistory,
  daysLeftForChat,
  isChatExpired,
  capSessions,
  CHAT_RETENTION_DAYS,
} from '../src/utils/chatSession.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const user = (content, extra = {}) => ({ role: 'user', content, ...extra });
const bot = (content, extra = {}) => ({ role: 'assistant', content, ...extra });

describe('createSession', () => {
  it('startet leer und mit Standardtitel', () => {
    const s = createSession('Garderobe');
    expect(s.messages).toEqual([]);
    expect(s.title).toBe('Neuer Chat');
    expect(s.contextLabel).toBe('Garderobe');
    expect(s.createdAt).toBe(s.updatedAt);
  });
});

describe('appendMessage / replaceMessage', () => {
  it('hängt an, behält die Reihenfolge und hebt updatedAt', () => {
    const s = { ...createSession(), updatedAt: '2020-01-01T00:00:00.000Z' };
    const next = appendMessage(s, createMessage('user', 'hallo'));
    expect(next.messages.map(m => m.content)).toEqual(['hallo']);
    expect(next.updatedAt).not.toBe('2020-01-01T00:00:00.000Z');

    const later = appendMessage(next, createMessage('assistant', 'moin'));
    expect(later.messages.map(m => m.role)).toEqual(['user', 'assistant']);
  });

  it('ersetzt gezielt eine Nachricht (Platzhalter → Antwort)', () => {
    const msg = createMessage('assistant', '');
    const s = appendMessage(createSession(), msg);
    const done = replaceMessage(s, msg.id, { content: 'fertig' });
    expect(done.messages[0].content).toBe('fertig');
    expect(done.messages[0].id).toBe(msg.id);
  });
});

describe('deriveTitle', () => {
  it('übernimmt kurze Fragen unverändert', () => {
    expect(deriveTitle('Passt mir die L?')).toBe('Passt mir die L?');
  });

  it('normalisiert Zeilenumbrüche und Mehrfach-Leerzeichen', () => {
    expect(deriveTitle('  Passt\n\nmir   die L?  ')).toBe('Passt mir die L?');
  });

  it('kappt lange Fragen an der Wortgrenze', () => {
    const long = 'Welche Größe passt mir bei dieser Hose am besten wenn ich sie eher locker tragen möchte';
    const title = deriveTitle(long);
    expect(title.length).toBeLessThanOrEqual(61);
    expect(title.endsWith('…')).toBe(true);
    expect(title).not.toMatch(/\s…$/);
  });

  it('fällt bei leerer Eingabe auf den Standardtitel zurück', () => {
    expect(deriveTitle('   \n  ')).toBe('Neuer Chat');
    expect(deriveTitle('')).toBe('Neuer Chat');
    expect(deriveTitle(null)).toBe('Neuer Chat');
    expect(deriveTitle(undefined)).toBe('Neuer Chat');
  });
});

describe('buildChatHistory', () => {
  it('gibt bei leerer Eingabe eine leere Liste zurück', () => {
    expect(buildChatHistory([])).toEqual([]);
    expect(buildChatHistory()).toEqual([]);
    expect(buildChatHistory(null)).toEqual([]);
  });

  it('liefert abgeschlossene Runden als Rollenpaare', () => {
    expect(buildChatHistory([user('f1'), bot('a1'), user('f2'), bot('a2')])).toEqual([
      { role: 'user', content: 'f1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'f2' },
      { role: 'assistant', content: 'a2' },
    ]);
  });

  it('entfernt eine Fehlerantwort samt der zugehörigen Frage', () => {
    const result = buildChatHistory([
      user('f1'), bot('a1'),
      user('f2'), bot('Fehler: Timeout', { error: true }),
      user('f3'), bot('a3'),
    ]);
    expect(result.map(m => m.content)).toEqual(['f1', 'a1', 'f3', 'a3']);
  });

  it('entfernt eine lokal abgelehnte Antwort samt Frage', () => {
    // Sonst übernimmt das Modell den Ablehnungston für die nächste Frage.
    const result = buildChatHistory([
      user('f1'), bot('a1'),
      user('2+2'), bot('Dabei kann ich dir nicht helfen …', { refused: true }),
      user('f3'), bot('a3'),
    ]);
    expect(result.map(m => m.content)).toEqual(['f1', 'a1', 'f3', 'a3']);
  });

  it('verwirft eine noch unbeantwortete Frage am Ende', () => {
    expect(buildChatHistory([user('f1'), bot('a1'), user('f2')]).map(m => m.content))
      .toEqual(['f1', 'a1']);
  });

  it('erzwingt strikte Abwechslung beginnend mit user', () => {
    const result = buildChatHistory([bot('vorlauf'), user('f1'), bot('a1')]);
    expect(result).toEqual([
      { role: 'user', content: 'f1' },
      { role: 'assistant', content: 'a1' },
    ]);
  });

  it('überspringt leere Inhalte und unbekannte Rollen', () => {
    const result = buildChatHistory([
      { role: 'system', content: 'ignorieren' },
      user('   '),
      user('f1'), bot('a1'),
    ]);
    expect(result.map(m => m.content)).toEqual(['f1', 'a1']);
  });

  it('kappt auf die letzten N Runden und beginnt dabei immer mit user', () => {
    const many = [];
    for (let i = 0; i < 12; i++) many.push(user(`f${i}`), bot(`a${i}`));
    const result = buildChatHistory(many, 3);
    expect(result).toHaveLength(6);
    expect(result[0]).toEqual({ role: 'user', content: 'f9' });
    expect(result[result.length - 1]).toEqual({ role: 'assistant', content: 'a11' });
  });

  it('gibt bei maxTurns 0 nichts zurück', () => {
    expect(buildChatHistory([user('f1'), bot('a1')], 0)).toEqual([]);
  });
});

describe('Aufbewahrungsfrist', () => {
  const now = Date.parse('2026-08-01T12:00:00.000Z');
  const at = (msAgo) => new Date(now - msAgo).toISOString();

  it('läuft nach exakt 30 Tagen ab', () => {
    expect(isChatExpired({ updatedAt: at(CHAT_RETENTION_DAYS * DAY_MS) }, now)).toBe(true);
  });

  it('ist kurz davor noch gültig', () => {
    expect(isChatExpired({ updatedAt: at(CHAT_RETENTION_DAYS * DAY_MS - 60 * 60 * 1000) }, now)).toBe(false);
  });

  it('nutzt updatedAt statt createdAt — ein fortgeführter Chat bleibt', () => {
    const session = { createdAt: at(90 * DAY_MS), updatedAt: at(1 * DAY_MS) };
    expect(isChatExpired(session, now)).toBe(false);
    expect(daysLeftForChat(session, now)).toBe(29);
  });

  it('fällt ohne updatedAt auf createdAt zurück', () => {
    expect(isChatExpired({ createdAt: at(40 * DAY_MS) }, now)).toBe(true);
  });

  it('behandelt ungültige oder fehlende Daten bewusst als NICHT abgelaufen', () => {
    expect(isChatExpired({ updatedAt: 'kaputt' }, now)).toBe(false);
    expect(isChatExpired({}, now)).toBe(false);
    expect(isChatExpired(null, now)).toBe(false);
    expect(daysLeftForChat({}, now)).toBe(CHAT_RETENTION_DAYS);
  });

  it('zeigt nie negative Resttage', () => {
    expect(daysLeftForChat({ updatedAt: at(100 * DAY_MS) }, now)).toBe(0);
  });
});

describe('capSessions', () => {
  it('behält die zuletzt genutzten Sitzungen, neueste zuerst', () => {
    const sessions = [
      { id: 'alt', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'neu', updatedAt: '2026-08-01T00:00:00.000Z' },
      { id: 'mittel', updatedAt: '2026-05-01T00:00:00.000Z' },
    ];
    expect(capSessions(sessions, 2).map(s => s.id)).toEqual(['neu', 'mittel']);
  });

  it('ist bei leeren Listen und Limit 0 ein No-op', () => {
    expect(capSessions([], 30)).toEqual([]);
    expect(capSessions(undefined, 30)).toEqual([]);
    expect(capSessions([{ id: 'a', updatedAt: 'x' }], 0)).toEqual([]);
  });
});
