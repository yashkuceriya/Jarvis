import { EventEmitter } from 'events';
import type { ServerMessage } from '@jarvis/shared';
import { encodeAudioFrame } from '@jarvis/shared';
import type { StateMachine } from './state-machine.js';
import type { SessionState } from './session.js';
import { addUserMessage, addAssistantMessage } from './session.js';
import { handleBargeIn, type ActiveStreams } from './barge-in.js';
import { WhisperSTT } from '../stt/whisper-client.js';
import { MockSTT } from '../stt/mock-stt.js';
import { TranscriptBuffer } from '../stt/transcript-buffer.js';
import { ClaudeClient, type LLMEvent } from '../llm/claude-client.js';
import { MockClaudeClient } from '../llm/mock-llm.js';
import { runToolLoop } from '../llm/tool-runner.js';
import { buildPrompt } from '../llm/prompt-builder.js';
import { ElevenLabsClient } from '../tts/elevenlabs-client.js';
import { LocalTTSClient } from '../tts/local-tts-client.js';
import { MockTTSClient } from '../tts/mock-tts.js';
import { TextChunker } from '../tts/text-chunker.js';
import { toolRegistry } from '../tools/registry.js';
import { handleCommand, consumeVerifyMode } from '../tools/commands.js';
import { loadFullContext, compressHistory } from '../memory/context-manager.js';
import { storeMessage } from '../memory/conversation-store.js';
import { config } from '../config.js';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('pipeline');

type STTClient = WhisperSTT | MockSTT;
type TTSClient = ElevenLabsClient | LocalTTSClient | MockTTSClient;
type LLMClient = ClaudeClient | MockClaudeClient;

// Per-service availability — use real services when their key exists, mock otherwise
function hasLLM(): boolean { return !!config.anthropicApiKey; }
function hasSTT(): boolean { return !!config.openaiApiKey; }
function hasTTS(): boolean { return !!config.elevenlabsApiKey; }

// Check if local TTS server is available (cached after first check)
let localTTSAvailable: boolean | null = null;
async function checkLocalTTS(): Promise<boolean> {
  if (localTTSAvailable !== null) return localTTSAvailable;
  try {
    const url = process.env.LOCAL_TTS_URL || 'http://127.0.0.1:5757';
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
    localTTSAvailable = res.ok;
  } catch {
    localTTSAvailable = false;
  }
  return localTTSAvailable;
}

export class Pipeline extends EventEmitter {
  private stateMachine: StateMachine;
  private session: SessionState;
  private stt: STTClient | null = null;
  private transcriptBuffer: TranscriptBuffer;
  private llm: LLMClient;
  private tts: TTSClient | null = null;
  private textChunker: TextChunker;
  private streams: ActiveStreams = {};
  private fullResponseText = '';
  private useMockSTT: boolean;
  private useMockTTS: boolean;
  private useMockLLM: boolean;
  private audioSeqNum: number = 0;

  constructor(stateMachine: StateMachine, session: SessionState) {
    super();
    this.stateMachine = stateMachine;
    this.session = session;
    this.transcriptBuffer = new TranscriptBuffer();
    this.textChunker = new TextChunker();
    this.useMockSTT = !hasSTT();
    this.useMockTTS = !hasTTS();
    this.useMockLLM = !hasLLM();

    // Check local TTS eagerly on startup
    checkLocalTTS().then(available => {
      log.info({ localTTS: available }, 'Local TTS check');
    });

    const status = [
      this.useMockLLM ? 'mock-LLM' : 'Claude',
      this.useMockSTT ? 'mock-STT' : 'Whisper',
      this.useMockTTS ? 'mock-TTS' : 'local-TTS/ElevenLabs',
    ];
    log.info({ services: status.join(', ') }, 'Pipeline initialized');

    this.llm = this.useMockLLM ? new MockClaudeClient() : new ClaudeClient();

    this.setupStateMachineListeners();
    this.setupTranscriptListeners();
  }

  private send(msg: ServerMessage) {
    this.emit('message', msg);
  }

  private sendAudio(audio: Buffer) {
    const seq = this.audioSeqNum++;
    const timestamp = Date.now() & 0xFFFFFFFF; // Fit in uint32
    const frame = encodeAudioFrame(audio, seq, timestamp);
    this.emit('audio', frame);
  }

  private setupStateMachineListeners() {
    this.stateMachine.on('state', (state) => {
      this.send({ type: 'state.change', state });
    });

    this.stateMachine.on('working_cue', (action: 'start' | 'stop') => {
      this.send({ type: 'working_cue', action });
    });
  }

  private setupTranscriptListeners() {
    this.transcriptBuffer.on('interim', (text: string, confidence: number) => {
      this.send({ type: 'transcript.interim', text, confidence });
    });

    this.transcriptBuffer.on('final', (text: string) => {
      this.send({ type: 'transcript.final', text });
    });

    this.transcriptBuffer.on('utterance_complete', (transcript: string) => {
      this.stateMachine.transition({ type: 'UTTERANCE_COMPLETE', transcript });
      this.processUtterance(transcript);
    });
  }

  async startSTT() {
    if (this.useMockSTT) {
      this.stt = new MockSTT();
    } else {
      this.stt = new WhisperSTT();
    }

    this.stt.on('transcript', (result: any) => {
      if (result.isFinal) {
        this.transcriptBuffer.addFinal(result.text, result.words);
      } else {
        this.transcriptBuffer.addInterim(result.text, result.confidence);
      }
    });

    this.stt.on('speech_started', () => {
      this.stateMachine.transition({ type: 'SPEECH_START' });
    });

    this.stt.on('utterance_end', () => {
      this.session.latencyTracker.markSpeechEnd();
      this.transcriptBuffer.commitUtterance();
    });

    this.stt.on('error', (err: Error) => {
      log.error({ err }, 'STT error');
      this.stateMachine.transition({ type: 'ERROR', error: err });
    });

    await this.stt.connect();
    log.info('STT connected%s', this.useMockSTT ? ' (demo mode)' : '');
  }

  sendAudioToSTT(audio: Buffer) {
    this.stt?.send(audio);
  }

  private async processUtterance(transcript: string) {
    log.info({ transcript, demoMode: this.useMockSTT }, 'Processing utterance');
    this.session.latencyTracker.markSttComplete();

    addUserMessage(this.session, transcript);

    // Persist user message to DB (fire-and-forget)
    if (this.session.userId) {
      storeMessage({
        sessionId: this.session.id,
        role: 'user',
        content: transcript,
      }).catch(err => log.warn({ err }, 'Failed to persist user message'));
    }

    // Compress history if it's getting too long
    this.session.conversationHistory = compressHistory(this.session.conversationHistory);

    // Load memory context + preferences in parallel (non-blocking if DB is down)
    const { memoryContext, preferences } = await loadFullContext(
      this.session.userId,
      transcript
    );

    // Check and consume one-shot verify mode
    const verifyMode = consumeVerifyMode(this.session.id);

    const abortController = new AbortController();
    this.streams.llmAbort = abortController;
    this.fullResponseText = '';
    let firstToken = true;
    let ttsFirstChunkSent = false;

    try {
      // Clean up any previous TTS connection
      if (this.tts) {
        this.tts.removeAllListeners();
        this.tts.cancel();
      }

      // Start fresh TTS connection — prefer local > ElevenLabs > mock
      const useLocalTTS = await checkLocalTTS();
      if (useLocalTTS) {
        this.tts = new LocalTTSClient();
      } else if (!this.useMockTTS) {
        this.tts = new ElevenLabsClient();
      } else {
        this.tts = new MockTTSClient();
      }
      this.streams.tts = this.tts as any;

      this.tts.on('audio', (chunk: Buffer) => {
        if (!ttsFirstChunkSent) {
          ttsFirstChunkSent = true;
          this.session.latencyTracker.markTtsFirstChunk();
          this.stateMachine.transition({ type: 'TTS_FIRST_CHUNK' });

          const report = this.session.latencyTracker.getReport();
          if (report) this.send(report);
        }
        this.sendAudio(chunk);
      });

      this.tts.on('done', () => {
        if (this.stateMachine.state === 'SPEAKING') {
          this.stateMachine.transition({ type: 'TTS_DONE' });
          this.session.latencyTracker.reset();
        }
      });

      await this.tts.connect();

      // Reset text chunker
      this.textChunker.reset();
      this.textChunker.on('chunk', (text: string) => {
        this.tts?.sendText(text);
      });

      // Use tool loop when we have real LLM + registered tools
      const useToolLoop = !this.useMockLLM && toolRegistry.listTools().length > 0;

      if (useToolLoop) {
        this.fullResponseText = await runToolLoop(
          this.session,
          {
            onTextDelta: (delta, snapshot) => {
              if (firstToken) {
                this.session.latencyTracker.markLlmFirstToken();
                firstToken = false;
              }
              this.send({ type: 'assistant.text_delta', delta, snapshot });
              this.textChunker.add(delta);
            },
            onToolStart: (toolName, toolCallId) => {
              this.send({ type: 'tool.start', toolName, toolCallId });
            },
            onToolResult: (toolCallId, summary, durationMs) => {
              this.send({ type: 'tool.result', toolCallId, summary, durationMs });
            },
            onWorkingCue: (action) => {
              this.send({ type: 'working_cue', action });
            },
            onDone: (fullText) => {
              this.send({ type: 'assistant.done', fullText });
            },
          },
          abortController.signal,
          memoryContext,
          preferences,
          verifyMode
        );
      } else {
        // Simple streaming (works with both real and mock LLM)
        const stream = this.llm.streamResponse(
          buildPrompt(memoryContext, preferences, verifyMode),
          this.session.conversationHistory,
          [],
          abortController.signal
        );

        for await (const event of stream) {
          if (abortController.signal.aborted) break;
          if (event.type === 'text_delta') {
            if (firstToken) {
              this.session.latencyTracker.markLlmFirstToken();
              firstToken = false;
            }
            this.fullResponseText += event.text;
            this.send({
              type: 'assistant.text_delta',
              delta: event.text,
              snapshot: this.fullResponseText,
            });
            this.textChunker.add(event.text);
          }
        }

        if (this.fullResponseText) {
          addAssistantMessage(this.session, this.fullResponseText);
        }
        this.send({ type: 'assistant.done', fullText: this.fullResponseText });
      }

      // Persist assistant response to DB (fire-and-forget)
      if (this.fullResponseText && this.session.userId) {
        storeMessage({
          sessionId: this.session.id,
          role: 'assistant',
          content: this.fullResponseText,
        }).catch(err => log.warn({ err }, 'Failed to persist assistant message'));
      }

      // Flush remaining text to TTS
      const remaining = this.textChunker.flush();
      if (remaining) {
        this.tts?.sendText(remaining);
      }
      this.tts?.flush();

      // Safety timeout: if TTS doesn't emit 'done' within 15s, force transition
      const safetyTimer = setTimeout(() => {
        if (this.stateMachine.state === 'SPEAKING' || this.stateMachine.state === 'PROCESSING') {
          log.warn('TTS timeout — forcing transition to LISTENING_PASSIVE');
          this.stateMachine.transition({ type: 'TTS_DONE' });
          this.session.latencyTracker.reset();
        }
      }, 15000);

      // Clean up safety timer when TTS completes normally
      this.tts?.on('done', () => clearTimeout(safetyTimer));
      this.tts?.on('close', () => clearTimeout(safetyTimer));

    } catch (err: any) {
      if (err.name === 'AbortError') {
        log.info('LLM generation aborted (barge-in)');
        return;
      }
      log.error({ err }, 'Pipeline error');
      this.send({ type: 'error', code: 'PIPELINE_ERROR', message: err.message });
      this.stateMachine.transition({ type: 'ERROR', error: err });
    }
  }

  // Text input bypasses STT — goes straight to LLM pipeline
  processTextInput(text: string) {
    log.info({ text }, 'Processing text input (no STT)');

    // Intercept slash commands before sending to LLM
    if (text.trim().startsWith('/')) {
      const result = handleCommand(text, this.session, toolRegistry.listTools());
      if (result.handled) {
        log.info({ text }, 'Command handled');
        this.send({ type: 'transcript.final', text });
        if (result.response) {
          this.send({ type: 'assistant.text_delta', delta: result.response, snapshot: result.response });
          this.send({ type: 'assistant.done', fullText: result.response });
        }
        return;
      }
    }

    // Force-reset if stuck in a non-ready state (e.g., previous TTS didn't finish)
    const state = this.stateMachine.state;
    if (state === 'SPEAKING' || state === 'CANCELLING' || state === 'PROCESSING') {
      log.warn({ state }, 'Resetting stuck state before new input');
      // Clean up old TTS
      if (this.tts) {
        this.tts.removeAllListeners();
        this.tts.cancel();
        this.tts = null;
      }
      // Abort old LLM
      if (this.streams.llmAbort) {
        this.streams.llmAbort.abort();
        this.streams.llmAbort = undefined;
      }
      // Force back to listening
      this.stateMachine.transition({ type: 'TTS_DONE' });
    }

    // Emit transcript events for the UI
    this.send({ type: 'transcript.final', text });
    // Simulate the state transitions that STT would trigger
    this.stateMachine.transition({ type: 'SPEECH_START' });
    this.session.latencyTracker.markSpeechEnd();
    this.session.latencyTracker.markSttComplete();
    this.stateMachine.transition({ type: 'UTTERANCE_COMPLETE', transcript: text });
    this.processUtterance(text);
  }

  handleBargeIn() {
    handleBargeIn(this.stateMachine, this.session, this.streams);
    this.textChunker.reset();
  }

  async shutdown() {
    this.stt?.close();
    this.tts?.cancel();
    this.streams.llmAbort?.abort();
    this.removeAllListeners();
  }
}
