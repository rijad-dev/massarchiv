import { describe, it, expect } from 'vitest';
import { evaluate, formatNumber, parseAmount, pressKey, insertNumber, formatExpr, INITIAL, MAX_EXPR } from '../../shared/calc.js';

const value = (expr) => {
  const r = evaluate(expr);
  if (!r.ok) throw new Error(`${expr}: ${r.error}`);
  return r.value;
};

describe('Rechner: Auswerten', () => {
  it('rechnet Punkt vor Strich und mit Klammern', () => {
    expect(value('2 + 3 × 4')).toBe(14);
    expect(value('(2 + 3) × 4')).toBe(20);
    expect(value('10 − 4 − 3')).toBe(3);
    expect(value('100 ÷ 8 ÷ 5')).toBe(2.5);
  });

  it('versteht Komma, Punkt und die Tastatur-Zeichen', () => {
    expect(value('1,5 + 2.25')).toBe(3.75);
    expect(value('3*4/2-1')).toBe(5);
  });

  it('kennt Vorzeichen', () => {
    expect(value('−5 + 2')).toBe(-3);
    expect(value('2 × −3')).toBe(-6);
    expect(value('−(2 + 3)')).toBe(-5);
  });

  it('rechnet Prozent wie ein Taschenrechner', () => {
    expect(value('200 + 10%')).toBe(220);
    expect(value('200 − 10%')).toBe(180);
    expect(value('200 × 10%')).toBe(20);
    expect(value('50%')).toBe(0.5);
  });

  it('rundet Gleitkomma-Reste weg', () => {
    expect(value('0,1 + 0,2')).toBe(0.3);
    expect(value('1 ÷ 3 × 3')).toBe(1);
  });

  it('schließt offene Klammern selbst', () => {
    expect(value('(2 + 3')).toBe(5);
  });

  it('meldet Fehler statt zu raten', () => {
    expect(evaluate('5 ÷ 0')).toEqual({ ok: false, error: 'Nicht definiert' });
    expect(evaluate('5 +').ok).toBe(false);
    expect(evaluate('').ok).toBe(false);
    expect(evaluate('2 ++ ').ok).toBe(false);
    expect(evaluate('abc').ok).toBe(false);
    expect(evaluate('2)').ok).toBe(false);
    expect(evaluate('9'.repeat(MAX_EXPR + 1)).ok).toBe(false);
  });
});

describe('Rechner: Zahlen und Beträge', () => {
  it('formatiert deutsch mit Tausenderpunkt', () => {
    expect(formatNumber(1234567.5)).toBe('1.234.567,5');
    expect(formatNumber(-0.25)).toBe('-0,25');
    expect(formatNumber(1 / 3)).toBe('0,3333333333');
  });

  it('zeigt Zahlen ab einer Billiarde als Zehnerpotenz', () => {
    expect(formatNumber(999_999_999_999_999)).toBe('999.999.999.999.999');
    expect(formatNumber(1e15)).toBe('1E15');
    expect(formatNumber(-1.5e20)).toBe('-1,5E20');
    expect(formatNumber(evaluate(`${'999×'.repeat(29)}999`).value)).toBe('9,70430967263E89');
  });

  it('liest eingegebene Beträge', () => {
    expect(parseAmount('229')).toBe(229);
    expect(parseAmount('31,85')).toBe(31.85);
    expect(parseAmount('1.234,5')).toBe(1234.5);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount(' 1 000 ')).toBe(1000);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('-3')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});

const press = (keys, from = INITIAL) => [...keys].reduce((state, k) => pressKey(state, k), from);

describe('Rechner: Tasten', () => {
  it('tippt eine Rechnung und rechnet mit =', () => {
    const s = press('12×3,5+4=');
    expect(s).toMatchObject({ expr: '12×3,5+4', result: 46, done: true, error: '' });
  });

  it('rechnet nach = mit dem Ergebnis weiter, eine Ziffer beginnt neu', () => {
    const done = press('6×7=');
    expect(press('+1=', done)).toMatchObject({ expr: '42+1', result: 43 });
    expect(press('5', done)).toMatchObject({ expr: '5', done: false });
  });

  it('ersetzt einen doppelten Operator, erlaubt aber ein Vorzeichen nach × und ÷', () => {
    expect(press('5+×').expr).toBe('5×');
    expect(press('5×−').expr).toBe('5×−');
    expect(press('5×−+').expr).toBe('5+');
  });

  it('setzt Komma, führende Null und Vorzeichen sinnvoll', () => {
    expect(press(',5').expr).toBe('0,5');
    expect(press('1,,2').expr).toBe('1,2');
    expect(press('007').expr).toBe('7');
    expect(press('12×5±').expr).toBe('12×−5');
    expect(press('12×5±±').expr).toBe('12×5');
  });

  it('kennt Klammern mit stillem Mal davor', () => {
    expect(press('2(3+4)').expr).toBe('2×(3+4)');
    expect(press('2(3+4)=').result).toBe(14);
    expect(press(')').expr).toBe('');
  });

  it('löscht mit ⌫ und C und meldet Fehler beim Rechnen', () => {
    expect(press('123⌫').expr).toBe('12');
    expect(press('12+3C')).toEqual(INITIAL);
    expect(press('5÷0=')).toMatchObject({ expr: '5÷0', error: 'Nicht definiert', done: false });
    expect(press('=')).toEqual(INITIAL);
    const done = press('2+2=');
    expect(pressKey(done, '=')).toBe(done);
  });

  it('zeigt Rechnungen lesbar an', () => {
    expect(formatExpr('12×−5+3')).toBe('12 × −5 + 3');
    expect(formatExpr('−2÷(3−1)')).toBe('−2 ÷ (3 − 1)');
  });
});

describe('Rechner: Zahl aus dem Verlauf', () => {
  it('beginnt neu, hängt an oder ersetzt die getippte Zahl', () => {
    expect(insertNumber(INITIAL, 46).expr).toBe('46');
    expect(insertNumber(press('3+'), 46).expr).toBe('3+46');
    expect(insertNumber(press('3+12'), 46).expr).toBe('3+46');
    expect(insertNumber(press('(2+3)'), 2).expr).toBe('(2+3)×2');
    expect(insertNumber(press('6×7='), 1.5).expr).toBe('1,5');
  });

  it('setzt negative Zahlen nach + und − in Klammern und rechnet weiter', () => {
    const s = insertNumber(press('10−'), -2.5);
    expect(s.expr).toBe('10−(−2,5)');
    expect(pressKey(s, '=').result).toBe(12.5);
  });

  it('nutzt das Minuszeichen auch beim Weiterrechnen mit einem negativen Ergebnis', () => {
    expect(press('+1', press('2−5=')).expr).toBe('−3+1');
  });
});
