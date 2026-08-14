import React from 'react';
import { AlertCircle } from 'lucide-react';

// Eine Gesprächsblase. Rein darstellend — der gesamte Zustand liegt in ChatDock.
//
// Bewusst kein Markdown-Renderer: der System-Prompt verlangt Fließtext, und eine
// zusätzliche Abhängigkeit würde nur ein Feld absichern, das gar nicht befüllt
// werden soll. Absätze entstehen über white-space: pre-wrap (.sm-chat-bubble).
export default function ChatMessage({ message }) {
  const isUser = message.role === 'user';
  const bubbleClass = message.error
    ? 'sm-chat-bubble sm-chat-bubble-error'
    : `sm-chat-bubble ${isUser ? 'sm-chat-bubble-user' : 'sm-chat-bubble-ai'}`;

  return (
    <div className={`flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}>
      <div className={`max-w-[85%] ${bubbleClass}`}>
        {message.error && (
          <span className="flex items-center gap-1.5 mb-1 sm-font-label uppercase tracking-wide text-[10px] font-semibold">
            <AlertCircle size={12} /> Fehler
          </span>
        )}
        {message.content}
      </div>
    </div>
  );
}
