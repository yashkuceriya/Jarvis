import React from 'react';
import type { LatencyReportMessage } from '../lib/ws-protocol';

interface StatusBarProps {
  connected: boolean;
  latency: LatencyReportMessage | null;
  sessionId?: string;
}

export const StatusBar: React.FC<StatusBarProps> = ({ connected, latency, sessionId }) => {
  return (
    <div className="status-bar">
      <div className="status-bar-left">
        <div className={`connection-dot ${connected ? 'connected' : 'disconnected'}`} />
        <span>{connected ? 'Connected' : 'Disconnected'}</span>
      </div>

      <div className="status-bar-right">
        {latency && (
          <div className="latency-display">
            <span className="total">E2E: {latency.totalMs}ms</span>
            {' '}(STT:{latency.sttMs} LLM:{latency.llmTtftMs} TTS:{latency.ttsFirstChunkMs})
          </div>
        )}
      </div>
    </div>
  );
};
