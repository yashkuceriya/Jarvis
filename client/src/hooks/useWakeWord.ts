import { useState, useCallback, useRef } from 'react';

// Wake word detection placeholder
// Full implementation would use openWakeWord ONNX model via onnxruntime-web
// For MVP, this provides the hook interface for future integration

interface UseWakeWordReturn {
  enabled: boolean;
  detected: boolean;
  enable: () => void;
  disable: () => void;
  reset: () => void;
}

export function useWakeWord(): UseWakeWordReturn {
  const [enabled, setEnabled] = useState(false);
  const [detected, setDetected] = useState(false);

  const enable = useCallback(() => {
    setEnabled(true);
    // TODO: Load ONNX model and start wake word detection
    console.log('[Wake Word] Enabled — awaiting openWakeWord model integration');
  }, []);

  const disable = useCallback(() => {
    setEnabled(false);
    setDetected(false);
  }, []);

  const reset = useCallback(() => {
    setDetected(false);
  }, []);

  return { enabled, detected, enable, disable, reset };
}
