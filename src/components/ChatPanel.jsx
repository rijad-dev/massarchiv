import React, { useEffect, useRef, useState } from 'react';
import { X, Plus, History, Send, MessageSquare, Sparkles, Clock, Square } from 'lucide-react';
import ChatMessage from './ChatMessage';
import ChatHistoryList from './ChatHistoryList';
import { CHAT_RETENTION_DAYS } from '../utils/chatSession';

const PROVIDER_LABELS = {
  ollama: 'Ollama (lokal)',
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude',
};

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}m ${String(totalSeconds % 60).padStart(2, '0')}s`;
}

// Angedocktes Chat-Fenster unten rechts. BEWUSST kein <Modal>:
//   1. Der Nutzer soll die App weiter sehen — ein abdunkelnder Backdrop würde
//      genau das verdecken, worüber er fragt.
//   2. aria-modal wäre für einen dauerhaften Assistenten semantisch falsch.
//   3. Ohne Fokusfalle entfällt die Modal-Stolperfalle (Modal.jsx:14-21).
// Der ESC-Handler hängt am Panel (nicht an document) und stoppt die Ausbreitung,
// damit ESC den Chat schließt und nicht den darunterliegenden Dialog.
export default function ChatPanel({
  session, sessions, busy, elapsedMs, provider, storageMode, focusLabel,
  onSend, onAbort, onClose, onNewChat, onSelectSession, onDeleteSession,
}) {
  const [view, setView] = useState('chat');
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  // Nur einmal beim Öffnen fokussieren und ESC binden. Leere Dependencies wie in
  // Modal.jsx: hinge der Effekt an onClose, liefe er bei jedem Tastendruck neu
  // und risse den Fokus aus dem Eingabefeld (man könnte nur ein Zeichen tippen).
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCloseRef.current();
    }
  };

  // Nach jeder neuen Nachricht ans Ende scrollen.
  const messageCount = session?.messages.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount, busy, view]);

  const submit = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    onSend(text);
  };

  const handleInputKeyDown = (e) => {
    // Enter sendet, Shift+Enter macht einen Zeilenumbruch — Chat-Konvention.
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const messages = session?.messages ?? [];
  const isCloud = provider !== 'ollama';
  const providerLabel = PROVIDER_LABELS[provider] || provider;

  return (
    <div
      role="dialog"
      aria-label="KI-Chat"
      onKeyDown={handleKeyDown}
      className="fixed bottom-4 right-4 z-[64] flex flex-col w-[min(380px,calc(100vw-2rem))] h-[min(640px,calc(100vh-6rem))] sm-bg-paper border sm-border-graph rounded-sm shadow-xl outline-none animate-scale-up"
    >
      {/* Kopf */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b sm-border-graph sm-bg-card shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={15} className="sm-text-tape shrink-0" />
          <div className="min-w-0">
            <span className="block sm-font-label uppercase tracking-wide text-xs font-semibold sm-text-ink">
              {view === 'history' ? 'Bisherige Gespräche' : 'KI-Chat'}
            </span>
            <span className="block text-[10px] sm-text-ink-40 truncate">
              {view === 'history' ? `${sessions.length} gespeichert` : providerLabel}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => setView(v => (v === 'history' ? 'chat' : 'history'))}
            className={`sm-icon-btn p-1.5 rounded hover:bg-black/5 ${view === 'history' ? 'sm-text-tape' : ''}`}
            title="Bisherige Gespräche"
            aria-label="Bisherige Gespräche"
            type="button"
          >
            <History size={15} />
          </button>
          <button
            onClick={() => { onNewChat(); setView('chat'); inputRef.current?.focus(); }}
            className="sm-icon-btn p-1.5 rounded hover:bg-black/5"
            title="Neues Gespräch"
            aria-label="Neues Gespräch"
            type="button"
          >
            <Plus size={15} />
          </button>
          <button
            onClick={onClose}
            className="sm-icon-btn p-1.5 rounded hover:bg-black/5"
            title="Chat schließen"
            aria-label="Chat schließen"
            type="button"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {view === 'history' ? (
        <ChatHistoryList
          sessions={sessions}
          activeId={session?.id}
          onSelect={(id) => { onSelectSession(id); setView('chat'); }}
          onDelete={onDeleteSession}
        />
      ) : (
        <>
          {/* Gesprächsverlauf */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
            {messages.length === 0 ? (
              <div className="m-auto text-center px-2 space-y-2">
                <MessageSquare size={26} className="sm-text-tape mx-auto" />
                <p className="text-sm sm-text-ink leading-relaxed">Womit kann ich dir helfen?</p>
                <p className="text-xs sm-text-ink-60 leading-relaxed">
                  Frag mich zu deiner Garderobe, einem einzelnen Teil, einer Größentabelle
                  oder einer Analyse — zum Beispiel, warum eine Empfehlung so ausgefallen ist.
                  Ich kenne deine Maße und den Rechenweg dahinter.
                </p>
                {focusLabel && (
                  <p className="text-[11px] sm-text-ink-40">Aktueller Kontext: {focusLabel}</p>
                )}
              </div>
            ) : (
              messages.map(m => <ChatMessage key={m.id} message={m} />)
            )}

            {busy && (
              <div className="flex items-center gap-2 text-xs sm-text-ink-60" role="status">
                <Clock size={13} className="animate-pulse sm-text-tape" />
                <span>Denkt nach…</span>
                <span className="sm-font-mono">{formatDuration(elapsedMs)}</span>
              </div>
            )}
          </div>

          {/* Eingabe */}
          <div className="border-t sm-border-graph p-2.5 shrink-0 sm-bg-card space-y-1.5">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={handleInputKeyDown}
                rows={2}
                placeholder="Frage eingeben… (Enter sendet)"
                aria-label="Deine Frage"
                className="sm-input resize-none text-sm flex-1"
              />
              {busy ? (
                <button
                  onClick={onAbort}
                  className="sm-btn-ghost px-3 py-2 shrink-0"
                  title="Anfrage abbrechen"
                  aria-label="Anfrage abbrechen"
                  type="button"
                >
                  <Square size={15} />
                </button>
              ) : (
                <button
                  onClick={submit}
                  disabled={!draft.trim()}
                  className="sm-btn-primary px-3 py-2.5 shrink-0"
                  title="Senden"
                  aria-label="Senden"
                  type="button"
                >
                  <Send size={15} />
                </button>
              )}
            </div>

            {/* Kleingedrucktes: Aufbewahrungsfrist und — bei Cloud-Anbietern —
                wohin die Daten gehen. Die App ist local-first, das gehört
                sichtbar gemacht. */}
            <p className="text-[10px] sm-text-ink-40 leading-snug">
              Chats werden nach {CHAT_RETENTION_DAYS} Tagen automatisch gelöscht.
              {isCloud && ` Garderobendaten gehen an ${providerLabel}.`}
              {storageMode !== 'sqlite' && ' Gespeichert im Browser.'}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
