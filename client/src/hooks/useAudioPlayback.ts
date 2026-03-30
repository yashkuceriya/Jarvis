import { useCallback, useRef } from 'react';
import { PlaybackManager, type PlaybackMetrics } from '../audio/playback-manager';
import type { AudioFrameHeader } from '../lib/ws-protocol';

interface UseAudioPlaybackReturn {
  isPlaying: () => boolean;
  enqueue: (pcmData: ArrayBuffer, header?: AudioFrameHeader) => void;
  stop: () => void;
  getManager: () => PlaybackManager;
  getMetrics: () => PlaybackMetrics;
}

export function useAudioPlayback(): UseAudioPlaybackReturn {
  const managerRef = useRef<PlaybackManager>(new PlaybackManager());

  const enqueue = useCallback((pcmData: ArrayBuffer, header?: AudioFrameHeader) => {
    managerRef.current.enqueue(pcmData, header);
  }, []);

  const stop = useCallback(() => {
    managerRef.current.stop();
  }, []);

  const isPlaying = useCallback(() => {
    return managerRef.current.isPlaying();
  }, []);

  const getManager = useCallback(() => {
    return managerRef.current;
  }, []);

  const getMetrics = useCallback(() => {
    return managerRef.current.getMetrics();
  }, []);

  return { isPlaying, enqueue, stop, getManager, getMetrics };
}
