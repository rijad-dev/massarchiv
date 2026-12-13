// Seite als Text: aus den Textblöcken der Seite (collect.js) ein Markdown mit
// Titel, Quelle und Datum. Dazu ein sicherer Dateiname und der reine Text, den
// Maßarchiv zum Auslesen bekommt (etwa eine Größentabelle im Text).

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cell = (s) => squash(s).replace(/\|/g, '\\|');
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

function line(b) {
  const text = Array.isArray(b.text) ? b.text.map(squash).join(' ') : squash(b.text);
  if (!text) return null;
  const level = /^h([1-6])$/.exec(b.t);
  if (level) return { kind: 'h', md: `${'#'.repeat(Math.min(6, Number(level[1]) + 1))} ${text}` };
  if (b.t === 'li') return { kind: 'li', md: `- ${text}` };
  if (b.t === 'quote') return { kind: 'quote', md: `> ${text}` };
  if (b.t === 'pre') return { kind: 'pre', md: `\`\`\`\n${String(b.text).trim()}\n\`\`\`` };
  if (b.t === 'row') return { kind: 'row', cells: (Array.isArray(b.text) ? b.text : [b.text]).map(cell) };
  return { kind: 'p', md: text };
}

export function toMarkdown({ title, url, date, blocks = [] }) {
  const out = [`# ${squash(title) || 'Seite'}`, '', `Quelle: ${url}`, `Gespeichert: ${date}`, ''];
  let prev = null;
  for (const b of blocks) {
    const l = line(b);
    if (!l) continue;
    // Listen und Tabellen halten zusammen, alles andere bekommt eine Leerzeile.
    const sameGroup = prev && prev.kind === l.kind && (l.kind === 'li' || l.kind === 'row');
    if (prev && !sameGroup) out.push('');
    if (l.kind === 'row') {
      out.push(`| ${l.cells.join(' | ')} |`);
      if (!sameGroup) out.push(`| ${l.cells.map(() => '---').join(' | ')} |`);
    } else {
      out.push(l.md);
    }
    prev = l;
  }
  out.push('');
  return out.join('\n');
}

export function plainText(blocks = []) {
  return blocks
    .map((b) => (Array.isArray(b.text) ? b.text.map(squash).join(' ') : squash(b.text)))
    .filter(Boolean)
    .join('\n');
}

export function fileName(title, ext) {
  const visible = [...String(title ?? '')].map((c) => (c.charCodeAt(0) < 32 ? ' ' : c)).join('');
  let name = squash(visible.replace(/[<>:"/\\|?*]/g, ' ')).replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80).trim();
  if (!name) name = 'Seite';
  if (RESERVED.test(name)) name = `Seite ${name}`;
  return `${name}.${ext}`;
}
