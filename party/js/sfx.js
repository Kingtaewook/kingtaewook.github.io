// ============================================================
// 효과음 — WebAudio 로 가볍게 합성 (외부 파일 없음)
// ============================================================
class SFX {
  constructor() {
    let saved = null;
    try { saved = localStorage.getItem('party-sound'); } catch (e) { /* ignore */ }
    this.enabled = saved !== 'off';
    this.ctx = null;
  }
  setEnabled(on) {
    this.enabled = !!on;
    try { localStorage.setItem('party-sound', this.enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
  }
  ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch (e) { return null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  tone(freq, dur = 0.12, { type = 'sine', vol = 0.06, slide = null, delay = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }
  noise(dur = 0.12, { vol = 0.06, freq = 1400, q = 0.8, delay = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
  }
  click() { this.tone(660, 0.05, { type: 'triangle', vol: 0.04 }); }
  join() { this.tone(520, 0.08, { type: 'triangle', vol: 0.05 }); this.tone(780, 0.1, { type: 'triangle', vol: 0.05, delay: 0.07 }); }
  count() { this.tone(440, 0.14, { type: 'square', vol: 0.05 }); }
  go() { this.tone(880, 0.32, { type: 'square', vol: 0.06 }); this.tone(1320, 0.3, { type: 'triangle', vol: 0.05, delay: 0.02 }); }
  tick() { this.tone(1000, 0.035, { type: 'sine', vol: 0.025 }); }
  fire(power = 1) { this.tone(300 + power * 200, 0.14, { type: 'triangle', vol: 0.05, slide: 140 }); this.noise(0.06, { vol: 0.03, freq: 2400 }); }
  hit() { this.noise(0.14, { vol: 0.1, freq: 700, q: 0.6 }); this.tone(180, 0.14, { type: 'square', vol: 0.05, slide: 70 }); }
  ko() { this.tone(520, 0.14, { type: 'square', vol: 0.06, slide: 130 }); this.tone(260, 0.28, { type: 'sawtooth', vol: 0.05, slide: 60, delay: 0.1 }); }
  deposit() { this.tone(620, 0.09, { type: 'triangle', vol: 0.06 }); this.tone(930, 0.14, { type: 'triangle', vol: 0.06, delay: 0.08 }); }
  complete() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.07, delay: i * 0.1 })); }
  dash() { this.noise(0.16, { vol: 0.06, freq: 1800 }); this.tone(420, 0.12, { type: 'sine', vol: 0.04, slide: 900 }); }
  boost() { this.noise(0.34, { vol: 0.09, freq: 900, q: 0.5 }); this.tone(240, 0.34, { type: 'sawtooth', vol: 0.05, slide: 820 }); }
  pad() { this.tone(760, 0.1, { type: 'square', vol: 0.05, slide: 1300 }); }
  lap() { this.tone(880, 0.12, { type: 'triangle', vol: 0.06 }); this.tone(1170, 0.14, { type: 'triangle', vol: 0.06, delay: 0.09 }); }
  correct() { this.tone(784, 0.12, { type: 'triangle', vol: 0.06 }); this.tone(1046, 0.18, { type: 'triangle', vol: 0.06, delay: 0.09 }); }
  wrong() { this.tone(220, 0.18, { type: 'sawtooth', vol: 0.045, slide: 150 }); }
  pull(team = 'red') { this.tone(team === 'red' ? 330 : 392, 0.05, { type: 'square', vol: 0.025 }); }
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.07, delay: i * 0.11 }));
    [1568, 1568, 1568].forEach((f, i) => this.tone(f, 0.16, { type: 'square', vol: 0.03, delay: 0.6 + i * 0.09 }));
  }
}

export const sfx = new SFX();
