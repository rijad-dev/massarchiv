// Speichern ohne Knopf: Das Panel arbeitet auf einer lokalen Kopie und
// speichert nach einer kurzen Tipp-Pause. Beim Schließen geht nichts verloren,
// „Rückgängig“ führt auf den Stand vor der ganzen Tipp-Serie zurück.
//
// persist(next, undoFrom) muss stabil sein (useCallback) und das gespeicherte
// Objekt mit updatedAt liefern. derive(next) leitet Felder ab (z. B. fit).
// reconcile(local, external, previous) darf Neues vom Server in ungespeicherte
// Änderungen übernehmen und liefert dafür Änderungen oder null.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useAutosave(entity, persist, { delay = 650, derive, reconcile } = {}) {
  const [local, setLocal] = useState(entity);
  const [pending, setPending] = useState(false);
  // Der zuletzt bekannte Stand vom Server.
  const [synced, setSynced] = useState(entity);
  const timer = useRef(null);
  const dirty = useRef(false);
  const latest = useRef(entity);
  const undoBase = useRef(null);

  useLayoutEffect(() => { latest.current = local; });

  // Von außen geänderte Daten übernehmen (Rückgängig, Auslesen im Hintergrund,
  // zweites Fenster). Bei ungespeicherten Änderungen gewinnen diese; reconcile
  // nimmt dann nur Neues hinein, etwa einen Freisteller, der während des
  // Tippens fertig wurde. Panels sind per ID verschlüsselt, ein anderes Objekt
  // bekommt also frischen Zustand.
  if (entity.updatedAt !== synced?.updatedAt) {
    if (!pending) {
      setSynced(entity);
      setLocal(entity);
    } else if (reconcile) {
      setSynced(entity);
      const extra = reconcile(local, entity, synced);
      if (extra) setLocal(derive ? derive({ ...local, ...extra }) : { ...local, ...extra });
    }
  }

  const schedule = () => {
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      dirty.current = false;
      save();
    }, delay);
  };

  // Speichert immer den neuesten lokalen Stand. Kam während des Speicherns
  // etwas über reconcile dazu, geht gleich noch eine Runde raus.
  const save = async () => {
    const sent = latest.current;
    try {
      setSynced(await persist(sent, undoBase.current));
    } catch { /* Meldung kommt aus persist */ }
    if (timer.current) return;
    if (latest.current !== sent) schedule();
    else setPending(false);
  };

  useEffect(() => () => {
    clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    persist(latest.current, undoBase.current).catch(() => {});
  }, [persist]);

  const update = (changes) => {
    let next = { ...local, ...changes };
    if (derive) next = derive(next);
    if (!timer.current) undoBase.current = local;
    setLocal(next);
    setPending(true);
    schedule();
  };

  // Vor Aktionen, die den Eintrag woanders hinschieben (Papierkorb, Kaufen,
  // Aussortieren): wartende Änderung verwerfen, damit sie nicht nach der
  // Aktion zurückgeschrieben wird. Der Aufrufer arbeitet mit local weiter.
  const cancelPending = () => {
    clearTimeout(timer.current);
    timer.current = null;
    dirty.current = false;
    setPending(false);
  };

  return { local, update, pending, cancelPending };
}
