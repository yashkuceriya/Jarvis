import { useState, useCallback } from 'react';

export type VADState = 'speech' | 'silence';

interface UseVADIndicatorReturn {
  vadState: VADState;
  updateVAD: (inputLevel: number) => void;
}

const SPEECH_THRESHOLD = 0.015;
const SILENCE_THRESHOLD = 0.008;

export function useVADIndicator(): UseVADIndicatorReturn {
  const [vadState, setVadState] = useState<VADState>('silence');

  const updateVAD = useCallback((inputLevel: number) => {
    setVadState(prev => {
      if (prev === 'silence' && inputLevel > SPEECH_THRESHOLD) return 'speech';
      if (prev === 'speech' && inputLevel < SILENCE_THRESHOLD) return 'silence';
      return prev;
    });
  }, []);

  return { vadState, updateVAD };
}
