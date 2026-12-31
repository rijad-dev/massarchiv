// Baut die geteilte Seite: eine einzelne HTML-Datei im Stil von Maßarchiv,
// jeder Eintrag ein farbiger Ordner. Alles steckt in der Datei (Schriften,
// Flächen, Fotos), eine CSP verbietet jedes Nachladen. Links und Infos gehen
// auch ohne JavaScript, etwa in der Dateivorschau am iPhone.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const CSP = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

// Formen aus dem Favoriten-Ordner der App (340 × 272 und 340 × 198).
const BACK = 'M0 62A22 22 0 0 1 22 40L150 40C174 40 176 0 202 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z';
const FRONT = 'M0 22A22 22 0 0 1 22 0L112 0C138 0 142 30 168 30L318 30A22 22 0 0 1 340 52L340 176A22 22 0 0 1 318 198L22 198A22 22 0 0 1 0 176Z';

const SHAPES = `<svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
<clipPath id="back" clipPathUnits="objectBoundingBox"><path transform="scale(${1 / 340} ${1 / 272})" d="${BACK}"/></clipPath>
<clipPath id="front" clipPathUnits="objectBoundingBox"><path transform="scale(${1 / 340} ${1 / 198})" d="${FRONT}"/></clipPath>
<symbol id="i-copy" viewBox="0 0 24 24"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
</defs></svg>`;

const isHttp = (url) => {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
};
const isDataImage = (src) => /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(String(src ?? ''));

function folder(item, i, art, dark) {
  const url = esc(item.url);
  const name = esc(item.name);
  const info = esc(item.info);
  const tip = info ? `<div class="tip" id="tip-${i}" role="tooltip"><div class="tip-body"><strong>${name}</strong><p>${info}</p></div></div>` : '';
  return `<li class="folder${dark ? ' dark' : ''}" data-art="${art}" style="--i:${Math.min(i, 9)}">
<div class="stage">
<div class="shadow"></div>
<div class="back"></div>
${isDataImage(item.image) ? `<img class="photo" src="${item.image}" alt="">` : ''}
<div class="front"><svg class="rim" viewBox="0 0 340 198" preserveAspectRatio="none" aria-hidden="true"><path d="${FRONT}"/></svg>
<div class="label"><h2>${name}</h2>${item.meta ? `<p class="meta">${esc(item.meta)}</p>` : ''}${info ? `<p class="info">${info}</p>` : ''}</div></div>
<a class="hit" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${name} öffnen"${info ? ` aria-describedby="tip-${i}"` : ''}></a>
${info ? `<button class="more" type="button" aria-expanded="false" aria-controls="tip-${i}" aria-label="Ganze Info zu ${name}">Mehr</button>` : ''}
<button class="copy" type="button" data-copy="${url}" aria-label="Link zu ${name} kopieren" title="Kopieren"><svg class="i-copy" aria-hidden="true"><use href="#i-copy"/></svg><svg class="i-check" aria-hidden="true"><use href="#i-check"/></svg></button>
${tip}
</div>
</li>`;
}

// page: { title, noun: [Einzahl, Mehrzahl], items: [{ name, url, meta, info, image }], invite, disclosure }
// assets: { css, js, fonts: { sans, mono }, art: [{ image, glow, dark }] }
export function buildSharePage({ title, noun, items, invite = '', disclosure = false }, { css, js, fonts, art }) {
  const list = items.filter((item) => isHttp(item.url));
  const used = art.slice(0, list.length);
  const colors = used.map((a, i) => `[data-art="${i}"]{--art:url(${a.image});--glow:url(${a.glow})}`).join('\n');
  const folders = list.map((item, i) => folder(item, i, i % art.length, art[i % art.length].dark));
  const heading = esc(title);
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f3f3f3">
<title>${heading}</title>
<style>
@font-face{font-family:Questrial;src:url(${fonts.sans}) format('woff2');font-display:swap}
@font-face{font-family:'Geist Mono';src:url(${fonts.mono}) format('woff2');font-display:swap}
${css}
${colors}
</style>
</head>
<body>
${SHAPES}
<header>
<h1>${heading}</h1>
<p class="count">${list.length} ${esc(noun[list.length === 1 ? 0 : 1])}</p>
${disclosure ? '<p class="ad">Werbung: Diese Seite enthält Affiliate-Links. Kaufst du darüber, bekomme ich eventuell eine Provision.</p>' : ''}
</header>
<main>
<ul class="grid">
${folders.join('\n')}
</ul>
</main>
${isHttp(invite) ? `<footer><p>Noch kein Konto bei KakoBuy?</p><a class="invite" href="${esc(invite)}" target="_blank" rel="noopener noreferrer">Bei KakoBuy anmelden</a></footer>` : ''}
<div class="toast" role="status" aria-live="polite" data-ok="In die Zwischenablage kopiert" data-fail="Kopieren hat nicht geklappt"></div>
<script>${js}</script>
</body>
</html>
`;
}
