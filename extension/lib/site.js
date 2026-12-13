// Welche Seite ist offen? Für die Anzeige im Popup und für die Frage, ob
// Maßarchiv die Seite selbst liest (Yupoo-Album, Weidian, auch über einen
// Agenten-Link) oder die Erweiterung Titel und Bilder mitschickt.

const SHOPS = [
  ['taobao', 'Taobao', ['taobao.com', 'tb.cn']],
  ['tmall', 'Tmall', ['tmall.com', 'tmall.hk']],
  ['1688', '1688', ['1688.com']],
  ['kakobuy', 'KakoBuy', ['kakobuy.com']],
];
const AGENTS = ['cnfans.com', 'mulebuy.com', 'acbuy.com', 'oopbuy.com', 'sugargoo.com', 'superbuy.com', 'allchinabuy.com', 'hoobuy.com', 'litbuy.com', 'lovegobuy.com', 'hipobuy.com', 'loongbuy.com', 'cssbuy.com', 'bbdbuy.com'];

const hostEnds = (host, domain) => host === domain || host.endsWith(`.${domain}`);

function decoded(url) {
  try { return decodeURIComponent(decodeURIComponent(url)); } catch { return url; }
}

export function siteOf(url) {
  let u;
  try {
    u = new URL(String(url ?? ''));
  } catch {
    return { key: 'none', label: '', serverReads: false };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { key: 'none', label: '', serverReads: false };
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (hostEnds(host, 'yupoo.com')) {
    const album = /\/albums\/\d+/.test(u.pathname);
    return { key: album ? 'yupoo' : 'other', label: 'Yupoo', serverReads: album };
  }
  if (hostEnds(host, 'weidian.com') || hostEnds(host, 'youshop10.com')) return { key: 'weidian', label: 'Weidian', serverReads: /itemid=\d+/i.test(u.search) };
  const wrapsWeidian = /weidian\.com\/item\.html\?itemid=\d+|[?&/](weidian|wd)[=/]\d+|shop_type=weidian|item-micro-\d+/i.test(decoded(url));
  const shop = SHOPS.find(([, , domains]) => domains.some((d) => hostEnds(host, d)));
  if (shop) return { key: shop[0], label: shop[1], serverReads: wrapsWeidian };
  if (AGENTS.some((d) => hostEnds(host, d))) return { key: 'agent', label: host, serverReads: wrapsWeidian };
  return { key: 'other', label: host, serverReads: false };
}
