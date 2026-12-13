// Läuft in der offenen Seite (chrome.scripting.executeScript) und muss deshalb
// ohne Importe auskommen. Liefert Titel, Adresse, Bild-Kandidaten und die
// sichtbaren Textblöcke. Gelesen wird nur, nichts an der Seite verändert.

export function collectPage() {
  const MAX_BLOCKS = 3000;
  const MAX_CHARS = 200_000;
  const meta = (name) => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content?.trim() || '';

  const candidates = [];
  const og = meta('og:image');
  if (og) candidates.push({ src: og, og: true });
  for (const img of document.images) {
    const lazy = img.dataset.src || img.dataset.original || img.dataset.lazySrc || img.dataset.lazy || img.getAttribute('data-ks-lazyload') || '';
    const box = img.getBoundingClientRect();
    candidates.push({
      src: img.currentSrc || img.src,
      srcset: img.srcset || img.dataset.srcset || '',
      lazy: lazy && !lazy.startsWith('data:') ? lazy : '',
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      width: Math.round(box.width),
      height: Math.round(box.height),
    });
    if (candidates.length > 400) break;
  }

  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'NAV', 'FOOTER', 'HEADER', 'ASIDE', 'FORM', 'BUTTON', 'IFRAME', 'TEMPLATE', 'SELECT']);
  const KINDS = { H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h5', H6: 'h6', P: 'p', LI: 'li', DT: 'p', DD: 'p', BLOCKQUOTE: 'quote', PRE: 'pre', TR: 'row' };
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const root = document.querySelector('article') || document.querySelector('main, [role="main"]') || document.body;
  const blocks = [];
  let chars = 0;
  const walk = (el) => {
    if (blocks.length >= MAX_BLOCKS || chars >= MAX_CHARS || SKIP.has(el.tagName) || !visible(el)) return;
    const kind = KINDS[el.tagName];
    if (kind === 'row') {
      const cells = [...el.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH').map((c) => c.innerText.trim());
      if (cells.some(Boolean)) blocks.push({ t: 'row', text: cells });
      return;
    }
    if (kind) {
      const text = el.innerText.trim();
      if (text) {
        blocks.push({ t: kind, text: text.slice(0, 5000) });
        chars += text.length;
      }
      return;
    }
    for (const child of el.children) walk(child);
  };
  walk(root);

  // Shops wie Taobao bauen alles aus <div>: dann den sichtbaren Text zeilenweise.
  if (blocks.length < 3) {
    blocks.length = 0;
    for (const lineText of (root.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, MAX_BLOCKS)) {
      blocks.push({ t: 'p', text: lineText.slice(0, 5000) });
    }
  }

  return {
    url: location.href,
    title: meta('og:title') || document.title || document.querySelector('h1')?.innerText?.trim() || '',
    candidates,
    blocks,
  };
}
