# Project Brief: Jarvis Real-Time Voice Assistant

## Overview
Jarvis is a production-grade, real-time voice assistant engineered for frontier-audio-grade performance. Built as a submission for **Frontier Audio** — demonstrating deep systems thinking across audio engineering, latency optimization, and tool-grounded intelligence.

## Core Requirements (from PRD)
1. **Cadence SLO**: Never leave users in silence — 800ms working cue timer
2. **Latency SLO**: Sub-second Speech End → First Audio Byte target
3. **Truth SLO**: Only assert facts grounded in tool outputs — refuse when evidence unavailable
4. **Interruptibility SLO**: Barge-in stops TTS, cancels LLM, preserves context

## Target Audience
- Frontier Audio evaluation team
- Frontline operational users who need fast, accurate, voice-first interaction

## Success Criteria
- Full voice pipeline: STT → LLM (with tools) → TTS
- Per-stage latency tracking with P50/P95
- Barge-in as first-class state transition
- Tool-grounded truth contract with evidence mapping
- Persistent memory across sessions
- Production-ready deployment (Docker, health probes, graceful shutdown)
