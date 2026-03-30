// Audio format conversion utilities
// ElevenLabs outputs PCM 24kHz 16-bit mono
// Client expects PCM for Web Audio API playback

export function pcm24kTo16k(input: Buffer): Buffer {
  // Simple 3:2 decimation for 24kHz → 16kHz
  const samples = input.length / 2; // 16-bit = 2 bytes per sample
  const ratio = 24000 / 16000; // 1.5
  const outputSamples = Math.floor(samples / ratio);
  const output = Buffer.alloc(outputSamples * 2);

  for (let i = 0; i < outputSamples; i++) {
    const srcIndex = Math.floor(i * ratio);
    const srcOffset = srcIndex * 2;
    if (srcOffset + 1 < input.length) {
      output[i * 2] = input[srcOffset];
      output[i * 2 + 1] = input[srcOffset + 1];
    }
  }

  return output;
}

export function pcmToFloat32(pcm16: Buffer): Float32Array {
  const samples = pcm16.length / 2;
  const float32 = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const sample = pcm16.readInt16LE(i * 2);
    float32[i] = sample / 32768;
  }
  return float32;
}
