import React, { useEffect, useRef } from 'react';

interface SpectralAnalyzerProps {
  analyserNode: AnalyserNode | null;
  width?: number;
  height?: number;
}

/**
 * Compact real-time 64-band FFT frequency spectrum display.
 * Renders a bar-chart with a blue-to-purple gradient, frequency labels,
 * and smooth 60 fps animation via requestAnimationFrame.
 */
export const SpectralAnalyzer: React.FC<SpectralAnalyzerProps> = ({
  analyserNode,
  width = 300,
  height = 80,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !analyserNode) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Use a power-of-two FFT size that gives us plenty of bins
    analyserNode.fftSize = 256;
    analyserNode.smoothingTimeConstant = 0.8;
    const bufferLength = analyserNode.frequencyBinCount; // 128
    const dataArray = new Uint8Array(bufferLength);

    const BANDS = 64;
    const nyquist = analyserNode.context.sampleRate / 2;

    // Frequency label positions
    const freqLabels = [250, 1000, 4000, 8000];

    /**
     * Map a frequency to an x-position using a logarithmic scale.
     * We scale from ~60 Hz to nyquist.
     */
    const minFreqLog = Math.log10(60);
    const maxFreqLog = Math.log10(nyquist);

    function freqToX(freq: number): number {
      const logPos = (Math.log10(freq) - minFreqLog) / (maxFreqLog - minFreqLog);
      return logPos * width;
    }

    /**
     * For each of our 64 bands, determine the corresponding FFT bin range
     * using a logarithmic frequency mapping.
     */
    const bandEdges: Array<{ startBin: number; endBin: number }> = [];
    for (let b = 0; b < BANDS; b++) {
      const fLow = Math.pow(10, minFreqLog + (b / BANDS) * (maxFreqLog - minFreqLog));
      const fHigh = Math.pow(10, minFreqLog + ((b + 1) / BANDS) * (maxFreqLog - minFreqLog));
      const startBin = Math.max(0, Math.round((fLow / nyquist) * bufferLength));
      const endBin = Math.min(bufferLength - 1, Math.round((fHigh / nyquist) * bufferLength));
      bandEdges.push({ startBin, endBin: Math.max(startBin, endBin) });
    }

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const draw = () => {
      analyserNode.getByteFrequencyData(dataArray);

      // Clear
      ctx.fillStyle = '#08090d';
      ctx.fillRect(0, 0, width, height);

      const barWidth = (width / BANDS) - 1;
      const labelAreaHeight = 14;
      const chartHeight = height - labelAreaHeight;

      // Draw bars
      for (let b = 0; b < BANDS; b++) {
        const { startBin, endBin } = bandEdges[b];
        // Average the bins in this band
        let sum = 0;
        const count = endBin - startBin + 1;
        for (let j = startBin; j <= endBin; j++) {
          sum += dataArray[j];
        }
        const avg = sum / count; // 0-255
        const normalized = avg / 255;
        const barHeight = normalized * chartHeight;

        const x = (b / BANDS) * width;

        // Color gradient: blue (low) to purple (high)
        const t = b / BANDS;
        const r = Math.round(50 + t * 130);   // 50  -> 180
        const g = Math.round(80 - t * 50);    // 80  -> 30
        const bVal = Math.round(220 + t * 35); // 220 -> 255

        ctx.fillStyle = `rgb(${r}, ${g}, ${bVal})`;
        ctx.fillRect(x, chartHeight - barHeight, Math.max(barWidth, 1), barHeight);
      }

      // Draw frequency labels
      ctx.fillStyle = '#4a4c5e';
      ctx.font = '9px Inter, sans-serif';
      ctx.textAlign = 'center';
      for (const freq of freqLabels) {
        const x = freqToX(freq);
        if (x >= 0 && x <= width) {
          const label = freq >= 1000 ? `${freq / 1000}kHz` : `${freq}Hz`;
          ctx.fillText(label, x, height - 2);

          // Subtle tick mark
          ctx.strokeStyle = '#4a4c5e33';
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, chartHeight);
          ctx.stroke();
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [analyserNode, width, height]);

  return (
    <canvas
      ref={canvasRef}
      className="spectral-analyzer-canvas"
      style={{ width, height }}
    />
  );
};
