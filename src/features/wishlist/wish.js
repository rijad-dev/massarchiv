// Kleine Helfer für die Wunschliste in der Oberfläche.

import { priceFromTitle, formatPrice } from '../../../shared/yupoo.js';

export function priceText(entry) {
  return formatPrice(priceFromTitle(entry?.source?.title ?? ''));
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
