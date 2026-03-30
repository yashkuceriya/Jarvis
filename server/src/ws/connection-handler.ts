import type { WebSocket } from 'ws';
import {
  FRAME_TYPE_JSON,
  FRAME_TYPE_AUDIO,
  AUDIO_HEADER_SIZE,
  encodeJsonFrame,
  encodeAudioFrame,
  type ClientMessage,
  type ServerMessage,
} from '@jarvis/shared';
import { StateMachine } from '../orchestrator/state-machine.js';
import { createSession, type SessionState } from '../orchestrator/session.js';
import { Pipeline } from '../orchestrator/pipeline.js';
import {
  createSessionRecord,
  endSessionRecord,
} from '../memory/conversation-store.js';
import { summarizeSession } from '../memory/summarizer.js';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';
import { activeSessionsGauge, bargeInCounter } from '../observability/metrics.js';

const log = createChildLogger('ws');

export class ConnectionHandler {
  private ws: WebSocket;
  private stateMachine: StateMachine;
  private pipeline: Pipeline | null = null;
  private session: SessionState | null = null;

  constructor(ws: WebSocket) {
    this.ws = ws;
    this.stateMachine = new StateMachine();
    this.setup();
  }

  private setup() {
    this.ws.on('message', (data: Buffer, isBinary: boolean) => {
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString()) as ClientMessage;
          this.handleJsonMessage(msg);
        } catch {
          log.error('Failed to parse text message');
        }
        return;
      }

      if (data.length < 1) return;
      const frameType = data[0];
      const payload = data.subarray(1);

      if (frameType === FRAME_TYPE_JSON) {
        try {
          const msg = JSON.parse(payload.toString()) as ClientMessage;
          this.handleJsonMessage(msg);
        } catch {
          log.error('Failed to parse JSON frame');
        }
      } else if (frameType === FRAME_TYPE_AUDIO) {
        // Skip the audio header (12 bytes) to get the raw PCM data
        if (payload.length > AUDIO_HEADER_SIZE) {
          const pcm = payload.subarray(AUDIO_HEADER_SIZE);
          this.handleAudio(pcm);
        }
      }
    });

    this.ws.on('close', () => {
      log.info('Client disconnected');
      this.endSession();
    });

    this.ws.on('error', (err) => {
      log.error({ err }, 'WebSocket error');
      this.cleanup();
    });
  }

  private handleJsonMessage(msg: ClientMessage) {
    switch (msg.type) {
      case 'session.start':
        this.startSession(msg.sessionId, msg.userId);
        break;
      case 'session.end':
        this.endSession();
        break;
      case 'barge_in':
        bargeInCounter.inc();
        this.pipeline?.handleBargeIn();
        break;
      case 'text.input':
        this.handleTextInput(msg.text);
        break;
      case 'ping':
        // Respond with pong containing the same timestamp for RTT measurement
        this.sendJson({ type: 'pong', timestamp: msg.timestamp });
        break;
      case 'config':
        log.info({ config: msg }, 'Config update');
        break;
    }
  }

  private handleTextInput(text: string) {
    if (!this.pipeline || !text.trim()) return;
    log.info({ text: text.slice(0, 80) }, 'Text input received');
    this.pipeline.processTextInput(text.trim());
  }

  private async startSession(sessionId?: string, userId?: string) {
    // Clean up any existing session first
    if (this.pipeline) {
      await this.cleanup();
    }

    try {
      const session = createSession(sessionId, userId);
      this.session = session;
      log.info({ sessionId: session.id, userId }, 'Session started');

      // Persist session to DB (fire-and-forget — don't block pipeline start)
      this.persistSessionStart(session.id, userId);

      this.stateMachine.reset();

      this.pipeline = new Pipeline(this.stateMachine, session);

      this.pipeline.on('message', (msg: ServerMessage) => {
        this.sendJson(msg);
      });

      this.pipeline.on('audio', (audio: Buffer) => {
        this.sendAudio(audio);
      });

      this.stateMachine.transition({ type: 'SESSION_START', sessionId: session.id });
      activeSessionsGauge.inc();

      await this.pipeline.startSTT();
    } catch (err: any) {
      log.error({ err }, 'Failed to start session');
      this.sendJson({ type: 'error', code: 'SESSION_START_FAILED', message: err.message });
    }
  }

  private async endSession() {
    if (!this.session) return;

    const sessionId = this.session.id;
    const userId = this.session.userId;
    log.info({ sessionId }, 'Session ending');

    this.stateMachine.transition({ type: 'SESSION_END' });
    activeSessionsGauge.dec();

    // Persist session end and summarize (fire-and-forget)
    this.persistSessionEnd(sessionId, userId);

    await this.cleanup();
  }

  private persistSessionStart(sessionId: string, userId?: string) {
    createSessionRecord(sessionId, userId).catch((err) => {
      log.warn({ err, sessionId }, 'Failed to persist session start (DB may not be available)');
    });
  }

  private persistSessionEnd(sessionId: string, userId?: string) {
    endSessionRecord(sessionId).catch((err) => {
      log.warn({ err, sessionId }, 'Failed to persist session end');
    });

    // Summarize session in background (requires both DB and LLM API key)
    if (userId && config.anthropicApiKey) {
      summarizeSession(sessionId, userId).then((summary) => {
        if (summary) {
          log.info({ sessionId, summary: summary.slice(0, 100) }, 'Session summarized');
        }
      }).catch((err) => {
        log.warn({ err, sessionId }, 'Failed to summarize session');
      });
    }
  }

  private handleAudio(audio: Buffer) {
    this.pipeline?.sendAudioToSTT(audio);
  }

  private sendJson(msg: ServerMessage) {
    if (this.ws.readyState === this.ws.OPEN) {
      this.ws.send(encodeJsonFrame(msg));
    }
  }

  private sendAudio(audio: Buffer) {
    if (this.ws.readyState === this.ws.OPEN) {
      // Pipeline.sendAudio now provides frames with headers already encoded
      this.ws.send(audio);
    }
  }

  private async cleanup() {
    await this.pipeline?.shutdown();
    this.pipeline = null;
    this.session = null;
    this.stateMachine.reset();
  }
}
