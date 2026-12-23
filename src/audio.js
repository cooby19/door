// Everything you hear is synthesised.
export class Sound {
  constructor() { this.on = true; }
  start() {
    this.held = false; if (this.c) { this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C();
    document.addEventListener('visibilitychange', () => (document.hidden ? c.suspend() : this.held || c.resume())); addEventListener('pointerdown', () => { if (!this.held && c.state !== 'running') c.resume(); });
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.8 : 0; this.out.connect(c.destination);
    const n = c.sampleRate * 4, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const L = c.sampleRate * 3, ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const x = ir.getChannelData(k); for (let i = 0; i < L; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / L) ** 3.2; }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.35; this.rev.connect(rg).connect(this.out);
    const bed = (f, q, type, g) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const F = c.createBiquadFilter(); F.type = type; F.frequency.value = f; F.Q.value = q; const G = c.createGain(); G.gain.value = g; s.connect(F).connect(G).connect(this.out); s.start(0, Math.random() * 3); const o = c.createOscillator(), og = c.createGain(); o.frequency.value = 0.07 + Math.random() * 0.06; og.gain.value = f * 0.35; o.connect(og).connect(F.frequency); o.start(); return G; };
    this.day = [bed(330, 0.6, 'bandpass', 0.045), bed(900, 0.4, 'lowpass', 0.012)]; this.night = [bed(210, 0.7, 'bandpass', 0), bed(5200, 9, 'bandpass', 0)];
    this.pad = c.createGain(); this.pad.gain.value = 0; this.pad.connect(this.rev); this.pad.connect(this.out);
    for (const [f, g] of [[110, 0.05], [164.8, 0.04], [246.9, 0.032], [370, 0.018], [554.4, 0.01]]) for (const dt of [-3, 4]) { const o = c.createOscillator(), G = c.createGain(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = dt; G.gain.value = g; o.connect(G).connect(this.pad); o.start(); }
  }
  pause() { this.held = true; this.c?.suspend(); } // until the next start()
  world(B) { if (!this.c) return; const t = this.c.currentTime; this.day.forEach((g, i) => g.gain.setTargetAtTime(B ? 0 : [0.045, 0.012][i], t, 0.5)); this.night.forEach((g, i) => g.gain.setTargetAtTime(B ? [0.05, 0.006][i] : 0, t, 0.5)); }
  glow(k) { if (this.c) this.pad.gain.setTargetAtTime(k, this.c.currentTime, 0.6); }
  burst(f, q, g, d, type = 'bandpass', f2 = f * 0.5, delay = 0) { const c = this.c, t = c.currentTime + delay, s = c.createBufferSource(); s.buffer = this.noise; const F = c.createBiquadFilter(); F.type = type; F.Q.value = q; F.frequency.setValueAtTime(f, t); F.frequency.exponentialRampToValueAtTime(f2, t + d); const G = c.createGain(); G.gain.setValueAtTime(0.0001, t); G.gain.exponentialRampToValueAtTime(g, t + 0.012); G.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(F).connect(G); G.connect(this.out); G.connect(this.rev); s.start(t, Math.random() * 3, d + 0.05); }
  tone(f, g, d, delay = 0, f2 = f, type = 'sine') { const c = this.c, t = c.currentTime + delay, o = c.createOscillator(), G = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); G.gain.setValueAtTime(0.0001, t); G.gain.exponentialRampToValueAtTime(g, t + 0.01); G.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(G); G.connect(this.out); G.connect(this.rev); o.start(t); o.stop(t + d + 0.05); }
  step(kind, run) { if (!this.c) return; const r = Math.random; if (kind === 'water') { this.burst(900 + r() * 500, 0.8, run ? 0.22 : 0.14, 0.28, 'bandpass', 380); this.burst(3200 + r() * 1500, 0.7, 0.045, 0.2, 'bandpass', 1800, 0.03); for (let i = 0; i < 3; i++) { const f = 700 + r() * 900; this.tone(f, 0.018, 0.07, 0.08 + r() * 0.25, f * 1.7); } } else if (kind === 'stone') { this.burst(420, 1.4, 0.16, 0.09, 'bandpass', 180); } else { this.burst(2400 + r() * 900, 0.5, 0.05, 0.2, 'bandpass', 1300); this.burst(200, 1, 0.08, 0.1, 'lowpass', 90); } }
  door() { if (!this.c) return; this.burst(1500, 6, 0.16, 0.07); this.tone(190, 0.12, 0.12, 0.04, 90); for (let i = 0; i < 16; i++) { const f = 210 + Math.sin(i * 0.7) * 60 + Math.random() * 30; this.tone(f, 0.014 + Math.random() * 0.012, 0.17, 0.3 + i * 0.13, f * (0.86 + Math.random() * 0.3), 'sawtooth'); } [659.3, 830.6, 987.8, 1318.5, 1661.2].forEach((f, i) => this.tone(f, 0.045, 2.8, 0.7 + i * 0.22)); }
  mute() { this.on = !this.on; if (this.c) this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.c.currentTime, 0.05); return this.on; }
}
