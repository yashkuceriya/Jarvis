import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useWebSocket } from './hooks/useWebSocket';
import { useAudioCapture } from './hooks/useAudioCapture';
import { useAudioPlayback } from './hooks/useAudioPlayback';
import { useBargeIn } from './hooks/useBargeIn';
import { useVADIndicator } from './hooks/useVADIndicator';
import { VoiceOrb } from './components/VoiceOrb';
import { TranscriptPane } from './components/TranscriptPane';
import { ToolActivityFeed } from './components/ToolActivityFeed';
import { AudioHealthPanel } from './components/AudioHealthPanel';
import { MemoryPanel } from './components/MemoryPanel';
import { StatusBar } from './components/StatusBar';
import { TextInput } from './components/TextInput';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import { WorkingCue } from './audio/working-cue';
import { useWebSpeech } from './hooks/useWebSpeech';

type InputMode = 'voice' | 'text' | 'browser-speech';

const App: React.FC = () => {
  const ws = useWebSocket();
  const capture = useAudioCapture();
  const playback = useAudioPlayback();
  const webSpeech = useWebSpeech();
  const { vadState, updateVAD } = useVADIndicator();
  const [bargeInCount, setBargeInCount] = useState(0);
  const [memoryPanelVisible, setMemoryPanelVisible] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [showWelcome, setShowWelcome] = useState(false);
  const workingCueRef = useRef<WorkingCue | null>(null);

  // Barge-in handler
  const handleBargeIn = useCallback(() => {
    ws.sendBargeIn();
    setBargeInCount(c => c + 1);
  }, [ws]);

  const { checkBargeIn } = useBargeIn(
    ws.state,
    playback.isPlaying,
    handleBargeIn,
    playback.stop
  );

  // Connect audio playback to WebSocket audio chunks
  useEffect(() => {
    ws.onAudioChunk.current = (audio, header) => {
      if (audio.byteLength > 0) {
        console.log(`[Audio] chunk received: ${audio.byteLength} bytes, seq=${header.seqNum}, rate=${header.sampleRate}`);
      }
      playback.enqueue(audio, header);
    };
  }, [ws, playback]);

  // Working cue
  useEffect(() => {
    if (ws.workingCue) {
      if (!workingCueRef.current) {
        workingCueRef.current = new WorkingCue(playback.getManager().getContext());
      }
      workingCueRef.current.start();
    } else {
      workingCueRef.current?.stop();
    }
  }, [ws.workingCue, playback]);

  // Show memory panel when facts arrive
  useEffect(() => {
    if (ws.memoryFacts.length > 0) {
      setMemoryPanelVisible(true);
    }
  }, [ws.memoryFacts]);

  // Start speech recognition
  const startSpeechRecognition = useCallback(() => {
    webSpeech.start((text, isFinal) => {
      if (isFinal && text.trim()) {
        ws.sendTextInput(text.trim());
      }
    });
  }, [webSpeech, ws]);

  // Auto-connect on page load
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!ws.connected) {
        ws.connect();
      }
    }, 500);
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-start speech when connected and in browser-speech mode
  const prevConnected = useRef(false);
  useEffect(() => {
    if (ws.connected && !prevConnected.current && inputMode === 'browser-speech') {
      startSpeechRecognition();
    }
    prevConnected.current = ws.connected;
  }, [ws.connected, inputMode, startSpeechRecognition]);

  // Pause speech recognition while Jarvis is speaking (prevents feedback loop)
  useEffect(() => {
    if (inputMode !== 'browser-speech') return;
    if (ws.state === 'SPEAKING' || ws.state === 'PROCESSING') {
      webSpeech.stop();
    } else if (ws.state === 'LISTENING_PASSIVE' || ws.state === 'LISTENING_ACTIVE') {
      if (!webSpeech.listening && ws.connected) {
        startSpeechRecognition();
      }
    }
  }, [ws.state, ws.connected, inputMode, webSpeech, startSpeechRecognition]);

  // Handle orb click
  const handleOrbClick = useCallback(async () => {
    // Resume AudioContext on user gesture (required by browsers)
    await playback.getManager().resume();

    if (!ws.connected) {
      ws.connect();
      return;
    }

    if (inputMode === 'browser-speech') {
      if (webSpeech.listening) {
        webSpeech.stop();
      } else {
        startSpeechRecognition();
      }
      return;
    }

    if (inputMode === 'voice') {
      if (capture.capturing) {
        capture.stop();
      } else {
        try {
          await capture.start((pcm) => {
            ws.sendAudio(pcm);
            updateVAD(capture.inputLevel);
            checkBargeIn(capture.inputLevel);
          });
        } catch {
          setInputMode('text');
        }
      }
    }
  }, [ws, capture, webSpeech, inputMode, startSpeechRecognition, updateVAD, checkBargeIn]);

  // Handle text input submit
  const handleTextSubmit = useCallback((text: string) => {
    ws.sendTextInput(text);
  }, [ws]);

  // Switch input mode
  const switchMode = useCallback((mode: InputMode) => {
    if (mode === inputMode) return;
    capture.stop();
    webSpeech.stop();
    setInputMode(mode);

    if (!ws.connected) return;

    if (mode === 'browser-speech') {
      webSpeech.start((text, isFinal) => {
        if (isFinal) ws.sendTextInput(text);
      });
    } else if (mode === 'voice') {
      capture.start((pcm) => {
        ws.sendAudio(pcm);
        updateVAD(capture.inputLevel);
        checkBargeIn(capture.inputLevel);
      }).catch(() => setInputMode('text'));
    }
  }, [inputMode, ws, capture, webSpeech, updateVAD, checkBargeIn]);

  const ttsState = ws.state === 'SPEAKING'
    ? (playback.isPlaying() ? 'playing' as const : 'buffering' as const)
    : 'idle' as const;

  const isProcessing = ws.state === 'PROCESSING' || ws.state === 'SPEAKING';

  return (
    <div className="app">
      <WelcomeOverlay
        visible={showWelcome}
        connected={ws.connected}
        onDismiss={() => setShowWelcome(false)}
      />

      {ws.reconnecting && (
        <div className="reconnect-toast">Reconnecting...</div>
      )}

      <div className="main-area">
        <VoiceOrb
          state={ws.state}
          inputLevel={inputMode === 'browser-speech' && webSpeech.listening ? 0.5 : capture.inputLevel}
          onClick={handleOrbClick}
        />

        <div className="mode-toggle">
          {webSpeech.supported && (
            <button
              className={inputMode === 'browser-speech' ? 'active' : ''}
              onClick={() => switchMode('browser-speech')}
            >
              Voice {webSpeech.listening ? '(on)' : ''}
            </button>
          )}
          <button
            className={inputMode === 'text' ? 'active' : ''}
            onClick={() => switchMode('text')}
          >
            Text
          </button>
          <button
            className={inputMode === 'voice' ? 'active' : ''}
            onClick={() => switchMode('voice')}
          >
            Whisper
          </button>
        </div>

        {inputMode === 'browser-speech' && webSpeech.transcript && (
          <div className="speech-interim">{webSpeech.transcript}</div>
        )}

        <ToolActivityFeed tools={ws.tools} />

        <TranscriptPane messages={ws.transcript} state={ws.state} />

        {ws.connected && (
          <TextInput
            onSubmit={handleTextSubmit}
            disabled={isProcessing}
            placeholder={isProcessing ? 'Jarvis is thinking...' : 'Type a message... (/ for commands)'}
          />
        )}
      </div>

      <AudioHealthPanel
        inputLevel={capture.inputLevel}
        vadState={vadState}
        ttsState={ttsState}
        bargeInCount={bargeInCount}
        orchestratorState={ws.state}
        audioMetrics={capture.audioMetrics}
        analyserNode={capture.analyserNode}
      />

      <MemoryPanel
        facts={ws.memoryFacts}
        visible={memoryPanelVisible}
        onClose={() => setMemoryPanelVisible(false)}
      />

      <StatusBar
        connected={ws.connected}
        latency={ws.latency}
      />
    </div>
  );
};

export default App;
