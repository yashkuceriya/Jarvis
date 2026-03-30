import { pcm16ToFloat32 } from '../lib/audio-utils';
import type { AudioFrameHeader } from '../lib/ws-protocol';

export interface PlaybackMetrics {
  bufferDepthMs: number;
  jitterMs: number;
  underruns: number;
  overruns: number;
  packetsReceived: number;
  packetsDropped: number;
}

// Min/max target buffer depth in milliseconds
const MIN_BUFFER_DEPTH_MS = 50;
const MAX_BUFFER_DEPTH_MS = 500;
// Jitter smoothing factor (EWMA alpha)
const JITTER_ALPHA = 0.1;

interface BufferedPacket {
  seqNum: number;
  audioBuffer: AudioBuffer;
  receivedAt: number;
}

export class PlaybackManager {
  private audioContext: AudioContext;
  private gainNode: GainNode;
  private nextPlayTime = 0;
  private playing = false;
  private activeSources: AudioBufferSourceNode[] = [];

  // Adaptive jitter buffer state
  private jitterBuffer: BufferedPacket[] = [];
  private targetBufferDepthMs: number = MIN_BUFFER_DEPTH_MS;
  private estimatedJitterMs: number = 0;
  private lastArrivalTime: number = 0;
  private lastInterArrival: number = 0;

  // Sequence tracking
  private expectedSeqNum: number = -1;

  // Metrics counters
  private underruns: number = 0;
  private overruns: number = 0;
  private packetsReceived: number = 0;
  private packetsDropped: number = 0;

  // Scheduling
  private drainScheduled = false;

  private resumePromise: Promise<void> | null = null;

  constructor() {
    // Don't force sampleRate — let browser pick native rate, we'll resample
    this.audioContext = new AudioContext();
    this.gainNode = this.audioContext.createGain();
    this.gainNode.connect(this.audioContext.destination);
    console.log('[PlaybackManager] Created AudioContext, native sampleRate:', this.audioContext.sampleRate, 'state:', this.audioContext.state);
  }

  async resume() {
    if (this.audioContext.state === 'suspended') {
      if (!this.resumePromise) {
        this.resumePromise = this.audioContext.resume().then(() => {
          console.log('[PlaybackManager] AudioContext resumed, state:', this.audioContext.state);
          this.resumePromise = null;
        }).catch(err => {
          console.error('[PlaybackManager] Failed to resume AudioContext:', err);
          this.resumePromise = null;
        });
      }
      await this.resumePromise;
    }
  }

  /**
   * Enqueue an audio packet with its frame header for adaptive buffering.
   * Falls back to simple scheduling if no header is provided.
   */
  enqueue(pcmData: ArrayBuffer, header?: AudioFrameHeader) {
    this.packetsReceived++;

    if (pcmData.byteLength === 0) return;

    // Auto-resume on first audio (non-blocking — buffers will queue)
    if (this.audioContext.state === 'suspended') {
      this.resume();
    }

    const now = performance.now();

    // Track inter-arrival jitter using EWMA
    if (this.lastArrivalTime > 0) {
      const interArrival = now - this.lastArrivalTime;
      const jitterSample = Math.abs(interArrival - this.lastInterArrival);
      this.estimatedJitterMs =
        this.estimatedJitterMs * (1 - JITTER_ALPHA) + jitterSample * JITTER_ALPHA;
      this.lastInterArrival = interArrival;

      // Update target buffer depth: 2x estimated jitter, clamped
      this.targetBufferDepthMs = Math.max(
        MIN_BUFFER_DEPTH_MS,
        Math.min(MAX_BUFFER_DEPTH_MS, this.estimatedJitterMs * 2),
      );
    } else {
      this.lastInterArrival = 0;
    }
    this.lastArrivalTime = now;

    // Convert PCM to AudioBuffer
    const sourceSampleRate = header?.sampleRate ?? 24000;
    const float32 = pcm16ToFloat32(pcmData, sourceSampleRate);

    // Create buffer at the SOURCE sample rate — Web Audio will resample on playback
    const audioBuffer = this.audioContext.createBuffer(1, float32.length, sourceSampleRate);
    audioBuffer.getChannelData(0).set(float32);

    const seqNum = header?.seqNum ?? this.packetsReceived;

    // Detect out-of-order/dropped packets via sequence number
    if (this.expectedSeqNum >= 0 && header) {
      if (seqNum < this.expectedSeqNum) {
        // Out-of-order late packet -- drop it
        this.packetsDropped++;
        return;
      }
      if (seqNum > this.expectedSeqNum) {
        // Gap detected -- packets were dropped in transit
        const gap = seqNum - this.expectedSeqNum;
        this.packetsDropped += gap;
      }
    }
    this.expectedSeqNum = seqNum + 1;

    // Insert into jitter buffer sorted by seqNum
    const packet: BufferedPacket = { seqNum, audioBuffer, receivedAt: now };
    this.insertSorted(packet);

    // Check for overrun: if buffer is too deep, drop oldest packets
    this.trimOverflow();

    // Schedule drain if not already scheduled
    if (!this.drainScheduled) {
      this.drainScheduled = true;
      this.scheduleDrain();
    }
  }

  private insertSorted(packet: BufferedPacket) {
    // Most packets arrive in order, so check end first
    if (
      this.jitterBuffer.length === 0 ||
      packet.seqNum > this.jitterBuffer[this.jitterBuffer.length - 1].seqNum
    ) {
      this.jitterBuffer.push(packet);
      return;
    }
    // Binary insert for out-of-order packets
    let lo = 0;
    let hi = this.jitterBuffer.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.jitterBuffer[mid].seqNum < packet.seqNum) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    this.jitterBuffer.splice(lo, 0, packet);
  }

  private trimOverflow() {
    // Calculate current buffer duration in ms
    let totalDurationMs = 0;
    for (const pkt of this.jitterBuffer) {
      totalDurationMs += pkt.audioBuffer.duration * 1000;
    }

    // If buffer exceeds max, drop oldest packets until within bounds
    while (totalDurationMs > MAX_BUFFER_DEPTH_MS && this.jitterBuffer.length > 1) {
      const dropped = this.jitterBuffer.shift()!;
      totalDurationMs -= dropped.audioBuffer.duration * 1000;
      this.overruns++;
    }
  }

  private scheduleDrain() {
    // Calculate current buffer duration
    let bufferDurationMs = 0;
    for (const pkt of this.jitterBuffer) {
      bufferDurationMs += pkt.audioBuffer.duration * 1000;
    }

    // If we have enough buffered data (at or above target), drain immediately
    if (bufferDurationMs >= this.targetBufferDepthMs || this.jitterBuffer.length > 0) {
      this.drainBuffer();
    }

    this.drainScheduled = false;
  }

  private drainBuffer() {
    if (this.audioContext.state !== 'running') {
      console.warn('[PlaybackManager] drainBuffer called but AudioContext state:', this.audioContext.state);
      // Re-schedule drain for when context is ready
      setTimeout(() => {
        if (this.jitterBuffer.length > 0) this.drainBuffer();
      }, 100);
      return;
    }
    const now = this.audioContext.currentTime;

    // Detect underrun: if nextPlayTime is in the past and we had been playing,
    // that means there was a silence gap
    if (this.playing && this.nextPlayTime > 0 && this.nextPlayTime < now) {
      this.underruns++;
    }

    while (this.jitterBuffer.length > 0) {
      const packet = this.jitterBuffer.shift()!;
      const source = this.audioContext.createBufferSource();
      source.buffer = packet.audioBuffer;
      source.connect(this.gainNode);

      const startTime = Math.max(now, this.nextPlayTime);
      source.start(startTime);
      this.nextPlayTime = startTime + packet.audioBuffer.duration;

      this.activeSources.push(source);
      source.onended = () => {
        const idx = this.activeSources.indexOf(source);
        if (idx >= 0) this.activeSources.splice(idx, 1);
        if (this.activeSources.length === 0 && this.jitterBuffer.length === 0) {
          this.playing = false;
        }
      };

      this.playing = true;
    }
  }

  stop() {
    for (const source of this.activeSources) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    this.activeSources = [];
    this.jitterBuffer = [];
    this.nextPlayTime = 0;
    this.playing = false;
    this.drainScheduled = false;
    // Reset sequence tracking for next playback session
    this.expectedSeqNum = -1;
    this.lastArrivalTime = 0;
    this.lastInterArrival = 0;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getContext(): AudioContext {
    return this.audioContext;
  }

  getMetrics(): PlaybackMetrics {
    // Calculate current buffer depth
    let bufferDepthMs = 0;
    for (const pkt of this.jitterBuffer) {
      bufferDepthMs += pkt.audioBuffer.duration * 1000;
    }
    // Also include scheduled-but-not-yet-played audio
    const scheduledRemaining =
      Math.max(0, (this.nextPlayTime - this.audioContext.currentTime) * 1000);
    bufferDepthMs += scheduledRemaining;

    return {
      bufferDepthMs: Math.round(bufferDepthMs * 100) / 100,
      jitterMs: Math.round(this.estimatedJitterMs * 100) / 100,
      underruns: this.underruns,
      overruns: this.overruns,
      packetsReceived: this.packetsReceived,
      packetsDropped: this.packetsDropped,
    };
  }
}
