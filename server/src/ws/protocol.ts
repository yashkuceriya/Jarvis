// Re-export shared protocol types for server-side convenience
export {
  type ClientMessage,
  type ServerMessage,
  type OrchestratorState,
  type MemoryFact,
  type AudioFrameHeader,
  type DecodedAudioFrame,
  FRAME_TYPE_JSON,
  FRAME_TYPE_AUDIO,
  AUDIO_VERSION,
  CODEC_PCM_16BIT,
  CODEC_PCM_24BIT,
  AUDIO_HEADER_SIZE,
  encodeJsonFrame,
  encodeAudioFrame,
  decodeFrame,
} from '@jarvis/shared';
