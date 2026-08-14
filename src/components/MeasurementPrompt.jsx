import React from 'react';
import { Ruler, User, GraduationCap } from 'lucide-react';
import Modal from './Modal';

// Allererster Start: Wer seine Körpermaße schon kennt, soll sie direkt im
// Steckbrief eintragen können, statt sich erst durch die App zu suchen.
// „Ja" öffnet den Steckbrief, danach läuft die Einführung; „Nein" führt direkt
// in die Einführung. Die Antwort wird sofort gespeichert und nie erneut gefragt.
//
// Bewusst ohne Schließen-Knopf: Der Ablauf soll eine klare Antwort bekommen.
// Esc bzw. ein Klick auf den Hintergrund zählt als „Nein" (= Einführung).
export default function MeasurementPrompt({ onAnswer }) {
  return (
    <Modal onClose={() => onAnswer(false)} label="Kennst du deine Maße schon?" maxWidthClass="max-w-md" className="overflow-hidden">
      <div className="px-5 py-4 border-b sm-border-graph sm-bg-card">
        <h3 className="sm-font-label uppercase tracking-wide text-sm sm-text-ink flex items-center gap-2 font-semibold">
          <Ruler size={16} className="sm-text-tape" /> Willkommen im Maßarchiv
        </h3>
      </div>

      <div className="p-5 space-y-3">
        <p className="text-sm sm-text-ink leading-relaxed font-medium">
          Kennst du deine Körpermaße schon?
        </p>
        <p className="text-xs sm-text-ink-60 leading-relaxed">
          Brustumfang, Taille, Hüfte und Co. machen die Größenempfehlungen deutlich genauer.
          Wenn du sie zur Hand hast, trägst du sie gleich in deinen Steckbrief ein — sonst
          zeigen wir dir zuerst, wie das Maßarchiv funktioniert. Deine Maße kannst du jederzeit
          später ergänzen oder von der KI aus deiner Garderobe schätzen lassen.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row justify-end gap-2 px-5 py-4 border-t sm-border-graph sm-bg-card">
        <button
          onClick={() => onAnswer(false)}
          className="sm-btn-ghost flex items-center justify-center gap-1.5"
          type="button"
        >
          <GraduationCap size={14} /> Nein — zeig mir die App
        </button>
        <button
          onClick={() => onAnswer(true)}
          className="sm-btn-primary flex items-center justify-center gap-1.5"
          type="button"
        >
          <User size={14} /> Ja — Steckbrief öffnen
        </button>
      </div>
    </Modal>
  );
}
