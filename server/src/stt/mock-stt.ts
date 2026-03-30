import { EventEmitter } from 'events';
import type { TranscriptResult } from './deepgram-client.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('mock-stt');

// Simulates Deepgram STT behavior for demo/testing without an API key.
// Detects audio energy in incoming PCM to simulate speech detection,
// then returns canned transcripts after a realistic delay.

const DEMO_UTTERANCES = [
  'Hello Jarvis, how are you today?',
  'What pull requests are open on the main repo?',
  'Tell me about the latest deployment status.',
  'What do you remember about me?',
  'Remember that I prefer dark mode.',
  'What changed since yesterday?',
];

export class MockSTT extends EventEmitter {
  private connected = false;
  private speechTimer: ReturnType<typeof setTimeout> | null = null;
  private utteranceIndex = 0;
  private audioChunkCount = 0;
  private hasSpeech = false;

  async connect(): Promise<void> {
    this.connected = true;
    log.info('Mock STT connected (demo mode)');
  }

  send(audio: Buffer): void {
    if (!this.connected) return;
    this.audioChunkCount++;

    // Detect "speech" by checking if audio has energy (non-silent PCM)
    let energy = 0;
    for (let i = 0; i < audio.length - 1; i += 2) {
      const sample = audio.readInt16LE(i);
      energy += Math.abs(sample);
    }
    const avgEnergy = energy / (audio.length / 2);

    if (avgEnergy > 500 && !this.hasSpeech) {
      // Speech detected
      this.hasSpeech = true;
      this.emit('speech_started');

      const utterance = DEMO_UTTERANCES[this.utteranceIndex % DEMO_UTTERANCES.length];
      this.utteranceIndex++;

      // Simulate interim results
      const words = utterance.split(' ');
      let partialDelay = 100;

      for (let i = 1; i <= words.length; i++) {
        const partial = words.slice(0, i).join(' ');
        const isFinal = i === words.length;

        setTimeout(() => {
          if (!this.connected) return;
          const result: TranscriptResult = {
            text: partial,
            isFinal,
            confidence: isFinal ? 0.98 : 0.85,
            words: isFinal ? words.map((w, idx) => ({
              word: w, start: idx * 0.3, end: (idx + 1) * 0.3,
            })) : undefined,
          };
          this.emit('transcript', result);
        }, partialDelay);

        partialDelay += 80 + Math.random() * 120;
      }

      // Simulate utterance end after all words
      setTimeout(() => {
        if (!this.connected) return;
        this.hasSpeech = false;
        this.emit('utterance_end');
      }, partialDelay + 300);

    } else if (avgEnergy <= 100 && this.hasSpeech) {
      // Reset after silence
      // The utterance_end timer handles the transition
    }
  }

  close(): void {
    this.connected = false;
    if (this.speechTimer) {
      clearTimeout(this.speechTimer);
      this.speechTimer = null;
    }
  }
}
