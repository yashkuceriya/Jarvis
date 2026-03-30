import client from 'prom-client';

// Collect default Node.js metrics
client.collectDefaultMetrics();

// === Pipeline Latency Histograms ===

export const sttLatency = new client.Histogram({
  name: 'jarvis_stt_latency_ms',
  help: 'STT transcription latency in milliseconds',
  buckets: [50, 100, 200, 300, 500, 1000, 2000],
});

export const llmLatency = new client.Histogram({
  name: 'jarvis_llm_ttft_ms',
  help: 'LLM time to first token in milliseconds',
  buckets: [100, 200, 500, 1000, 2000, 5000],
});

export const ttsLatency = new client.Histogram({
  name: 'jarvis_tts_first_chunk_ms',
  help: 'TTS time to first audio chunk in milliseconds',
  buckets: [50, 100, 200, 500, 1000],
});

export const e2eLatency = new client.Histogram({
  name: 'jarvis_e2e_latency_ms',
  help: 'End-to-end speech-to-speech latency in milliseconds',
  buckets: [200, 500, 1000, 2000, 3000, 5000],
});

// === Audio Quality Metrics ===

export const audioInputLevel = new client.Histogram({
  name: 'jarvis_audio_input_rms',
  help: 'Input audio RMS level (0-1 scale)',
  buckets: [0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5],
});

export const audioClippingCounter = new client.Counter({
  name: 'jarvis_audio_clipping_total',
  help: 'Total clipped audio samples detected',
});

export const audioBufferUnderruns = new client.Counter({
  name: 'jarvis_audio_buffer_underruns_total',
  help: 'Total playback buffer underrun events',
});

export const audioJitter = new client.Histogram({
  name: 'jarvis_audio_jitter_ms',
  help: 'Inter-arrival jitter of audio packets in milliseconds',
  buckets: [1, 5, 10, 20, 50, 100, 200],
});

export const networkRtt = new client.Histogram({
  name: 'jarvis_network_rtt_ms',
  help: 'WebSocket round-trip time in milliseconds',
  buckets: [5, 10, 20, 50, 100, 200, 500],
});

// === Operational Metrics ===

export const bargeInCounter = new client.Counter({
  name: 'jarvis_barge_in_total',
  help: 'Total number of barge-in events',
});

export const toolCallCounter = new client.Counter({
  name: 'jarvis_tool_calls_total',
  help: 'Total number of tool calls',
  labelNames: ['tool_name', 'success'],
});

export const toolCallLatency = new client.Histogram({
  name: 'jarvis_tool_call_latency_ms',
  help: 'Tool execution latency in milliseconds',
  labelNames: ['tool_name'],
  buckets: [50, 100, 200, 500, 1000, 2000, 5000],
});

export const endpointingCounter = new client.Counter({
  name: 'jarvis_endpointing_total',
  help: 'Endpointing events',
  labelNames: ['signal_type'],
});

export const activeSessionsGauge = new client.Gauge({
  name: 'jarvis_active_sessions',
  help: 'Number of active voice sessions',
});

export const ttsChunksGenerated = new client.Counter({
  name: 'jarvis_tts_chunks_total',
  help: 'Total TTS audio chunks generated',
});

export const llmTokensUsed = new client.Counter({
  name: 'jarvis_llm_tokens_total',
  help: 'Total LLM tokens consumed',
  labelNames: ['direction'], // 'input' or 'output'
});

// Truth & grounding metrics
export const groundedResponses = new client.Counter({
  name: 'jarvis_grounded_responses_total',
  help: 'Responses backed by tool evidence',
});

export const ungroundedResponses = new client.Counter({
  name: 'jarvis_ungrounded_responses_total',
  help: 'Responses without tool evidence (may contain factual claims)',
});

export const preferenceViolations = new client.Counter({
  name: 'jarvis_preference_violations_total',
  help: 'Responses that violated user preferences',
});

export async function getMetrics(): Promise<string> {
  return client.register.metrics();
}

export const register = client.register;
