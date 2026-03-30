import { EventEmitter } from 'events';
import WebSocket from 'ws';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('tts');

export class ElevenLabsClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private connected = false;
  private doneFired = false;

  async connect(): Promise<void> {
    if (!config.elevenlabsApiKey) {
      log.warn('ELEVENLABS_API_KEY not set — TTS will not function');
      return;
    }

    const voiceId = config.elevenlabsVoiceId;
    const modelId = config.elevenlabsModelId;
    const outputFormat = config.elevenlabsOutputFormat;

    const url = `wss://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream-input?model_id=${modelId}&output_format=${outputFormat}`;

    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url, {
        headers: {
          'xi-api-key': config.elevenlabsApiKey,
        },
      });

      this.ws.on('open', () => {
        log.info('ElevenLabs connection opened');
        this.connected = true;
        this.doneFired = false;

        this.ws!.send(JSON.stringify({
          text: ' ',
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            speed: 1.0,
          },
          generation_config: {
            chunk_length_schedule: [50, 120, 200, 260],
          },
        }));

        resolve();
      });

      this.ws.on('message', (data: Buffer | string) => {
        try {
          const msg = JSON.parse(data.toString());

          if (msg.audio) {
            const audioBuffer = Buffer.from(msg.audio, 'base64');
            this.emit('audio', audioBuffer);
          }

          if (msg.isFinal) {
            log.debug('TTS generation complete (isFinal)');
            this.emitDone();
          }
        } catch {
          log.warn('Unexpected binary message from ElevenLabs');
        }
      });

      this.ws.on('error', (err) => {
        log.error({ err }, 'ElevenLabs error');
        this.emit('error', err);
        if (!this.connected) reject(err);
      });

      // CRITICAL: emit done on close if isFinal was never received
      this.ws.on('close', () => {
        log.debug('ElevenLabs connection closed');
        this.connected = false;
        this.emitDone();
        this.emit('close');
      });
    });
  }

  private emitDone() {
    if (!this.doneFired) {
      this.doneFired = true;
      this.emit('done');
    }
  }

  sendText(text: string): void {
    if (!this.ws || !this.connected) return;
    this.ws.send(JSON.stringify({ text, flush: false }));
  }

  flush(): void {
    if (!this.ws || !this.connected) return;
    // Send EOS signal — empty text tells ElevenLabs to finish and close
    this.ws.send(JSON.stringify({ text: '' }));
  }

  cancel(): void {
    this.connected = false;
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
      this.ws = null;
    }
  }

  close(): void {
    this.flush();
  }
}
