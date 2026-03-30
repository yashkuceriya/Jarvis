import { describe, it, expect } from 'vitest';
import {
  encodeJsonFrame,
  encodeAudioFrame,
  decodeFrame,
  FRAME_TYPE_JSON,
  FRAME_TYPE_AUDIO,
  CODEC_PCM_16BIT,
  AUDIO_HEADER_SIZE,
} from '../../../shared/protocol.js';
import type { ClientMessage, ServerMessage } from '../../../shared/protocol.js';

describe('Protocol encoding/decoding', () => {
  // --- encodeJsonFrame ---
  describe('encodeJsonFrame', () => {
    it('creates a buffer with JSON frame type prefix', () => {
      const msg: ServerMessage = { type: 'state.change', state: 'IDLE' };
      const frame = encodeJsonFrame(msg);

      expect(frame[0]).toBe(FRAME_TYPE_JSON);
      expect(frame[0]).toBe(0x00);
    });

    it('encodes the message as UTF-8 JSON after the type byte', () => {
      const msg: ClientMessage = { type: 'session.start', sessionId: 'abc' };
      const frame = encodeJsonFrame(msg);

      const payload = frame.subarray(1).toString('utf-8');
      const parsed = JSON.parse(payload);

      expect(parsed).toEqual({ type: 'session.start', sessionId: 'abc' });
    });

    it('has correct total length (1 + JSON bytes)', () => {
      const msg: ServerMessage = { type: 'assistant.done', fullText: 'Hello' };
      const json = JSON.stringify(msg);
      const frame = encodeJsonFrame(msg);

      expect(frame.length).toBe(1 + Buffer.byteLength(json, 'utf-8'));
    });

    it('handles messages with special characters', () => {
      const msg: ServerMessage = {
        type: 'assistant.text_delta',
        delta: 'caf\u00e9 \u2603 \ud83d\ude00',
        snapshot: 'caf\u00e9 \u2603 \ud83d\ude00',
      };
      const frame = encodeJsonFrame(msg);
      const decoded = decodeFrame(frame);

      expect(decoded.type).toBe('json');
      if (decoded.type === 'json') {
        expect((decoded.message as any).delta).toBe('caf\u00e9 \u2603 \ud83d\ude00');
      }
    });

    it('handles empty string fields', () => {
      const msg: ServerMessage = { type: 'assistant.done', fullText: '' };
      const frame = encodeJsonFrame(msg);
      const decoded = decodeFrame(frame);

      expect(decoded.type).toBe('json');
      if (decoded.type === 'json') {
        expect((decoded.message as any).fullText).toBe('');
      }
    });
  });

  // --- encodeAudioFrame ---
  describe('encodeAudioFrame', () => {
    it('creates a buffer with audio frame type prefix', () => {
      const pcm = Buffer.from([0x01, 0x02, 0x03, 0x04]);
      const frame = encodeAudioFrame(pcm);

      expect(frame[0]).toBe(FRAME_TYPE_AUDIO);
    });

    it('includes 12-byte audio header after type byte', () => {
      const pcm = Buffer.from([0x10, 0x20, 0x30]);
      const frame = encodeAudioFrame(pcm, 42, 1000, 16000, CODEC_PCM_16BIT);

      // 1 (type) + 12 (header) + 3 (pcm) = 16
      expect(frame.length).toBe(1 + 12 + pcm.length);
      expect(frame[1]).toBe(1); // version
      expect(frame[2]).toBe(CODEC_PCM_16BIT); // codec
      expect(frame.readUInt16LE(3)).toBe(16000); // sampleRate
      expect(frame.readUInt32LE(5)).toBe(42); // seqNum
      expect(frame.readUInt32LE(9)).toBe(1000); // timestamp
      // PCM data starts at offset 13
      expect(frame[13]).toBe(0x10);
      expect(frame[14]).toBe(0x20);
      expect(frame[15]).toBe(0x30);
    });

    it('has correct total length (1 + 12 header + PCM bytes)', () => {
      const pcm = Buffer.alloc(1024, 0xab);
      const frame = encodeAudioFrame(pcm);

      expect(frame.length).toBe(1 + 12 + pcm.length);
    });

    it('handles empty audio buffer', () => {
      const pcm = Buffer.alloc(0);
      const frame = encodeAudioFrame(pcm);

      expect(frame.length).toBe(1 + 12); // type + header, no PCM
      expect(frame[0]).toBe(FRAME_TYPE_AUDIO);
    });
  });

  // --- decodeFrame ---
  describe('decodeFrame', () => {
    it('decodes a JSON frame', () => {
      const msg: ClientMessage = { type: 'session.end' };
      const frame = encodeJsonFrame(msg);
      const decoded = decodeFrame(frame);

      expect(decoded.type).toBe('json');
      if (decoded.type === 'json') {
        expect(decoded.message).toEqual({ type: 'session.end' });
      }
    });

    it('decodes an audio frame with header', () => {
      const pcm = Buffer.from([0x00, 0xff, 0x80, 0x7f]);
      const frame = encodeAudioFrame(pcm, 5, 2000, 16000);
      const decoded = decodeFrame(frame);

      expect(decoded.type).toBe('audio');
      if (decoded.type === 'audio') {
        expect(decoded.header.version).toBe(1);
        expect(decoded.header.seqNum).toBe(5);
        expect(decoded.header.timestamp).toBe(2000);
        expect(decoded.header.sampleRate).toBe(16000);
        expect(decoded.audio).toEqual(pcm);
      }
    });

    it('treats unknown frame type as audio with header parse', () => {
      // Build a frame with type 0x99 + 12-byte header + data
      const header = Buffer.alloc(12);
      header[0] = 1; // version
      header[1] = 0x01; // codec
      const payload = Buffer.from([0x99, ...header, 0x01, 0x02, 0x03]);
      const decoded = decodeFrame(payload);

      expect(decoded.type).toBe('audio');
      if (decoded.type === 'audio') {
        expect(decoded.audio).toEqual(Buffer.from([0x01, 0x02, 0x03]));
      }
    });

    it('roundtrips all client message types', () => {
      const messages: ClientMessage[] = [
        { type: 'session.start', sessionId: 'test-123', userId: 'user-1' },
        { type: 'session.end' },
        { type: 'barge_in' },
        { type: 'config', vadEnabled: true, wakeWordEnabled: false },
      ];

      for (const msg of messages) {
        const frame = encodeJsonFrame(msg);
        const decoded = decodeFrame(frame);
        expect(decoded.type).toBe('json');
        if (decoded.type === 'json') {
          expect(decoded.message).toEqual(msg);
        }
      }
    });

    it('roundtrips server message types', () => {
      const messages: ServerMessage[] = [
        { type: 'transcript.interim', text: 'hello', confidence: 0.85 },
        { type: 'transcript.final', text: 'hello world' },
        { type: 'assistant.text_delta', delta: 'Hi', snapshot: 'Hi' },
        { type: 'assistant.done', fullText: 'Hi there!' },
        { type: 'tool.start', toolName: 'weather', toolCallId: 'tc1' },
        { type: 'tool.result', toolCallId: 'tc1', summary: 'sunny', durationMs: 100 },
        { type: 'working_cue', action: 'start' },
        { type: 'state.change', state: 'SPEAKING' },
        { type: 'error', code: 'E001', message: 'Something failed' },
      ];

      for (const msg of messages) {
        const frame = encodeJsonFrame(msg);
        const decoded = decodeFrame(frame);
        expect(decoded.type).toBe('json');
        if (decoded.type === 'json') {
          expect(decoded.message).toEqual(msg);
        }
      }
    });

    it('roundtrips audio data faithfully', () => {
      // Simulate 16-bit PCM samples
      const pcm = Buffer.alloc(200);
      for (let i = 0; i < pcm.length; i += 2) {
        pcm.writeInt16LE(Math.floor(Math.random() * 65536) - 32768, i);
      }

      const frame = encodeAudioFrame(pcm);
      const decoded = decodeFrame(frame);

      expect(decoded.type).toBe('audio');
      if (decoded.type === 'audio') {
        expect(Buffer.compare(decoded.audio, pcm)).toBe(0);
      }
    });
  });

  // --- Constants ---
  describe('frame type constants', () => {
    it('FRAME_TYPE_JSON is 0x00', () => {
      expect(FRAME_TYPE_JSON).toBe(0x00);
    });

    it('FRAME_TYPE_AUDIO is 0x01', () => {
      expect(FRAME_TYPE_AUDIO).toBe(0x01);
    });

    it('constants are different', () => {
      expect(FRAME_TYPE_JSON).not.toBe(FRAME_TYPE_AUDIO);
    });
  });
});
