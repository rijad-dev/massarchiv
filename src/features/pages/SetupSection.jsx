// Abhängigkeiten in den Einstellungen: zwei wählbare Pakete (Freistellen,
// lokale KI), je Bestandteil der Stand, und ein Knopf, der alles Fehlende der
// gewählten Pakete installiert. Fortschritt kommt vom Server, solange die
// Installation läuft.

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, Lightbulb } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useCutoutStatus } from '../../lib/cutout.js';

const SIZES = { freistellen: 'bis rund 2,5 GB', 'lokale-ki': 'rund 6 GB' };

// Stand des Freistellens: GPU, CPU oder was fehlt.
function CutoutLine() {
  const status = useCutoutStatus({ fresh: true });
  if (!status) return null;
  const text = !status.available
    ? 'Noch nicht eingerichtet.'
    : status.provider === 'cuda'
      ? 'Bereit, rechnet auf der GPU (CUDA).'
      : status.provider === 'cpu'
        ? 'Rechnet auf der CPU, deutlich langsamer.'
        : 'Eingerichtet. Ob GPU oder CPU, zeigt sich beim ersten Bild.';
  return <p className={`mb-2 text-[14px] ${status.available ? 'text-ink' : 'text-ink-3'}`}>{text}</p>;
}

function StatePill({ item, step }) {
  if (step?.state === 'läuft') return <span className="t-mono shrink-0 text-[12px] text-accent">wird installiert</span>;
  if (step?.state === 'fehler') return <span className="t-mono shrink-0 text-[12px] text-tight">Fehler</span>;
  if (item.state === 'ok' || step?.state === 'fertig') {
    return <span className="t-mono flex shrink-0 items-center gap-1 text-[12px] text-ink"><Check size={13} strokeWidth={2} aria-hidden /> installiert</span>;
  }
  if (item.state === 'missing') return <span className="t-mono shrink-0 text-[12px] text-tight">fehlt</span>;
  return null;
}

function PackageCard({ pkg, selected, onToggle, job, children }) {
  const missing = pkg.items.filter((i) => i.state === 'missing').length;
  return (
    <div className="flex flex-col rounded-card bg-surface p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--ink)]" checked={selected} onChange={onToggle} disabled={job?.running} />
        <span className="flex flex-col">
          <span className="text-[17px]">{pkg.label}</span>
          <span className="text-[13px] text-ink-3">{missing ? `${missing} ${missing === 1 ? 'Teil fehlt' : 'Teile fehlen'}, ${SIZES[pkg.id]}` : 'Alles installiert'}</span>
        </span>
      </label>
      {children}
      <ul className="mt-3 flex flex-col">
        {pkg.items.map((item) => {
          const step = job?.steps?.find((s) => s.id === item.id);
          return (
            <li key={item.id} className="flex items-start justify-between gap-3 py-1.5">
              <span className="flex min-w-0 flex-col">
                <span className="text-[14px]">{item.label}</span>
                <span className="text-[12px] text-ink-3">{item.detail}</span>
              </span>
              <StatePill item={item} step={step} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function SetupSection() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [job, setJob] = useState(null);
  const [selected, setSelected] = useState({ freistellen: true, 'lokale-ki': false });

  const load = useCallback(() => api.get('/api/setup/status', { timeout: 120_000 })
    .then((s) => { setStatus(s); setJob(s.job); setError(''); })
    .catch((e) => setError(e.message)), []);

  useEffect(() => { load(); }, [load]);

  // Solange installiert wird, jede Sekunde den Stand holen; danach neu prüfen.
  const running = Boolean(job?.running);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(async () => {
      try {
        const next = await api.get('/api/setup/job');
        setJob(next);
        if (!next.running) load();
      } catch { /* nächster Versuch */ }
    }, 1000);
    return () => clearInterval(timer);
  }, [running, load]);

  const chosen = Object.keys(selected).filter((k) => selected[k]);
  const missing = status ? status.packages.filter((p) => selected[p.id]).flatMap((p) => p.items.filter((i) => i.state === 'missing')) : [];

  const start = async () => {
    setError('');
    try {
      setJob(await api.post('/api/setup/install', { packages: chosen }));
    } catch (e) {
      setError(e.message);
    }
  };

  if (!status) {
    return error ? <p className="text-[14px] text-tight">{error}</p> : <div className="skeleton h-40 w-full rounded-card" aria-hidden />;
  }

  const current = job?.steps?.find((s) => s.id === job.current);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-2">
        {status.packages.map((pkg) => (
          <PackageCard key={pkg.id} pkg={pkg} job={job} selected={Boolean(selected[pkg.id])} onToggle={() => setSelected((s) => ({ ...s, [pkg.id]: !s[pkg.id] }))}>
            {pkg.id === 'freistellen' && <div className="mt-3"><CutoutLine /></div>}
            {pkg.id === 'lokale-ki' && (
              <div className="mt-3 flex gap-2 rounded-[10px] bg-[var(--accent-tint)] p-3 text-[13px] text-ink">
                <Lightbulb size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                <span>
                  <strong className="font-normal text-accent">Ein API-Key lohnt sich mehr.</strong> Mit dem empfohlenen Modell kostet ein Teil rund 0,1 bis 0,5 Cent; 5 € Guthaben reichen für über 1.000 Teile, bei normaler Nutzung über ein Jahr. Es liest Tabellen zuverlässiger und schneller. Ein lokales Modell braucht rund 6 GB Platz und eine starke Grafikkarte und liest Tabellen öfter falsch.
                </span>
              </div>
            )}
          </PackageCard>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-dark" onClick={start} disabled={running || !chosen.length || !missing.length}>
          <Download size={15} strokeWidth={1.5} aria-hidden />
          {running ? 'Wird installiert …' : missing.length ? 'Ausgewähltes installieren' : 'Alles Ausgewählte ist installiert'}
        </button>
        {!running && job?.finishedAt && !job.error && <span className="text-[13px] text-ink-2">Fertig. Alles Ausgewählte ist eingerichtet.</span>}
      </div>

      {running && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <span className="text-[14px]">{current ? current.label : 'Wird vorbereitet …'}</span>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
            <div className={`h-full rounded-full bg-ink transition-[width] duration-500 ${job.percent === null ? 'w-1/3 animate-pulse' : ''}`} style={job.percent === null ? undefined : { width: `${job.percent}%` }} />
          </div>
          {job.message && <span className="t-mono truncate text-[12px] text-ink-3">{job.message}</span>}
        </div>
      )}
      {(job?.error || error) && <p className="text-[14px] text-tight">{job?.error || error}</p>}
    </div>
  );
}
