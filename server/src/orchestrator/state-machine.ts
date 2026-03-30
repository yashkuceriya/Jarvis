import { EventEmitter } from 'events';
import type { OrchestratorState } from '@jarvis/shared';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('state-machine');

export type StateEvent =
  | { type: 'SESSION_START'; sessionId: string; userId?: string }
  | { type: 'SESSION_END' }
  | { type: 'SPEECH_START' }
  | { type: 'SPEECH_END' }
  | { type: 'UTTERANCE_COMPLETE'; transcript: string }
  | { type: 'LLM_FIRST_TOKEN' }
  | { type: 'LLM_DONE' }
  | { type: 'TTS_FIRST_CHUNK' }
  | { type: 'TTS_DONE' }
  | { type: 'BARGE_IN' }
  | { type: 'CANCEL_COMPLETE' }
  | { type: 'ERROR'; error: Error };

type TransitionHandler = (event: StateEvent) => void;

interface Transition {
  to: OrchestratorState;
  action?: TransitionHandler;
}

export class StateMachine extends EventEmitter {
  private _state: OrchestratorState = 'IDLE';
  private workingCueTimer: ReturnType<typeof setTimeout> | null = null;

  get state(): OrchestratorState {
    return this._state;
  }

  private transitionTable: Record<string, Record<string, Transition>> = {
    IDLE: {
      SESSION_START: { to: 'LISTENING_PASSIVE' },
    },
    LISTENING_PASSIVE: {
      SPEECH_START: { to: 'LISTENING_ACTIVE' },
      SESSION_END: { to: 'IDLE' },
    },
    LISTENING_ACTIVE: {
      UTTERANCE_COMPLETE: { to: 'PROCESSING' },
      SPEECH_END: { to: 'LISTENING_ACTIVE' }, // wait for UtteranceEnd
      SESSION_END: { to: 'IDLE' },
    },
    PROCESSING: {
      TTS_FIRST_CHUNK: { to: 'SPEAKING' },
      TTS_DONE: { to: 'LISTENING_PASSIVE' }, // TTS finished before we noticed
      LLM_DONE: { to: 'LISTENING_PASSIVE' }, // tool-only, no TTS
      BARGE_IN: { to: 'CANCELLING' },
      SPEECH_START: { to: 'LISTENING_ACTIVE' }, // text input while processing
      ERROR: { to: 'LISTENING_PASSIVE' },
      SESSION_END: { to: 'IDLE' },
    },
    SPEAKING: {
      TTS_DONE: { to: 'LISTENING_PASSIVE' },
      BARGE_IN: { to: 'CANCELLING' },
      SPEECH_START: { to: 'LISTENING_ACTIVE' }, // new input while speaking
      ERROR: { to: 'LISTENING_PASSIVE' },
      SESSION_END: { to: 'IDLE' },
    },
    CANCELLING: {
      CANCEL_COMPLETE: { to: 'LISTENING_PASSIVE' },
      TTS_DONE: { to: 'LISTENING_PASSIVE' }, // TTS done during cancel
      ERROR: { to: 'LISTENING_PASSIVE' },
      SESSION_END: { to: 'IDLE' },
    },
  };

  transition(event: StateEvent): boolean {
    const transitions = this.transitionTable[this._state];
    const transition = transitions?.[event.type];

    if (!transition) {
      log.warn({ from: this._state, event: event.type }, 'No transition found');
      return false;
    }

    const from = this._state;
    this._state = transition.to;

    log.info({ from, to: this._state, event: event.type }, 'State transition');

    // Clear working cue timer on any state exit from PROCESSING
    if (from === 'PROCESSING' && this._state !== 'PROCESSING') {
      this.clearWorkingCueTimer();
    }

    // Start working cue timer when entering PROCESSING
    if (this._state === 'PROCESSING' && from !== 'PROCESSING') {
      this.startWorkingCueTimer();
    }

    transition.action?.(event);
    this.emit('transition', { from, to: this._state, event });
    this.emit('state', this._state);
    return true;
  }

  private startWorkingCueTimer() {
    this.clearWorkingCueTimer();
    this.workingCueTimer = setTimeout(() => {
      if (this._state === 'PROCESSING') {
        this.emit('working_cue', 'start');
      }
    }, 800); // configurable via WORKING_CUE_DELAY_MS
  }

  private clearWorkingCueTimer() {
    if (this.workingCueTimer) {
      clearTimeout(this.workingCueTimer);
      this.workingCueTimer = null;
      this.emit('working_cue', 'stop');
    }
  }

  reset() {
    this.clearWorkingCueTimer();
    this._state = 'IDLE';
  }
}
