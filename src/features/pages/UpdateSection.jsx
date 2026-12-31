// Aktualisierung in den Einstellungen: installierter Stand, neue Änderungen
// auf GitHub und ein Knopf, der sie einspielt. Während Maßarchiv neu startet,
// antwortet kurz niemand; die Abfrage läuft weiter und lädt am Ende neu.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.js';

const SILENT_AFTER = 120_000;
const day = (iso) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const dayTime = (iso) => `${day(iso)}, ${new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;

function Steps({ job }) {
  return (
    <ul className="flex flex-col" aria-live="polite">
      {job.steps.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
          <span className={`text-[14px] ${s.state === 'wartet' ? 'text-ink-3' : 'text-ink'}`}>{s.label}</span>
          {s.state === 'läuft' && <span className="t-mono text-[12px] text-accent">läuft</span>}
          {s.state === 'fertig' && <Check size={14} strokeWidth={2} aria-label="fertig" />}
          {s.state === 'fehler' && <span className="t-mono text-[12px] text-tight">Fehler</span>}
        </li>
      ))}
    </ul>
  );
}

function Changes({ status }) {
  const more = status.count - status.changes.length;
  return (
    <div className="mt-3 rounded-card bg-surface p-4">
      <p className="text-[15px]">{status.count === 1 ? '1 neue Änderung' : `${status.count} neue Änderungen`} <span className="text-ink-3">vom {day(status.latest.date)}</span></p>
      <ul className="mt-2 flex flex-col gap-1">
        {status.changes.map((c, i) => <li key={i} className="text-[14px] text-ink-2">{c.title}</li>)}
        {more > 0 && <li className="text-[14px] text-ink-3">und {more} weitere</li>}
      </ul>
    </div>
  );
}

export default function UpdateSection() {
  const [status, setStatus] = useState(null);
  const [job, setJob] = useState(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [silent, setSilent] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    setError('');
    try {
      setStatus(await api.post('/api/update/check', {}, { timeout: 130_000 }));
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  }, []);

  // Erst den lokalen Stand zeigen, dann bei GitHub nachsehen.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [s, j] = await Promise.all([
        api.get('/api/update/status').catch(() => null),
        api.get('/api/update/job').catch(() => null),
      ]);
      if (!alive) return;
      setStatus((old) => old ?? s);
      setJob(j);
      if (j?.state !== 'läuft') check();
    })();
    return () => { alive = false; };
  }, [check]);

  const running = job?.state === 'läuft';
  const lastAnswer = useRef(0);
  useEffect(() => {
    if (!running) return undefined;
    lastAnswer.current = Date.now();
    const timer = setInterval(async () => {
      try {
        const next = await api.get('/api/update/job', { timeout: 5000 });
        lastAnswer.current = Date.now();
        setSilent(false);
        if (next?.state === 'fertig') window.location.reload();
        else if (next) setJob(next);
      } catch {
        setSilent(Date.now() - lastAnswer.current > SILENT_AFTER);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  const start = async () => {
    setError('');
    try {
      setJob(await api.post('/api/update/start'));
    } catch (e) {
      setError(e.message);
    }
  };

  if (running) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[15px]">Maßarchiv wird aktualisiert. Die Seite lädt danach von selbst neu.</p>
        <Steps job={job} />
        {job.message && <span className="t-mono truncate text-[12px] text-ink-3">{job.message}</span>}
        {silent && <p className="text-[14px] text-tight">Maßarchiv meldet sich gerade nicht. Bitte einmal über die Verknüpfung starten; was passiert ist, steht in update.log im Datenordner.</p>}
      </div>
    );
  }

  if (!status) return error ? <p className="text-[14px] text-tight">{error}</p> : <div className="skeleton h-24 w-full rounded-card" aria-hidden />;

  if (status.kind === 'zip') {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="max-w-[60ch] text-[15px] text-ink-2">Dieser Ordner stammt aus einem ZIP und kann sich nicht selbst aktualisieren. Lade die neueste Version herunter und übernimm deine Daten mit einer Sicherung. Wer Maßarchiv mit „git clone“ holt, aktualisiert künftig hier mit einem Klick.</p>
        <a className="btn btn-dark" href={status.zipUrl}><Download size={15} strokeWidth={1.5} aria-hidden /> Neueste Version als ZIP</a>
      </div>
    );
  }

  return (
    <div>
      <p className="text-[15px]">Installiert: Stand vom {day(status.installed.date)} <span className="t-mono text-[12px] text-ink-3">{status.installed.commit.slice(0, 7)}</span></p>
      {status.state === 'aktuell' && status.latest && !error && !checking && <p className="mt-1 text-[14px] text-ink-2">Du hast den neuesten Stand.</p>}
      {(status.state === 'neu' || status.state === 'blockiert') && <Changes status={status} />}
      {status.blocker && <p className="mt-3 max-w-[60ch] text-[14px] text-tight">{status.blocker}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {status.state === 'neu' && (
          <button type="button" className="btn btn-dark" onClick={start} disabled={checking}>
            <Download size={15} strokeWidth={1.5} aria-hidden /> Jetzt aktualisieren
          </button>
        )}
        <button type="button" className="btn" onClick={check} disabled={checking}>
          <RefreshCw size={15} strokeWidth={1.5} aria-hidden /> {checking ? 'Prüfe …' : 'Erneut prüfen'}
        </button>
        {job?.state === 'fertig' && <span className="text-[13px] text-ink-3">Zuletzt aktualisiert: {dayTime(job.finishedAt)}</span>}
      </div>
      {error && <p className="mt-3 text-[14px] text-tight">{error}</p>}
      {job?.state === 'fehler' && !error && (
        <p className="mt-3 max-w-[60ch] text-[14px] text-tight">Letzter Versuch ({dayTime(job.finishedAt)}): {job.error}</p>
      )}
    </div>
  );
}
