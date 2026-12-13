// Installation der fehlenden Abhängigkeiten, immer nur eine gleichzeitig. Sie
// läuft im Hintergrund weiter; die Einstellungen fragen den Stand ab (Schritte,
// Prozent, letzte Meldung, Fehler). Ein Fehler beendet die Installation, die
// übrigen Schritte bleiben „wartet“. Danach wird onDone gerufen (das
// Freistellen übernimmt dort die neue Einrichtung).

export function createInstaller({ checks, actions, onDone = () => {}, now = () => new Date().toISOString() }) {
  let job = { running: false, packages: [], steps: [], current: null, percent: null, message: '', error: null, startedAt: null, finishedAt: null };
  let done = Promise.resolve();
  let reserved = false;

  const snapshot = () => ({ ...job, steps: job.steps.map((s) => ({ ...s })) });

  async function install(packages) {
    if (reserved || job.running) throw Object.assign(new Error('Es läuft schon eine Installation.'), { status: 409 });
    reserved = true;
    let steps;
    try {
      const status = await checks.status();
      steps = status.packages
        .filter((p) => packages.includes(p.id))
        .flatMap((p) => p.items.filter((i) => i.state === 'missing' && actions[i.id]))
        .map((i) => ({ id: i.id, label: i.label, state: 'wartet' }));
    } catch (error) {
      reserved = false;
      throw error;
    }
    job = { running: true, packages, steps, current: null, percent: null, message: '', error: null, startedAt: now(), finishedAt: null };
    reserved = false;

    done = (async () => {
      for (const step of job.steps) {
        job.current = step.id;
        job.percent = null;
        job.message = '';
        step.state = 'läuft';
        try {
          await actions[step.id]({
            progress: (fraction, message) => {
              job.percent = Number.isFinite(fraction) ? Math.max(0, Math.min(100, Math.round(fraction * 100))) : null;
              if (message) job.message = String(message).slice(0, 200);
            },
          });
          step.state = 'fertig';
        } catch (error) {
          step.state = 'fehler';
          job.error = String(error?.message ?? error).slice(0, 300);
          break;
        }
      }
      job.current = null;
      job.percent = null;
      job.running = false;
      job.finishedAt = now();
      try {
        await onDone();
      } catch { /* Stand wird beim nächsten Abfragen neu gelesen */ }
    })();

    return snapshot();
  }

  return { install, job: snapshot, finished: () => done };
}
