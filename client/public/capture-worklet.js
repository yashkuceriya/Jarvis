// AudioWorkletProcessor for microphone capture — Frontier Audio production build
// Standalone JS file — loaded via audioContext.audioWorklet.addModule()
// Runs on the audio thread for jitter-free processing
//
// Features:
//   - Automatic Gain Control (AGC) with attack/release envelope
//   - Clipping detection (samples at +/-1.0)
//   - Per-buffer RMS level calculation
//   - Peak level tracking with slow decay
//   - Noise floor estimation (running minimum RMS over 2 seconds)
//   - Audio quality metrics emitted alongside sample data

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 2048;
    this.buffer = new Float32Array(this.bufferSize);
    this.writeIndex = 0;

    // --- AGC state ---
    // Target RMS: -18 dBFS => 10^(-18/20) ≈ 0.12589
    this.agcTargetRMS = 0.12589;
    this.agcGain = 1.0;
    this.agcMinGain = 0.1;
    this.agcMaxGain = 10.0;
    // Attack: fast rise (ms → per-sample smoothing coefficient)
    // Release: slow fall
    // These are recalculated once we know the sampleRate (first process call)
    this.agcAttackCoeff = 0;
    this.agcReleaseCoeff = 0;
    this.agcCoeffsInitialized = false;

    // --- Peak tracking with decay ---
    this.peakLevel = 0;
    this.peakDecayPerSample = 0; // computed on first call

    // --- Noise floor estimation ---
    // Keep a ring of per-buffer RMS values covering ~2 seconds.
    // At bufferSize=2048 and 16 kHz that is ~128 ms per buffer,
    // so we need ceil(2000/128) = 16 slots. We use 16 as default;
    // recalculated on first call when sampleRate is known.
    this.noiseFloorRingSize = 16;
    this.noiseFloorRing = new Float32Array(this.noiseFloorRingSize);
    this.noiseFloorRing.fill(1); // start high so minimum converges quickly
    this.noiseFloorWriteIdx = 0;
  }

  /**
   * Initialise sample-rate-dependent coefficients on the first process() call,
   * because the global `sampleRate` is available inside the worklet scope.
   */
  _initCoeffs() {
    const sr = sampleRate; // global in AudioWorklet scope
    // Attack  = 10 ms  → coefficient per sample
    // Release = 100 ms → coefficient per sample
    this.agcAttackCoeff = 1 - Math.exp(-1 / (sr * 0.010));
    this.agcReleaseCoeff = 1 - Math.exp(-1 / (sr * 0.100));

    // Peak decay: ~300 ms time constant
    this.peakDecayPerSample = 1 - Math.exp(-1 / (sr * 0.300));

    // Noise floor ring length: cover ~2 seconds worth of buffers
    const bufferDuration = this.bufferSize / sr; // seconds per buffer
    this.noiseFloorRingSize = Math.max(4, Math.ceil(2.0 / bufferDuration));
    this.noiseFloorRing = new Float32Array(this.noiseFloorRingSize);
    this.noiseFloorRing.fill(1);
    this.noiseFloorWriteIdx = 0;

    this.agcCoeffsInitialized = true;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;

    if (!this.agcCoeffsInitialized) {
      this._initCoeffs();
    }

    for (let i = 0; i < input.length; i++) {
      this.buffer[this.writeIndex++] = input[i];

      if (this.writeIndex >= this.bufferSize) {
        this._processBuffer();
        this.writeIndex = 0;
      }
    }

    return true;
  }

  /**
   * Analyse the full buffer, apply AGC, compute metrics, and post to main thread.
   */
  _processBuffer() {
    const len = this.bufferSize;

    // ----- Compute pre-AGC RMS & peak -----
    let sumSq = 0;
    let rawPeak = 0;
    for (let i = 0; i < len; i++) {
      const s = this.buffer[i];
      sumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > rawPeak) rawPeak = abs;
    }
    const rawRMS = Math.sqrt(sumSq / len);

    // ----- Compute desired AGC gain -----
    let desiredGain = this.agcGain;
    if (rawRMS > 1e-6) {
      desiredGain = this.agcTargetRMS / rawRMS;
    }
    // Clamp
    if (desiredGain < this.agcMinGain) desiredGain = this.agcMinGain;
    if (desiredGain > this.agcMaxGain) desiredGain = this.agcMaxGain;

    // Smooth gain transition per-sample (attack if increasing, release if decreasing)
    const coeff = desiredGain > this.agcGain ? this.agcAttackCoeff : this.agcReleaseCoeff;

    // ----- Apply AGC sample-by-sample, track clipping & post-AGC peak -----
    let clipping = 0;
    let postSumSq = 0;
    let postPeak = 0;

    for (let i = 0; i < len; i++) {
      // Smooth gain envelope
      this.agcGain += coeff * (desiredGain - this.agcGain);

      let s = this.buffer[i] * this.agcGain;

      // Hard-clip to [-1, 1]
      if (s > 1.0) { s = 1.0; clipping++; }
      else if (s < -1.0) { s = -1.0; clipping++; }

      // Detect samples that exactly hit +/-1.0 (pre-clip)
      if (this.buffer[i] >= 1.0 || this.buffer[i] <= -1.0) {
        clipping++;
      }

      this.buffer[i] = s;

      postSumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > postPeak) postPeak = abs;
    }

    const postRMS = Math.sqrt(postSumSq / len);

    // ----- Peak tracking with decay -----
    if (postPeak > this.peakLevel) {
      this.peakLevel = postPeak;
    } else {
      // Exponential decay approximation across the buffer
      const decay = Math.pow(1 - this.peakDecayPerSample, len);
      this.peakLevel *= decay;
    }

    // ----- Noise floor estimation (running min RMS over ~2 s) -----
    this.noiseFloorRing[this.noiseFloorWriteIdx] = postRMS;
    this.noiseFloorWriteIdx = (this.noiseFloorWriteIdx + 1) % this.noiseFloorRingSize;

    let noiseFloor = 1;
    for (let i = 0; i < this.noiseFloorRingSize; i++) {
      if (this.noiseFloorRing[i] < noiseFloor) {
        noiseFloor = this.noiseFloorRing[i];
      }
    }

    // ----- Post message with audio + metrics -----
    this.port.postMessage({
      type: 'audio',
      samples: this.buffer.slice(),
      sampleRate: sampleRate,
      metrics: {
        rms: postRMS,
        peak: this.peakLevel,
        clipping: clipping,
        noiseFloor: noiseFloor,
        agcGain: this.agcGain,
      },
    });
  }
}

registerProcessor('capture-processor', CaptureProcessor);
