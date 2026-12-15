// Eingebettete doppel.fit-Seite. Der Frame-Name trägt den Bezug
// (massarchiv-doppel:<ref>); die Maßarchiv-Erweiterung liest darin die Anzahl
// der QC-Bilder ab und meldet sie per postMessage. Angenommen wird nur, was von
// doppel.fit aus genau diesem Frame kommt. Die Prüfung und den Cookie-Hinweis
// von doppel.fit bestätigt man im Frame selbst.

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { DOPPEL_ORIGIN, frameName, readDoppelMessage } from '../../../shared/doppel.js';

const DoppelFrame = forwardRef(function DoppelFrame({ url, refKey, onCount, hidden = false }, outer) {
  const frame = useRef(null);
  const [loadedUrl, setLoadedUrl] = useState(null);

  useImperativeHandle(outer, () => ({
    reload() {
      if (!frame.current) return;
      setLoadedUrl(null);
      frame.current.src = url;
    },
  }), [url]);

  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin !== DOPPEL_ORIGIN || !frame.current || e.source !== frame.current.contentWindow) return;
      const msg = readDoppelMessage(e.data);
      if (msg && msg.ref === refKey) onCount?.(msg.count);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [refKey, onCount]);

  return (
    <div className={`absolute inset-0 ${hidden ? 'hidden' : ''}`}>
      {loadedUrl !== url && (
        <p className="absolute inset-x-0 top-6 text-center text-[14px] text-ink-3" aria-live="polite">Lädt doppel.fit …</p>
      )}
      <iframe
        key={url}
        ref={frame}
        name={frameName(refKey)}
        src={url}
        title="doppel.fit"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full border-0 bg-transparent"
        onLoad={() => setLoadedUrl(url)}
      />
    </div>
  );
});

export default DoppelFrame;
