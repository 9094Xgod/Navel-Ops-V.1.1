import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { ChatMessage } from '../game/multiplayerTypes';

interface ChatPanelProps {
  messages: ChatMessage[];
  isOpen: boolean;
  unreadCount: number;
  isMultiplayer: boolean;
  onToggleOpen: () => void;
  onSendMessage: (text: string) => void;
  mobileControlsActive?: boolean;
}

const QUICK_COMMS = ['ATTACK!', 'DEFEND RIG!', 'NEED BACKUP!', 'GG!'];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  isOpen,
  unreadCount,
  isMultiplayer,
  onToggleOpen,
  onSendMessage,
  mobileControlsActive = false,
}) => {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      onToggleOpen();
      return;
    }
    onSendMessage(trimmed);
    setDraft('');
  };

  if (!isOpen) {
    return (
      <div
        className={`fixed left-2 sm:left-4 z-40 pointer-events-auto font-mono ${
          mobileControlsActive ? 'bottom-60 lg:bottom-52' : 'bottom-4 sm:bottom-52'
        }`}
      >
        <button
          type="button"
          data-testid="chat-toggle-btn"
          onClick={onToggleOpen}
          className="min-h-[40px] sm:min-h-[44px] min-w-[44px] px-2.5 sm:px-3 py-1.5 sm:py-2 bg-slate-950/95 hover:bg-slate-900 border border-sky-500/40 rounded-lg text-sky-300 text-[11px] sm:text-xs font-bold flex items-center space-x-1.5 sm:space-x-2 shadow-xl transition-all active:scale-95 cursor-pointer"
          title="Open Fleet Match Chat [Enter]"
        >
          <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
          <span>COMMS</span>
          {unreadCount > 0 && (
            <span className="px-1.5 py-0.5 bg-amber-500 text-slate-950 rounded text-[10px] font-black tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="chat-panel"
      className={`fixed left-2 sm:left-4 z-45 pointer-events-auto font-mono w-[calc(100vw-16px)] max-w-xs sm:max-w-sm bg-slate-950/95 border border-sky-500/50 rounded-xl shadow-2xl flex flex-col overflow-hidden ${
        mobileControlsActive ? 'bottom-60 lg:bottom-52' : 'bottom-20 sm:bottom-52'
      }`}
      onKeyDown={e => e.stopPropagation()}
      onKeyUp={e => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/70">
        <div className="flex items-center space-x-2 text-[11px] font-bold text-sky-400 tracking-wider">
          <MessageSquare className="w-3.5 h-3.5" />
          <span>{isMultiplayer ? 'LIVE FLEET COMMS' : 'LOCAL TACTICAL LOG'}</span>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          aria-label="Close chat"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages Feed */}
      <div
        ref={scrollRef}
        className="max-h-28 sm:max-h-44 overflow-y-auto px-3 py-2 space-y-1.5 text-[11px]"
      >
        {messages.length === 0 ? (
          <div className="text-slate-500 text-center py-3">
            No fleet transmissions yet. Say hello to commanders!
          </div>
        ) : (
          messages.map(m => {
            if (m.isSystem) {
              return (
                <div key={m.id} className="text-emerald-400/90 text-[10px] leading-snug">
                  <span className="font-bold">[{m.senderName}]</span> {m.text}
                </div>
              );
            }
            const nameColor =
              m.team === 'blue'
                ? 'text-sky-400'
                : m.team === 'red'
                ? 'text-rose-400'
                : 'text-amber-300';
            return (
              <div key={m.id} className="text-slate-200 leading-snug break-words">
                <span className={`font-bold ${nameColor}`}>{m.senderName}:</span>{' '}
                <span>{m.text}</span>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Tap Phrases (Mobile & Tablet Friendly) */}
      <div className="flex items-center gap-1 px-2.5 py-1.5 border-t border-slate-800/80 overflow-x-auto bg-slate-900/40">
        {QUICK_COMMS.map(phrase => (
          <button
            key={phrase}
            type="button"
            onClick={() => onSendMessage(phrase)}
            className="flex-shrink-0 px-2 py-1 min-h-[32px] rounded bg-slate-800/90 hover:bg-sky-700 text-slate-200 text-[10px] font-bold tracking-wide border border-slate-700 cursor-pointer active:scale-95 transition-colors"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} className="flex items-center p-2 border-t border-slate-800 gap-1.5">
        <input
          ref={inputRef}
          data-testid="chat-input"
          type="text"
          maxLength={160}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              onToggleOpen();
            }
          }}
          onKeyUp={e => e.stopPropagation()}
          placeholder={isMultiplayer ? 'Send message to room...' : 'Send local note...'}
          className="flex-1 min-h-[44px] px-3 bg-slate-900 border border-slate-700 rounded-lg text-white text-xs placeholder-slate-500 focus:outline-none focus:border-sky-400"
        />
        <button
          type="submit"
          data-testid="chat-send-btn"
          className="min-h-[44px] min-w-[44px] px-3 bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 font-black rounded-lg flex items-center justify-center cursor-pointer transition-all"
          aria-label="Send chat message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
