// Kleine Helfer für die Wunschliste in der Oberfläche.

import { priceOf, cnyToEur } from '../../../shared/haul.js';
import { formatYuan, formatEuro } from '../../lib/format.js';

// Preis wie im Haul (von Hand vor Weidian vor Albumtitel), mit Kurs auch in
// Euro: „¥229 ≈ 31,85 €“. Ohne Kurs nur Yuan, ohne Preis leer.
export function priceText(entry, rate = null) {
  const price = priceOf(entry);
  if (!price) return '';
  const eur = rate ? cnyToEur(price.cny, rate.cnyPerEur) : null;
  return eur === null ? formatYuan(price.cny) : `${formatYuan(price.cny)} ≈ ${formatEuro(eur)}`;
}

// Beschriftung für Links: bekannte Shops und Agenten beim Namen, sonst der Host.
const LINK_NAMES = [
  [/(^|\.)yupoo\.com$/, 'Yupoo'],
  [/(^|\.)weidian\.com$/, 'Weidian'],
  [/(^|\.)taobao\.com$|(^|\.)tb\.cn$/, 'Taobao'],
  [/(^|\.)tmall\.(com|hk)$/, 'Tmall'],
  [/(^|\.)1688\.com$/, '1688'],
  [/(^|\.)kakobuy\.com$/, 'KakoBuy'],
];

export function linkLabel(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    const hit = LINK_NAMES.find(([re]) => re.test(host));
    return hit ? hit[1] : host;
  } catch {
    return url;
  }
}
