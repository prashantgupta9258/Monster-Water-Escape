export class GameAudio {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientStarted = false;
  private muted = false;
  private paused = false;

  // Per-SFX minimum cooldown timestamps (in AudioContext seconds) to prevent harsh overlap
  private lastFootstepTime = -10;
  private lastSplashTime = -10;
  private lastMonsterStepTime = -10;
  private lastChaseWarnTime = -10;
  private lastAttackTime = -10;
  private lastPortalTime = -10;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }

    if (!this.paused && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.ambientStarted) {
      this.startAmbientBed();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (!paused && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setAmbientLevel(level: number): void {
    if (!this.ambientGain || !this.ctx) return;
    const clamped = Math.max(0, Math.min(0.24, level));
    this.ambientGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.12);
  }

  private canPlay(): boolean {
    return !this.muted && !this.paused && this.ctx !== null && this.masterGain !== null;
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.masterGain) return;
    this.ambientStarted = true;

    // Soft eerie wind & Poolrooms water drone
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      data[i] = last * 2.2;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.14;

    noise.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    noise.start();
  }

  public playFootstep(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstepTime < 0.12) return;
    this.lastFootstepTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 95 + Math.random() * 35;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.055);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playJump(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.13);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playLand(strength = 1): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    const vol = Math.min(0.24, 0.12 * Math.max(0.5, strength));
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playSplash(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSplashTime < 0.22) return;
    this.lastSplashTime = now;

    const length = Math.floor(this.ctx.sampleRate * 0.28);
    const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 1.8);
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.25);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playCheckpoint(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const start = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  /** Portal escape / victory fanfare chord */
  public playPortalTrigger(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPortalTime < 1.2) return;
    this.lastPortalTime = now;

    const freqs = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];

    freqs.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + i * 0.055;
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * 0.98, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.02, start + 0.9);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 1.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 1.3);
    });
  }

  /** Eerie, restrained Siren-Head inspired warble played when the monster hears a water splash */
  public playMonsterChaseWarning(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastChaseWarnTime < 1.5) return;
    this.lastChaseWarnTime = now;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(740, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(340, now + 1.25);
    filter.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.14);
    gain.gain.setValueAtTime(0.19, now + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.32);

    filter.connect(gain);
    gain.connect(this.masterGain);

    // Dual detuned horn oscillators for unsettling twin-speaker resonance
    const baseFreqs = [215, 229];
    for (const f of baseFreqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.85, now);
      osc.frequency.linearRampToValueAtTime(f * 1.22, now + 0.42);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 1.28);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 1.34);
    }
  }

  /** Heavy muffled water-lumbering footstep scaled by proximity (0..1) */
  public playMonsterStep(proximity: number): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const p = Math.max(0, Math.min(1, proximity));
    if (p < 0.06) return;
    const now = this.ctx.currentTime;
    if (now - this.lastMonsterStepTime < 0.18) return;
    this.lastMonsterStepTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(72 + Math.random() * 14, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);

    gain.gain.setValueAtTime(0.18 * p, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** Frightening twin-speaker siren blast & sub impact when catching the player in water */
  public playMonsterAttack(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastAttackTime < 0.9) return;
    this.lastAttackTime = now;

    // Deep sub impact slam
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(115, now);
    subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.55);
    subGain.gain.setValueAtTime(0.34, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.62);

    // Dissonant distorted twin-speaker horror shriek (controlled safe volume)
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(880, now);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.95);
    bp.Q.value = 2.4;

    const hornGain = this.ctx.createGain();
    hornGain.gain.setValueAtTime(0.001, now);
    hornGain.gain.linearRampToValueAtTime(0.24, now + 0.05);
    hornGain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    bp.connect(hornGain);
    hornGain.connect(this.masterGain);

    for (const freq of [310, 348, 465]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 1.15, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 0.96);
      osc.connect(bp);
      osc.start(now);
      osc.stop(now + 1.0);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
      this.ambientGain = null;
      this.ambientStarted = false;
    }
  }
}
