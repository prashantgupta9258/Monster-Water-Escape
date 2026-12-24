export class GameAudio {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientStarted = false;
  private muted = false;
  private paused = false;

  private sharedNoiseBuffer: AudioBuffer | null = null;
  private footToggle = false;

  // Per-SFX minimum cooldown timestamps (in AudioContext seconds) to prevent harsh overlap
  private lastFootstepTime = -10;
  private lastWaterRunTime = -10;
  private lastWaterExitTime = -10;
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
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Shared 1.0s white-noise buffer reused across all splash, run, jump, and monster water SFX
      const nLen = Math.floor(this.ctx.sampleRate * 1.0);
      this.sharedNoiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
      const nData = this.sharedNoiseBuffer.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        nData[i] = Math.random() * 2 - 1;
      }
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
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.48, this.ctx.currentTime, 0.04);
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

    // Soft eerie wind & Poolrooms water drone (compact 1.5s buffer prevents startup audio hitch)
    const bufferSize = Math.floor(this.ctx.sampleRate * 1.5);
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

  /** 1. Running / walking footstep on ancient temple stone (crisp alternating heel-toe + grit) */
  public playFootstep(isRunning = true): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstepTime < 0.14) return;
    this.lastFootstepTime = now;
    this.footToggle = !this.footToggle;

    const pitchBias = this.footToggle ? 1.0 : 0.91;
    const strength = isRunning ? 1.0 : 0.65;

    // Punchy sneaker heel thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = (118 + Math.random() * 18) * pitchBias;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);

    gain.gain.setValueAtTime(0.15 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);

    // Crisp stone scuff / sole tap using shared noise buffer
    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((1650 + Math.random() * 350) * pitchBias, now);
      bp.Q.value = 1.6;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.075 * strength, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random() * 0.8, 0.05);
    }
  }

  /** 2. Jump sound (athletic push-off + upward air whoosh; adds water kick or double-jump pitch) */
  public playJump(fromWater = false, isDoubleJump = false): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Upward energetic spring/push-off sweep
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isDoubleJump ? 'triangle' : 'sine';
    const startFreq = fromWater ? 145 : isDoubleJump ? 235 : 175;
    const endFreq = fromWater ? 390 : isDoubleJump ? 520 : 355;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + (isDoubleJump ? 0.14 : 0.13));

    gain.gain.setValueAtTime(isDoubleJump ? 0.16 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);

    // Crisp air whoosh (or wet water-launch surge if jumping out of water)
    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(fromWater ? 520 : isDoubleJump ? 820 : 620, now);
      bp.frequency.exponentialRampToValueAtTime(
        fromWater ? 1650 : isDoubleJump ? 2100 : 1480,
        now + 0.13,
      );
      bp.Q.value = fromWater ? 1.1 : isDoubleJump ? 2.2 : 1.8;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(fromWater ? 0.24 : isDoubleJump ? 0.15 : 0.11, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + (fromWater ? 0.2 : 0.14));

      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random() * 0.7, fromWater ? 0.22 : 0.15);
    }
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

  /** 3. Falling into water ("water mai girna"): deep sub plunge + big surface splash + bubble trail */
  public playWaterFallIn(impactStrength = 1): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSplashTime < 0.2) return;
    this.lastSplashTime = now;

    const strength = Math.max(0.55, Math.min(1.5, impactStrength));

    // Heavy underwater plunge thump
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(145, now);
    subOsc.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    subGain.gain.setValueAtTime(0.28 * strength, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.28);

    // Big frothy surface splash burst + trailing water spray
    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.frequency.exponentialRampToValueAtTime(290, now + 0.42);
      filter.Q.value = 0.85;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.36 * strength, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 0.5, 0.48);
    }

    // Subtle rising underwater bubble blips
    const bubbleOsc = this.ctx.createOscillator();
    const bubbleGain = this.ctx.createGain();
    bubbleOsc.type = 'sine';
    bubbleOsc.frequency.setValueAtTime(240, now + 0.08);
    bubbleOsc.frequency.exponentialRampToValueAtTime(520, now + 0.22);
    bubbleGain.gain.setValueAtTime(0.06 * strength, now + 0.08);
    bubbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    bubbleOsc.connect(bubbleGain);
    bubbleGain.connect(this.masterGain);
    bubbleOsc.start(now + 0.08);
    bubbleOsc.stop(now + 0.25);
  }

  public playSplash(): void {
    this.playWaterFallIn(0.85);
  }

  /** 4. Player running/wading through water ("water mai runing"): rhythmic watery slosh-splash steps */
  public playWaterRunStep(speedFactor = 1): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWaterRunTime < 0.2) return;
    this.lastWaterRunTime = now;
    this.footToggle = !this.footToggle;

    const s = Math.max(0.45, Math.min(1.25, speedFactor));
    const pitchShift = this.footToggle ? 1.05 : 0.92;

    // Low water-push wade thump
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(98 * pitchShift, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    thudGain.gain.setValueAtTime(0.13 * s, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.13);

    // Rhythmic sloshing water kick spray
    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(960 * pitchShift, now);
      bp.frequency.exponentialRampToValueAtTime(360 * pitchShift, now + 0.19);
      bp.Q.value = 1.25;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.22 * s, now + 0.025);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random() * 0.7, 0.23);
    }
  }

  /** 5. Climbing / jumping out of water onto dry stone ("water se niklna"): rising water surge + cascading drips */
  public playWaterExit(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWaterExitTime < 0.32) return;
    this.lastWaterExitTime = now;

    // Rising water pull-out surge
    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(380, now);
      bp.frequency.exponentialRampToValueAtTime(1450, now + 0.16);
      bp.frequency.exponentialRampToValueAtTime(620, now + 0.34);
      bp.Q.value = 1.15;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 0.6, 0.38);
    }

    // Wet step onto stone + 3 quick cascading water droplets
    const dripTimes = [0.06, 0.15, 0.24];
    const dripFreqs = [880, 1140, 960];
    for (let i = 0; i < dripTimes.length; i++) {
      const t = now + dripTimes[i];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(dripFreqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(dripFreqs[i] * 1.45, t + 0.045);
      g.gain.setValueAtTime(0.065, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    }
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

  /**
   * 6. Monster running/prowling through water ("moster ka water mai runing karna"):
   * Heavy booming quadrupedal water slam + violent churning splash when sprinting, scaled by proximity (0..1).
   */
  public playMonsterStep(proximity: number, isChasing = false): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const p = Math.max(0, Math.min(1, proximity));
    if (p < 0.05) return;
    const now = this.ctx.currentTime;
    const minInterval = isChasing ? 0.12 : 0.18;
    if (now - this.lastMonsterStepTime < minInterval) return;
    this.lastMonsterStepTime = now;

    // Heavy booming quadrupedal water-impact thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = (isChasing ? 86 : 68) + Math.random() * 14;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.18);

    const thudVol = (isChasing ? 0.28 : 0.17) * p;
    gain.gain.setValueAtTime(thudVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);

    // Turbulent churning water spray & heavy splash thrash from monster limbs running in water
    if (this.sharedNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.sharedNoiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isChasing ? 760 : 480, now);
      bp.frequency.exponentialRampToValueAtTime(isChasing ? 240 : 190, now + (isChasing ? 0.24 : 0.2));
      bp.Q.value = isChasing ? 0.95 : 1.3;

      const ng = this.ctx.createGain();
      const splashVol = (isChasing ? 0.34 : 0.16) * p;
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(splashVol, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.001, now + (isChasing ? 0.26 : 0.22));

      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random() * 0.65, isChasing ? 0.28 : 0.24);
    }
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

  /** Somber descending horror chord played on Game Over (0 lives or time up) */
  public playGameOver(): void {
    if (!this.canPlay() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const notes = [293.66, 261.63, 220.0, 164.81];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.14;

      osc.type = idx === notes.length - 1 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, start + 0.65);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, start);
      filter.frequency.exponentialRampToValueAtTime(260, start + 0.7);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(idx === notes.length - 1 ? 0.16 : 0.12, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.75);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.78);
    });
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
