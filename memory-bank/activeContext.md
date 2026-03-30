# Active Context

## Current State
Project is feature-complete and production-hardened. All critical PRD requirements met (33/42 DONE, 6 PARTIAL, 3 MISSING — the 3 missing are explicitly optional/future features from the PRD).

## What Was Just Completed
- Production readiness: Dockerfile, docker-compose.production.yml, graceful shutdown, CORS, health probes
- Audio engineering: AGC, spectral analyzer, adaptive jitter buffer, audio frame protocol with headers
- Truth enforcement: TruthGuard.checkGrounding(), grounded/ungrounded Prometheus metrics
- Demo scenario: /demo command with 7-step guided shift handoff
- Bug fixes: TTS stuck state, safety timeouts, listener cleanup, JSON parse safety

## What's Working
- Real Claude + real ElevenLabs TTS (with text input, no Deepgram needed)
- 12 tools (GitHub, Data API, Memory) with ReAct agent loop
- 86 unit tests passing, zero compile errors
- PostgreSQL + Redis running via Docker
- Premium UI with glassmorphism, animated orb, spectral analyzer
- Commands: /help, /verify, /clear, /tools, /status, /demo
- Auto-reconnect with exponential backoff

## Known Gaps (Acceptable for MVP)
- Wake word detection (placeholder hook, needs ONNX model)
- Code understanding/repo indexing (search-only, no semantic index)
- Multimodal image input (future path)
- Deepgram is down — using text input + browser Speech API as alternatives

## API Keys Configured
- ANTHROPIC_API_KEY: ✓
- ELEVENLABS_API_KEY: ✓
- OPENAI_API_KEY: ✓ (for embeddings)
- GITHUB_TOKEN: ✓
- DEEPGRAM_API_KEY: ✗ (service down)

## Important: Exposed Keys
The .env file was accidentally committed to git history. ALL keys need to be revoked and regenerated before any public deployment.
