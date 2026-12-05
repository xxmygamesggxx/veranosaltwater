// Synthesized sound effects with the Web Audio API (no sound files needed)
export const SFX = {
  ctx: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // engine
    this.engOsc = ctx.createOscillator(); this.engOsc.type = 'sawtooth';
    this.engOsc2 = ctx.createOscillator(); this.engOsc2.type = 'square';
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 400;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.engOsc.connect(this.engFilter); this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
    this.engOsc.start(); this.engOsc2.start();
    // supercar character voice (3rd harmonic) + turbo whistle
    this.engOsc3 = ctx.createOscillator(); this.engOsc3.type = 'sawtooth';
    this.eng3Gain = ctx.createGain(); this.eng3Gain.gain.value = 0;
    this.engOsc3.connect(this.eng3Gain); this.eng3Gain.connect(this.engFilter); this.engOsc3.start();
    this.turbo = ctx.createOscillator(); this.turbo.type = 'sine';
    this.turboGain = ctx.createGain(); this.turboGain.gain.value = 0;
    this.turbo.connect(this.turboGain); this.turboGain.connect(this.master); this.turbo.start();
    // siren
    this.sirOsc = ctx.createOscillator(); this.sirOsc.type = 'triangle';
    this.sirGain = ctx.createGain(); this.sirGain.gain.value = 0;
    this.sirOsc.connect(this.sirGain); this.sirGain.connect(this.master); this.sirOsc.start();
    // tire skid
    this.skidSrc = ctx.createBufferSource(); this.skidSrc.buffer = this.noise; this.skidSrc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 3;
    this.skidGain = ctx.createGain(); this.skidGain.gain.value = 0;
    this.skidSrc.connect(bp); bp.connect(this.skidGain); this.skidGain.connect(this.master); this.skidSrc.start();
    // alarm
    this.alOsc = ctx.createOscillator(); this.alOsc.type = 'square';
    this.alGain = ctx.createGain(); this.alGain.gain.value = 0;
    this.alOsc.connect(this.alGain); this.alGain.connect(this.master); this.alOsc.start();
  },
  burst(dur, freq, q, vol, type = 'lowpass', delay = 0) {
    if (!this.ctx || vol < 0.005) return;
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  tone(freq, dur, vol, type = 'sine', endFreq) {
    if (!this.ctx || vol < 0.005) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  att(dist) { return Number.isFinite(dist) ? 1 / (1 + Math.max(0, dist) * 0.06) : 0; },
  gunshot(dist, rifle) {
    const a = this.att(dist);
    this.burst(rifle ? 0.18 : 0.28, rifle ? 2200 : 1500, 0.7, 0.9 * a);
    this.burst(0.5, 300, 0.5, 0.5 * a);
    this.tone(rifle ? 160 : 120, 0.15, 0.5 * a, 'sine', 40);
  },
  punch(dist = 0) { const a = this.att(dist); this.burst(0.12, 600, 1, 0.6 * a); this.tone(90, 0.1, 0.4 * a, 'sine', 50); },
  crash(impact, dist) {
    const a = this.att(dist) * Math.min(1, impact / 14);
    this.burst(0.5 + impact * 0.03, 900, 0.6, 1.0 * a);
    this.burst(0.3, 3500, 1.5, 0.5 * a, 'highpass', 0.02);
    this.tone(70, 0.3, 0.6 * a, 'sine', 35);
  },
  explosion(dist) { const a = this.att(dist * 0.5); this.burst(2.2, 250, 0.4, 1.4 * a); this.burst(1.2, 1200, 0.5, 0.6 * a); this.tone(55, 1.2, 0.9 * a, 'sine', 25); },
  cash() { this.tone(1320, 0.08, 0.25, 'square'); setTimeout(() => this.tone(1760, 0.15, 0.25, 'square'), 80); },
  click() { this.tone(1800, 0.03, 0.2, 'square'); },
  horn() { this.tone(415, 0.35, 0.35, 'square'); this.tone(330, 0.35, 0.3, 'square'); },
  splash(dist) { this.burst(0.9, 800, 0.4, 0.9 * this.att(dist)); },
  star() { this.tone(660, 0.12, 0.25, 'triangle'); setTimeout(() => this.tone(880, 0.2, 0.25, 'triangle'), 120); },
  update(o) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const S = o.snd;
    if (this.sndKey !== (S ? S : null)) {   // switch voice when you change cars
      this.sndKey = S || null;
      this.engOsc.type = S ? S.t1 : 'sawtooth'; this.engOsc2.type = S ? S.t2 : 'square';
    }
    this.engGain.gain.setTargetAtTime(o.engine ? (S ? 0.15 : 0.13) : 0, t, 0.1);
    const f = S ? S.base + o.rpm * S.span : 38 + o.rpm * 110;
    this.engOsc.frequency.setTargetAtTime(f, t, S ? 0.03 : 0.05);
    this.engOsc2.frequency.setTargetAtTime(f * (S ? S.r2 : 0.5), t, 0.05);
    this.engOsc3.frequency.setTargetAtTime(f * (S ? S.r3 : 1), t, 0.05);
    this.eng3Gain.gain.setTargetAtTime(o.engine && S ? S.g3 : 0, t, 0.1);
    this.engFilter.frequency.setTargetAtTime((S ? S.bright * 0.3 : 300) + o.rpm * (S ? S.bright : 1200) * (o.throttle ? 1 : 0.5), t, 0.05);
    this.engFilter.Q.setTargetAtTime(S ? 2.2 : 1, t, 0.1);
    this.turbo.frequency.setTargetAtTime(1800 + o.rpm * 3200, t, 0.08);
    this.turboGain.gain.setTargetAtTime(o.engine && S && S.turbo ? S.turbo * 0.018 * o.rpm * (o.throttle ? 1 : 0.3) : 0, t, 0.12);
    // pops and crackles when you lift off at high revs
    if (S && S.crackle && o.engine && this.lastThr > 0.5 && !o.throttle && o.rpm > 0.55) {
      for (let i = 0; i < 2 + Math.floor(S.crackle * 4); i++) this.burst(0.05, 700 + Math.random() * 900, 1.2, 0.35 * S.crackle, 'bandpass', 0.04 + i * (0.05 + Math.random() * 0.07));
    }
    this.lastThr = o.engine ? o.throttle : 0;
    this.sirGain.gain.setTargetAtTime(o.siren > 0 ? 0.12 * o.siren : 0, t, 0.15);
    const w = (Math.sin(performance.now() / 1000 * Math.PI * 1.6) + 1) / 2;
    this.sirOsc.frequency.setTargetAtTime(650 + w * 650, t, 0.02);
    this.skidGain.gain.setTargetAtTime(Math.min(0.35, o.skid * 0.05), t, 0.05);
    this.alGain.gain.setTargetAtTime(o.alarm ? 0.08 : 0, t, 0.02);
    this.alOsc.frequency.setValueAtTime(Math.floor(performance.now() / 300) % 2 ? 880 : 660, t);
  },
};
