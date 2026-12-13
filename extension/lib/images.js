// Bilder einer offenen Seite auswählen: aus allen <img> und og:image die
// Produktfotos in voller Größe. Taobao/Alicdn-Vorschauen (_60x60q90.jpg,
// _.webp) werden zum Original, Weidian ohne ?w=, Yupoo als big.jpg. Icons,
// Logos, SVG, GIF und kleine Bilder fallen weg, Doppelte auch.

const MIN_SIDE = 250;
const MIN_SHOWN = 120;
const SKIP = /(logo|icon|avatar|sprite|qrcode|qr-code|placeholder|loading|blank\.|emoji|badge)/i;
const SKIP_TYPE = /\.(svg|gif)(\?|$)/i;

const hostEnds = (host, domain) => host === domain || host.endsWith(`.${domain}`);

export function normalizeImageUrl(raw, base) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let u;
  try {
    u = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase();
  if (hostEnds(host, 'alicdn.com') || hostEnds(host, 'taobaocdn.com')) {
    const m = u.pathname.match(/^(.*?\.(?:jpe?g|png|webp))(?:_.*)?$/i);
    if (m) u.pathname = m[1];
    u.search = '';
  } else if (hostEnds(host, 'geilicdn.com')) {
    u.pathname = u.pathname.replace(/(\.(?:jpe?g|png))\.webp$/i, '$1');
    u.search = '';
  } else if (host === 'photo.yupoo.com') {
    u.pathname = u.pathname.replace(/\/(small|medium|thumb|square)\.jpg$/i, '/big.jpg');
  }
  u.hash = '';
  return u.toString();
}

export function largestFromSrcset(srcset) {
  let best = null;
  let bestSize = -1;
  for (const part of String(srcset ?? '').split(',')) {
    const [url, desc = '1x'] = part.trim().split(/\s+/);
    if (!url) continue;
    const size = parseFloat(desc) * (desc.endsWith('w') ? 1 : 1000);
    if (size > bestSize) {
      best = url;
      bestSize = size;
    }
  }
  return best;
}

// candidates: { src, srcset, lazy, naturalWidth, naturalHeight, width, height, og }
export function pickImages(candidates, { base, limit = 40 } = {}) {
  const ordered = [...candidates.filter((c) => c?.og), ...candidates.filter((c) => !c?.og)];
  const out = [];
  for (const c of ordered) {
    const raw = c.lazy || largestFromSrcset(c.srcset) || c.src;
    const url = normalizeImageUrl(raw, base);
    if (!url || SKIP.test(new URL(url).pathname) || SKIP_TYPE.test(url) || out.includes(url)) continue;
    const plain = normalizeImageUrl(raw.split(/[?#]/)[0], base);
    const upgraded = url !== plain || /_\d+x\d+/.test(raw);
    const sized = c.naturalWidth > 0 && c.naturalHeight > 0 && raw === c.src;
    if (!c.og && !upgraded && !c.lazy) {
      if (sized && (c.naturalWidth < MIN_SIDE || c.naturalHeight < MIN_SIDE)) continue;
      if (!sized && ((c.width ?? 0) < MIN_SHOWN || (c.height ?? 0) < MIN_SHOWN)) continue;
    }
    out.push(url);
    if (out.length >= limit) break;
  }
  return out;
}
