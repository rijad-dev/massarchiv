// Taschenrechner: eine Rechnung als Text auswerten, ohne eval. Kennt + − × ÷,
// Klammern (offene schließt er selbst), Vorzeichen, Komma oder Punkt und
// Prozent wie ein Taschenrechner: 200 + 10 % = 220, 200 × 10 % = 20.
// Ergebnisse werden auf 12 gültige Stellen gerundet, damit 0,1 + 0,2 = 0,3.
// Dazu die Tastenlogik (pressKey) als reine Funktion für die Oberfläche.

export const MAX_EXPR = 200;
// Die lesbare Form (formatExpr) setzt um jeden Operator zwei Leerzeichen, und
// höchstens jedes zweite Zeichen ist einer: Sie wird also höchstens doppelt so lang.
export const MAX_FORMATTED_EXPR = 2 * MAX_EXPR;

const OPS = { '+': '+', '-': '-', '−': '-', '*': '*', '×': '*', '/': '/', '÷': '/' };
const NUMBER = /^(\d+(?:[.,]\d*)?|[.,]\d+)/;

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i += 1; continue; }
    const num = NUMBER.exec(src.slice(i));
    if (num) {
      tokens.push({ t: 'num', v: Number(num[1].replace(',', '.')) });
      i += num[1].length;
    } else if (OPS[c]) {
      tokens.push({ t: 'op', v: OPS[c] });
      i += 1;
    } else if (c === '(' || c === ')' || c === '%') {
      tokens.push({ t: c });
      i += 1;
    } else {
      return null;
    }
  }
  return tokens;
}

// Rekursiver Abstieg: expr = term (+|− term)*, term = unary (×|÷ unary)*,
// unary = (+|−) unary | postfix, postfix = primary %*, primary = Zahl | (expr).
// pct merkt sich, ob ein Summand allein eine Prozentangabe war.
function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (...ops) => peek()?.t === 'op' && ops.includes(peek().v);
  const incomplete = () => { throw new SyntaxError('unvollständig'); };

  function primary() {
    const tok = tokens[p];
    if (!tok) incomplete();
    if (tok.t === 'num') {
      p += 1;
      return { value: tok.v, pct: false };
    }
    if (tok.t === '(') {
      p += 1;
      const inner = expr();
      if (peek()?.t === ')') p += 1;
      else if (p < tokens.length) incomplete();
      return { value: inner.value, pct: false };
    }
    return incomplete();
  }

  function postfix() {
    let v = primary();
    while (peek()?.t === '%') {
      p += 1;
      v = { value: v.value / 100, pct: true };
    }
    return v;
  }

  function unary() {
    if (isOp('+', '-')) {
      const op = tokens[p].v;
      p += 1;
      const v = unary();
      return { value: op === '-' ? -v.value : v.value, pct: v.pct };
    }
    return postfix();
  }

  function term() {
    let left = unary();
    while (isOp('*', '/')) {
      const op = tokens[p].v;
      p += 1;
      const right = unary();
      if (op === '/' && right.value === 0) throw new RangeError('Nicht definiert');
      left = { value: op === '*' ? left.value * right.value : left.value / right.value, pct: false };
    }
    return left;
  }

  function expr() {
    let left = term();
    while (isOp('+', '-')) {
      const op = tokens[p].v;
      p += 1;
      const right = term();
      const amount = right.pct ? left.value * right.value : right.value;
      left = { value: op === '+' ? left.value + amount : left.value - amount, pct: false };
    }
    return left;
  }

  const result = expr();
  if (p !== tokens.length) incomplete();
  return result.value;
}

const clean = (v) => Number.parseFloat(v.toPrecision(12)) + 0;

export function evaluate(expr) {
  const src = String(expr ?? '');
  if (!src.trim()) return { ok: false, error: 'Noch keine Rechnung' };
  if (src.length > MAX_EXPR) return { ok: false, error: 'Rechnung zu lang' };
  const tokens = tokenize(src);
  if (!tokens?.length) return { ok: false, error: 'Ungültige Eingabe' };
  try {
    const v = parse(tokens);
    if (!Number.isFinite(v)) return { ok: false, error: 'Zahl zu groß' };
    return { ok: true, value: clean(v) };
  } catch (error) {
    return { ok: false, error: error instanceof RangeError ? 'Nicht definiert' : 'Rechnung unvollständig' };
  }
}

const DISPLAY = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 10 });
const SCIENTIFIC = new Intl.NumberFormat('de-DE', { notation: 'scientific', maximumSignificantDigits: 12 });
const PLAIN = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 10, useGrouping: false });

// Für die Anzeige: 1.234.567,5. Ab einer Billiarde als Zehnerpotenz (1,5E15),
// sonst sähe man in der schmalen Anzeige nur die Nullen am Ende.
export function formatNumber(v) {
  if (!Number.isFinite(v)) return '';
  return Math.abs(v) >= 1e15 ? SCIENTIFIC.format(v) : DISPLAY.format(v);
}

// Zum Weiterrechnen ohne Tausenderpunkte: 1234567,5
export function plainNumber(v) {
  return Number.isFinite(v) ? PLAIN.format(v) : '';
}

// Wie plainNumber, aber mit dem Minuszeichen der Rechnung: −3,5
const exprNumber = (v) => plainNumber(v).replace('-', '−');

// Eingegebener Betrag: Komma oder Punkt als Dezimalzeichen, mit Komma auch
// Tausenderpunkte („1.234,5“), Leerzeichen egal. Nur Beträge ab 0.
export function parseAmount(input) {
  let s = String(input ?? '').replace(/[\s\u00a0\u202f]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// ---- Tasten ----

export const INITIAL = { expr: '', result: null, error: '', done: false };

const lastChar = (s) => s.slice(-1);
const isDigit = (c) => /\d/.test(c);
const isOperator = (c) => ['+', '−', '×', '÷'].includes(c);
const endsValue = (s) => isDigit(lastChar(s)) || [')', '%'].includes(lastChar(s));
const currentNumber = (s) => /(\d+(?:,\d*)?|,\d*)$/.exec(s)?.[1] ?? '';
const openParens = (s) => [...s].reduce((n, c) => n + (c === '(' ? 1 : c === ')' ? -1 : 0), 0);

// Vorzeichen der letzten Zahl umdrehen: „12×5“ → „12×−5“ und zurück.
function toggleSign(expr) {
  const num = currentNumber(expr);
  if (!num) return expr === '' ? '−' : expr;
  const head = expr.slice(0, expr.length - num.length);
  if (lastChar(head) === '−' && (head.length === 1 || isOperator(head.slice(-2, -1)) || head.slice(-2, -1) === '(')) {
    return head.slice(0, -1) + num;
  }
  return `${head}−${num}`;
}

// Nächster Zustand nach einer Taste. Tasten: 0–9 , + − × ÷ ( ) % ± ⌫ C =
export function pressKey(state, key) {
  const s = { ...INITIAL, ...state };
  const same = state ?? INITIAL;
  const start = s.done ? '' : s.expr;
  const fromResult = s.done && Number.isFinite(s.result) ? exprNumber(s.result) : null;
  let expr = s.expr;

  if (key === 'C') return { ...INITIAL };
  if (key === '⌫') return s.done ? { ...INITIAL } : { ...s, expr: s.expr.slice(0, -1), error: '' };
  if (key === '=') {
    if (!s.expr || s.done) return same;
    const r = evaluate(s.expr);
    return r.ok ? { expr: s.expr, result: r.value, error: '', done: true } : { ...s, error: r.error };
  }

  if (isDigit(key)) {
    const base = start;
    expr = currentNumber(base) === '0' ? base.slice(0, -1) + key : base + key;
    if (lastChar(base) === ')' || lastChar(base) === '%') expr = `${base}×${key}`;
  } else if (key === ',') {
    const base = start;
    if (currentNumber(base).includes(',')) return same;
    if (lastChar(base) === ')' || lastChar(base) === '%') expr = `${base}×0,`;
    else expr = isDigit(lastChar(base)) ? `${base},` : `${base}0,`;
  } else if (isOperator(key)) {
    const base = fromResult ?? s.expr;
    const last = lastChar(base);
    if (base === '' || last === '(') {
      if (key !== '−') return same;
      expr = base + key;
    } else if (isOperator(last)) {
      // „2×−“ erlaubt ein Vorzeichen, sonst ersetzt der neue Operator den alten.
      if (key === '−' && (last === '×' || last === '÷')) expr = base + key;
      else if (isOperator(base.slice(-2, -1))) expr = base.slice(0, -2) + key;
      else expr = base.slice(0, -1) + key;
    } else if (last === ',') {
      expr = base.slice(0, -1) + key;
    } else {
      expr = base + key;
    }
  } else if (key === '(') {
    const base = start;
    expr = endsValue(base) ? `${base}×(` : `${base}(`;
  } else if (key === ')') {
    if (s.done || openParens(s.expr) <= 0 || !endsValue(s.expr)) return same;
    expr = `${s.expr})`;
  } else if (key === '%') {
    const base = fromResult ?? s.expr;
    if (!isDigit(lastChar(base)) && lastChar(base) !== ')') return same;
    expr = `${base}%`;
  } else if (key === '±') {
    expr = toggleSign(fromResult ?? s.expr);
  } else {
    return same;
  }

  if (expr.length > MAX_EXPR) return same;
  return { expr, result: null, error: '', done: false };
}

// Zahl aus dem Verlauf übernehmen: ersetzt die gerade getippte Zahl, hängt
// sich hinter einen Operator oder eine offene Klammer, nach „)“ oder „%“ mit
// stillem Mal. Negative Zahlen nach + und − kommen in Klammern.
export function insertNumber(state, value) {
  const same = state ?? INITIAL;
  const num = exprNumber(value);
  if (!num) return same;
  const s = { ...INITIAL, ...state };
  let base = s.done ? '' : s.expr;
  base = base.slice(0, base.length - currentNumber(base).length);
  const last = lastChar(base);
  let expr;
  if (last === ')' || last === '%') expr = `${base}×${num}`;
  else if (num.startsWith('−') && (last === '+' || last === '−')) expr = `${base}(${num})`;
  else expr = base + num;
  return expr.length > MAX_EXPR ? same : { expr, result: null, error: '', done: false };
}

// Rechnung zum Lesen: Leerzeichen um zweistellige Operatoren, Vorzeichen
// bleiben an der Zahl. „12×−5+3“ → „12 × −5 + 3“
export function formatExpr(expr) {
  let out = '';
  for (let i = 0; i < expr.length; i += 1) {
    const c = expr[i];
    const prev = expr[i - 1];
    const binary = isOperator(c) && i > 0 && (isDigit(prev) || prev === ')' || prev === '%' || prev === ',');
    out += binary ? ` ${c} ` : c;
  }
  return out;
}
