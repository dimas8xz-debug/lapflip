// LAPFLIP synth audio: engine, drift, items, the LAP FLIP sweep, fanfare.
// All WebAudio, no files. Starts on first user gesture; mute persists.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('lapflip-muted') === '1';
    this.engineOsc = null;
    this.engineGain = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows speed.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 900; filt.Q.value = 2;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 60;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square'; this.engineOsc2.frequency.value = 30;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.5;
    this.engineOsc.connect(filt); this.engineOsc2.connect(g2); g2.connect(filt);
    filt.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    this.engineFilter = filt;
  }
  setMuted(m) {
    this.muted = m;
    localStorage.setItem('lapflip-muted', m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }
  engine(speedRatio, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 55 + speedRatio * 210;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(f / 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1600, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.055 + speedRatio * 0.05 : 0, t, 0.1);
  }
  tone(freq, dur, type = 'sine', vol = 0.18, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  noise(dur, vol = 0.15, freqFrom = 400, freqTo = 2400, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(freqFrom, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0);
  }
  beep(final) { this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.16, null, i * 0.07)); }
  roulette() { this.tone(520 + Math.random() * 500, 0.06, 'square', 0.05); }
  boost() { this.noise(0.7, 0.2, 300, 3200); this.tone(220, 0.6, 'sawtooth', 0.06, 660); }
  driftCharge(level) { this.tone(700 + level * 500, 0.1, 'triangle', 0.08); }
  bump() { this.tone(90, 0.18, 'sine', 0.3, 45); this.noise(0.12, 0.12, 300, 120); }
  spin() { this.tone(900, 0.7, 'triangle', 0.16, 180); }
  shield() { this.tone(520, 0.4, 'sine', 0.14, 1040); }
  flip() {
    // The signature sweep: pitch dives then mirrors back up.
    this.tone(1400, 0.45, 'sawtooth', 0.07, 180);
    this.tone(180, 0.5, 'sawtooth', 0.07, 1400, 0.4);
    this.noise(0.9, 0.1, 2400, 300);
    this.tone(1046, 0.5, 'triangle', 0.14, null, 0.85);
    this.tone(1568, 0.6, 'triangle', 0.14, null, 0.95);
  }
  ghostSteal() { [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, null, i * 0.06)); }
  lap() { this.tone(784, 0.25, 'triangle', 0.15); this.tone(1175, 0.35, 'triangle', 0.15, null, 0.12); }
  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.18, null, i * 0.15));
  }
  click() { this.tone(700, 0.06, 'triangle', 0.08); }
}
