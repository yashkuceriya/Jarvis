import { EventEmitter } from 'events';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('local-tts');

const LOCAL_TTS_URL = process.env.LOCAL_TTS_URL || 'http://127.0.0.1:5757';
const VOICE = process.env.LOCAL_TTS_VOICE || 'en-US-GuyNeural';
const CHUNK_SIZE = 4800; // 100ms of 24kHz 16-bit mono

/**
 * Local TTS client — sends each sentence to edge-tts independently
 * so audio starts playing as soon as the first sentence is ready.
 */
export class LocalTTSClient extends EventEmitter {
  private connected = false;
  private doneFired = false;
  private aborted = false;
  private queue: string[] = [];
  private processing = false;
  private flushed = false;

  async connect(): Promise<void> {
    this.connected = true;
    this.doneFired = false;
    this.aborted = false;
    this.flushed = false;
    this.queue = [];

    try {
      const res = await fetch(`${LOCAL_TTS_URL}/health`);
      if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
      log.info('Local TTS connected (edge-tts)');
    } catch (err: any) {
      log.warn({ err: err.message }, 'Local TTS server not available');
    }
  }

  sendText(text: string): void {
    if (!this.connected || this.aborted) return;
    // Each call from text-chunker is already a sentence — queue it immediately
    this.queue.push(text);
    this.processQueue();
  }

  flush(): void {
    if (!this.connected || this.aborted) return;
    this.flushed = true;
    if (!this.processing && this.queue.length === 0) {
      this.emitDone();
    }
  }

  private async processQueue(): Promise<void> {
    if (this.processing || this.aborted) return;

    const text = this.queue.shift();
    if (!text) {
      if (this.flushed) this.emitDone();
      return;
    }

    this.processing = true;

    try {
      const res = await fetch(`${LOCAL_TTS_URL}/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: VOICE }),
      });

      if (!res.ok) throw new Error(`TTS failed: ${res.status}`);

      const arrayBuffer = await res.arrayBuffer();
      const pcm = Buffer.from(arrayBuffer);

      if (this.aborted) return;

      log.info({ textLen: text.length, audioBytes: pcm.length }, 'TTS sentence ready');

      for (let offset = 0; offset < pcm.length; offset += CHUNK_SIZE) {
        if (this.aborted) return;
        this.emit('audio', pcm.subarray(offset, Math.min(offset + CHUNK_SIZE, pcm.length)));
      }
    } catch (err: any) {
      log.error({ err: err.message }, 'Local TTS error');
    } finally {
      this.processing = false;
    }

    // Process next sentence
    if (!this.aborted) this.processQueue();
  }

  private emitDone() {
    if (!this.doneFired) {
      this.doneFired = true;
      this.emit('done');
    }
  }

  cancel(): void {
    this.aborted = true;
    this.connected = false;
    this.queue = [];
  }

  close(): void {
    this.flush();
  }
}
