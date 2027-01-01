export class Sound {
  private context?: AudioContext;
  private noise?: AudioBuffer;

  unlock() {
    if (!window.AudioContext) return;
    this.context ??= new AudioContext();
    if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    if (this.noise) return;
    this.noise = this.context.createBuffer(1, this.context.sampleRate * 0.14, this.context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  hit(combo: number) {
    const context = this.context;
    if (!context || !this.noise || context.state !== 'running') return;
    const now = context.currentTime;
    const splash = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    splash.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2350, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.11);
    envelope.gain.setValueAtTime(0.18, now);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    splash.connect(filter).connect(envelope).connect(context.destination);
    splash.start(now);
    this.tone(265 + Math.min(combo, 7) * 68, 105 + combo * 22, 0.12, 0.12);
  }

  thorn() { this.tone(116, 38, 0.24, 0.14); }
  start() { this.tone(280, 520, 0.17, 0.05); }

  private tone(high: number, low: number, duration: number, volume: number) {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(high, now);
    oscillator.frequency.exponentialRampToValueAtTime(low, now + duration);
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(volume, now + 0.007);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}
