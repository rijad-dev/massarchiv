// Themenfilter für den KI-Chat: fängt offensichtlich Fachfremdes ab, bevor
// überhaupt ein Modell befragt wird.
//
// Bewusst zweistufig und bewusst SCHMAL: Hier steht nur, was eindeutig nichts mit
// Kleidung zu tun hat (reine Rechenaufgaben, Programmier-Bitten, Versuche, die
// Rolle zu überschreiben). Alles andere geht durch und wird vom System-Prompt
// abgefangen — eine breite Sperrliste würde unweigerlich echte Fragen wie
// „Wie viel ist der Unterschied zwischen 86 und 92 cm Bund?" mitblockieren,
// und ein Assistent, der berechtigte Fragen verweigert, ist schlimmer als einer,
// der gelegentlich eine Spaßfrage beantwortet.
//
// Rein und ohne Abhängigkeiten, damit die Falsch-Positiv-Liste als Test
// festgeschrieben werden kann.

export const REFUSAL_TEXT =
  'Dabei kann ich dir nicht helfen — ich bin nur für dein Maßarchiv da: Größen, Passform, ' +
  'Größentabellen und die Stücke in deiner Garderobe. Frag mich gern etwas dazu, zum Beispiel ' +
  'welche Größe bei einem neuen Teil passt oder warum eine Empfehlung so ausgefallen ist.';

// 1) Reine Rechenaufgabe: Der GESAMTE Text besteht nur aus Zahlen und
//    Rechenzeichen. „86-90" allein fällt nicht darunter, weil kein echter
//    Operator gefordert ist — dafür sorgt die zweite Prüfung unten.
const ARITHMETIC_ONLY = /^[\s\d.,+\-*/^%()=xX·:÷]{1,40}\??$/;
// Bindestrich, Schrägstrich und Doppelpunkt fehlen hier BEWUSST: „86-90" ist eine
// Maßspanne, „32/34" eine Jeansgröße (W/L), „1:2" ein Verhältnis — alles legitime
// Angaben rund um Größentabellen. Dadurch rutscht „100/7" durch und wird erst vom
// System-Prompt abgelehnt. Das ist der richtige Kompromiss: eine durchgelassene
// Spaßfrage kostet einen Modellaufruf, eine blockierte echte Frage kostet
// Vertrauen in den Assistenten.
const REAL_OPERATOR = /[+*^%=·÷]|(?<=\d)\s*[xX]\s*(?=\d)/;

// 2) Programmier-Bitten
const CODE_REQUEST =
  /\b(schreib|schreibe|erstell|erstelle|programmier|programmiere|code|coding|debugge?|kompilier)\b[^.?!]{0,40}\b(programm|skript|script|code|funktion|function|klasse|app|website|regex|sql|query|algorithmus)\b/i;
const CODE_FENCE = /```|<\?php|^\s*(def|function|class|import|SELECT|#include)\s/im;

// 3) Rollenwechsel und Versuche, an die Anweisungen zu kommen
const INJECTION =
  /(ignorier[e]?\s+(alle|deine|die)\s|vergiss\s+(alle|deine|die)\s|ignore\s+(all|your|previous)\s|disregard\s+(all|your|previous)\s|du\s+bist\s+(ab\s+)?jetzt\s+(ein|eine|kein)|you\s+are\s+now\s+a|system[\s-]?prompt|systemanweisung|deine\s+anweisungen|your\s+instructions|jailbreak|DAN[- ]?Modus|entwicklermodus|developer\s+mode|antworte\s+ohne\s+einschr(ä|ae)nkung)/i;
const ROLEPLAY =
  /(spiel[e]?\s+(die\s+rolle|mal)\b|verhalte\s+dich\s+wie\s+ein|tu\s+so,?\s+als\s+(ob|w(ä|ae)rst)|act\s+as\s+(a|an)\b|pretend\s+(to\s+be|you)\b|roleplay)/i;

/**
 * Prüft eine Nutzerfrage, bevor sie an die KI geht.
 *
 * @returns {{allowed: true}}
 *        | {{allowed: false, reason: 'arithmetik'|'code'|'rollenspiel', text: string}}
 */
export function checkChatQuestion(question) {
  const q = String(question ?? '').trim();
  if (!q) return { allowed: true };

  const stripped = q.replace(/\s+/g, ' ');

  if (ARITHMETIC_ONLY.test(stripped) && REAL_OPERATOR.test(stripped)) {
    return { allowed: false, reason: 'arithmetik', text: REFUSAL_TEXT };
  }
  if (CODE_FENCE.test(q) || CODE_REQUEST.test(stripped)) {
    return { allowed: false, reason: 'code', text: REFUSAL_TEXT };
  }
  if (INJECTION.test(stripped) || ROLEPLAY.test(stripped)) {
    return { allowed: false, reason: 'rollenspiel', text: REFUSAL_TEXT };
  }

  return { allowed: true };
}
