/**
 * Snack Attack! audio engine.
 *
 * Everything is synthesised with WebAudio — no audio files to download, so the
 * game still loads instantly and works offline. Bus layout:
 *
 *   sfx  ─┐
 *   music ─┼─> master ─> destination
 *   ui   ─┘
 *
 * Music is generated from a tiny sequencer (funky C-major loop with a walking
 * bass, a plucky lead and a soft kick/hat) so there is no asset to host and the
 * loop never repeats in an obviously mechanical way (humanised timing).
 */

const NOTES = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, G3: 196.0, A3: 220.0, F3: 174.61, E3: 164.81, D3: 146.83, C3: 130.81 };

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.muted = false;
    this.musicOn = true;
    this.started = false;
    this._musicTimer = null;
    this._step = 0;
  }

  /** Must be called from a user gesture (click) or browsers keep it suspended. */
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
    } catch (e) { return; }

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;

    // Gentle limiter so a busy fight never clips.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 24;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.75;
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.28;

    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.85;
  }

  setMusicOn(on) {
    this.musicOn = on;
    if (on) this.startMusic(); else this.stopMusic();
  }

  // ---------------------------------------------------------------- helpers --
  _now() { return this.ctx ? this.ctx.currentTime : 0; }

  /** Simple oscillator voice with an ADSR-ish envelope and optional glide. */
  tone(freq, dur, { type = 'sine', vol = 0.3, to = null, delay = 0, bus = 'sfx', attack = 0.005 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this._now() + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  /** Filtered noise burst: hits, dashes, splats. */
  noise(dur, { vol = 0.25, freq = 1200, type = 'lowpass', delay = 0, bus = 'sfx' } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this._now() + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g);
    g.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    src.start(t0);
  }

  // -------------------------------------------------------------- game sfx --
  shoot(pitch = 1) {
    this.tone(700 * pitch, 0.09, { type: 'square', vol: 0.07, to: 200 * pitch });
    this.noise(0.06, { vol: 0.1, freq: 2400 });
  }
  hit() {
    this.noise(0.13, { vol: 0.28, freq: 850 });
    this.tone(190, 0.11, { vol: 0.22, to: 80 });
  }
  splat() {
    this.noise(0.2, { vol: 0.2, freq: 520 });
  }
  kill() {
    this.tone(520, 0.1, { type: 'square', vol: 0.18, to: 120 });
    this.noise(0.28, { vol: 0.32, freq: 600 });
    this.tone(900, 0.16, { type: 'sine', vol: 0.16, to: 1500, delay: 0.05 });
  }
  pickup() {
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, { vol: 0.2, delay: i * 0.07 }));
  }
  dash() {
    this.noise(0.2, { vol: 0.16, freq: 2000, type: 'bandpass' });
  }
  step() {
    // Soft footstep: very quiet, filtered noise. Called on a movement cadence.
    this.noise(0.05, { vol: 0.05, freq: 420 });
  }
  click() { this.tone(760, 0.05, { vol: 0.12 }); }
  taunt() {
    this.tone(620, 0.08, { vol: 0.16, to: 1050 });
    this.tone(760, 0.08, { vol: 0.16, to: 480, delay: 0.09 });
  }
  shieldPop() { this.tone(880, 0.16, { type: 'triangle', vol: 0.18, to: 300 }); }
  countdown(n) {
    this.tone(n === 0 ? 880 : 520, n === 0 ? 0.35 : 0.12, { type: 'triangle', vol: 0.24 });
  }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.24, { type: 'triangle', vol: 0.28, delay: i * 0.13 })); }
  lose() { [400, 350, 300, 200].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', vol: 0.22, delay: i * 0.13 })); }

  // ----------------------------------------------------------------- music --
  startMusic() {
    if (!this.ctx || this._musicTimer || !this.musicOn) return;
    this._step = 0;
    const BPM = 116;
    const stepMs = (60 / BPM) * 1000 / 2; // 8th notes
    this._musicTimer = setInterval(() => this._musicStep(), stepMs);
  }

  stopMusic() {
    if (this._musicTimer) { clearInterval(this._musicTimer); this._musicTimer = null; }
  }

  _musicStep() {
    if (!this.ctx || this.muted || !this.musicOn) return;
    if (this.ctx.state === 'suspended') return;
    const s = this._step++;
    const bar = Math.floor(s / 8) % 4;
    const beat = s % 8;

    // Walking bass: one note per beat, a simple I-vi-IV-V groove.
    const bassLines = [
      ['C3', 'C3', 'E3', 'G3', 'C3', 'C3', 'A3', 'G3'],
      ['A3', 'A3', 'C4', 'E4', 'A3', 'A3', 'G3', 'E3'],
      ['F3', 'F3', 'A3', 'C4', 'F3', 'F3', 'E3', 'D3'],
      ['G3', 'G3', 'B4', 'D4', 'G3', 'G3', 'F3', 'E3'],
    ];
    if (beat % 1 === 0) {
      const n = NOTES[bassLines[bar][beat]] || NOTES.C3;
      this.tone(n / 2, 0.22, { type: 'triangle', vol: 0.18, bus: 'music' });
    }

    // Plucky lead on off-beats, pentatonic so it never clashes.
    const lead = [0, 0, 1, 0, 2, 1, 0, 3, 0, 2, 0, 1, 3, 0, 2, 0];
    if (beat % 2 === 1) {
      const scale = [NOTES.C5, NOTES.D5, NOTES.E5, NOTES.G4];
      const n = scale[lead[(s * 3) % lead.length] % scale.length];
      this.tone(n, 0.12, { type: 'square', vol: 0.05, bus: 'music' });
    }

    // Kick + hat.
    if (beat === 0 || beat === 3 || beat === 6) {
      this.tone(120, 0.1, { vol: 0.2, to: 45, bus: 'music' });
      this.noise(0.05, { vol: 0.05, freq: 300, bus: 'music' });
    }
    if (beat % 2 === 0) this.noise(0.03, { vol: 0.03, freq: 7000, type: 'highpass', bus: 'music' });
  }
}
