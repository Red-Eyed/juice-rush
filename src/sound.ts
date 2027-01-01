import track from './music.mp3?url';

const musicVolume = 0.21;
const comboNotes = [440, 523.25, 587.33, 659.25, 783.99, 880];

export class Sound {
  private context?: AudioContext;
  private noise?: AudioBuffer;
  private musicBuffer?: Promise<AudioBuffer>;
  private musicBus?: GainNode;
  private musicLoop?: AudioBufferSourceNode;
  private musicOffset = 0;
  private musicStartedAt = 0;
  private wantsMusic = false;
  private recentSwish = -Infinity;

  get musicPlaying() { return this.musicLoop !== undefined && this.context?.state === 'running'; }

  unlock() {
    if (!window.AudioContext) return;
    this.context ??= new AudioContext();
    if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    if (this.noise) return;
    this.noise = this.context.createBuffer(1, Math.round(this.context.sampleRate * 0.36), this.context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.musicBus = this.context.createGain();
    this.musicBus.gain.value = musicVolume;
    this.musicBus.connect(this.context.destination);
  }

  music(enabled: boolean, restart = false) {
    this.wantsMusic = enabled;
    if (!enabled || restart) this.stopMusic(restart);
    const context = this.context;
    if (!enabled || !context || this.musicLoop) return;

    this.musicBuffer ??= fetch(track).then((response) => {
      if (!response.ok) throw new Error('Soundtrack could not be loaded');
      return response.arrayBuffer();
    }).then((bytes) => context.decodeAudioData(bytes)).catch((error: unknown) => {
      this.musicBuffer = undefined;
      throw error;
    });

    void this.musicBuffer.then((buffer) => {
      if (!this.wantsMusic || this.musicLoop) return;
      const loop = context.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      loop.connect(this.musicBus!);
      this.musicOffset %= buffer.duration;
      this.musicStartedAt = context.currentTime;
      this.musicLoop = loop;
      loop.start(0, this.musicOffset);
    }).catch(() => {});
  }

  private stopMusic(restart: boolean) {
    if (this.musicLoop && this.context) {
      this.musicOffset += this.context.currentTime - this.musicStartedAt;
      this.musicLoop.stop();
      this.musicLoop.disconnect();
      this.musicLoop = undefined;
    }
    if (restart) this.musicOffset = 0;
  }

  swish() {
    const now = this.context?.currentTime;
    if (now === undefined || now - this.recentSwish < 0.16) return;
    this.recentSwish = now;
    this.texture('bandpass', 3250, 810, 0.115, 0.043, 0.75, 0.005);
  }

  hit(combo: number) {
    this.texture('bandpass', 1720, 320, 0.16, 0.22, 1.25, 0.001);
    this.texture('highpass', 3600, 1950, 0.072, 0.068, 0.5, 0.001);
    this.tone(213, 84, 0.12, 0.16, 'sine');
    const note = comboNotes[Math.min(combo - 1, comboNotes.length - 1)];
    this.tone(note, note * 0.982, combo > 1 ? 0.22 : 0.12, combo > 1 ? 0.093 : 0.046, 'triangle', 0.019);
    if (combo > 2) this.tone(note * 1.5, note * 1.49, 0.21, 0.036, 'sine', 0.038);
    this.duck();
  }

  thorn() {
    this.texture('lowpass', 850, 150, 0.23, 0.17, 0.8, 0.001);
    this.tone(120, 41, 0.26, 0.16, 'triangle');
    this.duck();
  }

  bossWarning() {
    this.tone(116, 58, 0.41, 0.20, 'triangle');
    this.tone(174, 116, 0.31, 0.13, 'sine', 0.11);
    this.duck();
  }

  bossOpen() {
    this.tone(410, 620, 0.12, 0.085, 'triangle');
  }

  bossBlock() {
    this.texture('bandpass', 1900, 970, 0.11, 0.079, 3.0, 0.001);
    this.tone(220, 164, 0.084, 0.081, 'triangle');
  }

  bossClear() {
    this.hit(4);
    this.tone(124, 53, 0.33, 0.22, 'sine');
    this.tone(880, 860, 0.31, 0.08, 'triangle', 0.13);
  }

  miss() { this.tone(157, 85, 0.15, 0.08, 'sine'); }
  start() {
    this.tone(330, 330, 0.11, 0.061, 'triangle');
    this.tone(495, 495, 0.17, 0.064, 'triangle', 0.055);
  }

  private duck() {
    if (!this.context || !this.musicBus) return;
    const now = this.context.currentTime;
    const gain = this.musicBus.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(musicVolume * 0.78, now);
    gain.linearRampToValueAtTime(musicVolume, now + 0.19);
  }

  private texture(
    kind: BiquadFilterType, start: number, end: number, duration: number,
    volume: number, resonance: number, attack: number,
  ) {
    const context = this.context;
    if (!context || !this.noise || context.state !== 'running') return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = this.noise;
    filter.type = kind;
    filter.Q.value = resonance;
    filter.frequency.setValueAtTime(start, now);
    filter.frequency.exponentialRampToValueAtTime(end, now + duration);
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.linearRampToValueAtTime(volume, now + attack);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter).connect(envelope).connect(context.destination);
    source.start(now, Math.random() * 0.06, duration);
  }

  private tone(from: number, to: number, duration: number, volume: number, type: OscillatorType, delay = 0) {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}
