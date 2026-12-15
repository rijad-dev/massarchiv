// Einstellungen: die Maßarchiv-Browser-Erweiterung einbauen. Vier Schritte
// mit dem Ordner zum Kopieren und dem Stand der Verbindung (letzter Kontakt
// der Erweiterung seit dem Start von Maßarchiv).

import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { api } from '../../lib/api.js';
import { ago } from '../../lib/format.js';

export default function ExtensionSection() {
  const [status, setStatus] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () => api.get('/api/ext/status').then((s) => { if (live) setStatus(s); }).catch(() => {});
    load();
    const timer = setInterval(load, 15_000);
    return () => { live = false; clearInterval(timer); };
  }, []);

  const copy = async () => {
    if (!status?.folder) return;
    try {
      await navigator.clipboard.writeText(status.folder);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* Zwischenablage gesperrt: Pfad steht sichtbar da */ }
  };

  const steps = [
    <>In Edge <span className="t-mono text-[13px]">edge://extensions</span> öffnen (Chrome: <span className="t-mono text-[13px]">chrome://extensions</span>).</>,
    <>Den <strong className="font-normal text-ink">Entwicklermodus</strong> einschalten.</>,
    <>„Entpackte Erweiterung laden“ und diesen Ordner wählen:</>,
    <>Das Maßarchiv-Symbol über das Puzzle-Symbol anheften. Auf einer Produktseite draufklicken.</>,
  ];

  return (
    <div className="rounded-card bg-surface p-4">
      <p className={`mb-3 flex items-center gap-2 text-[14px] ${status?.lastSeen ? 'text-ink' : 'text-ink-3'}`}>
        <span aria-hidden className={`h-2 w-2 rounded-full ${status?.lastSeen ? 'bg-accent' : 'bg-line-strong'}`} />
        {status?.lastSeen ? `Verbunden, zuletzt ${ago(status.lastSeen)}` : 'Seit dem Start kein Kontakt zur Erweiterung.'}
      </p>
      <ol className="grid gap-2 text-[15px] text-ink-2">
        {steps.map((s, i) => (
          <li key={i} className="grid grid-cols-[22px_minmax(0,1fr)] gap-2">
            <span className="t-mono pt-[3px] text-[12px] text-ink-3">{i + 1}</span>
            <div>
              {s}
              {i === 2 && status?.folder && (
                <div className="mt-2 flex items-center gap-2">
                  <code className="t-mono min-w-0 flex-1 truncate rounded-[8px] border border-line bg-canvas px-2.5 py-1.5 text-[12px] text-ink" title={status.folder}>{status.folder}</code>
                  <button type="button" className="btn btn-sm" onClick={copy} aria-label="Ordnerpfad kopieren">
                    {copied ? <Check size={14} strokeWidth={2} aria-hidden /> : <Copy size={14} strokeWidth={1.75} aria-hidden />}
                    {copied ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[13px] text-ink-3">Die Erweiterung schickt nur auf Klick etwas an Maßarchiv auf diesem Rechner, sonst nirgendwohin. Ist doppel.fit in Maßarchiv eingebettet, meldet sie dort zusätzlich die Anzahl der QC-Bilder.</p>
    </div>
  );
}
