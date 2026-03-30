# Product Context

## Why This Project Exists
Built as a technical demonstration for Frontier Audio — a company focused on real-time audio AI. The project proves deep understanding of audio engineering, real-time systems, and production software.

## Problems It Solves
1. **Voice assistants that guess**: Jarvis only answers from tool evidence, never fabricates
2. **Slow response times**: Per-stage latency budget ensures every millisecond is tracked
3. **Clunky interruption**: Barge-in is a first-class state machine transition, not a hack
4. **No audio awareness**: AGC, spectral analysis, jitter buffering, noise floor estimation
5. **Forgotten context**: pgvector semantic memory persists across sessions

## User Experience
- Open browser → auto-connects → type or speak → get grounded answers with voice output
- Three input modes: Text (no API needed), Browser Speech (no API needed), Deepgram (streaming STT)
- `/commands` system: /help, /verify, /clear, /tools, /status, /demo
- Audio Health Panel: real-time FFT, AGC metrics, network RTT, jitter
- Welcome overlay with guided onboarding

## How It Should Feel
Like talking to Tony Stark's Jarvis — calm confidence, natural phrasing, dry humor when appropriate. Never robotic. Never verbose. Always grounded in facts.
