// doppel.fit in der App: das Fenster mit dem eingebetteten doppel.fit, für
// Wunschliste und Haul gleich. Liefert die Öffnen-Funktion und das Fenster,
// das die Seite an passender Stelle rendert. Die Bildanzahl kommt frisch aus
// dem Archiv, sobald die Erweiterung sie meldet.

import React, { useCallback, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useArchive } from '../../app/archive.jsx';
import DoppelWindow from './DoppelWindow.jsx';

export function useDoppelWindow() {
  const { history } = useArchive();
  const [doppel, setDoppel] = useState(null);
  const open = useCallback((entry, rect) => setDoppel({ entry, rect }), []);
  const element = (
    <AnimatePresence>
      {doppel && (
        <DoppelWindow
          key={doppel.entry.id}
          entry={history.find((h) => h.id === doppel.entry.id) ?? doppel.entry}
          rect={doppel.rect}
          onClose={() => setDoppel(null)}
        />
      )}
    </AnimatePresence>
  );
  return [open, element];
}
