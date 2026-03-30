import { EventEmitter } from 'events';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('endpointing');

// Dual-signal endpointing:
// 1. Deepgram's built-in endpointing (silence-based, ~300ms)
// 2. UtteranceEnd (word-timing gaps, ~1000ms) — robust in noisy environments
//
// The pipeline uses UtteranceEnd as the primary trigger for advancing
// to PROCESSING, since it's more reliable under noise.

export interface EndpointingMetrics {
  endpointingTriggered: number;
  utteranceEndTriggered: number;
  avgEndpointingDelayMs: number;
  avgUtteranceEndDelayMs: number;
  noiseRejections: number;
}

export class EndpointingTracker extends EventEmitter {
  private metrics: EndpointingMetrics = {
    endpointingTriggered: 0,
    utteranceEndTriggered: 0,
    avgEndpointingDelayMs: 0,
    avgUtteranceEndDelayMs: 0,
    noiseRejections: 0,
  };

  private lastSpeechEndAt: number | null = null;
  private endpointingDelays: number[] = [];
  private utteranceEndDelays: number[] = [];

  recordSpeechEnd() {
    this.lastSpeechEndAt = Date.now();
  }

  recordEndpointing() {
    this.metrics.endpointingTriggered++;
    if (this.lastSpeechEndAt) {
      const delay = Date.now() - this.lastSpeechEndAt;
      this.endpointingDelays.push(delay);
      this.metrics.avgEndpointingDelayMs = avg(this.endpointingDelays);
    }
    this.emit('endpointing');
  }

  recordUtteranceEnd() {
    this.metrics.utteranceEndTriggered++;
    if (this.lastSpeechEndAt) {
      const delay = Date.now() - this.lastSpeechEndAt;
      this.utteranceEndDelays.push(delay);
      this.metrics.avgUtteranceEndDelayMs = avg(this.utteranceEndDelays);
      this.lastSpeechEndAt = null;
    }
    this.emit('utterance_end');
  }

  recordNoiseRejection() {
    this.metrics.noiseRejections++;
    log.debug({ noiseRejections: this.metrics.noiseRejections }, 'Noise rejection');
  }

  getMetrics(): EndpointingMetrics {
    return { ...this.metrics };
  }
}

function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
}
