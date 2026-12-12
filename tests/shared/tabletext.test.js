import { describe, it, expect } from 'vitest';
import { findTableInText } from '../../shared/tablepaste.js';

describe('Größentabelle im Albumtext finden', () => {
  it('liest eine mit einfachen Leerzeichen getrennte Tabelle zwischen anderem Text', () => {
    const text = [
      'https://weidian.com/item.html?itemID=1',
      'Material: 100% Baumwolle',
      'Size Chest Length Shoulder',
      'M 110 70 50',
      'L 114 72 52',
      'XL 118 74 54',
      'Bitte Maße vergleichen',
    ].join('\n');
    const chart = findTableInText(text, { category: 'Hoodie / Pullover' });
    expect(chart.sizes).toEqual(['M', 'L', 'XL']);
    expect(chart.columns.map((c) => c.axis)).toEqual(['brust', 'laenge', 'schulterbreite']);
    expect(chart.values[1]).toEqual(['114', '72', '52']);
  });

  it('findet nichts in gewöhnlichem Text', () => {
    expect(findTableInText('Size S M L XL\nSehr schöner Stoff, fällt normal aus.', { category: 'T-Shirt' })).toBeNull();
    expect(findTableInText('', { category: 'T-Shirt' })).toBeNull();
  });
});
