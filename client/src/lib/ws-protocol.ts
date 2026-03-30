// Client-side WebSocket protocol — self-contained types for browser context
// Mirrors shared/protocol.ts but uses browser APIs (Uint8Array/DataView) instead of Node Buffer

// --- Orchestrator States ---
export type OrchestratorState =
  | 'IDLE'
  | 'LISTENING_PASSIVE'
  | 'LISTENING_ACTIVE'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'CANCELLING';

// --- Client → Server Messages ---
export type ClientMessage =
  | { type: 'session.start'; sessionId?: string; userId?: string }
  | { type: 'session.end' }
  | { type: 'barge_in' }
  | { type: 'config'; vadEnabled?: boolean; wakeWordEnabled?: boolean }
  | { type: 'text.input'; text: string }
  | { type: 'ping'; timestamp: number };

// --- Server → Client Messages ---
export interface LatencyReportMessage {
  type: 'latency';
  sttMs: number;
  llmTtftMs: number;
  ttsFirstChunkMs: number;
  totalMs: number;
}

export interface AudioHealthMessage {
  type: 'audio_health';
  inputLevel: number;
  vadState: 'speech' | 'silence';
  ttsState: 'idle' | 'buffering' | 'playing';
}

export interface MemoryFact {
  id: string;
  content: string;
  category: 'fact' | 'preference' | 'summary' | 'context';
  createdAt: string;
}

export type ServerMessage =
  | { type: 'transcript.interim'; text: string; confidence: number }
  | { type: 'transcript.final'; text: string }
  | { type: 'assistant.text_delta'; delta: string; snapshot: string }
  | { type: 'assistant.done'; fullText: string }
  | { type: 'tool.start'; toolName: string; toolCallId: string }
  | { type: 'tool.result'; toolCallId: string; summary: string; durationMs: number }
  | { type: 'working_cue'; action: 'start' | 'stop' }
  | { type: 'state.change'; state: OrchestratorState }
  | AudioHealthMessage
  | LatencyReportMessage
  | { type: 'memory.recall'; facts: MemoryFact[] }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; timestamp: number };

// --- Binary frame protocol ---
export const FRAME_TYPE_JSON = 0x00;
export const FRAME_TYPE_AUDIO = 0x01;

// Audio frame header constants
export const AUDIO_VERSION = 1;
export const CODEC_PCM_16BIT = 0x01;
export const CODEC_PCM_24BIT = 0x02;

// Audio frame header size in bytes (version:1 + codec:1 + sampleRate:2 + seqNum:4 + timestamp:4 = 12)
export const AUDIO_HEADER_SIZE = 12;

// Audio frame header type
export interface AudioFrameHeader {
  version: number;
  codec: number;
  sampleRate: number;
  seqNum: number;
  timestamp: number;
}

export function encodeJsonFrame(msg: ClientMessage): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(msg));
  const frame = new Uint8Array(1 + json.length);
  frame[0] = FRAME_TYPE_JSON;
  frame.set(json, 1);
  return frame.buffer;
}

/**
 * Encode an audio frame with the new header format:
 * [0x01] [version:1] [codec:1] [sampleRate:2 LE] [seqNum:4 LE] [timestamp:4 LE] [PCM data]
 */
export function encodeAudioFrame(
  pcm: ArrayBuffer,
  seqNum: number = 0,
  timestamp: number = 0,
  sampleRate: number = 24000,
  codec: number = CODEC_PCM_16BIT,
): ArrayBuffer {
  const pcmView = new Uint8Array(pcm);
  const frame = new Uint8Array(1 + AUDIO_HEADER_SIZE + pcmView.length);
  const dv = new DataView(frame.buffer);
  let offset = 0;

  // Frame type
  frame[offset++] = FRAME_TYPE_AUDIO;

  // Header
  frame[offset++] = AUDIO_VERSION;         // version: 1 byte
  frame[offset++] = codec;                 // codec: 1 byte
  dv.setUint16(offset, sampleRate, true);   // sampleRate: 2 bytes LE
  offset += 2;
  dv.setUint32(offset, seqNum, true);       // seqNum: 4 bytes LE
  offset += 4;
  dv.setUint32(offset, timestamp, true);    // timestamp: 4 bytes LE
  offset += 4;

  // PCM data
  frame.set(pcmView, offset);
  return frame.buffer;
}

export type DecodedFrame =
  | { type: 'json'; message: ServerMessage }
  | { type: 'audio'; header: AudioFrameHeader; audio: ArrayBuffer };

export function decodeFrame(data: ArrayBuffer): DecodedFrame {
  const view = new Uint8Array(data);
  const frameType = view[0];
  const payload = view.slice(1);

  if (frameType === FRAME_TYPE_JSON) {
    const text = new TextDecoder().decode(payload);
    return { type: 'json', message: JSON.parse(text) };
  }

  // Parse audio header using DataView for correct LE reads
  const headerDv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const header: AudioFrameHeader = {
    version: payload[0],
    codec: payload[1],
    sampleRate: headerDv.getUint16(2, true),
    seqNum: headerDv.getUint32(4, true),
    timestamp: headerDv.getUint32(8, true),
  };
  const audioSlice = payload.slice(AUDIO_HEADER_SIZE);
  // .slice() on Uint8Array creates a new typed array but .buffer may reference the original ArrayBuffer.
  // Copy into a fresh ArrayBuffer so byte offsets are correct for DataView in pcm16ToFloat32.
  const audio = audioSlice.buffer.slice(audioSlice.byteOffset, audioSlice.byteOffset + audioSlice.byteLength);
  return { type: 'audio', header, audio };
}
