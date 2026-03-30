import { useCallback, useRef, useState } from 'react';
import { float32ToPCM16, downsample, calculateRMS } from '../lib/audio-utils';

interface AudioMetrics {
  rms: number;
  peak: number;
  clipping: number;
  noiseFloor: number;
  agcGain: number;
}

interface UseAudioCaptureReturn {
  capturing: boolean;
  inputLevel: number;
  audioMetrics: AudioMetrics | undefined;
  analyserNode: AnalyserNode | null;
  start: (onAudioData: (pcm: ArrayBuffer) => void) => Promise<void>;
  stop: () => void;
}

const DEFAULT_METRICS: AudioMetrics = {
  rms: 0,
  peak: 0,
  clipping: 0,
  noiseFloor: 0,
  agcGain: 1,
};

export function useAudioCapture(): UseAudioCaptureReturn {
  const [capturing, setCapturing] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [audioMetrics, setAudioMetrics] = useState<AudioMetrics | undefined>(undefined);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const start = useCallback(async (onAudioData: (pcm: ArrayBuffer) => void) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 16000,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const audioContext = new AudioContext({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      // Load AudioWorklet from public directory (must be standalone JS, not bundled)
      await audioContext.audioWorklet.addModule('/capture-worklet.js');

      const source = audioContext.createMediaStreamSource(stream);

      // Create AnalyserNode for spectrum visualization
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      analyserRef.current = analyser;
      setAnalyserNode(analyser);

      const workletNode = new AudioWorkletNode(audioContext, 'capture-processor');
      workletNodeRef.current = workletNode;

      workletNode.port.onmessage = (event) => {
        if (event.data.type === 'audio') {
          const samples: Float32Array = event.data.samples;
          const nativeSampleRate: number = event.data.sampleRate;

          // Calculate input level for UI
          const rms = calculateRMS(samples);
          setInputLevel(rms);

          // Parse metrics from worklet
          if (event.data.metrics) {
            setAudioMetrics(event.data.metrics as AudioMetrics);
          }

          // Downsample to 16kHz if needed
          const downsampled = nativeSampleRate !== 16000
            ? downsample(samples, nativeSampleRate, 16000)
            : samples;

          // Convert to PCM 16-bit
          const pcm = float32ToPCM16(downsampled);
          onAudioData(pcm);
        }
      };

      // Connect: source -> analyser -> workletNode
      source.connect(analyser);
      analyser.connect(workletNode);
      // Do NOT connect to destination — that would play mic audio through speakers.
      // The worklet's process() runs as long as it has an input connected.

      setCapturing(true);
    } catch (err) {
      console.error('Failed to start audio capture:', err);
      throw err;
    }
  }, []);

  const stop = useCallback(() => {
    workletNodeRef.current?.disconnect();
    workletNodeRef.current = null;

    analyserRef.current?.disconnect();
    analyserRef.current = null;
    setAnalyserNode(null);

    audioContextRef.current?.close();
    audioContextRef.current = null;

    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;

    setCapturing(false);
    setInputLevel(0);
    setAudioMetrics(undefined);
  }, []);

  return { capturing, inputLevel, audioMetrics, analyserNode, start, stop };
}
