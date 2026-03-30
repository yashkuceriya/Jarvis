import React, { useState } from 'react';

interface SettingsPanelProps {
  apiStatus: {
    anthropic: boolean;
    deepgram: boolean;
    elevenlabs: boolean;
    github: boolean;
    openai: boolean;
  };
  onClearConversation: () => void;
  onVoiceChange: (voiceId: string) => void;
}

const VOICES = [
  { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel' },
  { id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella' },
  { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni' },
  { id: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli' },
  { id: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh' },
  { id: 'VR6AewLTigWG4xSOukaG', name: 'Arnold' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam' },
  { id: 'yoZ06aMxZJJ28mfd3POQ', name: 'Sam' },
];

const MODELS = [
  { id: 'claude-sonnet-4-5-20250929', name: 'Claude Sonnet 4.5' },
  { id: 'claude-haiku-4-5-20251001', name: 'Claude Haiku 4.5' },
];

const API_LABELS: { key: keyof SettingsPanelProps['apiStatus']; label: string }[] = [
  { key: 'anthropic', label: 'Anthropic' },
  { key: 'deepgram', label: 'Deepgram' },
  { key: 'elevenlabs', label: 'ElevenLabs' },
  { key: 'github', label: 'GitHub' },
  { key: 'openai', label: 'OpenAI' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  apiStatus,
  onClearConversation,
  onVoiceChange,
}) => {
  const [open, setOpen] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState(VOICES[0].id);
  const [selectedModel, setSelectedModel] = useState(MODELS[0].id);

  const handleVoiceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedVoice(e.target.value);
    onVoiceChange(e.target.value);
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedModel(e.target.value);
  };

  return (
    <>
      <button
        className="settings-toggle"
        onClick={() => setOpen(!open)}
        title="Settings"
      >
        &#9881;
      </button>

      {open && (
        <div className="settings-overlay" onClick={() => setOpen(false)}>
          <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <h3>Settings</h3>
              <button
                onClick={() => setOpen(false)}
                className="settings-close"
              >
                &#10005;
              </button>
            </div>

            {/* API Key Status */}
            <div className="settings-section">
              <h4 className="settings-section-title">API Keys</h4>
              {API_LABELS.map(({ key, label }) => (
                <div key={key} className="settings-api-row">
                  <div className="settings-api-label">
                    <span
                      className={`settings-status-dot ${
                        apiStatus[key] ? 'configured' : 'missing'
                      }`}
                    />
                    {label}
                  </div>
                  <span
                    className={`settings-api-value ${
                      apiStatus[key] ? 'configured' : 'missing'
                    }`}
                  >
                    {apiStatus[key] ? 'Configured' : 'Not set'}
                  </span>
                </div>
              ))}
            </div>

            {/* Voice Selection */}
            <div className="settings-section">
              <h4 className="settings-section-title">Voice</h4>
              <select
                className="settings-select"
                value={selectedVoice}
                onChange={handleVoiceChange}
              >
                {VOICES.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Model Selection */}
            <div className="settings-section">
              <h4 className="settings-section-title">Model</h4>
              <select
                className="settings-select"
                value={selectedModel}
                onChange={handleModelChange}
              >
                {MODELS.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Clear Conversation */}
            <div className="settings-section">
              <button
                className="settings-clear-btn"
                onClick={() => {
                  onClearConversation();
                  setOpen(false);
                }}
              >
                Clear conversation
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
