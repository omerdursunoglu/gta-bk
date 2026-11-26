/**
 * Pro-grade procedural Web Audio API sound engine:
 * - Master DynamicsCompressor + Synthetic Outdoor Urban Convolver Reverb
 * - Multi-harmonic 5-speed automatic vehicle engine w/ soft-clip WaveShaper, exhaust burble & turbo whine
 * - Dual-resonant rubber tire screech, layered crash impacts, realistic 2-tone horn & police siren
 * - 5 distinct ballistic weapon sound signatures (Pistol, SMG, Shotgun w/ pump rack, Rifle, RPG launch + explosion)
 * - Footsteps, rain ambience & toggleable Vice Synthwave radio
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.reverbNode = null;
    this.reverbSend = null;
    this.initialized = false;

    // Vehicle combustion bank
    this.engineOscSub = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.intakeGain = null;
    this.turboOsc = null;
    this.turboGain = null;

    this.screechGain = null;
    this.screechFilter = null;

    this.hornOsc1 = null;
    this.hornOsc2 = null;
    this.hornGain = null;

    this.sirenOsc = null;
    this.sirenGain = null;

    this.rainGain = null;
    this.noiseBuffer = null;

    // Radio state
    this.radioEnabled = false;
    this._radioStep = 0;
    this._radioTimer = 0;
    this._stepCooldown = 0;
    this._prevGear = 1;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Master Limiter/Compressor bus
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.16;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.62;
    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.ctx.destination);

    // Outdoor urban canyon impulse response reverb
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this._createReverbImpulse(1.25, 3.2);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.38;
    this.reverbSend.connect(this.reverbNode);
    this.reverbNode.connect(this.masterGain);

    this.noiseBuffer = this._createNoiseBuffer(2.5);
    this._setupEngineNodes();
    this._setupScreechNodes();
    this._setupHornNodes();
    this._setupSirenNodes();
    this._setupRainNodes();

    this.initialized = true;
  }

  _createReverbImpulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const white = Math.random() * 2 - 1;
        lp = lp * 0.72 + white * 0.28; // warm building reflection damping
        data[i] = lp * env;
      }
    }
    return impulse;
  }

  _createNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = white * 0.6 + lastOut * 1.45;
    }
    return buffer;
  }

  _makeSaturationCurve(drive = 2.8) {
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  _setupEngineNodes() {
    // 3-Oscillator muscular combustion bank -> soft-clip waveshaper -> dynamic exhaust filter
    this.engineOscSub = this.ctx.createOscillator();
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc2 = this.ctx.createOscillator();

    this.engineOscSub.type = 'triangle';
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2.type = 'sawtooth';

    this.engineOscSub.frequency.value = 28;
    this.engineOsc1.frequency.value = 56;
    this.engineOsc2.frequency.value = 84;

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.7;
    const g1 = this.ctx.createGain();
    g1.gain.value = 0.55;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.28;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._makeSaturationCurve(2.6);
    shaper.oversample = '2x';

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 3.2;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOscSub.connect(subGain);
    this.engineOsc1.connect(g1);
    this.engineOsc2.connect(g2);
    subGain.connect(shaper);
    g1.connect(shaper);
    g2.connect(shaper);
    shaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    // Intake / exhaust air induction layer
    const airSrc = this.ctx.createBufferSource();
    airSrc.buffer = this.noiseBuffer;
    airSrc.loop = true;
    const airFilter = this.ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 520;
    airFilter.Q.value = 1.2;
    this.intakeGain = this.ctx.createGain();
    this.intakeGain.gain.value = 0;
    airSrc.connect(airFilter);
    airFilter.connect(this.intakeGain);
    this.intakeGain.connect(this.masterGain);
    airSrc.start();

    // Turbo / Supercharger Nitro Whine
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1800;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);

    this.engineOscSub.start();
    this.engineOsc1.start();
    this.engineOsc2.start();
    this.turboOsc.start();
  }

  _setupScreechNodes() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    this.screechFilter = this.ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1520;
    this.screechFilter.Q.value = 8.5;

    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0;

    src.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.masterGain);
    this.screechGain.connect(this.reverbSend);
    src.start();
  }

  _setupHornNodes() {
    this.hornOsc1 = this.ctx.createOscillator();
    this.hornOsc2 = this.ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc1.frequency.value = 395;
    this.hornOsc2.frequency.value = 498;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 980;
    filter.Q.value = 1.1;

    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;

    this.hornOsc1.connect(filter);
    this.hornOsc2.connect(filter);
    filter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);
    this.hornGain.connect(this.reverbSend);

    this.hornOsc1.start();
    this.hornOsc2.start();
  }

  _setupSirenNodes() {
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'sawtooth';
    this.sirenOsc.frequency.value = 660;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 1.8;

    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;

    this.sirenOsc.connect(filter);
    filter.connect(this.sirenGain);
    this.sirenGain.connect(this.masterGain);
    this.sirenGain.connect(this.reverbSend);
    this.sirenOsc.start();
  }

  _setupRainNodes() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2100;
    filter.Q.value = 0.6;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    src.start();
  }

  toggleRadio() {
    this.unlock();
    this.radioEnabled = !this.radioEnabled;
    this._radioStep = 0;
    this._radioTimer = 0;
    return this.radioEnabled;
  }

  playWeaponShot(weaponId) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    if (weaponId === 'rpg') {
      // Pressurized rocket launch whoosh + ignition thump
      const thump = this.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(140, now);
      thump.frequency.exponentialRampToValueAtTime(38, now + 0.18);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.6, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      thump.connect(tg);
      tg.connect(this.masterGain);
      thump.start(now);
      thump.stop(now + 0.24);

      const whoosh = this.ctx.createBufferSource();
      whoosh.buffer = this.noiseBuffer;
      const wf = this.ctx.createBiquadFilter();
      wf.type = 'bandpass';
      wf.frequency.setValueAtTime(380, now);
      wf.frequency.exponentialRampToValueAtTime(1750, now + 0.35);
      wf.Q.value = 1.6;
      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0.45, now);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      whoosh.connect(wf);
      wf.connect(wg);
      wg.connect(this.masterGain);
      wg.connect(this.reverbSend);
      whoosh.start(now);
      whoosh.stop(now + 0.48);
      return;
    }

    // Ballistic punch transient (low-end body kick)
    const punchFreq = weaponId === 'shotgun' ? 115 : weaponId === 'rifle' ? 155 : weaponId === 'pistol' ? 175 : 140;
    const punchEnd = weaponId === 'shotgun' ? 28 : 42;
    const punchLen = weaponId === 'shotgun' ? 0.22 : weaponId === 'smg' ? 0.08 : 0.13;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(punchFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(punchEnd, now + punchLen);

    const og = this.ctx.createGain();
    og.gain.setValueAtTime(weaponId === 'shotgun' ? 0.8 : 0.55, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + punchLen + 0.02);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + punchLen + 0.03);

    // Gunpowder crack noise + saturator
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const crackFreq = weaponId === 'shotgun' ? 900 : weaponId === 'rifle' ? 2100 : weaponId === 'pistol' ? 2400 : 1850;
    filter.frequency.setValueAtTime(crackFreq * jitter, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + (weaponId === 'shotgun' ? 0.26 : 0.14));
    filter.Q.value = weaponId === 'shotgun' ? 0.8 : 1.3;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._makeSaturationCurve(3.4);

    const ng = this.ctx.createGain();
    const blastDur = weaponId === 'shotgun' ? 0.28 : weaponId === 'rifle' ? 0.17 : weaponId === 'smg' ? 0.095 : 0.13;
    ng.gain.setValueAtTime(weaponId === 'shotgun' ? 0.85 : weaponId === 'smg' ? 0.45 : 0.62, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + blastDur);

    src.connect(filter);
    filter.connect(shaper);
    shaper.connect(ng);
    ng.connect(this.masterGain);
    ng.connect(this.reverbSend);
    src.start(now);
    src.stop(now + blastDur + 0.03);

    // Shotgun mechanical pump rack ("chk-chk") 230ms later
    if (weaponId === 'shotgun') {
      [0.24, 0.34].forEach((offset, idx) => {
        const rackSrc = this.ctx.createBufferSource();
        rackSrc.buffer = this.noiseBuffer;
        const rf = this.ctx.createBiquadFilter();
        rf.type = 'bandpass';
        rf.frequency.value = idx === 0 ? 3100 : 2500;
        rf.Q.value = 4.5;
        const rg = this.ctx.createGain();
        rg.gain.setValueAtTime(0.24, now + offset);
        rg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
        rackSrc.connect(rf);
        rf.connect(rg);
        rg.connect(this.masterGain);
        rackSrc.start(now + offset);
        rackSrc.stop(now + offset + 0.07);
      });
    }
  }

  playExplosion() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Massive Sub-Bass Shockwave
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(75, now);
    sub.frequency.exponentialRampToValueAtTime(19, now + 0.85);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.95, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.0);

    // 2. Saturated Blast Roar + Debris Tail into Urban Reverb
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.setValueAtTime(1900, now);
    bf.frequency.exponentialRampToValueAtTime(140, now + 1.25);

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._makeSaturationCurve(3.8);

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.92, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.35);

    src.connect(bf);
    bf.connect(shaper);
    shaper.connect(ng);
    ng.connect(this.masterGain);
    ng.connect(this.reverbSend);
    src.start(now);
    src.stop(now + 1.4);
  }

  playReload() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.28].forEach((off, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 1100 : 1650, now + off);
      osc.frequency.exponentialRampToValueAtTime(420, now + off + 0.045);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now + off);
      g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.055);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + off);
      osc.stop(now + off + 0.06);
    });
  }

  playImpact(metallic = true) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(metallic ? 2400 + Math.random() * 700 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(metallic ? 900 : 80, now + 0.07);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playCrash(intensity = 0.6) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.9, Math.max(0.18, intensity));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.34);
    filter.Q.value = 0.9;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._makeSaturationCurve(3.0);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.7, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(filter);
    filter.connect(shaper);
    shaper.connect(g);
    g.connect(this.masterGain);
    g.connect(this.reverbSend);
    src.start(now);
    src.stop(now + 0.4);

    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(105, now);
    thud.frequency.exponentialRampToValueAtTime(26, now + 0.24);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(vol * 0.78, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    thud.connect(tg);
    tg.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.28);
  }

  playFootstep(sprinting = false) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = sprinting ? 680 : 500;
    filter.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  playCashChime() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      const t0 = now + idx * 0.07;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  }

  update(dt, state) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    this.rainGain.gain.setTargetAtTime(state.rainIntensity * 0.22, now, 0.15);

    if (state.inVehicle) {
      // Realistic 5-speed automatic transmission RPM simulation
      const spd = Math.min(1.25, state.speedRatio);
      const gear = Math.min(5, Math.max(1, 1 + Math.floor(spd * 4.2)));
      const gearMin = (gear - 1) / 4.2;
      const gearMax = gear / 4.2;
      const gearProgress = Math.max(0, Math.min(1, (spd - gearMin) / Math.max(0.15, gearMax - gearMin)));

      // Subtle exhaust pop on upshift
      if (gear > this._prevGear && state.throttle) {
        this.playImpact(false);
      }
      this._prevGear = gear;

      const rpmNorm = 0.22 + gearProgress * 0.78 + (state.throttle ? 0.12 : 0) + (state.nitro ? 0.22 : 0);
      const fundamental = 32 + rpmNorm * 88; // 32 Hz idle burble -> ~135 Hz redline roar

      this.engineOscSub.frequency.setTargetAtTime(fundamental * 0.5, now, 0.035);
      this.engineOsc1.frequency.setTargetAtTime(fundamental, now, 0.035);
      this.engineOsc2.frequency.setTargetAtTime(fundamental * 1.5, now, 0.035);
      this.engineFilter.frequency.setTargetAtTime(160 + rpmNorm * 1150, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.16 + (state.throttle ? 0.08 : 0.02) + rpmNorm * 0.09, now, 0.05);
      this.intakeGain.gain.setTargetAtTime(state.throttle ? 0.03 + rpmNorm * 0.06 : 0.01, now, 0.06);

      // Nitro turbo spool whistle
      this.turboOsc.frequency.setTargetAtTime(1600 + rpmNorm * 1700, now, 0.06);
      this.turboGain.gain.setTargetAtTime(state.nitro ? 0.055 : 0, now, 0.06);

      const driftAmt = Math.min(1, state.driftSlip);
      this.screechGain.gain.setTargetAtTime(driftAmt * 0.2, now, 0.03);
      this.screechFilter.frequency.setTargetAtTime(1320 + driftAmt * 720, now, 0.04);

      this.hornGain.gain.setTargetAtTime(state.horn ? 0.2 : 0, now, 0.02);
    } else {
      this._prevGear = 1;
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.intakeGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain.gain.setTargetAtTime(0, now, 0.06);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      this.hornGain.gain.setTargetAtTime(0, now, 0.03);

      if (state.footSpeed > 0.6 && state.grounded) {
        this._stepCooldown -= dt * (state.sprinting ? 1.55 : 1.0);
        if (this._stepCooldown <= 0) {
          this.playFootstep(state.sprinting);
          this._stepCooldown = 0.42;
        }
      }
    }

    if (state.policeProximity > 0.02) {
      const wail = 670 + Math.sin(now * 6.4) * 235;
      this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.02);
      this.sirenGain.gain.setTargetAtTime(state.policeProximity * 0.14, now, 0.08);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
    }

    if (this.radioEnabled) {
      this._radioTimer += dt;
      const stepLen = 0.1388;
      if (this._radioTimer >= stepLen) {
        this._radioTimer -= stepLen;
        this._playSynthwaveStep(this._radioStep);
        this._radioStep = (this._radioStep + 1) % 32;
      }
    }
  }

  _playSynthwaveStep(step) {
    const now = this.ctx.currentTime;
    const roots = [73.42, 58.27, 65.41, 55.0];
    const chordIdx = Math.floor(step / 8);
    const bassFreq = roots[chordIdx];

    const bassOsc = this.ctx.createOscillator();
    bassOsc.type = 'sawtooth';
    bassOsc.frequency.value = (step % 2 === 0) ? bassFreq : bassFreq * 2;
    const bassFilter = this.ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(920, now);
    bassFilter.frequency.exponentialRampToValueAtTime(190, now + 0.12);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.1, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    bassOsc.connect(bassFilter);
    bassFilter.connect(bg);
    bg.connect(this.masterGain);
    bassOsc.start(now);
    bassOsc.stop(now + 0.135);

    const arpOffsets = [2, 3, 4, 6, 4, 3, 4, 5];
    if (step % 2 === 0) {
      const ratio = [1, 1.189, 1.335, 1.498, 1.782, 2.0, 2.378][arpOffsets[step % 8] % 7];
      const lead = this.ctx.createOscillator();
      lead.type = 'triangle';
      lead.frequency.value = bassFreq * 4 * ratio;
      const lg = this.ctx.createGain();
      lg.gain.setValueAtTime(0.05, now);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      lead.connect(lg);
      lg.connect(this.masterGain);
      lead.start(now);
      lead.stop(now + 0.23);
    }

    if (step % 4 === 0) {
      const kick = this.ctx.createOscillator();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(135, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(0.16, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      kick.connect(kg);
      kg.connect(this.masterGain);
      kick.start(now);
      kick.stop(now + 0.12);
    }
    if (step % 8 === 4) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const sf = this.ctx.createBiquadFilter();
      sf.type = 'highpass';
      sf.frequency.value = 1100;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.09, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(sf);
      sf.connect(sg);
      sg.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.15);
    }
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }
  }
}
