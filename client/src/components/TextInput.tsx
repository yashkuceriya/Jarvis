import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';

interface CommandInfo {
  name: string;
  description: string;
}

const COMMANDS: CommandInfo[] = [
  { name: '/clear', description: 'Clear conversation history' },
  { name: '/demo', description: 'Guided shift handoff demo scenario' },
  { name: '/help', description: 'Show available commands and capabilities' },
  { name: '/tools', description: 'List all registered tools' },
  { name: '/verify', description: 'Enable verification mode for next response' },
  { name: '/status', description: 'Show pipeline and service status' },
];

interface TextInputProps {
  onSubmit: (text: string) => void;
  disabled: boolean;
  placeholder?: string;
}

export const TextInput: React.FC<TextInputProps> = ({ onSubmit, disabled, placeholder }) => {
  const [value, setValue] = useState('');
  const [showCommands, setShowCommands] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed.startsWith('/')) return [];
    const query = trimmed.toLowerCase();
    return COMMANDS.filter(c => c.name.startsWith(query));
  }, [value]);

  // Show/hide the popup based on input
  useEffect(() => {
    const trimmed = value.trim();
    const isPartialCommand = trimmed.startsWith('/') && !COMMANDS.some(c => c.name === trimmed);
    setShowCommands(isPartialCommand && filtered.length > 0);
    setSelectedIdx(0);
  }, [value, filtered]);

  // Scroll selected item into view
  useEffect(() => {
    if (!showCommands || !popupRef.current) return;
    const items = popupRef.current.querySelectorAll('.command-item');
    items[selectedIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, showCommands]);

  const selectCommand = useCallback((cmd: string) => {
    setValue(cmd);
    setShowCommands(false);
    inputRef.current?.focus();
  }, []);

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    const text = value.trim();
    if (!text || disabled) return;
    setShowCommands(false);
    onSubmit(text);
    setValue('');
  }, [value, disabled, onSubmit]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showCommands || filtered.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx(prev => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx(prev => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      selectCommand(filtered[selectedIdx].name);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectCommand(filtered[selectedIdx].name);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowCommands(false);
    }
  }, [showCommands, filtered, selectedIdx, selectCommand]);

  // Auto-focus on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <form className="text-input-form" onSubmit={handleSubmit}>
      <div className="text-input-wrapper">
        <input
          ref={inputRef}
          type="text"
          className="text-input"
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            // Delay so clicks on suggestions can fire first
            setTimeout(() => setShowCommands(false), 150);
          }}
          placeholder={placeholder || 'Type a message...'}
          disabled={disabled}
          autoComplete="off"
          autoFocus
        />
        {showCommands && filtered.length > 0 && (
          <div className="command-popup" ref={popupRef}>
            {filtered.map((cmd, i) => (
              <div
                key={cmd.name}
                className={`command-item ${i === selectedIdx ? 'selected' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectCommand(cmd.name);
                }}
                onMouseEnter={() => setSelectedIdx(i)}
              >
                <span className="command-name">{cmd.name}</span>
                <span className="command-desc">{cmd.description}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <button
        type="submit"
        className="text-input-send"
        disabled={disabled || !value.trim()}
      >
        Send
      </button>
    </form>
  );
};
