import { useCallback, useRef, useEffect } from 'react';
import type { OrchestratorState } from '../lib/ws-protocol';

interface UseBargeInReturn {
  checkBargeIn: (inputLevel: number) => void;
}

const BARGE_IN_THRESHOLD = 0.02; // RMS threshold to detect speech
const BARGE_IN_DEBOUNCE_MS = 200;

export function useBargeIn(
  state: OrchestratorState,
  isPlaying: () => boolean,
  onBargeIn: () => void,
  stopPlayback: () => void
): UseBargeInReturn {
  const lastBargeInRef = useRef(0);

  const checkBargeIn = useCallback((inputLevel: number) => {
    // Only trigger barge-in when assistant is speaking
    if (state !== 'SPEAKING' || !isPlaying()) return;

    // Check if input level exceeds speech threshold
    if (inputLevel < BARGE_IN_THRESHOLD) return;

    // Debounce
    const now = Date.now();
    if (now - lastBargeInRef.current < BARGE_IN_DEBOUNCE_MS) return;
    lastBargeInRef.current = now;

    // Trigger barge-in
    stopPlayback();
    onBargeIn();
  }, [state, isPlaying, onBargeIn, stopPlayback]);

  return { checkBargeIn };
}
