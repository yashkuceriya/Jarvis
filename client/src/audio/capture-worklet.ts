// AudioWorkletProcessor for microphone capture
// Runs on the audio thread — no main thread jitter
// Outputs PCM 16-bit mono at the AudioContext's sample rate

class CaptureProcessor extends AudioWorkletProcessor {
  private bufferSize = 2048; // ~128ms at 16kHz
  private buffer: Float32Array;
  private writeIndex = 0;

  constructor() {
    super();
    this.buffer = new Float32Array(this.bufferSize);
  }

  process(inputs: Float32Array[][], _outputs: Float32Array[][], _params: Record<string, Float32Array>) {
    const input = inputs[0]?.[0];
    if (!input) return true;

    // Accumulate samples into buffer
    for (let i = 0; i < input.length; i++) {
      this.buffer[this.writeIndex++] = input[i];

      if (this.writeIndex >= this.bufferSize) {
        // Buffer full — send to main thread
        this.port.postMessage({
          type: 'audio',
          samples: this.buffer.slice(),
          sampleRate: sampleRate,
        });
        this.writeIndex = 0;
      }
    }

    return true;
  }
}

registerProcessor('capture-processor', CaptureProcessor);
