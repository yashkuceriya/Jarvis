import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the logger before importing the module under test
vi.mock('../observability/logger.js', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { TranscriptBuffer } from '../stt/transcript-buffer.js';

describe('TranscriptBuffer', () => {
  let buffer: TranscriptBuffer;

  beforeEach(() => {
    buffer = new TranscriptBuffer();
  });

  // --- Interim transcripts ---
  describe('addInterim', () => {
    it('emits "interim" with the interim text', () => {
      const handler = vi.fn();
      buffer.on('interim', handler);

      buffer.addInterim('hello', 0.8);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('hello', 0.8);
    });

    it('replaces previous interim on subsequent calls', () => {
      const handler = vi.fn();
      buffer.on('interim', handler);

      buffer.addInterim('hel', 0.5);
      buffer.addInterim('hello', 0.7);
      buffer.addInterim('hello world', 0.9);

      expect(handler).toHaveBeenCalledTimes(3);
      // The last call should have the full text as just the latest interim
      expect(handler).toHaveBeenLastCalledWith('hello world', 0.9);
    });

    it('includes finals in the full text emitted with interim', () => {
      const handler = vi.fn();
      buffer.on('interim', handler);

      buffer.addFinal('Hello.');
      buffer.addInterim('how are', 0.6);

      // Full text = "Hello." + " " + "how are" = "Hello. how are"
      expect(handler).toHaveBeenCalledWith('Hello. how are', 0.6);
    });
  });

  // --- Final transcripts ---
  describe('addFinal', () => {
    it('emits "final" with accumulated text', () => {
      const handler = vi.fn();
      buffer.on('final', handler);

      buffer.addFinal('Hello world.');

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('Hello world.');
    });

    it('accumulates multiple finals', () => {
      const handler = vi.fn();
      buffer.on('final', handler);

      buffer.addFinal('Hello.');
      buffer.addFinal('How are you?');

      expect(handler).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenLastCalledWith('Hello. How are you?');
    });

    it('clears interim when a final arrives', () => {
      const interimHandler = vi.fn();
      const finalHandler = vi.fn();
      buffer.on('interim', interimHandler);
      buffer.on('final', finalHandler);

      buffer.addInterim('hell', 0.5);
      buffer.addFinal('Hello.');

      // After addFinal, currentInterim should be cleared
      // The full text emitted by "final" should be just the final, no interim
      expect(finalHandler).toHaveBeenCalledWith('Hello.');
    });

    it('ignores empty/whitespace-only finals', () => {
      const handler = vi.fn();
      buffer.on('final', handler);

      buffer.addFinal('');
      buffer.addFinal('   ');

      expect(handler).not.toHaveBeenCalled();
    });

    it('trims final text', () => {
      const handler = vi.fn();
      buffer.on('final', handler);

      buffer.addFinal('  Hello world.  ');
      expect(handler).toHaveBeenCalledWith('Hello world.');
    });
  });

  // --- Utterance commit ---
  describe('commitUtterance', () => {
    it('emits "utterance_complete" with full text', () => {
      const handler = vi.fn();
      buffer.on('utterance_complete', handler);

      buffer.addFinal('Hello.');
      buffer.addFinal('How are you?');
      buffer.commitUtterance();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('Hello. How are you?');
    });

    it('includes interim in utterance if no final followed', () => {
      const handler = vi.fn();
      buffer.on('utterance_complete', handler);

      buffer.addFinal('Hello.');
      buffer.addInterim('bye', 0.9);
      buffer.commitUtterance();

      expect(handler).toHaveBeenCalledWith('Hello. bye');
    });

    it('does not emit if buffer is empty', () => {
      const handler = vi.fn();
      buffer.on('utterance_complete', handler);

      buffer.commitUtterance();

      expect(handler).not.toHaveBeenCalled();
    });

    it('resets after commit', () => {
      const handler = vi.fn();
      buffer.on('utterance_complete', handler);

      buffer.addFinal('Hello.');
      buffer.commitUtterance();

      // Second commit should not emit
      buffer.commitUtterance();
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  // --- Reset ---
  describe('reset', () => {
    it('clears all finals and interim', () => {
      buffer.addFinal('Hello.');
      buffer.addInterim('world', 0.5);
      buffer.reset();

      const handler = vi.fn();
      buffer.on('utterance_complete', handler);
      buffer.commitUtterance();

      expect(handler).not.toHaveBeenCalled();
    });

    it('allows fresh accumulation after reset', () => {
      buffer.addFinal('Old text.');
      buffer.reset();

      const handler = vi.fn();
      buffer.on('final', handler);
      buffer.addFinal('New text.');

      expect(handler).toHaveBeenCalledWith('New text.');
    });
  });

  // --- Words parameter ---
  describe('addFinal with words', () => {
    it('accepts optional words array', () => {
      const handler = vi.fn();
      buffer.on('final', handler);

      const words = [
        { word: 'Hello', start: 0.0, end: 0.5 },
        { word: 'world', start: 0.5, end: 1.0 },
      ];
      buffer.addFinal('Hello world', words);

      expect(handler).toHaveBeenCalledWith('Hello world');
    });
  });
});
