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

export class PlaybackManager {
  private audioContext: AudioContext;
  private gainNode: GainNode;
  private nextPlayTime = 0;
  private playing = false;
  private activeSources: AudioBufferSourceNode[] = [];
  private packetsReceived = 0;
  private underruns = 0;

  constructor() {
    this.audioContext = new AudioContext();
    this.gainNode = this.audioContext.createGain();
    this.gainNode.gain.value = 1.0;
    this.gainNode.connect(this.audioContext.destination);
    console.log('[Playback] AudioContext created, sampleRate:', this.audioContext.sampleRate, 'state:', this.audioContext.state);
  }

  async resume() {
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
      console.log('[Playback] AudioContext resumed');
    }
  }

  enqueue(pcmData: ArrayBuffer, header?: AudioFrameHeader) {
    if (pcmData.byteLength === 0) return;
    this.packetsReceived++;

    const sourceSampleRate = header?.sampleRate ?? 24000;
    const float32 = pcm16ToFloat32(pcmData, sourceSampleRate);

    if (float32.length === 0) return;

    const audioBuffer = this.audioContext.createBuffer(1, float32.length, sourceSampleRate);
    audioBuffer.getChannelData(0).set(float32);

    // If AudioContext is suspended, resume it first then schedule
    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume().then(() => {
        this.scheduleBuffer(audioBuffer);
      });
    } else {
      this.scheduleBuffer(audioBuffer);
    }
  }

  private scheduleBuffer(audioBuffer: AudioBuffer) {
    const now = this.audioContext.currentTime;

    // Detect underrun
    if (this.playing && this.nextPlayTime > 0 && this.nextPlayTime < now) {
      this.underruns++;
    }

    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.gainNode);

    const startTime = Math.max(now, this.nextPlayTime);
    source.start(startTime);
    this.nextPlayTime = startTime + audioBuffer.duration;

    this.activeSources.push(source);
    this.playing = true;

    source.onended = () => {
      const idx = this.activeSources.indexOf(source);
      if (idx >= 0) this.activeSources.splice(idx, 1);
      if (this.activeSources.length === 0) {
        this.playing = false;
      }
    };
  }

  stop() {
    for (const source of this.activeSources) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    this.activeSources = [];
    this.nextPlayTime = 0;
    this.playing = false;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getContext(): AudioContext {
    return this.audioContext;
  }

  getMetrics(): PlaybackMetrics {
    const scheduledRemaining = Math.max(0, (this.nextPlayTime - this.audioContext.currentTime) * 1000);
    return {
      bufferDepthMs: Math.round(scheduledRemaining),
      jitterMs: 0,
      underruns: this.underruns,
      overruns: 0,
      packetsReceived: this.packetsReceived,
      packetsDropped: 0,
    };
  }
}
