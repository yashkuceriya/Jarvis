// Convert Float32Array to 16-bit PCM for sending to server
export function float32ToPCM16(float32: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

// Convert 16-bit PCM to Float32Array for Web Audio API playback
export function pcm16ToFloat32(pcm: ArrayBuffer, sampleRate: number = 24000): Float32Array {
  const view = new DataView(pcm);
  const samples = pcm.byteLength / 2;
  const float32 = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const sample = view.getInt16(i * 2, true);
    float32[i] = sample / 32768;
  }
  return float32;
}

// Downsample from one sample rate to another
export function downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    output[i] = input[Math.floor(i * ratio)];
  }
  return output;
}

// Calculate RMS level (0-1) for input level metering
export function calculateRMS(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}
