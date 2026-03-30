// Subtle audio cue played when Jarvis is "working" on a tool call
// Uses OscillatorNode to generate a soft chime

export class WorkingCue {
  private audioContext: AudioContext;
  private oscillator: OscillatorNode | null = null;
  private gainNode: GainNode;

  constructor(audioContext: AudioContext) {
    this.audioContext = audioContext;
    this.gainNode = this.audioContext.createGain();
    this.gainNode.gain.value = 0;
    this.gainNode.connect(this.audioContext.destination);
  }

  start() {
    this.stop();

    this.oscillator = this.audioContext.createOscillator();
    this.oscillator.type = 'sine';
    this.oscillator.frequency.value = 440;
    this.oscillator.connect(this.gainNode);

    const now = this.audioContext.currentTime;

    // Gentle fade in
    this.gainNode.gain.setValueAtTime(0, now);
    this.gainNode.gain.linearRampToValueAtTime(0.05, now + 0.3);

    // Subtle pulsing
    this.oscillator.frequency.setValueAtTime(440, now);
    this.oscillator.frequency.linearRampToValueAtTime(520, now + 0.5);
    this.oscillator.frequency.linearRampToValueAtTime(440, now + 1.0);

    this.oscillator.start(now);
  }

  stop() {
    if (this.oscillator) {
      const now = this.audioContext.currentTime;
      this.gainNode.gain.linearRampToValueAtTime(0, now + 0.1);
      this.oscillator.stop(now + 0.15);
      this.oscillator = null;
    }
  }
}
