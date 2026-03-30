import { EventEmitter } from 'events';
import {
  createClient,
  LiveTranscriptionEvents,
  type DeepgramClient,
  type ListenLiveClient,
} from '@deepgram/sdk';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('stt');

export interface TranscriptResult {
  text: string;
  isFinal: boolean;
  confidence: number;
  words?: Array<{ word: string; start: number; end: number }>;
}

export class DeepgramSTT extends EventEmitter {
  private client: DeepgramClient | null = null;
  private connection: ListenLiveClient | null = null;

  constructor() {
    super();
    if (config.deepgramApiKey) {
      this.client = createClient(config.deepgramApiKey);
    } else {
      log.warn('DEEPGRAM_API_KEY not set — STT will not function');
    }
  }

  async connect(): Promise<void> {
    if (!this.client) {
      log.warn('STT skipped — no API key');
      return;
    }
    this.connection = this.client.listen.live({
      model: config.deepgramModel,
      language: config.deepgramLanguage,
      smart_format: true,
      interim_results: true,
      utterance_end_ms: config.deepgramUtteranceEndMs,
      endpointing: config.deepgramEndpointingMs,
      vad_events: true,
      encoding: 'linear16',
      sample_rate: 16000,
      channels: 1,
    });

    return new Promise((resolve, reject) => {
      if (!this.connection) return reject(new Error('No connection'));

      this.connection.on(LiveTranscriptionEvents.Open, () => {
        log.info('Deepgram connection opened');
        resolve();
      });

      this.connection.on(LiveTranscriptionEvents.Transcript, (data) => {
        const alt = data.channel?.alternatives?.[0];
        if (!alt || !alt.transcript) return;

        const result: TranscriptResult = {
          text: alt.transcript,
          isFinal: data.is_final ?? false,
          confidence: alt.confidence ?? 0,
          words: alt.words?.map((w: any) => ({
            word: w.word,
            start: w.start,
            end: w.end,
          })),
        };

        this.emit('transcript', result);
      });

      this.connection.on(LiveTranscriptionEvents.SpeechStarted, () => {
        log.debug('Speech started');
        this.emit('speech_started');
      });

      this.connection.on(LiveTranscriptionEvents.UtteranceEnd, () => {
        log.debug('Utterance end');
        this.emit('utterance_end');
      });

      this.connection.on(LiveTranscriptionEvents.Error, (err) => {
        log.error({ err }, 'Deepgram error');
        this.emit('error', err instanceof Error ? err : new Error(String(err)));
      });

      this.connection.on(LiveTranscriptionEvents.Close, () => {
        log.info('Deepgram connection closed');
        this.emit('close');
      });
    });
  }

  send(audio: Buffer): void {
    if (this.connection) {
      // Convert Buffer to ArrayBuffer for Deepgram SDK compatibility
      const ab = audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength);
      this.connection.send(ab);
    }
  }

  close(): void {
    if (this.connection) {
      this.connection.finish();
      this.connection = null;
    }
  }
}
