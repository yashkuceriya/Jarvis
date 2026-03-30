import React, { useEffect, useRef, useState } from 'react';
import type { OrchestratorState } from '../lib/ws-protocol';
import type { VADState } from '../hooks/useVADIndicator';
import { SpectralAnalyzer } from './SpectralAnalyzer';

interface AudioMetrics {
  rms: number;
  peak: number;
  clipping: number;
  noiseFloor: number;
  agcGain: number;
}

interface AudioHealthPanelProps {
  inputLevel: number;
  vadState: VADState;
  ttsState: 'idle' | 'buffering' | 'playing';
  bargeInCount: number;
  orchestratorState: OrchestratorState;
  audioMetrics?: AudioMetrics;
  analyserNode: AnalyserNode | null;
}

/**
 * Mini waveform indicator (100x20px canvas) that shows a rolling waveform
 * driven by the current input level.
 */
const MiniWaveform: React.FC<{ level: number }> = ({ level }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<number[]>(new Array(50).fill(0));

  useEffect(() => {
    const history = historyRef.current;
    history.push(level);
    if (history.length > 50) history.shift();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 100;
    const h = 20;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let i = 0; i < history.length; i++) {
      const x = (i / (history.length - 1)) * w;
      // Map level (0-1) to vertical position; centre line is h/2
      const amplitude = Math.min(history[i] * 8, 1); // amplify for visibility
      const y = (h / 2) - amplitude * (h / 2);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Mirror
    ctx.strokeStyle = '#6366f166';
    ctx.beginPath();
    for (let i = 0; i < history.length; i++) {
      const x = (i / (history.length - 1)) * w;
      const amplitude = Math.min(history[i] * 8, 1);
      const y = (h / 2) + amplitude * (h / 2);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [level]);

  return (
    <canvas
      ref={canvasRef}
      className="mini-waveform"
      style={{ width: 100, height: 20 }}
    />
  );
};

export const AudioHealthPanel: React.FC<AudioHealthPanelProps> = ({
  inputLevel,
  vadState,
  ttsState,
  bargeInCount,
  orchestratorState,
  audioMetrics,
  analyserNode,
}) => {
  const [expanded, setExpanded] = useState(false);

  // --- Network estimation state ---
  const [networkRTT, setNetworkRTT] = useState<number | null>(null);
  const [networkJitter, setNetworkJitter] = useState<number | null>(null);
  const rttHistoryRef = useRef<number[]>([]);

  // Simple RTT estimation: send pings to the same origin
  useEffect(() => {
    if (!expanded) return;

    let cancelled = false;

    const measureRTT = async () => {
      try {
        const start = performance.now();
        await fetch(window.location.origin, { method: 'HEAD', cache: 'no-store' });
        const rtt = performance.now() - start;

        if (cancelled) return;

        const history = rttHistoryRef.current;
        history.push(rtt);
        if (history.length > 10) history.shift();

        const avg = history.reduce((a, b) => a + b, 0) / history.length;
        setNetworkRTT(Math.round(avg));

        // Jitter: average absolute deviation from mean
        if (history.length >= 2) {
          const deviations = history.map(v => Math.abs(v - avg));
          const jitter = deviations.reduce((a, b) => a + b, 0) / deviations.length;
          setNetworkJitter(Math.round(jitter * 10) / 10);
        }
      } catch {
        // ignore network errors
      }
    };

    measureRTT();
    const interval = setInterval(measureRTT, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [expanded]);

  if (!expanded) {
    return (
      <button className="health-toggle" onClick={() => setExpanded(true)} title="Audio Health">
        &#9881;
      </button>
    );
  }

  const inputDb = inputLevel > 0 ? Math.round(20 * Math.log10(inputLevel)) : -Infinity;
  const snr = audioMetrics && audioMetrics.noiseFloor > 0
    ? Math.round(20 * Math.log10(audioMetrics.rms / audioMetrics.noiseFloor))
    : null;

  return (
    <div className="audio-health-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Audio Health</h3>
        <button
          onClick={() => setExpanded(false)}
          style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
        >
          &#10005;
        </button>
      </div>

      {/* --- Input Level + Waveform --- */}
      <div className="health-row">
        <span className="health-label">Input Level</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MiniWaveform level={inputLevel} />
          <span className={`health-value ${inputLevel > 0.01 ? 'active' : 'inactive'}`}>
            {isFinite(inputDb) ? `${inputDb} dBFS` : '--'}
          </span>
        </div>
      </div>

      <div className="health-row">
        <span className="health-label">VAD State</span>
        <span className={`health-value ${vadState === 'speech' ? 'active' : 'inactive'}`}>
          {vadState === 'speech' ? 'Speech' : 'Silence'}
        </span>
      </div>

      <div className="health-row">
        <span className="health-label">AEC</span>
        <span className="health-value active">Enabled (browser)</span>
      </div>

      <div className="health-row">
        <span className="health-label">TTS State</span>
        <span className={`health-value ${ttsState === 'playing' ? 'active' : 'inactive'}`}>
          {ttsState.charAt(0).toUpperCase() + ttsState.slice(1)}
        </span>
      </div>

      <div className="health-row">
        <span className="health-label">Barge-Ins</span>
        <span className={`health-value ${bargeInCount > 0 ? 'warning' : 'inactive'}`}>
          {bargeInCount}
        </span>
      </div>

      <div className="health-row">
        <span className="health-label">Pipeline</span>
        <span className="health-value">{orchestratorState}</span>
      </div>

      {/* --- Audio Quality Metrics --- */}
      {audioMetrics && (
        <>
          <div className="health-section-divider" />
          <h3>Audio Quality</h3>

          <div className="health-row">
            <span className="health-label">RMS</span>
            <span className="health-value">{audioMetrics.rms.toFixed(4)}</span>
          </div>

          <div className="health-row">
            <span className="health-label">Peak</span>
            <span className={`health-value ${audioMetrics.peak > 0.95 ? 'warning' : ''}`}>
              {audioMetrics.peak.toFixed(4)}
            </span>
          </div>

          <div className="health-row">
            <span className="health-label">Clipping</span>
            <span className={`health-value ${audioMetrics.clipping > 0 ? 'warning' : 'inactive'}`}>
              {audioMetrics.clipping}
            </span>
          </div>

          <div className="health-row">
            <span className="health-label">Noise Floor</span>
            <span className="health-value">
              {audioMetrics.noiseFloor > 0
                ? `${Math.round(20 * Math.log10(audioMetrics.noiseFloor))} dBFS`
                : '--'}
            </span>
          </div>

          <div className="health-row">
            <span className="health-label">AGC Gain</span>
            <span className="health-value">{audioMetrics.agcGain.toFixed(2)}x</span>
          </div>

          <div className="health-row">
            <span className="health-label">SNR (est.)</span>
            <span className={`health-value ${snr !== null && snr < 10 ? 'warning' : ''}`}>
              {snr !== null && isFinite(snr) ? `${snr} dB` : '--'}
            </span>
          </div>
        </>
      )}

      {/* --- Spectral Analyzer --- */}
      <div className="health-section-divider" />
      <h3>Spectrum</h3>
      <SpectralAnalyzer analyserNode={analyserNode} width={300} height={80} />

      {/* --- Network --- */}
      <div className="health-section-divider" />
      <h3>Network</h3>

      <div className="health-row">
        <span className="health-label">RTT (est.)</span>
        <span className={`health-value ${networkRTT !== null && networkRTT > 200 ? 'warning' : ''}`}>
          {networkRTT !== null ? `${networkRTT} ms` : '--'}
        </span>
      </div>

      <div className="health-row">
        <span className="health-label">Jitter</span>
        <span className={`health-value ${networkJitter !== null && networkJitter > 50 ? 'warning' : ''}`}>
          {networkJitter !== null ? `${networkJitter} ms` : '--'}
        </span>
      </div>
    </div>
  );
};
