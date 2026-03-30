import { EventEmitter } from 'events';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('local-tts');

const LOCAL_TTS_URL = process.env.LOCAL_TTS_URL || 'http://127.0.0.1:5555';
const VOICE = process.env.LOCAL_TTS_VOICE || 'en-US-GuyNeural';
const CHUNK_SIZE = 4800; // 100ms of 24kHz 16-bit mono

/**
 * Local TTS client that calls our Python edge-tts server.
 * Streams PCM chunks to match ElevenLabs client interface.
 */
export class LocalTTSClient extends EventEmitter {
  private connected = false;
  private doneFired = false;
  private pendingText = '';
  private generating = false;
  private aborted = false;

  async connect(): Promise<void> {
    this.connected = true;
    this.doneFired = false;
    this.aborted = false;

    // Health check
    try {
      const res = await fetch(`${LOCAL_TTS_URL}/health`);
      if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
      log.info('Local TTS connected (edge-tts)');
    } catch (err: any) {
      log.warn({ err: err.message }, 'Local TTS server not available — will retry on send');
    }
  }

  sendText(text: string): void {
    if (!this.connected || this.aborted) return;
    this.pendingText += text;

    if (!this.generating) {
      this.tryGenerate();
    }
  }

  flush(): void {
    if (!this.connected || this.aborted) return;
    if (this.pendingText.trim() && !this.generating) {
      this.tryGenerate();
    } else if (!this.generating) {
      this.emitDone();
    }
  }

  private async tryGenerate(): Promise<void> {
    if (this.generating || !this.pendingText.trim()) return;
    this.generating = true;

    const text = this.pendingText;
    this.pendingText = '';

    try {
      const res = await fetch(`${LOCAL_TTS_URL}/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: VOICE }),
      });

      if (!res.ok) {
        throw new Error(`TTS request failed: ${res.status}`);
      }

      const arrayBuffer = await res.arrayBuffer();
      const pcm = Buffer.from(arrayBuffer);

      if (this.aborted) return;

      log.info({ textLen: text.length, audioBytes: pcm.length }, 'Local TTS generated');

      // Stream in chunks to match ElevenLabs behavior
      for (let offset = 0; offset < pcm.length; offset += CHUNK_SIZE) {
        if (this.aborted) return;
        const chunk = pcm.subarray(offset, Math.min(offset + CHUNK_SIZE, pcm.length));
        this.emit('audio', chunk);
      }

    } catch (err: any) {
      log.error({ err: err.message }, 'Local TTS error');
      this.emit('error', err);
    } finally {
      this.generating = false;
    }

    // If more text arrived while generating, process it
    if (this.pendingText.trim() && !this.aborted) {
      this.tryGenerate();
    } else if (!this.aborted) {
      this.emitDone();
    }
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
    this.pendingText = '';
  }

  close(): void {
    this.flush();
  }
}
