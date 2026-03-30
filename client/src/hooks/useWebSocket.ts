import { useCallback, useEffect, useRef, useState } from 'react';
import {
  encodeJsonFrame,
  encodeAudioFrame,
  decodeFrame,
  type ClientMessage,
  type ServerMessage,
  type OrchestratorState,
  type LatencyReportMessage,
  type AudioHealthMessage,
  type AudioFrameHeader,
  type MemoryFact,
} from '../lib/ws-protocol';

export interface TranscriptEntry {
  role: 'user' | 'assistant';
  text: string;
  isInterim?: boolean;
}

export interface ToolActivity {
  toolCallId: string;
  toolName: string;
  status: 'running' | 'done';
  summary?: string;
  durationMs?: number;
}

interface UseWebSocketReturn {
  connected: boolean;
  reconnecting: boolean;
  state: OrchestratorState;
  transcript: TranscriptEntry[];
  tools: ToolActivity[];
  latency: LatencyReportMessage | null;
  audioHealth: AudioHealthMessage | null;
  memoryFacts: MemoryFact[];
  workingCue: boolean;
  networkRtt: number;
  networkJitter: number;
  connect: () => void;
  disconnect: () => void;
  sendAudio: (pcm: ArrayBuffer) => void;
  sendBargeIn: () => void;
  sendTextInput: (text: string) => void;
  onAudioChunk: React.MutableRefObject<((audio: ArrayBuffer, header: AudioFrameHeader) => void) | null>;
}

const WS_URL = import.meta.env.VITE_WS_URL || `ws://${window.location.hostname}:3131/ws`;

// RTT smoothing factor (EWMA alpha)
const RTT_ALPHA = 0.2;
// Ping interval in milliseconds
const PING_INTERVAL_MS = 5000;

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<OrchestratorState>('IDLE');
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [tools, setTools] = useState<ToolActivity[]>([]);
  const [latency, setLatency] = useState<LatencyReportMessage | null>(null);
  const [audioHealth, setAudioHealth] = useState<AudioHealthMessage | null>(null);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFact[]>([]);
  const [workingCue, setWorkingCue] = useState(false);
  const onAudioChunk = useRef<((audio: ArrayBuffer, header: AudioFrameHeader) => void) | null>(null);
  const assistantTextRef = useRef('');

  // Network RTT measurement state
  const [networkRtt, setNetworkRtt] = useState(0);
  const [networkJitter, setNetworkJitter] = useState(0);
  const smoothedRttRef = useRef(0);
  const rttVarianceRef = useRef(0);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Client-side audio sequence counter for outgoing frames
  const audioSeqRef = useRef(0);

  const handleMessage = useCallback((msg: ServerMessage) => {
    switch (msg.type) {
      case 'state.change':
        setState(msg.state);
        break;

      case 'transcript.interim':
        setTranscript(prev => {
          const filtered = prev.filter(t => !(t.role === 'user' && t.isInterim));
          return [...filtered, { role: 'user', text: msg.text, isInterim: true }];
        });
        break;

      case 'transcript.final':
        setTranscript(prev => {
          const filtered = prev.filter(t => !(t.role === 'user' && t.isInterim));
          return [...filtered, { role: 'user', text: msg.text }];
        });
        break;

      case 'assistant.text_delta':
        assistantTextRef.current = msg.snapshot;
        setTranscript(prev => {
          const filtered = prev.filter(t => !(t.role === 'assistant' && t.isInterim));
          return [...filtered, { role: 'assistant', text: msg.snapshot, isInterim: true }];
        });
        break;

      case 'assistant.done':
        assistantTextRef.current = '';
        setTranscript(prev => {
          const filtered = prev.filter(t => !(t.role === 'assistant' && t.isInterim));
          return [...filtered, { role: 'assistant', text: msg.fullText }];
        });
        break;

      case 'tool.start':
        setTools(prev => [...prev, {
          toolCallId: msg.toolCallId,
          toolName: msg.toolName,
          status: 'running',
        }]);
        break;

      case 'tool.result':
        setTools(prev => prev.map(t =>
          t.toolCallId === msg.toolCallId
            ? { ...t, status: 'done' as const, summary: msg.summary, durationMs: msg.durationMs }
            : t
        ));
        break;

      case 'working_cue':
        setWorkingCue(msg.action === 'start');
        break;

      case 'latency':
        setLatency(msg);
        break;

      case 'audio_health':
        setAudioHealth(msg);
        break;

      case 'memory.recall':
        setMemoryFacts(msg.facts);
        break;

      case 'pong': {
        const rtt = Date.now() - msg.timestamp;
        if (smoothedRttRef.current === 0) {
          // First measurement
          smoothedRttRef.current = rtt;
          rttVarianceRef.current = 0;
        } else {
          // EWMA smoothing for RTT
          const prevSmoothed = smoothedRttRef.current;
          smoothedRttRef.current =
            prevSmoothed * (1 - RTT_ALPHA) + rtt * RTT_ALPHA;
          // Jitter = EWMA of |RTT - smoothedRTT|
          const deviation = Math.abs(rtt - prevSmoothed);
          rttVarianceRef.current =
            rttVarianceRef.current * (1 - RTT_ALPHA) + deviation * RTT_ALPHA;
        }
        setNetworkRtt(Math.round(smoothedRttRef.current));
        setNetworkJitter(Math.round(rttVarianceRef.current));
        break;
      }

      case 'error':
        console.error(`[Jarvis Error] ${msg.code}: ${msg.message}`);
        break;
    }
  }, []);

  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalCloseRef = useRef(false);
  const [reconnecting, setReconnecting] = useState(false);

  const startPinging = useCallback(() => {
    stopPinging();
    pingIntervalRef.current = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(encodeJsonFrame({ type: 'ping', timestamp: Date.now() }));
      }
    }, PING_INTERVAL_MS);
  }, []);

  const stopPinging = useCallback(() => {
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN ||
        wsRef.current?.readyState === WebSocket.CONNECTING) return;

    wsRef.current = null;
    const ws = new WebSocket(WS_URL);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('[Jarvis WS] Connected');
      setConnected(true);
      setReconnecting(false);
      reconnectAttemptRef.current = 0;
      intentionalCloseRef.current = false;
      audioSeqRef.current = 0;
      // Reset RTT measurements on new connection
      smoothedRttRef.current = 0;
      rttVarianceRef.current = 0;
      setNetworkRtt(0);
      setNetworkJitter(0);
      // Send userId for memory/preference persistence across sessions
      const userId = localStorage.getItem('jarvis_user_id') || crypto.randomUUID();
      localStorage.setItem('jarvis_user_id', userId);
      ws.send(encodeJsonFrame({ type: 'session.start', userId }));
      startPinging();
    };

    ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const decoded = decodeFrame(event.data);
        if (decoded.type === 'json') {
          handleMessage(decoded.message as ServerMessage);
        } else if (decoded.type === 'audio') {
          onAudioChunk.current?.(decoded.audio, decoded.header);
        }
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setState('IDLE');
      wsRef.current = null;
      stopPinging();

      // Auto-reconnect unless user explicitly disconnected
      if (!intentionalCloseRef.current) {
        const attempt = reconnectAttemptRef.current;
        const delay = Math.min(1000 * Math.pow(2, attempt), 10000); // 1s, 2s, 4s, 8s, 10s max
        console.log(`[Jarvis WS] Reconnecting in ${delay}ms (attempt ${attempt + 1})`);
        setReconnecting(true);
        reconnectTimerRef.current = setTimeout(() => {
          reconnectAttemptRef.current++;
          connect();
        }, delay);
      }
    };

    ws.onerror = () => {};
  }, [handleMessage, startPinging, stopPinging]);

  const disconnect = useCallback(() => {
    intentionalCloseRef.current = true;
    setReconnecting(false);
    stopPinging();
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(encodeJsonFrame({ type: 'session.end' }));
      }
      wsRef.current.close();
      wsRef.current = null;
    }
  }, [stopPinging]);

  const sendAudio = useCallback((pcm: ArrayBuffer) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      const seq = audioSeqRef.current++;
      const timestamp = Date.now() & 0xFFFFFFFF; // Fit in uint32
      wsRef.current.send(encodeAudioFrame(pcm, seq, timestamp));
    }
  }, []);

  const sendBargeIn = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(encodeJsonFrame({ type: 'barge_in' }));
    }
  }, []);

  const sendTextInput = useCallback((text: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(encodeJsonFrame({ type: 'text.input', text }));
    }
  }, []);

  // Clean up on actual page unload, not on StrictMode remount
  useEffect(() => {
    const handleUnload = () => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, []);

  return {
    connected, reconnecting, state, transcript, tools, latency, audioHealth,
    memoryFacts, workingCue, networkRtt, networkJitter,
    connect, disconnect, sendAudio, sendBargeIn,
    sendTextInput, onAudioChunk,
  };
}
