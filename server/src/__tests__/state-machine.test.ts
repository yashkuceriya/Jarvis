import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Mock the logger before importing the module under test
vi.mock('../observability/logger.js', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { StateMachine, StateEvent } from '../orchestrator/state-machine.js';

describe('StateMachine', () => {
  let sm: StateMachine;

  beforeEach(() => {
    vi.useFakeTimers();
    sm = new StateMachine();
  });

  afterEach(() => {
    sm.reset();
    vi.useRealTimers();
  });

  // --- Initial state ---
  it('starts in IDLE state', () => {
    expect(sm.state).toBe('IDLE');
  });

  // --- Valid transitions ---
  describe('valid transitions', () => {
    it('IDLE -> LISTENING_PASSIVE on SESSION_START', () => {
      const result = sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('LISTENING_PASSIVE -> LISTENING_ACTIVE on SPEECH_START', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      const result = sm.transition({ type: 'SPEECH_START' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_ACTIVE');
    });

    it('LISTENING_PASSIVE -> IDLE on SESSION_END', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      const result = sm.transition({ type: 'SESSION_END' });
      expect(result).toBe(true);
      expect(sm.state).toBe('IDLE');
    });

    it('LISTENING_ACTIVE -> PROCESSING on UTTERANCE_COMPLETE', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      const result = sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      expect(result).toBe(true);
      expect(sm.state).toBe('PROCESSING');
    });

    it('LISTENING_ACTIVE -> LISTENING_ACTIVE on SPEECH_END (self-transition)', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      const result = sm.transition({ type: 'SPEECH_END' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_ACTIVE');
    });

    it('LISTENING_ACTIVE -> IDLE on SESSION_END', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      const result = sm.transition({ type: 'SESSION_END' });
      expect(result).toBe(true);
      expect(sm.state).toBe('IDLE');
    });

    it('PROCESSING -> SPEAKING on TTS_FIRST_CHUNK', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      const result = sm.transition({ type: 'TTS_FIRST_CHUNK' });
      expect(result).toBe(true);
      expect(sm.state).toBe('SPEAKING');
    });

    it('PROCESSING -> LISTENING_PASSIVE on LLM_DONE (tool-only, no TTS)', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      const result = sm.transition({ type: 'LLM_DONE' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('PROCESSING -> CANCELLING on BARGE_IN', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      const result = sm.transition({ type: 'BARGE_IN' });
      expect(result).toBe(true);
      expect(sm.state).toBe('CANCELLING');
    });

    it('PROCESSING -> LISTENING_PASSIVE on ERROR', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      const result = sm.transition({ type: 'ERROR', error: new Error('fail') });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('PROCESSING -> IDLE on SESSION_END', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      const result = sm.transition({ type: 'SESSION_END' });
      expect(result).toBe(true);
      expect(sm.state).toBe('IDLE');
    });

    it('SPEAKING -> LISTENING_PASSIVE on TTS_DONE', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      const result = sm.transition({ type: 'TTS_DONE' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('SPEAKING -> CANCELLING on BARGE_IN', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      const result = sm.transition({ type: 'BARGE_IN' });
      expect(result).toBe(true);
      expect(sm.state).toBe('CANCELLING');
    });

    it('SPEAKING -> LISTENING_PASSIVE on ERROR', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      const result = sm.transition({ type: 'ERROR', error: new Error('fail') });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('SPEAKING -> IDLE on SESSION_END', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      const result = sm.transition({ type: 'SESSION_END' });
      expect(result).toBe(true);
      expect(sm.state).toBe('IDLE');
    });

    it('CANCELLING -> LISTENING_PASSIVE on CANCEL_COMPLETE', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'BARGE_IN' });
      const result = sm.transition({ type: 'CANCEL_COMPLETE' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('CANCELLING -> LISTENING_PASSIVE on ERROR', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'BARGE_IN' });
      const result = sm.transition({ type: 'ERROR', error: new Error('fail') });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('CANCELLING -> IDLE on SESSION_END', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'BARGE_IN' });
      const result = sm.transition({ type: 'SESSION_END' });
      expect(result).toBe(true);
      expect(sm.state).toBe('IDLE');
    });
  });

  // --- Invalid transitions ---
  describe('invalid transitions', () => {
    it('returns false for SPEECH_START in IDLE', () => {
      const result = sm.transition({ type: 'SPEECH_START' });
      expect(result).toBe(false);
      expect(sm.state).toBe('IDLE');
    });

    it('returns false for UTTERANCE_COMPLETE in IDLE', () => {
      const result = sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hi' });
      expect(result).toBe(false);
      expect(sm.state).toBe('IDLE');
    });

    it('returns false for BARGE_IN in LISTENING_PASSIVE', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      const result = sm.transition({ type: 'BARGE_IN' });
      expect(result).toBe(false);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('allows TTS_DONE in PROCESSING (early TTS completion)', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      const result = sm.transition({ type: 'TTS_DONE' });
      expect(result).toBe(true);
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });

    it('returns false for CANCEL_COMPLETE in SPEAKING', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      const result = sm.transition({ type: 'CANCEL_COMPLETE' });
      expect(result).toBe(false);
      expect(sm.state).toBe('SPEAKING');
    });

    it('returns false for LLM_FIRST_TOKEN in IDLE', () => {
      const result = sm.transition({ type: 'LLM_FIRST_TOKEN' });
      expect(result).toBe(false);
      expect(sm.state).toBe('IDLE');
    });
  });

  // --- Event emissions ---
  describe('event emissions', () => {
    it('emits "transition" with from, to, and event', () => {
      const handler = vi.fn();
      sm.on('transition', handler);
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      expect(handler).toHaveBeenCalledWith({
        from: 'IDLE',
        to: 'LISTENING_PASSIVE',
        event: { type: 'SESSION_START', sessionId: 's1' },
      });
    });

    it('emits "state" with the new state', () => {
      const handler = vi.fn();
      sm.on('state', handler);
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      expect(handler).toHaveBeenCalledWith('LISTENING_PASSIVE');
    });

    it('does not emit events on invalid transition', () => {
      const transitionHandler = vi.fn();
      const stateHandler = vi.fn();
      sm.on('transition', transitionHandler);
      sm.on('state', stateHandler);
      sm.transition({ type: 'BARGE_IN' }); // invalid from IDLE
      expect(transitionHandler).not.toHaveBeenCalled();
      expect(stateHandler).not.toHaveBeenCalled();
    });
  });

  // --- Working cue timer ---
  describe('working cue timer', () => {
    it('emits working_cue "start" after 800ms when entering PROCESSING', () => {
      const handler = vi.fn();
      sm.on('working_cue', handler);

      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });

      expect(sm.state).toBe('PROCESSING');
      expect(handler).not.toHaveBeenCalledWith('start');

      vi.advanceTimersByTime(800);

      expect(handler).toHaveBeenCalledWith('start');
    });

    it('does not emit working_cue "start" if state exits PROCESSING before 800ms', () => {
      const handler = vi.fn();
      sm.on('working_cue', handler);

      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });
      expect(sm.state).toBe('PROCESSING');

      // Leave PROCESSING before timer fires
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      expect(sm.state).toBe('SPEAKING');

      vi.advanceTimersByTime(1000);

      // 'stop' should have been emitted when clearing the timer, but not 'start'
      expect(handler).not.toHaveBeenCalledWith('start');
    });

    it('emits working_cue "stop" when exiting PROCESSING', () => {
      const handler = vi.fn();
      sm.on('working_cue', handler);

      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });

      // Exit PROCESSING
      sm.transition({ type: 'TTS_FIRST_CHUNK' });

      expect(handler).toHaveBeenCalledWith('stop');
    });
  });

  // --- Reset ---
  describe('reset', () => {
    it('resets state to IDLE', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      expect(sm.state).toBe('LISTENING_ACTIVE');
      sm.reset();
      expect(sm.state).toBe('IDLE');
    });

    it('clears working cue timer on reset', () => {
      const handler = vi.fn();
      sm.on('working_cue', handler);

      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'hello' });

      sm.reset();
      vi.advanceTimersByTime(1000);

      // The timer should have been cleared so no 'start' fires
      // 'stop' is emitted when clearing, but 'start' should not happen
      const startCalls = handler.mock.calls.filter((c) => c[0] === 'start');
      expect(startCalls.length).toBe(0);
    });
  });

  // --- Full flow ---
  describe('full conversation flow', () => {
    it('completes a full session lifecycle', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      expect(sm.state).toBe('LISTENING_PASSIVE');

      sm.transition({ type: 'SPEECH_START' });
      expect(sm.state).toBe('LISTENING_ACTIVE');

      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'What is the weather?' });
      expect(sm.state).toBe('PROCESSING');

      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      expect(sm.state).toBe('SPEAKING');

      sm.transition({ type: 'TTS_DONE' });
      expect(sm.state).toBe('LISTENING_PASSIVE');

      sm.transition({ type: 'SESSION_END' });
      expect(sm.state).toBe('IDLE');
    });

    it('handles barge-in during speaking', () => {
      sm.transition({ type: 'SESSION_START', sessionId: 's1' });
      sm.transition({ type: 'SPEECH_START' });
      sm.transition({ type: 'UTTERANCE_COMPLETE', transcript: 'Tell me a story' });
      sm.transition({ type: 'TTS_FIRST_CHUNK' });
      expect(sm.state).toBe('SPEAKING');

      sm.transition({ type: 'BARGE_IN' });
      expect(sm.state).toBe('CANCELLING');

      sm.transition({ type: 'CANCEL_COMPLETE' });
      expect(sm.state).toBe('LISTENING_PASSIVE');
    });
  });
});
