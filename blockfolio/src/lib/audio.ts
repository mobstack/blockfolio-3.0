
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambient: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private night = 0;

 
  unlock() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

  
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02; 
      d[i] = last * 3.5;
    }
    this.startAmbient();
  }

 
  setNight(n: number) {
    this.night = n;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.15);
  }

  private startAmbient() {
    const ctx = this.ctx!;
    this.ambient = ctx.createGain();
    this.ambient.gain.value = 0;
    this.ambient.gain.setTargetAtTime(0.11, ctx.currentTime, 2);
    this.ambient.connect(this.master!);

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    // slow gusts
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(lp.frequency);
    src.connect(lp).connect(this.ambient);
    src.start();
    lfo.start();
    this.scheduleBird();
    this.scheduleCrackle();
  }

  private scheduleCrackle() {
    setTimeout(() => {
      this.crackle();
      this.scheduleCrackle();
    }, 120 + Math.random() * 900);
  }

  private scheduleBird() {
    const night = this.night > 0.5;
    setTimeout(
      () => {
        if (this.night > 0.5) this.cricket();
        else this.bird();
        this.scheduleBird();
      },
      night ? 1500 + Math.random() * 3500 : 5000 + Math.random() * 11000,
    );
  }

  private bird() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 3);
    const base = 2600 + Math.random() * 1400;
    for (let i = 0; i < notes; i++) {
      const t = t0 + i * (0.11 + Math.random() * 0.06);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.15), t);
      o.frequency.exponentialRampToValueAtTime(base * (1.35 + Math.random() * 0.2), t + 0.05);
      o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.09);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.025, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      o.connect(g).connect(pan).connect(this.master!);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  private noiseHit(freq: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass') {
    if (!this.ctx || !this.noise) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = 'square', slide = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

 
  private cricket() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const f = 4200 + Math.random() * 600;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master!);
    const pulses = 3 + Math.floor(Math.random() * 3);
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < pulses; i++) {
        const t = t0 + r * 0.32 + i * 0.045;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.012, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
        o.connect(g).connect(pan);
        o.start(t);
        o.stop(t + 0.04);
      }
  }


  crackle(loud = false) {
    if (!this.ctx || this.muted) return;
    const n = loud ? 6 : Math.random() < 0.25 ? 2 : 1;
    for (let i = 0; i < n; i++)
      setTimeout(() => this.noiseHit(1800 + Math.random() * 2600, 0.9, 0.02 + Math.random() * 0.03, (loud ? 0.5 : 0.07) * (0.5 + Math.random())), i * (30 + Math.random() * 60));
  }

  
  click() {
    this.tone(1250, 0.035, 0.05, 'square', 0.7);
    this.noiseHit(3000, 1.2, 0.03, 0.15);
  }
  
  tick() {}
 

  place() {
    this.noiseHit(380, 2.2, 0.16, 0.9);
    this.noiseHit(900, 3, 0.07, 0.35);
    this.tone(150, 0.1, 0.12, 'triangle', 0.6);
  }

  pop() {
    this.tone(880, 0.09, 0.05, 'sine', 1.25);
    setTimeout(() => this.tone(1320, 0.14, 0.05, 'sine', 1.2), 70);
  }

  page() {
    this.noiseHit(2200, 0.7, 0.18, 0.25, 'highpass');
  }
}

export const audio = new AudioEngine();
