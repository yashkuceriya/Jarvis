import React from 'react';
import type { MemoryFact } from '../lib/ws-protocol';

interface MemoryPanelProps {
  facts: MemoryFact[];
  visible: boolean;
  onClose: () => void;
}

export const MemoryPanel: React.FC<MemoryPanelProps> = ({ facts, visible, onClose }) => {
  if (!visible || facts.length === 0) return null;

  return (
    <div className="memory-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Memory</h3>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
        >
          &#10005;
        </button>
      </div>

      {facts.map(fact => (
        <div key={fact.id} className="fact-card">
          <div className="fact-content">{fact.content}</div>
          <div className="fact-meta">
            {fact.category} — {new Date(fact.createdAt).toLocaleDateString()}
          </div>
        </div>
      ))}
    </div>
  );
};
