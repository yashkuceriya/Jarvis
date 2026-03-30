import React from 'react';
import type { ToolActivity } from '../hooks/useWebSocket';

interface ToolActivityFeedProps {
  tools: ToolActivity[];
}

export const ToolActivityFeed: React.FC<ToolActivityFeedProps> = ({ tools }) => {
  const active = tools.filter(t => t.status === 'running' || Date.now() - (t.durationMs || 0) < 3000);

  if (active.length === 0) return null;

  return (
    <div className="tool-feed">
      {active.map(tool => (
        <div key={tool.toolCallId} className="tool-card">
          {tool.status === 'running' && <div className="tool-spinner" />}
          <span className="tool-name">{tool.toolName}</span>
          <span className="tool-status">
            {tool.status === 'running'
              ? 'Running...'
              : `Done (${tool.durationMs}ms)`}
          </span>
          {tool.summary && (
            <span className="tool-status"> — {tool.summary}</span>
          )}
        </div>
      ))}
    </div>
  );
};
