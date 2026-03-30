import React from 'react';
import type { OrchestratorState } from '../lib/ws-protocol';

interface VoiceOrbProps {
  state: OrchestratorState;
  inputLevel: number;
  onClick: () => void;
}

const stateLabels: Record<OrchestratorState, string> = {
  IDLE: 'Click to Connect',
  LISTENING_PASSIVE: 'Listening',
  LISTENING_ACTIVE: 'Hearing You',
  PROCESSING: 'Thinking',
  SPEAKING: 'Speaking',
  CANCELLING: 'Interrupted',
};

function stateToClass(state: OrchestratorState): string {
  switch (state) {
    case 'IDLE': return 'idle';
    case 'LISTENING_PASSIVE':
    case 'LISTENING_ACTIVE': return 'listening';
    case 'PROCESSING': return 'processing';
    case 'SPEAKING': return 'speaking';
    case 'CANCELLING': return 'cancelling';
  }
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({ state, inputLevel, onClick }) => {
  const scale = state === 'LISTENING_ACTIVE' ? 1 + inputLevel * 2 : 1;

  return (
    <div className="voice-orb-container">
      <div
        className={`voice-orb ${stateToClass(state)}`}
        onClick={onClick}
        role="button"
        tabIndex={0}
        aria-label={stateLabels[state]}
      >
        <div
          className="voice-orb-inner"
          style={{ transform: `scale(${scale})` }}
        />
      </div>
      <span className="orb-label">{stateLabels[state]}</span>
    </div>
  );
};
