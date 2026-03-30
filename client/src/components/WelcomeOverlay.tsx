import React from 'react';

interface WelcomeOverlayProps {
  visible: boolean;
  connected: boolean;
  onDismiss: () => void;
}

export const WelcomeOverlay: React.FC<WelcomeOverlayProps> = ({ visible, connected, onDismiss }) => {
  if (!visible) return null;

  return (
    <div className="welcome-overlay" onClick={onDismiss}>
      <div className="welcome-card" onClick={e => e.stopPropagation()}>
        <div className="welcome-logo">J</div>
        <h1 className="welcome-title">Jarvis</h1>
        <p className="welcome-subtitle">Real-time voice assistant with tool-grounded intelligence</p>

        <div className="welcome-capabilities">
          <div className="welcome-cap">
            <span className="welcome-cap-icon">&#9889;</span>
            <div>
              <strong>GitHub Intelligence</strong>
              <span>Query PRs, issues, code search across any repo</span>
            </div>
          </div>
          <div className="welcome-cap">
            <span className="welcome-cap-icon">&#128270;</span>
            <div>
              <strong>Grounded Truth</strong>
              <span>Every answer backed by tool outputs, never guessing</span>
            </div>
          </div>
          <div className="welcome-cap">
            <span className="welcome-cap-icon">&#128483;</span>
            <div>
              <strong>Voice + Text</strong>
              <span>Type or speak — switch modes anytime</span>
            </div>
          </div>
          <div className="welcome-cap">
            <span className="welcome-cap-icon">&#128065;</span>
            <div>
              <strong>Persistent Memory</strong>
              <span>Remembers your preferences across sessions</span>
            </div>
          </div>
        </div>

        <div className="welcome-commands">
          <p>Try these:</p>
          <code>What PRs are open on facebook/react?</code>
          <code>Show me issues labeled "bug" on vercel/next.js</code>
          <code>/help for all commands</code>
        </div>

        <button className="welcome-start" onClick={onDismiss} disabled={!connected}>
          {connected ? 'Start Talking' : 'Connecting...'}
        </button>
      </div>
    </div>
  );
};
