import type { StateMachine } from './state-machine.js';
import type { SessionState } from './session.js';
import { markInterrupted } from './session.js';
import { EventEmitter } from 'events';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('barge-in');

export interface CancellableStream extends EventEmitter {
  cancel(): void;
}

export interface ActiveStreams {
  tts?: CancellableStream;
  llmAbort?: AbortController;
}

export async function handleBargeIn(
  stateMachine: StateMachine,
  session: SessionState,
  streams: ActiveStreams
): Promise<void> {
  log.info({ sessionId: session.id }, 'Barge-in triggered');

  // 1. Cancel TTS playback and clean up listeners
  if (streams.tts) {
    streams.tts.removeAllListeners();
    streams.tts.cancel();
    streams.tts = undefined;
  }

  // 2. Abort LLM generation
  if (streams.llmAbort) {
    streams.llmAbort.abort();
    streams.llmAbort = undefined;
  }

  // 3. Preserve context with [interrupted] marker
  markInterrupted(session);

  // 4. Transition state machine
  stateMachine.transition({ type: 'CANCEL_COMPLETE' });
}
