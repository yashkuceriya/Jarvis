import React, { useEffect, useRef } from 'react';
import type { TranscriptEntry } from '../hooks/useWebSocket';
import type { OrchestratorState } from '../lib/ws-protocol';

interface TranscriptPaneProps {
  messages: TranscriptEntry[];
  state: OrchestratorState;
}

export const TranscriptPane: React.FC<TranscriptPaneProps> = ({ messages, state }) => {
  const paneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paneRef.current) {
      paneRef.current.scrollTop = paneRef.current.scrollHeight;
    }
  }, [messages, state]);

  const showThinking = state === 'PROCESSING' &&
    !messages.some(m => m.role === 'assistant' && m.isInterim);

  return (
    <div className="transcript-pane" ref={paneRef}>
      {messages.map((msg, i) => (
        <div
          key={i}
          className={`transcript-message ${msg.role} ${msg.isInterim ? 'interim' : ''}`}
        >
          {msg.text}
        </div>
      ))}
      {showThinking && (
        <div className="thinking-indicator">
          <div className="thinking-dots">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
    </div>
  );
};
