/**
 * Procedural Web Audio Naval Sound & Music Synthesizer
 * Zero external audio files required - works completely offline and inside VS Code.
 */

class NavalAudioSystem {
  private ctx: AudioContext | null = null;
  public sfxEnabled: boolean = true;
  public musicEnabled: boolean = true;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Music Sequencer state
  private isMusicPlaying: boolean = false;
  private musicStep: number = 0;
  private musicTimerId: any = null;
  private nextNoteTime: number = 0;

  private initCtx() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.setValueAtTime(this.sfxEnabled ? 0.8 : 0, this.ctx.currentTime);
        this.sfxGain.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.setValueAtTime(this.musicEnabled ? 0.35 : 0, this.ctx.currentTime);
        this.musicGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setSfxEnabled(enable: boolean) {
    this.sfxEnabled = enable;
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setValueAtTime(enable ? 0.8 : 0, this.ctx.currentTime);
    }
  }

  public setMusicEnabled(enable: boolean) {
    this.musicEnabled = enable;
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setValueAtTime(enable ? 0.35 : 0, this.ctx.currentTime);
    }
    if (enable && !this.isMusicPlaying) {
      this.startThemeSong();
    } else if (!enable && this.isMusicPlaying) {
      this.stopThemeSong();
    }
  }

  public setEnabled(enable: boolean) {
    this.setSfxEnabled(enable);
    this.setMusicEnabled(enable);
  }

  // ============================================================
  // BACKGROUND THEME SONG ("Silent Abyss" - Dark Submarine Stealth with Sonar & Bass)
  // ============================================================
  public startThemeSong() {
    this.initCtx();
    if (!this.ctx || this.isMusicPlaying) return;
    this.isMusicPlaying = true;
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.scheduleMusic();
  }

  public stopThemeSong() {
    this.isMusicPlaying = false;
    if (this.musicTimerId) {
      clearTimeout(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public toggleThemeSong(): boolean {
    if (this.isMusicPlaying) {
      this.setMusicEnabled(false);
      return false;
    } else {
      this.setMusicEnabled(true);
      return true;
    }
  }

  private scheduleMusic() {
    if (!this.isMusicPlaying || !this.ctx) return;

    // Serious slow stealth tempo (72 BPM, 8-bar / 128-step F Phrygian / Minor loop)
    const tempo = 72;
    const secondsPer16th = 60 / tempo / 4;
    const lookahead = 0.25;

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      this.playSequencerStep(this.musicStep, this.nextNoteTime);
      this.musicStep = (this.musicStep + 1) % 128;
      this.nextNoteTime += secondsPer16th;
    }

    this.musicTimerId = setTimeout(() => this.scheduleMusic(), 70);
  }

  private playSequencerStep(step: number, time: number) {
    if (!this.ctx || !this.musicGain || !this.musicEnabled) return;

    const bar = Math.floor(step / 16); // 0..7
    const stepInBar = step % 16;

    // 8-bar dark F Phrygian / F Minor progression:
    // F1(43.65), Gb1(46.25), Eb1(38.89), C1(32.70), F1(43.65), Db1(34.65), Eb1(38.89), C1(32.70)
    const bassRoots = [
      43.65, // Bar 0: F1
      46.25, // Bar 1: Gb1 (Phrygian tension)
      38.89, // Bar 2: Eb1
      32.70, // Bar 3: C1
      43.65, // Bar 4: F1
      34.65, // Bar 5: Db1
      38.89, // Bar 6: Eb1
      32.70, // Bar 7: C1
    ];
    const barRoot = bassRoots[bar];

    // 1. Deep Submarine Abyssal Drone Pad at each bar boundary
    if (stepInBar === 0) {
      this.synthSubmarineDrone(barRoot, time, 3.25);
    }

    // 2. Atmospheric Submarine Sonar Ping (resonant F5 / C5 / Ab4 pings every 2 bars)
    const sonarMap: Record<number, number> = {
      2: 698.46,  // F5 soft stealth ping
      34: 523.25, // C5 distant echo
      66: 698.46, // F5
      98: 415.30, // Ab4 deep abyssal echo
      118: 523.25, // C5 tension ping
    };
    if (sonarMap[step]) {
      this.synthSonarPingNote(sonarMap[step], time, 0.08);
    }

    // 3. Muffled Submerged Hull Thump / Restrained Tactical Percussion
    if (stepInBar === 0) {
      this.synthSubmergedThump(time, 0.36, 48);
    } else if (stepInBar === 10 || (bar % 2 === 1 && stepInBar === 14)) {
      this.synthSubmergedThump(time, 0.2, 40);
    }

    // 4. Brooding Low-String Stealth Pulse (quarter/8th pulse with Phrygian b2 tension)
    if (stepInBar % 4 === 0 || (bar >= 4 && stepInBar % 2 === 0)) {
      const pulseRatios = [1, 1, 1.0595, 1, 1.498, 1, 1.189, 1.0595];
      const ratio = pulseRatios[Math.floor(stepInBar / 2) % pulseRatios.length];
      const vol = stepInBar === 0 ? 0.16 : 0.105;
      this.synthStealthBassPulse(barRoot * 2 * ratio, time, 0.28, vol);
    }

    // 5. Grim Muted Low Brass & Cello Swells (low register F3=174.61, Gb3=185.00, Ab3=207.65, G3=196.00, C3=130.81, Eb3=155.56)
    const darkBrassLine: Record<number, { freq: number; dur: number; low?: number }> = {
      0:   { freq: 174.61, dur: 1.8, low: 87.31 },  // F3 + F2
      16:  { freq: 185.00, dur: 1.6, low: 92.50 },  // Gb3 Phrygian dread
      32:  { freq: 155.56, dur: 1.7, low: 77.78 },  // Eb3
      48:  { freq: 130.81, dur: 1.9, low: 65.41 },  // C3
      64:  { freq: 174.61, dur: 1.3, low: 87.31 },  // F3
      72:  { freq: 207.65, dur: 1.4 },              // Ab3
      80:  { freq: 185.00, dur: 1.5, low: 92.50 },  // Gb3
      96:  { freq: 155.56, dur: 1.4, low: 77.78 },  // Eb3
      112: { freq: 138.59, dur: 1.3 },              // Db3
      120: { freq: 130.81, dur: 1.4, low: 65.41 },  // C3 dark resolve
    };
    const brass = darkBrassLine[step];
    if (brass) {
      this.synthMutedDarkBrass(brass.freq, time, brass.dur, 0.12);
      if (brass.low) {
        this.synthMutedDarkBrass(brass.low, time, brass.dur, 0.085);
      }
    }
  }

  private synthSubmergedThump(time: number, vol: number = 0.34, startHz: number = 48) {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz * 1.4, time);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.55, time + 0.38);

    gain.gain.setValueAtTime(0.004, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.52);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.55);
  }

  private synthSonarPingNote(freq: number, time: number, vol: number = 0.08) {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.992, time + 1.1);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 1.35);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 1.4);
  }

  private synthStealthBassPulse(freq: number, time: number, duration: number, vol: number) {
    if (!this.ctx || !this.musicGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 0.5, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, time);
    filter.frequency.exponentialRampToValueAtTime(140, time + duration);

    gain.gain.setValueAtTime(0.003, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.04);
    osc2.stop(time + duration + 0.04);
  }

  private synthSubmarineDrone(freq: number, time: number, duration: number) {
    if (!this.ctx || !this.musicGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const osc3 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sine';
    osc3.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.498, time);
    osc3.frequency.setValueAtTime(freq * 2, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(115, time);
    filter.frequency.linearRampToValueAtTime(240, time + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(110, time + duration);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.16, time + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc1.start(time);
    osc2.start(time);
    osc3.start(time);
    osc1.stop(time + duration + 0.06);
    osc2.stop(time + duration + 0.06);
    osc3.stop(time + duration + 0.06);
  }

  private synthMutedDarkBrass(freq: number, time: number, duration: number, vol: number = 0.11) {
    if (!this.ctx || !this.musicGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.003, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, time);
    filter.frequency.linearRampToValueAtTime(560, time + Math.min(0.32, duration * 0.3));
    filter.frequency.exponentialRampToValueAtTime(210, time + duration);

    gain.gain.setValueAtTime(0.003, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.22);
    gain.gain.setValueAtTime(vol * 0.8, time + duration * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.06);
    osc2.stop(time + duration + 0.06);
  }

  // ============================================================
  // SOUND EFFECTS (SFX)
  // ============================================================

  /**
   * Heavy Naval Artillery Salvo (406mm / 203mm / 127mm)
   */
  public playCannonShot(caliberMm: number = 127) {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const isHeavy = caliberMm >= 200;

    // 1. Concussive Sub-Bass Body
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isHeavy ? 'triangle' : 'sine';
    const baseFreq = isHeavy ? 65 : 110;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(25, t + (isHeavy ? 0.45 : 0.25));

    gain.gain.setValueAtTime(isHeavy ? 0.6 : 0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isHeavy ? 0.6 : 0.3));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + (isHeavy ? 0.65 : 0.35));

    // 2. Muzzle Blast White Noise Burst
    const bufferSize = Math.floor(this.ctx.sampleRate * (isHeavy ? 0.5 : 0.25));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * (isHeavy ? 0.12 : 0.06)));
    }

    const whiteNoise = this.ctx.createBufferSource();
    whiteNoise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isHeavy ? 1200 : 2200, t);
    filter.frequency.exponentialRampToValueAtTime(100, t + (isHeavy ? 0.45 : 0.2));

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(isHeavy ? 0.5 : 0.25, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + (isHeavy ? 0.5 : 0.25));

    whiteNoise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.sfxGain);

    whiteNoise.start(t);
  }

  /**
   * High-tier Supersonic Anti-Ship Missile Launch
   */
  public playMissileLaunch() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;

    // 1. Rocket Booster Ignition Blast
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.35);

    oscGain.gain.setValueAtTime(0.4, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.6);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(350, t);
    filter.frequency.linearRampToValueAtTime(950, t + 0.5);

    osc.connect(filter);
    filter.connect(oscGain);
    oscGain.connect(this.sfxGain);

    osc.start(t);
    osc.stop(t + 0.65);

    // 2. Continuous Rocket Flame Hiss
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.7);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.35));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.setValueAtTime(800, t);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.35, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.sfxGain);

    noise.start(t);
  }

  /**
   * Massive Missile Warhead Detonation (Heavy Explosive Payload)
   */
  public playMissileDetonation() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const duration = 1.6;

    // Sub-harmonic ground shock
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(95, t);
    sub.frequency.exponentialRampToValueAtTime(16, t + duration);

    subGain.gain.setValueAtTime(0.85, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + duration + 0.1);

    // Crackling shockwave noise
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.45));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(60, t + duration);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.7, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.sfxGain);
    noise.start(t);
  }

  /**
   * Rapid Autocannon / CIWS burst
   */
  public playCiwsShot() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.08);

    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  /**
   * Torpedo Launch whoosh
   */
  public playTorpedoLaunch() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.linearRampToValueAtTime(320, t + 0.25);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.6);

    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.65);
  }

  /**
   * Heavy Underwater Torpedo or Shell Explosion
   */
  public playExplosion(isMajor: boolean = false) {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const duration = isMajor ? 1.4 : 0.8;

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(80, t);
    sub.frequency.exponentialRampToValueAtTime(18, t + duration);

    subGain.gain.setValueAtTime(isMajor ? 0.7 : 0.4, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + duration + 0.1);

    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.35));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.exponentialRampToValueAtTime(80, t + duration);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(isMajor ? 0.6 : 0.35, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.sfxGain);
    noise.start(t);
  }

  /**
   * Active Sonar Ping
   */
  public playSonarPing() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(950, t);
    osc.frequency.exponentialRampToValueAtTime(940, t + 0.6);

    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 1.3);
  }

  /**
   * Engine Telegraph Bell
   */
  public playEngineBell() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    [1600, 2200].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.08);

      gain.gain.setValueAtTime(0.18, t + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.08 + 0.35);

      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t + idx * 0.08);
      osc.stop(t + idx * 0.08 + 0.4);
    });
  }

  /**
   * Crate / Cargo Salvage Pickup
   */
  public playPickup() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.15);

    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  /**
   * Upgrade / Level-Up Brass Fanfare
   */
  public playLevelUp() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const notes = [330, 440, 554, 660];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + idx * 0.1);

      gain.gain.setValueAtTime(0.22, t + idx * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.1 + 0.5);

      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, t + idx * 0.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain!);

      osc.start(t + idx * 0.1);
      osc.stop(t + idx * 0.1 + 0.55);
    });
  }

  /**
   * Low Health / Emergency Klaxon
   */
  public playKlaxon() {
    if (!this.sfxEnabled) return;
    this.initCtx();
    if (!this.ctx || !this.sfxGain) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.linearRampToValueAtTime(740, t + 0.25);
    osc.frequency.linearRampToValueAtTime(520, t + 0.5);

    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.56);
  }
}

export const soundManager = new NavalAudioSystem();
