import { EventEmitter } from 'events';
import OpenAI from 'openai';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('whisper-stt');

/**
 * OpenAI Whisper STT client.
 * Buffers incoming PCM audio and transcribes in chunks for near-real-time results.
 * Uses Whisper API (batch) with short audio segments for low latency.
 */
export class WhisperSTT extends EventEmitter {
  private client: OpenAI;
  private audioBuffer: Buffer[] = [];
  private bufferBytes = 0;
  private connected = false;
  private transcribeTimer: ReturnType<typeof setInterval> | null = null;
  private processing = false;

  // Buffer ~3s of audio before transcribing (24kHz, 16-bit = 48000 bytes/sec)
  private readonly BUFFER_THRESHOLD = 144000; // 3 seconds
  private readonly MIN_AUDIO_BYTES = 9600; // 0.2 seconds minimum
  // Also transcribe on a timer to catch trailing audio
  private readonly FLUSH_INTERVAL_MS = 2000;

  constructor() {
    super();
    this.client = new OpenAI({ apiKey: config.openaiApiKey });
  }

  async connect(): Promise<void> {
    if (!config.openaiApiKey) {
      log.warn('OPENAI_API_KEY not set — Whisper STT will not function');
      return;
    }
    this.connected = true;
    this.audioBuffer = [];
    this.bufferBytes = 0;

    // Periodic flush for trailing audio
    this.transcribeTimer = setInterval(() => {
      if (this.bufferBytes > 0 && !this.processing) {
        this.transcribeBuffer();
      }
    }, this.FLUSH_INTERVAL_MS);

    log.info('Whisper STT connected');
  }

  send(audio: Buffer): void {
    if (!this.connected) return;

    this.audioBuffer.push(audio);
    this.bufferBytes += audio.length;

    // Emit speech_started on first audio
    if (this.bufferBytes === audio.length) {
      this.emit('speech_started');
    }

    // Transcribe when we have enough audio
    if (this.bufferBytes >= this.BUFFER_THRESHOLD && !this.processing) {
      this.transcribeBuffer();
    }
  }

  private async transcribeBuffer(): Promise<void> {
    if (this.audioBuffer.length === 0 || this.processing) return;

    const pcmData = Buffer.concat(this.audioBuffer);
    this.audioBuffer = [];
    this.bufferBytes = 0;

    // Skip if audio is too short for Whisper
    if (pcmData.length < this.MIN_AUDIO_BYTES) {
      log.debug({ bytes: pcmData.length }, 'Audio too short, skipping');
      return;
    }

    this.processing = true;

    try {
      // Convert raw PCM to WAV for Whisper API
      const wavBuffer = pcmToWav(pcmData, 24000, 16, 1);

      // Use toFile helper from openai SDK to handle Node Buffer
      const file = await OpenAI.toFile(wavBuffer, 'audio.wav', { type: 'audio/wav' });

      const result = await this.client.audio.transcriptions.create({
        model: 'whisper-1',
        file,
        language: 'en',
        response_format: 'verbose_json',
      });

      const text = (result as any).text?.trim();
      if (text) {
        log.info({ text: text.slice(0, 80) }, 'Whisper transcription');

        // Emit as final transcript
        this.emit('transcript', {
          text,
          isFinal: true,
          confidence: 0.95,
          words: [],
        });

        // Emit utterance_end after final transcript
        this.emit('utterance_end');
      }
    } catch (err: any) {
      log.error({ err: err.message }, 'Whisper transcription error');
      this.emit('error', err);
    } finally {
      this.processing = false;
    }
  }

  close(): void {
    this.connected = false;
    if (this.transcribeTimer) {
      clearInterval(this.transcribeTimer);
      this.transcribeTimer = null;
    }
    // Transcribe remaining audio
    if (this.bufferBytes > 0) {
      this.transcribeBuffer();
    }
    this.audioBuffer = [];
    this.bufferBytes = 0;
  }
}

/**
 * Wraps raw PCM data in a WAV header.
 */
function pcmToWav(
  pcm: Buffer,
  sampleRate: number,
  bitsPerSample: number,
  channels: number
): Buffer {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = pcm.length;
  const headerSize = 44;

  const wav = Buffer.alloc(headerSize + dataSize);

  // RIFF header
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);

  // fmt sub-chunk
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); // sub-chunk size
  wav.writeUInt16LE(1, 20);  // PCM format
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(byteRate, 28);
  wav.writeUInt16LE(blockAlign, 32);
  wav.writeUInt16LE(bitsPerSample, 34);

  // data sub-chunk
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  pcm.copy(wav, headerSize);

  return wav;
}
