// audio.js — fully synthesized WebAudio for AURORA POST. No samples, no
// network: engine hum tracks the throttle, wind tracks airspeed, and a
// slow aurora pad (detuned sines through a wandering filter) sits under
// everything. Created lazily on the first user gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
    this.pad = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch (err) {
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this._buildEngine();
    this._buildWind();
    this._buildPad();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    }
  }

  _noiseBuffer(seconds = 2) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // pinkish
      data[i] = last * 3.2;
    }
    return buffer;
  }

  _buildEngine() {
    const ctx = this.ctx;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 55;
    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    oscB.frequency.value = 27.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    // Propeller chop: amplitude LFO whose rate follows RPM in update().
    const chop = ctx.createOscillator();
    chop.type = 'sine';
    chop.frequency.value = 24;
    const chopGain = ctx.createGain();
    chopGain.gain.value = 0;
    chop.connect(chopGain);
    chopGain.connect(gain.gain);
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    oscA.start();
    oscB.start();
    chop.start();
    this.engine = { oscA, oscB, filter, gain, chop, chopGain };
  }

  _buildWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer(3);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.55;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.wind = { filter, gain };
  }

  _buildPad() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.028;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    // A slow LFO makes the pad breathe like the aurora itself.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 380;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    // Open fifths: A2 E3 B3 F#4 — cold, spacious, unresolved.
    [110, 164.81, 246.94, 369.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = 0.5 / (i + 1);
      osc.connect(g);
      g.connect(filter);
      osc.start();
    });
    filter.connect(gain);
    gain.connect(this.master);
    this.pad = { gain, filter };
  }

  /** Per-frame: throttle 0..1, airspeed m/s, flying boolean. */
  update(throttle, airspeed, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + throttle * 0.75 : 0;
    this.engine.oscA.frequency.setTargetAtTime(48 + rpm * 95, t, 0.09);
    this.engine.oscB.frequency.setTargetAtTime(24 + rpm * 47.5, t, 0.09);
    this.engine.filter.frequency.setTargetAtTime(320 + rpm * 950, t, 0.12);
    this.engine.gain.gain.setTargetAtTime(flying ? 0.035 + throttle * 0.075 : 0, t, 0.12);
    this.engine.chop.frequency.setTargetAtTime(14 + rpm * 34, t, 0.1);
    this.engine.chopGain.gain.setTargetAtTime(flying ? 0.012 + throttle * 0.02 : 0, t, 0.12);
    const windAmt = flying ? Math.min(0.16, Math.max(0, (airspeed - 18) / 420)) : 0;
    this.wind.gain.gain.setTargetAtTime(windAmt, t, 0.18);
    this.wind.filter.frequency.setTargetAtTime(480 + airspeed * 9, t, 0.2);
  }

  _tone(freq, { type = 'sine', dur = 0.25, gain = 0.12, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  _noiseBurst({ dur = 0.3, gain = 0.2, freq = 300, q = 0.8, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer(1);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.35), start + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  click() {
    this._tone(880, { type: 'triangle', dur: 0.07, gain: 0.05 });
  }

  select() {
    this._tone(660, { type: 'triangle', dur: 0.1, gain: 0.07 });
    this._tone(990, { type: 'triangle', dur: 0.14, gain: 0.07, delay: 0.07 });
  }

  ring(combo = 0) {
    const base = 740 * Math.pow(1.059, Math.min(combo, 8));
    this._tone(base, { type: 'sine', dur: 0.5, gain: 0.14 });
    this._tone(base * 1.5, { type: 'sine', dur: 0.65, gain: 0.1, delay: 0.06 });
    this._tone(base * 2, { type: 'triangle', dur: 0.4, gain: 0.05, delay: 0.12 });
  }

  beacon() {
    this._tone(523.25, { type: 'triangle', dur: 0.35, gain: 0.1 });
    this._tone(783.99, { type: 'triangle', dur: 0.5, gain: 0.1, delay: 0.13 });
  }

  stallWarning() {
    this._tone(1180, { type: 'square', dur: 0.11, gain: 0.028 });
  }

  thud(strength = 0.5) {
    this._noiseBurst({ dur: 0.32, gain: 0.1 + strength * 0.28, freq: 240 });
    this._tone(72, { type: 'sine', dur: 0.3, gain: 0.16 * strength + 0.04, slide: -30 });
  }

  scrape() {
    this._noiseBurst({ dur: 0.22, gain: 0.09, freq: 1600, q: 2.5 });
  }

  splash() {
    this._noiseBurst({ dur: 0.7, gain: 0.24, freq: 900, q: 0.5 });
  }

  crash() {
    this._noiseBurst({ dur: 0.9, gain: 0.4, freq: 500 });
    this._tone(55, { type: 'sawtooth', dur: 0.8, gain: 0.14, slide: -32 });
  }

  fanfare(good = true) {
    const notes = good ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => this._tone(n, { type: 'triangle', dur: 0.55, gain: 0.1, delay: i * 0.14 }));
  }

  gear() {
    this._noiseBurst({ dur: 0.16, gain: 0.06, freq: 700, q: 3 });
    this._tone(210, { type: 'triangle', dur: 0.18, gain: 0.05, slide: -70 });
  }
}
