# Tech Context

## Stack
- **Runtime**: Node.js 20+ (ES modules)
- **Language**: TypeScript (strict mode, zero compile errors)
- **Frontend**: React 19 + Vite 6
- **Backend**: Raw `ws` WebSocket server (no Socket.IO overhead)
- **LLM**: Anthropic Claude API (Sonnet 4.5) with streaming + tool use
- **STT**: Deepgram Nova-3 (streaming, interim results, UtteranceEnd)
- **TTS**: ElevenLabs WebSocket API (streaming, chunk_length_schedule)
- **Database**: PostgreSQL 16 + pgvector (semantic memory)
- **Cache**: Redis 7 (Data API freshness, GitHub ETag cache)
- **Monorepo**: npm workspaces (shared/, server/, client/)
- **Testing**: Vitest (86 tests)
- **Logging**: Pino (JSON in prod, pretty in dev)
- **Metrics**: prom-client (Prometheus)
- **Build**: Docker multi-stage

## Key Dependencies
- `@anthropic-ai/sdk` — Claude streaming + tool use
- `@deepgram/sdk` — Streaming STT
- `@octokit/rest` — GitHub API with ETag caching
- `ws` — WebSocket server
- `pg` + `pgvector` — PostgreSQL + vector search
- `ioredis` — Redis client
- `knex` — SQL migrations
- `zod` — Config validation
- `pino` — Structured logging

## Architecture Decisions
1. **Single WebSocket** with binary frame protocol (0x00=JSON, 0x01=audio with 12-byte header)
2. **Per-service mock/real switching** — each of STT/LLM/TTS independently picks mock or real based on API key
3. **Sentence-boundary TTS chunking** — buffers until `.!?` + space for natural prosody
4. **Dual endpointing** — 300ms silence + 1000ms UtteranceEnd for noisy environments
5. **Audio frame protocol** — versioned header with codec, sample rate, seq number, timestamp
6. **Adaptive jitter buffer** — EWMA-based, 2x estimated jitter, 50-500ms range
7. **ReAct agent loop** — Claude autonomously chains tool calls (max 10 iterations)

## Ports (Development)
- Server: 3001
- Client: 5173
- PostgreSQL: 5433
- Redis: 6380
