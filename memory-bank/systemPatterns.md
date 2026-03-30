# System Patterns

## State Machine (6 states, 18 transitions)
```
IDLE → LISTENING_PASSIVE → LISTENING_ACTIVE → PROCESSING → SPEAKING → LISTENING_PASSIVE
                                                                ↓
                                                          CANCELLING (barge-in)
```
- Working cue fires at 800ms in PROCESSING
- Barge-in from PROCESSING or SPEAKING → CANCELLING → context preserved with [interrupted]
- Text input force-resets stuck states before processing

## Pipeline Flow
```
Audio/Text Input → STT (Deepgram/Mock/Browser) → Transcript Buffer → State Machine
    → LLM (Claude/Mock) with ReAct tool loop → Text Chunker → TTS (ElevenLabs/Mock)
    → Audio Frame Protocol → Client Playback (Adaptive Jitter Buffer)
```

## Audio Engineering
- **Capture**: AudioWorklet → AGC (-18 dBFS target) → clipping detection → noise floor estimation → PCM encoding
- **Transport**: Binary frame with 12-byte header (version, codec, sampleRate, seqNum, timestamp)
- **Playback**: Adaptive jitter buffer (EWMA) → sequence tracking → gap-free scheduling via AudioContext.currentTime

## Tool System
- Registry pattern: tools register at startup with name, schema, handler, timeout
- ReAct loop in tool-runner.ts: stream LLM → detect tool_use → execute → append result → re-stream
- Truth guard: evidence tracking per tool call, grounding validation, preference violation check
- Prometheus metrics: grounded vs ungrounded response counters

## Memory Tiers
1. **Conversation store** (PostgreSQL) — immutable append-only log
2. **Semantic memory** (pgvector) — embeddings with cosine similarity search
3. **Preferences** (PostgreSQL) — priority-ordered rules enforced in prompt

## Error Recovery
- Auto-reconnect WebSocket with exponential backoff (1s→2s→4s→8s→10s)
- TTS safety timeout (15s) forces state recovery if done event never fires
- Old TTS listeners cleaned up before creating new connection
- processTextInput force-resets stuck SPEAKING/PROCESSING states
- Graceful shutdown: drain WS → close DB → 15s force exit

## File Organization
```
server/src/orchestrator/  — State machine, pipeline, barge-in, session
server/src/stt/           — Deepgram + mock + endpointing
server/src/llm/           — Claude + mock + tool runner + truth guard + prompt
server/src/tts/           — ElevenLabs + mock + text chunker
server/src/tools/         — Registry, GitHub (6), Data API (2), Memory (3), Commands (6)
server/src/memory/        — Conversation store, semantic memory, embeddings, preferences
server/src/api/           — REST routes
server/src/db/            — PostgreSQL, Redis, migrations (5)
server/src/observability/ — Latency tracker, Prometheus metrics, Pino logger
client/src/components/    — VoiceOrb, TranscriptPane, AudioHealthPanel, SpectralAnalyzer, etc.
client/src/hooks/         — useWebSocket, useAudioCapture, useWebSpeech, useBargeIn, etc.
client/src/audio/         — AudioWorklet, playback manager, working cue
```
