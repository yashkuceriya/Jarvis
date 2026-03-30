import { useCallback, useRef, useState } from 'react';

interface UseWebSpeechReturn {
  supported: boolean;
  listening: boolean;
  transcript: string;
  start: (onResult: (text: string, isFinal: boolean) => void) => void;
  stop: () => void;
}

const SpeechRecognitionAPI =
  typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : null;

export function useWebSpeech(): UseWebSpeechReturn {
  const supported = !!SpeechRecognitionAPI;
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const recognitionRef = useRef<any>(null);
  const callbackRef = useRef<((text: string, isFinal: boolean) => void) | null>(null);
  const activeRef = useRef(false);

  const start = useCallback((onResult: (text: string, isFinal: boolean) => void) => {
    if (!SpeechRecognitionAPI) {
      console.error('[Web Speech] Not supported in this browser');
      return;
    }

    // Stop existing if any
    if (recognitionRef.current) {
      activeRef.current = false;
      try { recognitionRef.current.stop(); } catch {}
    }

    callbackRef.current = onResult;
    activeRef.current = true;

    const recognition = new SpeechRecognitionAPI();
    recognitionRef.current = recognition;

    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      console.log('[Web Speech] Listening...');
      setListening(true);
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      let finalText = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += text;
        } else {
          interim += text;
        }
      }

      if (interim) {
        setTranscript(interim);
        callbackRef.current?.(interim, false);
      }

      if (finalText) {
        setTranscript('');
        callbackRef.current?.(finalText.trim(), true);
      }
    };

    recognition.onerror = (e: any) => {
      if (e.error === 'no-speech') return; // Normal — just silence
      if (e.error === 'aborted') return; // We stopped it
      console.error('[Web Speech] Error:', e.error);
    };

    recognition.onend = () => {
      setListening(false);
      // Auto-restart if we're still supposed to be active
      if (activeRef.current && recognitionRef.current) {
        console.log('[Web Speech] Restarting...');
        setTimeout(() => {
          if (activeRef.current) {
            try { recognition.start(); } catch {}
          }
        }, 100);
      }
    };

    try {
      recognition.start();
    } catch (e) {
      console.error('[Web Speech] Failed to start:', e);
      activeRef.current = false;
    }
  }, []);

  const stop = useCallback(() => {
    activeRef.current = false;
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
    setListening(false);
    setTranscript('');
  }, []);

  return { supported, listening, transcript, start, stop };
}
