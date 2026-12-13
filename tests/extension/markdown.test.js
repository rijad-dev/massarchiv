import { describe, it, expect } from 'vitest';
import { toMarkdown, fileName, plainText } from '../../extension/lib/markdown.js';

describe('Seite als Text', () => {
  it('schreibt Titel, Quelle, Überschriften, Absätze, Listen und Tabellen', () => {
    const md = toMarkdown({
      title: 'Weiße Jeans',
      url: 'https://shop.example/hose',
      date: '13.12.2026',
      blocks: [
        { t: 'h1', text: 'Weiße  Jeans' },
        { t: 'p', text: 'Aus  festem\n Denim.' },
        { t: 'li', text: 'Baumwolle' },
        { t: 'li', text: 'Knopfleiste' },
        { t: 'row', text: ['Größe', 'Bund'] },
        { t: 'row', text: ['M', '80'] },
        { t: 'quote', text: 'Läuft klein aus.' },
        { t: 'pre', text: 'a  b\nc' },
        { t: 'p', text: '   ' },
      ],
    });
    expect(md).toBe([
      '# Weiße Jeans',
      '',
      'Quelle: https://shop.example/hose',
      'Gespeichert: 13.12.2026',
      '',
      '## Weiße Jeans',
      '',
      'Aus festem Denim.',
      '',
      '- Baumwolle',
      '- Knopfleiste',
      '',
      '| Größe | Bund |',
      '| --- | --- |',
      '| M | 80 |',
      '',
      '> Läuft klein aus.',
      '',
      '```',
      'a  b\nc',
      '```',
      '',
    ].join('\n'));
  });

  it('macht sichere Dateinamen', () => {
    expect(fileName('Weiße Jeans: 19 oz / „Bootcut“?', 'md')).toBe('Weiße Jeans 19 oz „Bootcut“.md');
    expect(fileName('   ', 'mhtml')).toBe('Seite.mhtml');
    expect(fileName('x'.repeat(200), 'md')).toBe(`${'x'.repeat(80)}.md`);
    expect(fileName('..Notiz..', 'md')).toBe('Notiz.md');
    expect(fileName('con', 'md')).toBe('Seite con.md');
  });

  it('liefert den Seitentext für Maßarchiv', () => {
    expect(plainText([{ t: 'h1', text: 'Jeans' }, { t: 'row', text: ['M', '80'] }, { t: 'p', text: 'Text' }])).toBe('Jeans\nM 80\nText');
  });
});
