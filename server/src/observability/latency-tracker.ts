import type { LatencyReportMessage } from '@jarvis/shared';
import { createChildLogger } from './logger.js';

const log = createChildLogger('latency');

export interface LatencyBudget {
  // Core pipeline stages
  audioReceivedAt?: number;    // When audio frame arrived at server
  speechEndAt?: number;        // When VAD/endpointing detected speech end
  sttCompleteAt?: number;      // When STT returned final transcript
  llmRequestAt?: number;       // When Claude API request was sent
  llmFirstTokenAt?: number;    // When first token arrived from Claude
  llmDoneAt?: number;          // When Claude finished generating
  toolStartAt?: number;        // When first tool call started
  toolDoneAt?: number;         // When last tool call completed
  ttsRequestAt?: number;       // When first text sent to TTS
  ttsFirstChunkAt?: number;    // When first audio chunk from TTS
  ttsDoneAt?: number;          // When TTS finished generating
}

// Rolling statistics for P50/P95 calculation
interface LatencyStats {
  samples: number[];
  maxSamples: number;
}

export class LatencyTracker {
  private budget: LatencyBudget = {};
  private history: Map<string, LatencyStats> = new Map();

  reset() {
    this.budget = {};
  }

  // --- Core pipeline marks ---
  markAudioReceived()  { this.budget.audioReceivedAt = Date.now(); }
  markSpeechEnd()      { this.budget.speechEndAt = Date.now(); }
  markSttComplete()    { this.budget.sttCompleteAt = Date.now(); }
  markLlmRequest()     { this.budget.llmRequestAt = Date.now(); }
  markLlmFirstToken()  { this.budget.llmFirstTokenAt = Date.now(); }
  markLlmDone()        { this.budget.llmDoneAt = Date.now(); }
  markToolStart()      { this.budget.toolStartAt = this.budget.toolStartAt || Date.now(); }
  markToolDone()       { this.budget.toolDoneAt = Date.now(); }
  markTtsRequest()     { this.budget.ttsRequestAt = Date.now(); }
  markTtsFirstChunk()  { this.budget.ttsFirstChunkAt = Date.now(); }
  markTtsDone()        { this.budget.ttsDoneAt = Date.now(); }

  getReport(): LatencyReportMessage | null {
    const b = this.budget;
    if (!b.speechEndAt) return null;

    const sttMs = b.sttCompleteAt && b.speechEndAt ? b.sttCompleteAt - b.speechEndAt : 0;
    const llmTtftMs = b.llmFirstTokenAt && b.sttCompleteAt ? b.llmFirstTokenAt - b.sttCompleteAt : 0;
    const ttsFirstChunkMs = b.ttsFirstChunkAt && b.llmFirstTokenAt ? b.ttsFirstChunkAt - b.llmFirstTokenAt : 0;
    const totalMs = b.ttsFirstChunkAt ? b.ttsFirstChunkAt - b.speechEndAt : 0;

    // Record in rolling history for percentile calculation
    this.recordSample('stt', sttMs);
    this.recordSample('llm_ttft', llmTtftMs);
    this.recordSample('tts_first', ttsFirstChunkMs);
    this.recordSample('e2e', totalMs);

    const report: LatencyReportMessage = {
      type: 'latency',
      sttMs,
      llmTtftMs,
      ttsFirstChunkMs,
      totalMs,
    };

    // Detailed breakdown log
    const breakdown: string[] = [];
    if (b.audioReceivedAt && b.speechEndAt) breakdown.push(`capture→endpoint:${b.speechEndAt - b.audioReceivedAt}ms`);
    breakdown.push(`STT:${sttMs}ms`);
    if (b.toolStartAt && b.toolDoneAt) breakdown.push(`tools:${b.toolDoneAt - b.toolStartAt}ms`);
    breakdown.push(`LLM-TTFT:${llmTtftMs}ms`);
    if (b.llmDoneAt && b.llmFirstTokenAt) breakdown.push(`LLM-gen:${b.llmDoneAt - b.llmFirstTokenAt}ms`);
    breakdown.push(`TTS-first:${ttsFirstChunkMs}ms`);
    breakdown.push(`E2E:${totalMs}ms`);

    log.info({ ...report, breakdown: breakdown.join(' | ') }, `Latency: ${breakdown.join(' | ')}`);
    return report;
  }

  // Extended report for /status command
  getDetailedStats(): Record<string, { p50: number; p95: number; samples: number }> {
    const result: Record<string, { p50: number; p95: number; samples: number }> = {};
    for (const [key, stats] of this.history) {
      if (stats.samples.length === 0) continue;
      const sorted = [...stats.samples].sort((a, b) => a - b);
      result[key] = {
        p50: sorted[Math.floor(sorted.length * 0.5)] || 0,
        p95: sorted[Math.floor(sorted.length * 0.95)] || 0,
        samples: sorted.length,
      };
    }
    return result;
  }

  private recordSample(key: string, value: number) {
    if (value <= 0) return;
    let stats = this.history.get(key);
    if (!stats) {
      stats = { samples: [], maxSamples: 100 };
      this.history.set(key, stats);
    }
    stats.samples.push(value);
    if (stats.samples.length > stats.maxSamples) {
      stats.samples.shift();
    }
  }
}
