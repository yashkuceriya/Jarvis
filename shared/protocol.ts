// WebSocket message types — single source of truth for client and server

// --- Orchestrator States ---
export type OrchestratorState =
  | 'IDLE'
  | 'LISTENING_PASSIVE'
  | 'LISTENING_ACTIVE'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'CANCELLING';

// --- Client → Server Messages ---
export interface SessionStartMessage {
  type: 'session.start';
  sessionId?: string;
  userId?: string;
}

export interface SessionEndMessage {
  type: 'session.end';
}

export interface BargeInMessage {
  type: 'barge_in';
}

export interface ConfigMessage {
  type: 'config';
  vadEnabled?: boolean;
  wakeWordEnabled?: boolean;
}

export interface TextInputMessage {
  type: 'text.input';
  text: string;
}

export interface PingMessage {
  type: 'ping';
  timestamp: number;
}

export type ClientMessage =
  | SessionStartMessage
  | SessionEndMessage
  | BargeInMessage
  | ConfigMessage
  | TextInputMessage
  | PingMessage;

// --- Server → Client Messages ---
export interface TranscriptInterimMessage {
  type: 'transcript.interim';
  text: string;
  confidence: number;
}

export interface TranscriptFinalMessage {
  type: 'transcript.final';
  text: string;
}

export interface AssistantTextDeltaMessage {
  type: 'assistant.text_delta';
  delta: string;
  snapshot: string;
}

export interface AssistantDoneMessage {
  type: 'assistant.done';
  fullText: string;
}

export interface ToolStartMessage {
  type: 'tool.start';
  toolName: string;
  toolCallId: string;
}

export interface ToolResultMessage {
  type: 'tool.result';
  toolCallId: string;
  summary: string;
  durationMs: number;
}

export interface WorkingCueMessage {
  type: 'working_cue';
  action: 'start' | 'stop';
}

export interface StateChangeMessage {
  type: 'state.change';
  state: OrchestratorState;
}

export interface AudioHealthMessage {
  type: 'audio_health';
  inputLevel: number;
  vadState: 'speech' | 'silence';
  ttsState: 'idle' | 'buffering' | 'playing';
}

export interface LatencyReportMessage {
  type: 'latency';
  sttMs: number;
  llmTtftMs: number;
  ttsFirstChunkMs: number;
  totalMs: number;
}

export interface MemoryRecallMessage {
  type: 'memory.recall';
  facts: MemoryFact[];
}

export interface ErrorMessage {
  type: 'error';
  code: string;
  message: string;
}

export interface PongMessage {
  type: 'pong';
  timestamp: number;
}

export type ServerMessage =
  | TranscriptInterimMessage
  | TranscriptFinalMessage
  | AssistantTextDeltaMessage
  | AssistantDoneMessage
  | ToolStartMessage
  | ToolResultMessage
  | WorkingCueMessage
  | StateChangeMessage
  | AudioHealthMessage
  | LatencyReportMessage
  | MemoryRecallMessage
  | ErrorMessage
  | PongMessage;

// --- Shared Types ---
export interface MemoryFact {
  id: string;
  content: string;
  category: 'fact' | 'preference' | 'summary' | 'context';
  createdAt: string;
}

// Binary frame protocol:
// First byte determines frame type:
//   0x00 = JSON message (remaining bytes are UTF-8 JSON)
//   0x01 = Audio data (remaining bytes are audio with header)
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

export function encodeJsonFrame(msg: ServerMessage | ClientMessage): Buffer {
  const json = Buffer.from(JSON.stringify(msg), 'utf-8');
  const frame = Buffer.alloc(1 + json.length);
  frame[0] = FRAME_TYPE_JSON;
  json.copy(frame, 1);
  return frame;
}

/**
 * Encode an audio frame with the new header format:
 * [0x01] [version:1] [codec:1] [sampleRate:2 LE] [seqNum:4 LE] [timestamp:4 LE] [PCM data]
 */
export function encodeAudioFrame(
  pcm: Buffer,
  seqNum: number = 0,
  timestamp: number = 0,
  sampleRate: number = 24000,
  codec: number = CODEC_PCM_16BIT,
): Buffer {
  const frame = Buffer.alloc(1 + AUDIO_HEADER_SIZE + pcm.length);
  let offset = 0;

  // Frame type
  frame[offset++] = FRAME_TYPE_AUDIO;

  // Header
  frame[offset++] = AUDIO_VERSION;       // version: 1 byte
  frame[offset++] = codec;               // codec: 1 byte
  frame.writeUInt16LE(sampleRate, offset); // sampleRate: 2 bytes LE
  offset += 2;
  frame.writeUInt32LE(seqNum, offset);    // seqNum: 4 bytes LE
  offset += 4;
  frame.writeUInt32LE(timestamp, offset); // timestamp: 4 bytes LE
  offset += 4;

  // PCM data
  pcm.copy(frame, offset);
  return frame;
}

export type DecodedAudioFrame = {
  type: 'audio';
  header: AudioFrameHeader;
  audio: Buffer;
};

export function decodeFrame(data: Buffer): { type: 'json'; message: ClientMessage | ServerMessage } | DecodedAudioFrame {
  const frameType = data[0];
  const payload = data.subarray(1);
  if (frameType === FRAME_TYPE_JSON) {
    return { type: 'json', message: JSON.parse(payload.toString('utf-8')) };
  }

  // Parse audio header
  const header: AudioFrameHeader = {
    version: payload[0],
    codec: payload[1],
    sampleRate: payload.readUInt16LE(2),
    seqNum: payload.readUInt32LE(4),
    timestamp: payload.readUInt32LE(8),
  };
  const audio = payload.subarray(AUDIO_HEADER_SIZE);
  return { type: 'audio', header, audio };
}
