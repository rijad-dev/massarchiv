import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import ChatPanel from './ChatPanel';
import { callLLM } from '../utils/llm';
import { checkChatQuestion } from '../utils/chatGuard';
import { CHAT_SYSTEM_PROMPT, buildChatContext, buildChatPrompt } from '../utils/chatContext';
import {
  createSession,
  createMessage,
  appendMessage,
  replaceMessage,
  deriveTitle,
  buildChatHistory,
} from '../utils/chatSession';
import * as chatStorage from '../utils/chatStorage';

// Dauerhaft erreichbarer KI-Chat: Knopf unten rechts, angedocktes Fenster.
//
// Hält den gesamten Chat-Zustand, damit App.jsx (bereits ~870 Zeilen) nur die
// Einbindung braucht. Die Logik selbst liegt in utils/chatSession.js,
// utils/chatContext.js, utils/chatStorage.js und utils/chatGuard.js — hier
// bleibt nur die Orchestrierung.
export default function ChatDock({ wardrobe, profile, settings, storageMode, focus, onError }) {
  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const startTimeRef = useRef(null);
  const abortRef = useRef(null);
  // Der Absende-Vorgang liest den Sitzungsstand über eine Ref, damit die
  // asynchrone Kette nie auf einer veralteten Render-Closure arbeitet.
  const sessionsRef = useRef(sessions);
  useEffect(() => { sessionsRef.current = sessions; }, [sessions]);

  // Garderobe/Steckbrief/Fokus über eine Ref, damit das Anlegen einer Sitzung
  // nicht bei jedem Render der App neu ausgelöst wird (focus ist jedes Mal ein
  // neues Objekt).
  const contextInputRef = useRef({ wardrobe, profile, focus });
  useEffect(() => { contextInputRef.current = { wardrobe, profile, focus }; });

  const session = sessions.find(s => s.id === activeId) || null;

  const freshContext = useCallback(() => {
    const { wardrobe: w, profile: p, focus: f } = contextInputRef.current;
    return buildChatContext({ wardrobe: w, profile: p, focus: f });
  }, []);

  const freshSession = useCallback(() => createSession(freshContext().focusLabel), [freshContext]);

  // Verläufe erst beim ersten Öffnen laden — der App-Start soll davon nichts merken.
  const loadedRef = useRef(false);
  useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    chatStorage.loadChats(storageMode)
      // Die beim Öffnen angelegte, noch ungespeicherte Sitzung MUSS erhalten
      // bleiben — sonst zeigte das gerade geöffnete Fenster auf eine Sitzung,
      // die es nicht mehr gibt, und das erste Absenden liefe ins Leere.
      .then(loaded => setSessions(prev => {
        const unsaved = prev.filter(s => s.messages.length === 0);
        const unsavedIds = new Set(unsaved.map(s => s.id));
        return [...unsaved, ...loaded.filter(s => !unsavedIds.has(s.id))];
      }))
      .catch(err => {
        console.error('Chat-Verlauf konnte nicht geladen werden:', err);
        onError?.('Chat-Verlauf konnte nicht geladen werden.');
      });
  }, [open, storageMode, onError]);

  // Laufzeit-Anzeige. Startzeit im Effect setzen (nicht im Klick-Handler), damit
  // der Handler frei von Date.now() bleibt (react-hooks/purity) — gleiches
  // Muster wie in ImageImport.jsx.
  useEffect(() => {
    if (!busy) return undefined;
    startTimeRef.current = Date.now();
    const tick = () => setElapsedMs(Date.now() - startTimeRef.current);
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [busy]);

  // Laufende Anfrage beim Unmount abbrechen — sonst schriebe der Callback in
  // eine nicht mehr existierende Komponente.
  useEffect(() => () => abortRef.current?.abort(), []);

  const persist = useCallback(async (next) => {
    try {
      const merged = await chatStorage.saveChat(storageMode, next, sessionsRef.current);
      setSessions(merged);
    } catch (err) {
      console.error('Chat konnte nicht gespeichert werden:', err);
      onError?.('Chat konnte nicht gespeichert werden.');
    }
  }, [storageMode, onError]);

  // Es muss immer eine aktive Sitzung geben, sobald das Fenster offen ist —
  // sonst liefe das Absenden ins Leere. Das wird in den Handlern sichergestellt
  // (Öffnen, Neu, Löschen) statt in einem Effect: setState im Effect löst eine
  // Kaskade von Renders aus (react-hooks/set-state-in-effect).
  //
  // Noch nicht speichern: eine nie abgeschickte Sitzung soll auch nicht im
  // Verlauf auftauchen. Persistiert wird erst mit der ersten Nachricht.
  const openChat = () => {
    setOpen(true);
    if (!sessions.some(s => s.id === activeId)) {
      const fresh = freshSession();
      setSessions(prev => [fresh, ...prev]);
      setActiveId(fresh.id);
    }
  };

  const startNewChat = () => {
    const fresh = freshSession();
    // Eine leer gebliebene Vorgängersitzung wieder entfernen.
    setSessions(prev => [fresh, ...prev.filter(s => s.messages.length > 0)]);
    setActiveId(fresh.id);
  };

  const handleSelectSession = (id) => setActiveId(id);

  const handleDeleteSession = async (id) => {
    try {
      const remaining = await chatStorage.deleteChat(storageMode, id, sessionsRef.current);
      if (id !== activeId) {
        setSessions(remaining);
        return;
      }
      // Das aktive Gespräch wurde gelöscht — sofort ein leeres nachrücken lassen,
      // damit das offene Fenster nie ohne Sitzung dasteht.
      const fallback = remaining[0] ?? freshSession();
      setSessions(remaining.some(s => s.id === fallback.id) ? remaining : [fallback, ...remaining]);
      setActiveId(fallback.id);
    } catch (err) {
      console.error('Chat konnte nicht gelöscht werden:', err);
      onError?.('Chat konnte nicht gelöscht werden.');
    }
  };

  const handleAbort = () => abortRef.current?.abort();

  const handleSend = async (question) => {
    const current = sessionsRef.current.find(s => s.id === activeId);
    if (!current || busy) return;

    const isFirstMessage = current.messages.length === 0;

    // Themenfilter VOR dem Netzwerkaufruf: Offensichtlich Fachfremdes wird lokal
    // beantwortet — keine Wartezeit, keine Kosten, kein Umweg über das Modell.
    const verdict = checkChatQuestion(question);
    if (!verdict.allowed) {
      let refused = appendMessage(current, createMessage('user', question));
      if (isFirstMessage) {
        refused = { ...refused, title: deriveTitle(question), contextLabel: freshContext().focusLabel };
      }
      refused = appendMessage(refused, createMessage('assistant', verdict.text, { refused: true }));
      setSessions(prev => prev.map(s => (s.id === refused.id ? refused : s)));
      await persist(refused);
      return;
    }

    setBusy(true);

    const context = buildChatContext({ wardrobe, profile, focus });

    const userMessage = createMessage('user', question);
    const placeholder = createMessage('assistant', '');

    let working = appendMessage(current, userMessage);
    if (isFirstMessage) {
      working = { ...working, title: deriveTitle(question), contextLabel: context.focusLabel };
    }
    working = appendMessage(working, placeholder);
    setSessions(prev => prev.map(s => (s.id === working.id ? working : s)));

    const controller = new AbortController();
    abortRef.current = controller;

    let answer = null;
    let failure = null;
    try {
      answer = await callLLM({
        settings,
        storageMode,
        systemPrompt: CHAT_SYSTEM_PROMPT,
        userPrompt: buildChatPrompt(question, context),
        endpoint: 'chat',
        responseFormat: 'text',
        history: buildChatHistory(current.messages),
        signal: controller.signal,
      });
    } catch (error) {
      failure = error;
    } finally {
      abortRef.current = null;
      setBusy(false);
    }

    const finished = answer !== null
      ? replaceMessage(working, placeholder.id, { content: answer })
      : replaceMessage(working, placeholder.id, {
          content: failure?.name === 'AbortError'
            ? 'Anfrage abgebrochen.'
            : `Antwort fehlgeschlagen: ${failure?.message || 'Unbekannter Fehler'}`,
          error: true,
        });

    setSessions(prev => prev.map(s => (s.id === finished.id ? finished : s)));
    await persist(finished);
  };

  // Nur Sitzungen mit Inhalt in die Verlaufsliste
  const storedSessions = sessions.filter(s => s.messages.length > 0);

  return (
    <>
      {!open && (
        <button
          onClick={openChat}
          className="sm-chat-fab fixed bottom-4 right-4 z-[62]"
          title="KI-Chat öffnen"
          aria-label="KI-Chat öffnen"
          data-tour="chat-fab"
          type="button"
        >
          <MessageSquare size={22} />
        </button>
      )}

      {open && (
        <ChatPanel
          session={session}
          sessions={storedSessions}
          busy={busy}
          elapsedMs={elapsedMs}
          provider={settings.provider}
          storageMode={storageMode}
          focusLabel={session?.contextLabel}
          onSend={handleSend}
          onAbort={handleAbort}
          onClose={() => setOpen(false)}
          onNewChat={startNewChat}
          onSelectSession={handleSelectSession}
          onDeleteSession={handleDeleteSession}
        />
      )}
    </>
  );
}
