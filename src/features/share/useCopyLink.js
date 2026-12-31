// Ein Klick kopiert den eigenen KakoBuy-Affiliate-Link eines Teils. Fehlt der
// Code oder der Shop-Link, sagt die App das, statt etwas anderes zu kopieren.

import { useCallback } from 'react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { affiliateUrl } from '../../../shared/affiliate.js';
import { copyText } from '../../lib/clipboard.js';

export function useCopyLink(onNavigate) {
  const { settings } = useArchive();
  const toast = useToast();
  const code = settings?.share?.affCode ?? '';
  return useCallback(async (entry) => {
    if (!code) {
      const action = onNavigate ? { label: 'Eintragen', onClick: () => onNavigate('einstellungen') } : undefined;
      toast.show('Dein KakoBuy-Affiliate-Code fehlt noch', { tone: 'error', key: 'teilen', action });
      return;
    }
    const url = affiliateUrl(entry.links, code);
    if (!url) {
      toast.show('Kein Link zu Weidian, Taobao, Tmall oder 1688 an diesem Teil', { tone: 'error', key: 'teilen' });
      return;
    }
    const ok = await copyText(url);
    toast.show(ok ? 'In die Zwischenablage kopiert' : 'Kopieren hat nicht geklappt', { key: 'teilen', tone: ok ? 'ok' : 'error' });
  }, [code, onNavigate, toast]);
}
