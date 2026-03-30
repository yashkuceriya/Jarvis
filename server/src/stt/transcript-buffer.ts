import { EventEmitter } from 'events';
import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('transcript-buffer');

export class TranscriptBuffer extends EventEmitter {
  private finals: string[] = [];
  private currentInterim = '';

  addInterim(text: string, confidence: number) {
    this.currentInterim = text;
    this.emit('interim', this.getFullText(), confidence);
  }

  addFinal(text: string, words?: Array<{ word: string; start: number; end: number }>) {
    if (text.trim()) {
      this.finals.push(text.trim());
      this.currentInterim = '';
      this.emit('final', this.getFullText());
    }
  }

  commitUtterance() {
    const fullText = this.getFullText().trim();
    if (fullText) {
      log.info({ transcript: fullText }, 'Utterance complete');
      this.emit('utterance_complete', fullText);
    }
    this.reset();
  }

  private getFullText(): string {
    const parts = [...this.finals];
    if (this.currentInterim) {
      parts.push(this.currentInterim);
    }
    return parts.join(' ');
  }

  reset() {
    this.finals = [];
    this.currentInterim = '';
  }
}
