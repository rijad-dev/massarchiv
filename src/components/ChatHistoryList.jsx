import React from 'react';
import { Trash2, MessageSquare } from 'lucide-react';
import { CHAT_RETENTION_DAYS, daysLeftForChat } from '../utils/chatSession';

// Relative Datumsangabe — für eine Liste, die ohnehin nur 30 Tage zurückreicht,
// ist „vor 3 Tagen" schneller erfassbar als ein Datum.
function relativeDate(iso) {
  const stamp = Date.parse(iso);
  if (Number.isNaN(stamp)) return '';
  const minutes = Math.floor((Date.now() - stamp) / 60000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'gestern' : `vor ${days} Tagen`;
}

// Liste der bisherigen Gespräche. Kein eigenes Overlay: der Panel-Körper wird
// zwischen Chat und Verlauf umgeschaltet (siehe ChatPanel).
export default function ChatHistoryList({ sessions, activeId, onSelect, onDelete }) {
  return (
    <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1.5">
      {sessions.length === 0 ? (
        <p className="text-xs sm-text-ink-40 italic px-1 py-4 text-center">
          Noch keine gespeicherten Gespräche.
        </p>
      ) : (
        sessions.map(session => (
          <div
            key={session.id}
            className={`flex items-start gap-2 border rounded-sm p-2 transition-all ${
              session.id === activeId
                ? 'border-[#C9971F] bg-[#C9971F]/5'
                : 'sm-border-graph sm-bg-card hover:border-[#C9971F]'
            }`}
          >
            <button
              onClick={() => onSelect(session.id)}
              className="flex-1 text-left min-w-0"
              type="button"
            >
              <span className="block text-xs sm-text-ink leading-snug line-clamp-2">{session.title}</span>
              <span className="block text-[10px] sm-text-ink-40 mt-0.5">
                {relativeDate(session.updatedAt)}
                {session.contextLabel ? ` · ${session.contextLabel}` : ''}
                {` · noch ${daysLeftForChat(session)} Tage`}
              </span>
            </button>
            <button
              onClick={() => onDelete(session.id)}
              className="sm-icon-btn-danger p-1 hover:bg-[#A8412F]/10 rounded shrink-0"
              title="Gespräch löschen"
              aria-label={`Gespräch „${session.title}" löschen`}
              type="button"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))
      )}

      <p className="text-[10px] sm-text-ink-40 mt-auto pt-3 leading-relaxed flex items-start gap-1">
        <MessageSquare size={10} className="mt-0.5 shrink-0" />
        <span>Chats werden nach {CHAT_RETENTION_DAYS} Tagen automatisch gelöscht.</span>
      </p>
    </div>
  );
}
