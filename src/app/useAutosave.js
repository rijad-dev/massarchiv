// Speichern ohne Knopf: Das Panel arbeitet auf einer lokalen Kopie und
// speichert nach einer kurzen Tipp-Pause. Beim Schließen geht nichts verloren,
// „Rückgängig“ führt auf den Stand vor der ganzen Tipp-Serie zurück.
//
// persist(next, undoFrom) muss stabil sein (useCallback) und das gespeicherte
// Objekt mit updatedAt liefern. derive(next) leitet Felder ab (z. B. fit).

import { useEffect, useRef, useState } from 'react';

export function useAutosave(entity, persist, { delay = 650, derive } = {}) {
  const [local, setLocal] = useState(entity);
  const [pending, setPending] = useState(false);
  const [syncedAt, setSyncedAt] = useState(entity.updatedAt);
  const timer = useRef(null);
  const queued = useRef(null);
  const undoBase = useRef(null);

  // Von außen geänderte Daten übernehmen (Rückgängig, Auslesen im Hintergrund,
  // zweites Fenster), außer es gibt gerade ungespeicherte Änderungen. Panels
  // sind per ID verschlüsselt, ein anderes Objekt bekommt also frischen Zustand.
  if (!pending && entity.updatedAt !== syncedAt) {
    setSyncedAt(entity.updatedAt);
    setLocal(entity);
  }

  const save = async (next) => {
    try {
      const saved = await persist(next, undoBase.current);
      setSyncedAt(saved?.updatedAt);
    } catch { /* Meldung kommt aus persist */ }
    if (!timer.current) setPending(false);
  };

  useEffect(() => () => {
    clearTimeout(timer.current);
    timer.current = null;
    const next = queued.current;
    queued.current = null;
    if (next) persist(next, undoBase.current).catch(() => {});
  }, [persist]);

  const update = (changes) => {
    let next = { ...local, ...changes };
    if (derive) next = derive(next);
    if (!timer.current) undoBase.current = local;
    setLocal(next);
    setPending(true);
    queued.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      queued.current = null;
      save(next);
    }, delay);
  };

  // Vor Aktionen, die den Eintrag woanders hinschieben (Papierkorb, Kaufen,
  // Aussortieren): wartende Änderung verwerfen, damit sie nicht nach der
  // Aktion zurückgeschrieben wird. Der Aufrufer arbeitet mit local weiter.
  const cancelPending = () => {
    clearTimeout(timer.current);
    timer.current = null;
    queued.current = null;
    setPending(false);
  };

  return { local, update, pending, cancelPending };
}
