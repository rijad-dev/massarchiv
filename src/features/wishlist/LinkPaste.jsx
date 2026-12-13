// Link einfügen: ein Fund von Reddit, ein KakoBuy-, Taobao- oder Weidian-Link,
// gern mit Text drumherum. Yupoo und Weidian liest Maßarchiv selbst und legt
// den Artikel auf die Wunschliste (analysieren, freistellen, Urteil). Taobao,
// Tmall und 1688 lassen nur einen echten Browser hinein: Dann bietet die Zeile
// an, den Link im Browser zu öffnen, wo die Maßarchiv-Erweiterung übernimmt.

import React, { useId, useState } from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { useArchive } from '../../app/archive.jsx';
import { api } from '../../lib/api.js';

export default function LinkPaste({ onFound, onNavigate }) {
  const { addFromLink } = useArchive();
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const { entry } = await addFromLink(text);
      setText('');
      onFound?.(entry.id);
    } catch (error) {
      const data = error.data ?? {};
      setNotice(data.needsBrowser ? { kind: 'browser', message: error.message, openUrl: data.openUrl } : { kind: 'error', message: error.message });
    } finally {
      setBusy(false);
    }
  };

  const openInBrowser = () => {
    const url = notice?.openUrl;
    if (!url) return;
    api.post('/api/open-external', { url }).catch(() => window.open(url, '_blank', 'noopener'));
  };

  return (
    <div className="flex w-full flex-col gap-2 md:w-[460px]">
      <form onSubmit={submit} className="flex items-center gap-2">
        <label htmlFor={id} className="sr-only">Link einfügen</label>
        <div className="relative min-w-0 flex-1">
          <Link2 size={16} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            id={id}
            type="text"
            inputMode="url"
            className="input h-[46px] rounded-[10px] pl-9 text-[15px]"
            placeholder="Link einfügen: Yupoo, Weidian, Taobao, KakoBuy …"
            value={text}
            onChange={(e) => { setText(e.target.value); if (notice) setNotice(null); }}
            spellCheck={false}
            autoComplete="off"
            aria-describedby={notice ? `${id}-notice` : undefined}
          />
        </div>
        <button type="submit" className="btn btn-dark h-[46px] rounded-[10px]" disabled={!text.trim() || busy}>
          {busy ? 'Prüft …' : 'Übernehmen'}
        </button>
      </form>
      {notice && (
        <div id={`${id}-notice`} role={notice.kind === 'error' ? 'alert' : 'status'} className="rounded-[10px] border border-line bg-surface px-3 py-2.5 text-[14px] leading-snug">
          <p className={notice.kind === 'error' ? 'text-tight' : 'text-ink'}>{notice.message}</p>
          {notice.kind === 'browser' && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-accent btn-sm" onClick={openInBrowser}>
                Im Browser öffnen <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden />
              </button>
              {onNavigate && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('einstellungen')}>Erweiterung einrichten</button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
