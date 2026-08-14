import React, { useEffect, useRef } from 'react';

// Gemeinsamer Overlay-Rahmen für alle Dialoge (GarmentForm, GarmentDetail,
// ProfileModal, SettingsModal): schließt per ESC und Backdrop-Klick, setzt
// ARIA-Attribute und hält den Tab-Fokus im Dialog.
export default function Modal({ onClose, label, maxWidthClass = 'max-w-lg', className = '', style, children }) {
  const panelRef = useRef(null);
  // Merkt sich, ob ein Maus-Druck direkt auf dem Backdrop begann. Nur dann ist ein
  // anschließender Klick ein echter „Hintergrund-Klick zum Schließen". Ohne diese
  // Prüfung schließt eine Textmarkierung, die im Panel startet und außerhalb endet,
  // versehentlich den Dialog (der click feuert dann auf dem Overlay als Vorfahr).
  const mouseDownOnBackdropRef = useRef(false);

  // onClose kommt bei jedem Parent-Render als neue Funktion herein (z. B.
  // handleCancel in GarmentForm). Hinge der Fokus-Effekt unten davon ab, liefe
  // er bei JEDEM Tastendruck erneut und risse mit panel.focus() den Fokus aus
  // dem gerade beschriebenen Eingabefeld — man könnte nur einen Buchstaben
  // tippen. Deshalb: das aktuelle onClose in einer Ref halten; der Fokus-Effekt
  // läuft nur einmal (Mount/Unmount).
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    const panel = panelRef.current;
    const previouslyFocused = document.activeElement;
    panel?.focus();

    const focusableSelector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      // Nur sichtbare Elemente — versteckte file-Inputs etc. überspringen
      const focusables = Array.from(panel.querySelectorAll(focusableSelector))
        .filter(el => el.getClientRects().length > 0);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  const handleBackdropMouseDown = (e) => {
    mouseDownOnBackdropRef.current = e.target === e.currentTarget;
  };
  const handleBackdropClick = (e) => {
    // Nur schließen, wenn der Klick auf dem Backdrop endet UND dort begonnen hat.
    if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) onClose();
  };

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-4 z-50 animate-fade-in"
      style={{ background: 'rgba(34,31,26,0.45)' }}
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`sm-bg-paper w-full rounded-sm shadow-xl sm-border-graph border outline-none animate-scale-up ${maxWidthClass} ${className}`}
        style={style}
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
