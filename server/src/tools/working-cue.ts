import { config } from '../config.js';

// Emits a working cue callback after a delay if the tool is still running
export function scheduleWorkingCue(
  emitWorkingCue: () => void,
  abortSignal: AbortSignal
): () => void {
  const timer = setTimeout(() => {
    if (!abortSignal.aborted) {
      emitWorkingCue();
    }
  }, config.workingCueDelayMs);

  return () => clearTimeout(timer);
}
