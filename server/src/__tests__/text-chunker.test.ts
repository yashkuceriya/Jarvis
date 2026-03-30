import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TextChunker } from '../tts/text-chunker.js';

describe('TextChunker', () => {
  let chunker: TextChunker;
  let chunks: string[];

  beforeEach(() => {
    chunker = new TextChunker();
    chunks = [];
    chunker.on('chunk', (c: string) => chunks.push(c));
  });

  // --- Sentence boundary detection ---
  describe('sentence boundary detection', () => {
    it('emits a chunk at period followed by space', () => {
      chunker.add('Hello world. ');
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('Hello world. ');
    });

    it('emits a chunk at exclamation mark followed by space', () => {
      chunker.add('Amazing work! ');
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('Amazing work! ');
    });

    it('emits a chunk at question mark followed by space', () => {
      chunker.add('How are you? ');
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('How are you? ');
    });

    it('emits multiple chunks for multiple sentences', () => {
      chunker.add('First sentence. Second sentence. ');
      expect(chunks).toHaveLength(2);
      expect(chunks[0]).toBe('First sentence. ');
      expect(chunks[1]).toBe('Second sentence. ');
    });

    it('does not emit a chunk when period is at end without trailing space', () => {
      chunker.add('Hello world.');
      expect(chunks).toHaveLength(0);
    });

    it('emits chunk once trailing space arrives', () => {
      chunker.add('Hello world.');
      expect(chunks).toHaveLength(0);
      chunker.add(' More text');
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('Hello world. ');
    });
  });

  // --- Minimum chunk size ---
  describe('minimum chunk size', () => {
    it('does not emit chunks shorter than 10 characters', () => {
      // "Hi." is only 3 chars, below minimum
      chunker.add('Hi. Next sentence is longer. ');
      // "Hi." is too short, so it stays in buffer until combined
      // The regex will match "Hi." first (3 chars < 10), so it waits
      // Then the whole buffer is "Hi. Next sentence is longer. "
      // After "Hi." fails min-length, the loop breaks
      // So no chunks emitted until more text or flush
      // Actually re-reading the code: if the first match is too short, it breaks out of the loop
      // So "Hi. Next sentence is longer. " won't produce ANY chunk from add()
      expect(chunks.length).toBe(0);
    });

    it('emits chunk that meets minimum length', () => {
      chunker.add('This is fine. ');
      // "This is fine." = 13 chars, meets minimum
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('This is fine. ');
    });

    it('holds short chunks until enough text is accumulated', () => {
      // "OK." = 3 chars, too short, stays in buffer
      chunker.add('OK. ');
      expect(chunks).toHaveLength(0);

      // Now the buffer is "OK. " and we add more
      // After adding, buffer = "OK. That was great. "
      // The regex matches "OK." at index 2, but that's only 3 chars
      // So it breaks without emitting
      chunker.add('That was great. ');
      expect(chunks).toHaveLength(0);

      // flush will return whatever remains
      const remaining = chunker.flush();
      expect(remaining).toBe('OK. That was great.');
    });
  });

  // --- Streaming / incremental add ---
  describe('incremental text addition', () => {
    it('accumulates text across multiple add calls', () => {
      chunker.add('Hello ');
      chunker.add('world. ');
      chunker.add('How are ');
      chunker.add('you? ');
      expect(chunks).toHaveLength(2);
      expect(chunks[0]).toBe('Hello world. ');
      expect(chunks[1]).toBe('How are you? ');
    });

    it('handles character-by-character streaming', () => {
      const text = 'Hello world. ';
      for (const ch of text) {
        chunker.add(ch);
      }
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('Hello world. ');
    });
  });

  // --- Flush behavior ---
  describe('flush', () => {
    it('returns remaining buffer text', () => {
      chunker.add('Hello world');
      expect(chunks).toHaveLength(0);
      const result = chunker.flush();
      expect(result).toBe('Hello world');
    });

    it('returns null when buffer is empty', () => {
      const result = chunker.flush();
      expect(result).toBeNull();
    });

    it('returns null when buffer only has whitespace', () => {
      chunker.add('   ');
      const result = chunker.flush();
      expect(result).toBeNull();
    });

    it('clears the buffer after flush', () => {
      chunker.add('Hello');
      chunker.flush();
      const result = chunker.flush();
      expect(result).toBeNull();
    });

    it('returns text after emitted chunks', () => {
      chunker.add('First sentence. Remaining part');
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toBe('First sentence. ');
      const result = chunker.flush();
      expect(result).toBe('Remaining part');
    });
  });

  // --- Reset ---
  describe('reset', () => {
    it('clears the buffer', () => {
      chunker.add('Some text');
      chunker.reset();
      const result = chunker.flush();
      expect(result).toBeNull();
    });

    it('removes chunk listeners', () => {
      chunker.reset();
      // Re-add a listener to verify old ones are gone
      const newChunks: string[] = [];
      chunker.on('chunk', (c: string) => newChunks.push(c));
      chunker.add('Hello world. ');
      // Only newChunks should receive it, not the old `chunks` array
      expect(newChunks).toHaveLength(1);
      expect(chunks).toHaveLength(0); // old listener was removed
    });
  });
});
