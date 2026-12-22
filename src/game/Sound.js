import { recordMusic } from './Music.js';

// All sound is generated with the Web Audio API; there are no audio files.
// Browsers only allow sound after a key press or click, so nothing exists until unlock().

const KEY = 'quizracer.muted';
const VOLUME = 0.7;
const MUSIC_KEY = 'quizracer.music';
const MUSIC_VOLUME = 0.8;

/** Engine note for the car's current state. speed is 0..1 of top speed (above 1 while boosting). */
export function engineTone(speed, throttle, boosting) {
  const s = Math.min(Math.max(speed, 0), 1.5);
  return {
    freq: 55 + s * 150 + (throttle ? 12 : 0) + (boosting ? 25 : 0),
    cutoff: 350 + s * 900 + (throttle ? 500 : 0) + (boosting ? 700 : 0),
    gain: 0.05 + Math.min(s, 1) * 0.04 + (throttle ? 0.03 : 0),
  };
}

export class Sound {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.ctx = null;
    this.muted = false;
    this.musicOn = true;
    this.musicLevel = 1;
    try {
      this.muted = storage?.getItem(KEY) === '1';
      this.musicOn = storage?.getItem(MUSIC_KEY) !== '0';
    } catch { /* storage blocked: start with sound on */ }
  }

  /** Call from a key press or click. Safe to call repeatedly. */
  unlock() {
    if (!this.ctx) {
      const Ctx = globalThis.AudioContext;
      if (!Ctx) return;
      this.attach(new Ctx());
    }
    // iPhones also use 'interrupted', e.g. after a phone call.
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  /** Freeze all sound while the tab is hidden: the game loop stops there and can't quiet the engine. */
  setHidden(hidden) {
    if (!this.ctx) return;
    (hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  toggleMute() {
    this.muted = !this.muted;
    try { this.storage?.setItem(KEY, this.muted ? '1' : '0'); } catch { /* storage blocked: lasts until reload */ }
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : VOLUME, this.ctx.currentTime, 0.015);
  }

  toggleMusic() {
    this.musicOn = !this.musicOn;
    try { this.storage?.setItem(MUSIC_KEY, this.musicOn ? '1' : '0'); } catch { /* storage blocked: lasts until reload */ }
    this.startMusic();
    this.fadeMusic(0.15);
  }

  /** Records the tune the first time it's wanted, then loops it from then on. */
  async startMusic() {
    if (!this.ctx || !this.musicOn || this.musicGain) return;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.master);
    try {
      const player = this.ctx.createBufferSource();
      player.buffer = await recordMusic();
      player.loop = true;
      player.connect(this.musicGain);
      player.start();
      this.fadeMusic(0.8);
    } catch { /* a browser that can't record: the game just has no music */ }
  }

  /** seconds: roughly how long the change takes. */
  fadeMusic(seconds) {
    this.musicGain?.gain.setTargetAtTime(this.musicOn ? this.musicLevel * MUSIC_VOLUME : 0, this.ctx.currentTime, seconds);
  }

  /** How loud the music should be right now, 0 to 1. Fine to call every frame. */
  setMusicLevel(level) {
    if (level === this.musicLevel) return;
    this.musicLevel = level;
    this.fadeMusic(0.25);
  }

  /** Build the always-running parts: master volume, engine and tire screech. */
  attach(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME;
    // Rounds off loud peaks when many sounds overlap. (A DynamicsCompressor would also work,
    // but it starts clamped down, which makes the first countdown beep far too quiet.)
    const limiter = ctx.createWaveShaper();
    limiter.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(i / 512 - 1));
    this.master.connect(limiter).connect(ctx.destination);

    // Two slightly detuned saws plus a square an octave down, softened by a low-pass filter.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 350;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOscs = [['sawtooth', 1], ['sawtooth', 1.012], ['square', 0.5]].map(([type, ratio]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = 55 * ratio;
      osc.connect(this.engineFilter);
      osc.start();
      return { osc, ratio };
    });

    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1500;
    band.Q.value = 4;
    const skid = ctx.createBufferSource();
    skid.buffer = this.noise;
    skid.loop = true;
    skid.connect(band).connect(this.skidGain).connect(this.master);
    skid.start();
    this.startMusic();
  }

  /** Every frame. running = false fades the car out (title and pause screens). */
  update({ running, speed, throttle, boosting, drift }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const tone = engineTone(speed, throttle, boosting);
    this.engineGain.gain.setTargetAtTime(running ? tone.gain : 0, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(tone.cutoff, t, 0.05);
    for (const { osc, ratio } of this.engineOscs) osc.frequency.setTargetAtTime(tone.freq * ratio, t, 0.04);
    this.skidGain.gain.setTargetAtTime(running ? drift * 0.6 : 0, t, 0.04);
  }

  // --- One-shot sounds ---
  countdown() { this.note(440, 0, 0.18, 0.35, 'square'); }
  go() { this.note(880, 0, 0.5, 0.35, 'square'); }
  question() { this.note(660, 0, 0.1, 0.45); this.note(990, 0.09, 0.16, 0.45); }
  correct(big) {
    const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
    notes.forEach((f, i) => this.note(f, i * 0.07, 0.24, 0.5));
    this.burst(0, big ? 0.9 : 0.6, 0.25, 500, 3500); // boost whoosh
  }
  wrong() { this.note(160, 0, 0.2, 0.5, 'sawtooth', 130); this.note(120, 0.2, 0.4, 0.5, 'sawtooth', 80); }
  lap() { this.note(784, 0, 0.14, 0.45); this.note(1175, 0.12, 0.35, 0.45); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.note(f, i * 0.13, i === 3 ? 0.7 : 0.18, 0.5)); }
  bump(strength) { this.note(110, 0, 0.18, 0.55 * strength, 'sine', 45); this.burst(0, 0.12, 0.35 * strength, 900, 300); }

  /** One note, optionally sliding to endFreq. */
  note(freq, delay, length, volume, type = 'triangle', endFreq = freq) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + length);
    osc.connect(this.envelope(t, length, volume));
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  /** Filtered noise sweeping from one frequency to another. */
  burst(delay, length, volume, from, to) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    src.connect(filter).connect(this.envelope(t, length, volume));
    src.start(t);
    src.stop(t + length + 0.02);
  }

  // Fast fade in and smooth fade out, so notes don't click.
  envelope(t, length, volume) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(volume, 0.001), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(this.master);
    return g;
  }
}
