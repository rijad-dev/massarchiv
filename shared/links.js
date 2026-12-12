// Links aus Albumtexten: Shops (Taobao, Tmall, Weidian, 1688, Kurzlinks) auch
// ohne https, dazu jede ausgeschriebene http(s)-Adresse, etwa Agenten wie
// KakoBuy. Yupoo selbst bleibt draußen; den Album-Link setzt der Aufrufer.

const MAX_LINKS = 20;
const TRAILING = /[.,;:!?)\]}>。，；！？]+$/;
const FULL = /https?:\/\/[^\s"'<>「」【】（）]+/gi;
const BARE_SHOP = /(?:^|[\s(（【「"'])((?:[a-z0-9-]+\.)*(?:taobao\.com|tmall\.com|tmall\.hk|weidian\.com|1688\.com|tb\.cn)\/[^\s"'<>「」【】（）]*)/gi;

function clean(raw) {
  try {
    const url = new URL(String(raw).replace(TRAILING, ''));
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
    if (/(^|\.)yupoo\.com$/i.test(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function mergeLinks(...lists) {
  const out = [];
  for (const link of lists.flat()) {
    if (typeof link === 'string' && link && !out.includes(link)) out.push(link);
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

export function extractShopLinks(text) {
  const s = String(text ?? '');
  const found = [];
  for (const m of s.matchAll(FULL)) found.push([m.index, m[0]]);
  for (const m of s.matchAll(BARE_SHOP)) found.push([m.index + m[0].indexOf(m[1]), `https://${m[1]}`]);
  found.sort((a, b) => a[0] - b[0]);
  return mergeLinks(found.map(([, u]) => clean(u)).filter(Boolean));
}
