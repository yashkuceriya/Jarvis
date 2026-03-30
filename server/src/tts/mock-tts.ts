import { EventEmitter } from 'events';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('mock-tts');

// Simulates ElevenLabs TTS for demo/testing without an API key.
// Generates silence PCM audio chunks with realistic timing to exercise
// the full playback pipeline on the client.

const SAMPLE_RATE = 24000; // 24kHz PCM
const BYTES_PER_SAMPLE = 2; // 16-bit
const CHUNK_DURATION_MS = 100; // 100ms audio chunks
const CHUNK_SAMPLES = Math.floor(SAMPLE_RATE * CHUNK_DURATION_MS / 1000);
const CHUNK_BYTES = CHUNK_SAMPLES * BYTES_PER_SAMPLE;

export class MockTTSClient extends EventEmitter {
  private connected = false;
  private generating = false;
  private pendingText = '';
  private generateTimer: ReturnType<typeof setTimeout> | null = null;

  async connect(): Promise<void> {
    this.connected = true;
    log.info('Mock TTS connected (demo mode)');
  }

  sendText(text: string): void {
    if (!this.connected) return;
    this.pendingText += text;

    // Start generating audio if not already
    if (!this.generating) {
      this.startGeneration();
    }
  }

  flush(): void {
    if (!this.connected) return;
    // Generate remaining audio for any pending text
    if (this.pendingText.length > 0) {
      this.startGeneration();
    }
  }

  private startGeneration() {
    if (this.generating) return;
    this.generating = true;

    const text = this.pendingText;
    this.pendingText = '';

    // Estimate duration: ~80ms per word
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const estimatedDurationMs = Math.max(wordCount * 80, 200);
    const chunkCount = Math.ceil(estimatedDurationMs / CHUNK_DURATION_MS);

    let sent = 0;
    const sendChunk = () => {
      if (!this.connected || sent >= chunkCount) {
        this.generating = false;
        if (this.pendingText.length > 0) {
          this.startGeneration(); // Process remaining text
        } else {
          this.emit('done');
        }
        return;
      }

      // Generate a sine wave tone so the client actually hears something
      const chunk = Buffer.alloc(CHUNK_BYTES);
      const freq = 220 + Math.sin(sent * 0.5) * 50; // Gentle modulation
      for (let i = 0; i < CHUNK_SAMPLES; i++) {
        const t = (sent * CHUNK_SAMPLES + i) / SAMPLE_RATE;
        const sample = Math.floor(Math.sin(2 * Math.PI * freq * t) * 800); // Low volume
        chunk.writeInt16LE(sample, i * 2);
      }

      this.emit('audio', chunk);
      sent++;

      this.generateTimer = setTimeout(sendChunk, CHUNK_DURATION_MS * 0.8); // Slightly faster than real-time
    };

    // First chunk after a small "processing" delay
    setTimeout(sendChunk, 50);
  }

  cancel(): void {
    this.connected = false;
    this.generating = false;
    this.pendingText = '';
    if (this.generateTimer) {
      clearTimeout(this.generateTimer);
      this.generateTimer = null;
    }
  }

  close(): void {
    this.cancel();
  }
}
