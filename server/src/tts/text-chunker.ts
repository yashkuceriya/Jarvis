import { EventEmitter } from 'events';

const SENTENCE_ENDINGS = /([.!?])\s/;
const MIN_CHUNK_LENGTH = 10;

export class TextChunker extends EventEmitter {
  private buffer = '';

  add(text: string): void {
    this.buffer += text;

    // Try to split at sentence boundaries
    while (true) {
      const match = SENTENCE_ENDINGS.exec(this.buffer);
      if (!match) break;

      const splitIndex = match.index + match[1].length;
      const chunk = this.buffer.slice(0, splitIndex).trim();

      if (chunk.length >= MIN_CHUNK_LENGTH) {
        this.emit('chunk', chunk + ' ');
        this.buffer = this.buffer.slice(splitIndex).trimStart();
      } else {
        // Chunk too small, wait for more text
        break;
      }
    }
  }

  flush(): string | null {
    const remaining = this.buffer.trim();
    this.buffer = '';
    return remaining.length > 0 ? remaining : null;
  }

  reset(): void {
    this.buffer = '';
    this.removeAllListeners('chunk');
  }
}
