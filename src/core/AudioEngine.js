/**
 * Pro-grade Web Audio API sound engine:
 * - Master DynamicsCompressor + Synthetic Outdoor Urban Convolver Reverb
 * - Real-sample 3-band RPM-crossfaded engine bank with 3 selectable real car profiles:
 *   1. Tofaş Abart Egzoz (4-cyl straight-pipe exhaust w/ overrun pat-pat crackle)
 *   2. Porsche 911 (Flat-6 Fi Exhaust screamer)
 *   3. Mercedes AMG (BiTurbo V8 growl)
 *   (See public/audio/CREDITS.md for CC BY 3.0 / Public Domain / CC0 sample attributions)
 * - Dual-resonant rubber tire screech, layered crash impacts, realistic 2-tone horn & police siren
 * - 5 distinct ballistic weapon sound signatures (Pistol, SMG, Shotgun w/ pump rack, Rifle, RPG launch + explosion)
 * - Footsteps, rain ambience & toggleable Vice Synthwave radio
 */
export const ENGINE_SOUND_PROFILES = [
  { id: 'porsche', label: 'Porsche 911 GT3', shortLabel: 'Porsche', fullName: 'Porsche 911 GT3 • Flat-6' },
  { id: 'mercedes', label: 'Mercedes AMG', shortLabel: 'Mercedes', fullName: 'Mercedes-AMG • V8 BiTurbo' },
  { id: 'tofas', label: 'Tofaş Abart', shortLabel: 'Tofaş', fullName: 'Tofaş Şahin • Abart Egzoz' }
];

const ENGINE_BANDS = {
  porsche: [
    { key: 'idle',    url: './audio/porsche_idle.wav',    baseRpm: 920 },
    { key: 'low',     url: './audio/porsche_low.wav',     baseRpm: 2235 },
    { key: 'mid',     url: './audio/porsche_mid.wav',     baseRpm: 3966 },
    { key: 'highmid', url: './audio/porsche_highmid.wav', baseRpm: 4800 },
    { key: 'high',    url: './audio/porsche_high.wav',    baseRpm: 6520 }
  ],
  mercedes: [
    { key: 'idle', url: './audio/mercedes_idle.wav', baseRpm: 1120 },
    { key: 'mid',  url: './audio/mercedes_mid.wav',  baseRpm: 2925 },
    { key: 'high', url: './audio/mercedes_high.wav', baseRpm: 4400 }
  ],
  tofas: [
    { key: 'idle', url: './audio/tofas_idle.wav', baseRpm: 1150 },
    { key: 'mid',  url: './audio/tofas_mid.wav',  baseRpm: 2680 },
    { key: 'high', url: './audio/tofas_high.wav', baseRpm: 4600 }
  ]
};

const PORSCHE_CROSSOVERS = [
  [1200, 1750], // idle -> low
  [2650, 3400], // low -> mid
  [4050, 4550], // mid -> highmid
  [5100, 5950]  // highmid -> high
];

const ENGINE_TUNING = {
  porsche: {
    pitch: 1.0,
    idleRpm: 900,
    redlineRpm: 8600,
    filterMin: 3600,
    filterMax: 14500,
    bodyGain: 1.08,
    lowShelfFreq: 105,
    lowShelfGain: 1.8,
    pipeFreq: 420,
    pipeQ: 1.0,
    pipeGain: 0.0,
    drive: 0.0,
    turboWhistle: false,
    popIntensity: 0.85,
    abartCrackle: false,
    realCrackle: true
  },
  mercedes: {
    pitch: 0.98,
    idleRpm: 800,
    redlineRpm: 7200,
    filterMin: 1800,
    filterMax: 7800,
    bodyGain: 1.06,
    lowShelfFreq: 110,
    lowShelfGain: 4.2,
    pipeFreq: 140,
    pipeQ: 1.4,
    pipeGain: 2.2,
    drive: 1.25,
    turboWhistle: true,
    popIntensity: 0.85,
    abartCrackle: false,
    realCrackle: false
  },
  tofas: {
    pitch: 1.02,
    idleRpm: 850,
    redlineRpm: 6800,
    filterMin: 1600,
    filterMax: 7200,
    bodyGain: 1.05,
    lowShelfFreq: 120,
    lowShelfGain: 3.6,
    pipeFreq: 185,
    pipeQ: 1.6,
    pipeGain: 3.2,
    drive: 1.45,
    turboWhistle: true,
    popIntensity: 1.1,
    abartCrackle: true,
    realCrackle: false
  }
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.reverbNode = null;
    this.reverbSend = null;
    this.initialized = false;

    // Real-sample multi-band pitch-locked engine bank
    this.activeEngineProfile = 'porsche';
    this._engineBank = {};
    this._startBuffer = null;
    this._porscheStartBuffer = null;
    this._porscheCrackleBuffer = null;
    this._engineBuffersReady = false;
    this._engineSamplesLoading = false;
    this._engineSamplesFailed = false;
    this._engineLoopsStarted = false;
    this._pendingStart = false;
    this._bandNodes = [];

    this.engineLowShelf = null;
    this.enginePipePeak = null;
    this.engineShaper = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineReverbSend = null;
    this.intakeGain = null;
    this.turboNoiseGain = null;
    this.turboNoiseFilter = null;
    this.turboOsc = null;
    this.turboGain = null;

    // Fallback synthesis nodes (only engaged if sample fetch fails)
    this._fallbackOscSub = null;
    this._fallbackOsc1 = null;
    this._fallbackGain = null;

    this.screechGain = null;
    this.screechFilter = null;

    this.hornOsc1 = null;
    this.hornOsc2 = null;
    this.hornGain = null;

    this.sirenSrc = null;
    this.sirenBuffer = null;
    this.sirenFilter = null;
    this.sirenGain = null;
    this._sirenLoaded = false;
    this._sirenFailed = false;
    this._sirenFallbackOsc = null;
    this._sirenFallbackGain = null;

    this.rainGain = null;
    this.noiseBuffer = null;

    // Radio & vehicle drivetrain state
    this.radioEnabled = false;
    this._radioStep = 0;
    this._radioTimer = 0;
    this._stepCooldown = 0;
    this._prevGear = 1;
    this._rpm = 0.08;
    this._rpmValue = 900;
    this._prevThrottle = false;
    this._prevNitro = false;
    this._shiftDipTimer = 0;
    this._downshiftBlipTimer = 0;
    this._startDuckTimer = 0;
    this._overrunCooldown = 0;
    this._inVehicle = false;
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
    this._loadEngineSamples();
    this._setupScreechNodes();
    this._setupHornNodes();
    this._setupSirenNodes();
    this._loadSirenSample();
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
    // Pitch-locked multi-band engine bus -> subtle lowshelf -> pipe peak -> optional saturation -> load filter
    this.engineLowShelf = this.ctx.createBiquadFilter();
    this.engineLowShelf.type = 'lowshelf';
    this.engineLowShelf.frequency.value = 105;
    this.engineLowShelf.gain.value = 1.8;

    this.enginePipePeak = this.ctx.createBiquadFilter();
    this.enginePipePeak.type = 'peaking';
    this.enginePipePeak.frequency.value = 420;
    this.enginePipePeak.Q.value = 1.0;
    this.enginePipePeak.gain.value = 0.0;

    this.engineShaper = this.ctx.createWaveShaper();
    this.engineShaper.curve = null;
    this.engineShaper.oversample = '2x';

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 12000;
    this.engineFilter.Q.value = 0.65;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineReverbSend = this.ctx.createGain();
    this.engineReverbSend.gain.value = 0.24;

    this.engineLowShelf.connect(this.enginePipePeak);
    this.enginePipePeak.connect(this.engineShaper);
    this.engineShaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineGain.connect(this.engineReverbSend);
    this.engineReverbSend.connect(this.reverbSend);

    // Fallback nodes (stay silent unless sample loading fails)
    this._fallbackOscSub = this.ctx.createOscillator();
    this._fallbackOsc1 = this.ctx.createOscillator();
    this._fallbackOscSub.type = 'triangle';
    this._fallbackOsc1.type = 'sawtooth';
    this._fallbackOscSub.frequency.value = 32;
    this._fallbackOsc1.frequency.value = 64;
    this._fallbackGain = this.ctx.createGain();
    this._fallbackGain.gain.value = 0;
    this._fallbackOscSub.connect(this._fallbackGain);
    this._fallbackOsc1.connect(this._fallbackGain);
    this._fallbackGain.connect(this.engineFilter);
    this._fallbackOscSub.start();
    this._fallbackOsc1.start();

    // Subtle road/wind induction air layer
    const airSrc = this.ctx.createBufferSource();
    airSrc.buffer = this.noiseBuffer;
    airSrc.loop = true;
    const airFilter = this.ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 580;
    airFilter.Q.value = 0.7;
    this.intakeGain = this.ctx.createGain();
    this.intakeGain.gain.value = 0;
    airSrc.connect(airFilter);
    airFilter.connect(this.intakeGain);
    this.intakeGain.connect(this.masterGain);
    airSrc.start();

    // Nitro boost air rush (and optional turbo whistle for turbo cars only)
    const turboAirSrc = this.ctx.createBufferSource();
    turboAirSrc.buffer = this.noiseBuffer;
    turboAirSrc.loop = true;
    this.turboNoiseFilter = this.ctx.createBiquadFilter();
    this.turboNoiseFilter.type = 'bandpass';
    this.turboNoiseFilter.frequency.value = 2400;
    this.turboNoiseFilter.Q.value = 2.0;
    this.turboNoiseGain = this.ctx.createGain();
    this.turboNoiseGain.gain.value = 0;
    turboAirSrc.connect(this.turboNoiseFilter);
    this.turboNoiseFilter.connect(this.turboNoiseGain);
    this.turboNoiseGain.connect(this.masterGain);
    turboAirSrc.start();

    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 2200;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start();
  }

  async _loadEngineSamples() {
    if (this._engineSamplesLoading || this._engineBuffersReady || !this.ctx) return;
    this._engineSamplesLoading = true;

    const urls = [
      ['start', 'default', './audio/engine_start.wav'],
      ['start', 'porsche', './audio/porsche_start.wav'],
      ['crackle', 'porsche', './audio/porsche_crackle.wav']
    ];
    for (const p of ENGINE_SOUND_PROFILES) {
      const bands = ENGINE_BANDS[p.id] || [];
      for (const b of bands) {
        urls.push([p.id, b.key, b.url]);
      }
    }

    try {
      const decodedList = await Promise.all(
        urls.map(async ([group, key, url]) => {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
          const arr = await res.arrayBuffer();
          const decoded = await this.ctx.decodeAudioData(arr);
          return [group, key, decoded];
        })
      );

      for (const [group, key, buf] of decodedList) {
        if (group === 'start') {
          if (key === 'porsche') this._porscheStartBuffer = buf;
          else this._startBuffer = buf;
        } else if (group === 'crackle') {
          if (key === 'porsche') this._porscheCrackleBuffer = buf;
        } else {
          if (!this._engineBank[group]) this._engineBank[group] = {};
          this._engineBank[group][key] = buf;
        }
      }
      this._engineBuffersReady = true;
      this._switchEngineLoops(this.activeEngineProfile);
      if (this._pendingStart) {
        this._pendingStart = false;
        this.playEngineStart();
      }
    } catch (err) {
      console.warn('Real engine audio sample load failed, using fallback:', err);
      this._engineSamplesFailed = true;
    }
  }

  _stopEngineLoops() {
    for (const node of this._bandNodes) {
      if (node.src) {
        try { node.src.stop(); } catch (_) {}
        try { node.src.disconnect(); } catch (_) {}
      }
      if (node.gain) {
        try { node.gain.disconnect(); } catch (_) {}
      }
    }
    this._bandNodes = [];
    this._engineLoopsStarted = false;
  }

  _switchEngineLoops(profileId) {
    if (!this.ctx || !this._engineBuffersReady) return;
    const bands = ENGINE_BANDS[profileId] || ENGINE_BANDS.porsche;
    const bank = this._engineBank[profileId] || this._engineBank.porsche;
    if (!bank) return;

    this._stopEngineLoops();
    const now = this.ctx.currentTime;

    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      const buffer = bank[b.key];
      if (!buffer) continue;
      const gain = this.ctx.createGain();
      gain.gain.value = i === 0 ? 1.0 : 0.0;
      gain.connect(this.engineLowShelf);

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = 1.0;
      src.connect(gain);
      src.start(now, Math.random() * Math.min(0.22, buffer.duration * 0.25));

      this._bandNodes.push({ src, gain, band: b });
    }
    this._engineLoopsStarted = this._bandNodes.length > 0;

    const tuning = ENGINE_TUNING[profileId] || ENGINE_TUNING.porsche;
    this.engineLowShelf.frequency.setTargetAtTime(tuning.lowShelfFreq, now, 0.04);
    this.engineLowShelf.gain.setTargetAtTime(tuning.lowShelfGain, now, 0.04);
    this.enginePipePeak.frequency.setTargetAtTime(tuning.pipeFreq, now, 0.04);
    this.enginePipePeak.Q.setTargetAtTime(tuning.pipeQ, now, 0.04);
    this.enginePipePeak.gain.setTargetAtTime(tuning.pipeGain, now, 0.04);
    this.engineShaper.curve = tuning.drive > 0 ? this._makeSaturationCurve(tuning.drive) : null;
  }

  setEngineProfile(profileId, playRevFeedback = true) {
    if (!ENGINE_TUNING[profileId]) return null;
    this.activeEngineProfile = profileId;
    const tuning = ENGINE_TUNING[profileId];
    this._rpmValue = Math.max(tuning.idleRpm, this._rpmValue);
    if (this.initialized && this._engineBuffersReady) {
      this._switchEngineLoops(profileId);
      if (playRevFeedback && this._inVehicle) {
        this._rpm = Math.max(this._rpm, 0.62);
        this._rpmValue = Math.max(this._rpmValue, tuning.redlineRpm * 0.62);
        if (tuning.realCrackle) {
          this.playPorscheCrackle(0.75);
        } else if (tuning.abartCrackle) {
          this.playAbartCrackle(0.75);
        } else {
          this.playExhaustPop(0.75);
        }
      }
    }
    return ENGINE_SOUND_PROFILES.find((p) => p.id === profileId) || ENGINE_SOUND_PROFILES[0];
  }

  cycleEngineProfile() {
    const idx = ENGINE_SOUND_PROFILES.findIndex((p) => p.id === this.activeEngineProfile);
    const next = ENGINE_SOUND_PROFILES[(idx + 1) % ENGINE_SOUND_PROFILES.length];
    return this.setEngineProfile(next.id, true);
  }

  playEngineStart() {
    if (!this.initialized || !this.ctx) return;
    const isPorsche = this.activeEngineProfile === 'porsche';
    const buf = (isPorsche && this._porscheStartBuffer) ? this._porscheStartBuffer : this._startBuffer;
    if (!this._engineBuffersReady || !buf) {
      this._pendingStart = true;
      return;
    }
    const tuning = ENGINE_TUNING[this.activeEngineProfile] || ENGINE_TUNING.porsche;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = isPorsche ? 1.0 : Math.max(0.85, Math.min(1.18, tuning.pitch));

    const g = this.ctx.createGain();
    const peakGain = isPorsche ? 0.68 : 0.56 * tuning.bodyGain;
    const dur = Math.min(1.35, buf.duration);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.04);
    g.gain.setValueAtTime(peakGain, now + Math.max(0.15, dur - 0.34));
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(g);
    g.connect(this.masterGain);
    g.connect(this.engineReverbSend);
    src.start(now);

    this._startDuckTimer = isPorsche ? 0.85 : 0.68;
    this._rpm = 0.25;
    this._rpmValue = isPorsche ? 2150 : 1850;
  }

  playPorscheCrackle(strength = 0.7) {
    if (!this.initialized || !this.ctx || !this._porscheCrackleBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._porscheCrackleBuffer;
    src.playbackRate.value = 0.93 + Math.random() * 0.14;

    const g = this.ctx.createGain();
    const vol = Math.min(0.65, Math.max(0.15, strength * 0.52));
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + this._porscheCrackleBuffer.duration);

    src.connect(g);
    g.connect(this.masterGain);
    g.connect(this.engineReverbSend);
    src.start(now);
  }

  playAbartCrackle(strength = 0.85) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const count = strength > 0.6 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const off = i * (0.062 + Math.random() * 0.032);
      const decay = Math.pow(0.76, i) * strength;

      // Boomy straight-pipe thump
      const thump = this.ctx.createOscillator();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(118 - i * 10, now + off);
      thump.frequency.exponentialRampToValueAtTime(42, now + off + 0.075);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.24 * decay, now + off);
      tg.gain.exponentialRampToValueAtTime(0.001, now + off + 0.085);
      thump.connect(tg);
      tg.connect(this.masterGain);
      thump.start(now + off);
      thump.stop(now + off + 0.095);

      // Sharp abart crackle bark echoing off buildings
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bf = this.ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.setValueAtTime(580 - i * 65, now + off);
      bf.frequency.exponentialRampToValueAtTime(190, now + off + 0.09);
      bf.Q.value = 1.9;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.32 * decay, now + off);
      ng.gain.exponentialRampToValueAtTime(0.001, now + off + 0.1);
      src.connect(bf);
      bf.connect(ng);
      ng.connect(this.masterGain);
      ng.connect(this.reverbSend);
      src.start(now + off, Math.random() * 1.2);
      src.stop(now + off + 0.11);
    }
  }

  playExhaustPop(strength = 0.65) {
    if (!this.initialized || !this.ctx) return;
    const tuning = ENGINE_TUNING[this.activeEngineProfile] || ENGINE_TUNING.tofas;
    const amt = strength * tuning.popIntensity;
    if (amt < 0.12) return;

    const now = this.ctx.currentTime;
    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(92 * tuning.pitch, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.09);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.18 * amt, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.12);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'bandpass';
    bf.frequency.setValueAtTime(420 * tuning.pitch, now);
    bf.frequency.exponentialRampToValueAtTime(170, now + 0.12);
    bf.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24 * amt, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(bf);
    bf.connect(ng);
    ng.connect(this.masterGain);
    ng.connect(this.reverbSend);
    src.start(now, Math.random() * 1.2);
    src.stop(now + 0.14);
  }

  playTurboBlowOff() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.055, 0.11].forEach((offset, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bf = this.ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.setValueAtTime(3400 - i * 480, now + offset);
      bf.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11 * Math.pow(0.6, i), now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      src.connect(bf);
      bf.connect(g);
      g.connect(this.masterGain);
      g.connect(this.reverbSend);
      src.start(now + offset);
      src.stop(now + offset + 0.08);
    });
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
    this.sirenFilter = this.ctx.createBiquadFilter();
    this.sirenFilter.type = 'lowpass';
    this.sirenFilter.frequency.value = 3200;
    this.sirenFilter.Q.value = 0.7;

    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;

    this.sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.masterGain);
    this.sirenGain.connect(this.reverbSend);

    // Fallback oscillator (only engaged if real police_siren.wav fails to load)
    this._sirenFallbackOsc = this.ctx.createOscillator();
    this._sirenFallbackOsc.type = 'sawtooth';
    this._sirenFallbackOsc.frequency.value = 660;
    const fbFilter = this.ctx.createBiquadFilter();
    fbFilter.type = 'bandpass';
    fbFilter.frequency.value = 1150;
    fbFilter.Q.value = 1.8;
    this._sirenFallbackGain = this.ctx.createGain();
    this._sirenFallbackGain.gain.value = 0;
    this._sirenFallbackOsc.connect(fbFilter);
    fbFilter.connect(this._sirenFallbackGain);
    this._sirenFallbackGain.connect(this.masterGain);
    this._sirenFallbackOsc.start();
  }

  async _loadSirenSample() {
    if (this._sirenLoaded || !this.ctx) return;
    try {
      const res = await fetch('./audio/police_siren.wav');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arr = await res.arrayBuffer();
      this.sirenBuffer = await this.ctx.decodeAudioData(arr);

      const src = this.ctx.createBufferSource();
      src.buffer = this.sirenBuffer;
      src.loop = true;
      src.playbackRate.value = 1.0;
      src.connect(this.sirenFilter);
      src.start(this.ctx.currentTime, Math.random() * Math.min(2.0, this.sirenBuffer.duration * 0.5));
      this.sirenSrc = src;
      this._sirenLoaded = true;
    } catch (err) {
      console.warn('Real police siren sample load failed, using fallback:', err);
      this._sirenFailed = true;
    }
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

    this._inVehicle = !!state.inVehicle;

    if (state.inVehicle) {
      const tuning = ENGINE_TUNING[this.activeEngineProfile] || ENGINE_TUNING.porsche;
      const spd = Math.min(1.30, Math.max(0, state.speedRatio || 0));

      // Realistic 6-speed PDK / sports transmission with hysteresis and realistic RPM drop per gear
      const gearBounds = [0, 0.23, 0.42, 0.61, 0.79, 0.96, 1.32];
      const gearFloorRpm = [0, 950, 5200, 5850, 6200, 6450, 6700];
      let gear = Math.max(1, Math.min(6, this._prevGear || 1));
      while (gear < 6 && spd > gearBounds[gear]) gear++;
      while (gear > 1 && spd < gearBounds[gear - 1] * 0.84) gear--;

      const gMin = gearBounds[gear - 1];
      const gMax = gearBounds[gear];
      const gearFrac = Math.max(0, Math.min(1.06, (spd - gMin) / Math.max(0.14, gMax - gMin)));

      if (gear > this._prevGear && state.throttle) {
        this._shiftDipTimer = 0.095;
        if (tuning.realCrackle) {
          this.playPorscheCrackle(0.68);
        } else if (tuning.abartCrackle) {
          this.playAbartCrackle(0.82);
        } else {
          this.playExhaustPop(0.65);
        }
      } else if (gear < this._prevGear && spd > 0.14) {
        this._downshiftBlipTimer = 0.15;
      }
      this._prevGear = gear;

      if (this._overrunCooldown > 0) this._overrunCooldown -= dt;
      if (this._prevThrottle && !state.throttle && this._rpmValue > 4600 && this._overrunCooldown <= 0) {
        if (tuning.realCrackle) {
          this.playPorscheCrackle(0.55);
          this._overrunCooldown = 0.55;
        } else if (tuning.abartCrackle) {
          this.playAbartCrackle(0.68);
          this._overrunCooldown = 0.55;
        } else {
          this.playExhaustPop(0.4);
          this._overrunCooldown = 0.45;
        }
      }
      if (this._prevNitro && !state.nitro && spd > 0.2 && tuning.turboWhistle) {
        this.playTurboBlowOff();
      }
      this._prevThrottle = !!state.throttle;
      this._prevNitro = !!state.nitro;

      if (this._shiftDipTimer > 0) this._shiftDipTimer = Math.max(0, this._shiftDipTimer - dt);
      if (this._downshiftBlipTimer > 0) this._downshiftBlipTimer = Math.max(0, this._downshiftBlipTimer - dt);
      if (this._startDuckTimer > 0) this._startDuckTimer = Math.max(0, this._startDuckTimer - dt);

      // Compute realistic target RPM in real RPM units (900 .. 8700 RPM)
      const idleRpm = tuning.idleRpm;
      const redlineRpm = tuning.redlineRpm;
      const scaleMax = redlineRpm / 8600;
      const gStart = gear === 1 ? idleRpm : gearFloorRpm[gear] * scaleMax;
      const gPeak = (gear < 5 ? 8400 : 8580) * scaleMax;
      let targetRpmVal = gStart + gearFrac * (gPeak - gStart);

      if (gear === 1 && spd < 0.06) {
        const idleBreath = Math.sin(now * 5.2) * 18 + Math.sin(now * 11.4) * 9;
        targetRpmVal = state.throttle
          ? Math.max(targetRpmVal, 2900 * scaleMax + (spd / 0.06) * 900)
          : idleRpm + idleBreath;
      } else if (!state.throttle) {
        targetRpmVal = Math.max(idleRpm, targetRpmVal * 0.90);
      }

      if (state.nitro && state.throttle) {
        targetRpmVal = Math.min(redlineRpm + 150, targetRpmVal + 420);
      }
      if (this._downshiftBlipTimer > 0) {
        targetRpmVal = Math.min(redlineRpm, targetRpmVal + 620 * (this._downshiftBlipTimer / 0.15));
      }

      // Smooth flywheel inertia (quick climb under load, natural engine-brake fall)
      const rpmRate = targetRpmVal > this._rpmValue ? 10.5 : 4.8;
      this._rpmValue += (targetRpmVal - this._rpmValue) * Math.min(1, dt * rpmRate);
      this._rpm = Math.max(0.05, Math.min(1.15, (this._rpmValue - idleRpm) / Math.max(1000, redlineRpm - idleRpm)));

      const rpm = this._rpmValue;
      const r = this._rpm;
      const pMult = tuning.pitch;

      if (this._engineLoopsStarted && this._bandNodes.length > 0) {
        const nBands = this._bandNodes.length;
        if (this.activeEngineProfile === 'porsche' && nBands === 5) {
          // 5-band pitch-locked equal-power crossfade across real Porsche 911 GT3 recordings
          for (let i = 0; i < nBands; i++) {
            const node = this._bandNodes[i];
            let w = 1.0;
            if (i > 0) {
              const [a, b] = PORSCHE_CROSSOVERS[i - 1];
              const t = Math.max(0, Math.min(1, (rpm - a) / (b - a)));
              w *= Math.sin(t * Math.PI * 0.5);
            }
            if (i < nBands - 1) {
              const [a, b] = PORSCHE_CROSSOVERS[i];
              const t = Math.max(0, Math.min(1, (rpm - a) / (b - a)));
              w *= Math.cos(t * Math.PI * 0.5);
            }
            const rate = Math.max(0.55, Math.min(1.52, (rpm / node.band.baseRpm) * pMult));
            node.src.playbackRate.setTargetAtTime(rate, now, 0.035);
            node.gain.gain.setTargetAtTime(w, now, 0.04);
          }
        } else {
          // 3-band pitch-locked crossfade for Mercedes / Tofas
          const c0 = [1550, 2400];
          const c1 = [3100, 4100];
          for (let i = 0; i < nBands; i++) {
            const node = this._bandNodes[i];
            let w = 1.0;
            if (i === 0) {
              const t = Math.max(0, Math.min(1, (rpm - c0[0]) / (c0[1] - c0[0])));
              w = Math.cos(t * Math.PI * 0.5);
            } else if (i === 1) {
              const tIn = Math.max(0, Math.min(1, (rpm - c0[0]) / (c0[1] - c0[0])));
              const tOut = Math.max(0, Math.min(1, (rpm - c1[0]) / (c1[1] - c1[0])));
              w = Math.sin(tIn * Math.PI * 0.5) * Math.cos(tOut * Math.PI * 0.5);
            } else {
              const tIn = Math.max(0, Math.min(1, (rpm - c1[0]) / (c1[1] - c1[0])));
              w = Math.sin(tIn * Math.PI * 0.5);
            }
            const rate = Math.max(0.62, Math.min(1.50, (rpm / node.band.baseRpm) * pMult));
            node.src.playbackRate.setTargetAtTime(rate, now, 0.04);
            node.gain.gain.setTargetAtTime(w, now, 0.045);
          }
        }
        this._fallbackGain.gain.setTargetAtTime(0, now, 0.05);
      } else if (this._engineSamplesFailed) {
        const fundamental = (32 + r * 84) * pMult;
        this._fallbackOscSub.frequency.setTargetAtTime(fundamental * 0.5, now, 0.04);
        this._fallbackOsc1.frequency.setTargetAtTime(fundamental, now, 0.04);
        this._fallbackGain.gain.setTargetAtTime(0.32, now, 0.05);
      }

      // Dynamic throttle-load tone & PDK shift-cut + starter ducking
      const startDuck = this._startDuckTimer > 0 ? Math.max(0.18, 1.0 - (this._startDuckTimer / 0.85) * 0.82) : 1.0;
      const shiftCut = this._shiftDipTimer > 0 ? 0.72 : 1.0;
      const throttleFrac = state.throttle ? 1.0 : 0.0;
      const loadMix = Math.min(1.0, r * 0.75 + throttleFrac * 0.35 + (state.nitro ? 0.15 : 0));
      const filterFreq = tuning.filterMin + (tuning.filterMax - tuning.filterMin) * loadMix;
      this.engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.045);

      const masterEngVol = (0.31 + throttleFrac * 0.17 + r * 0.16) * tuning.bodyGain * startDuck * shiftCut;
      this.engineGain.gain.setTargetAtTime(masterEngVol, now, 0.045);
      this.intakeGain.gain.setTargetAtTime(state.throttle ? 0.012 + spd * 0.035 : spd * 0.015, now, 0.06);

      // Nitro pressurized air rush (only whistle on turbo cars)
      this.turboNoiseFilter.frequency.setTargetAtTime(2000 + r * 2200, now, 0.06);
      this.turboNoiseGain.gain.setTargetAtTime(state.nitro ? 0.055 : 0, now, 0.06);
      this.turboOsc.frequency.setTargetAtTime(1900 + r * 1850, now, 0.06);
      this.turboGain.gain.setTargetAtTime(state.nitro && tuning.turboWhistle ? 0.016 : 0, now, 0.06);

      const driftAmt = Math.min(1, state.driftSlip);
      this.screechGain.gain.setTargetAtTime(driftAmt * 0.2, now, 0.03);
      this.screechFilter.frequency.setTargetAtTime(1320 + driftAmt * 720, now, 0.04);

      this.hornGain.gain.setTargetAtTime(state.horn ? 0.2 : 0, now, 0.02);
    } else {
      this._prevGear = 1;
      this._prevThrottle = false;
      this._prevNitro = false;
      this._rpm = 0.08;
      this._rpmValue = 900;
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this._fallbackGain.gain.setTargetAtTime(0, now, 0.08);
      this.intakeGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboNoiseGain.gain.setTargetAtTime(0, now, 0.06);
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
      const prox = Math.min(1, state.policeProximity);
      if (this._sirenLoaded && this.sirenSrc) {
        this.sirenFilter.frequency.setTargetAtTime(1100 + prox * 4900, now, 0.06);
        this.sirenSrc.playbackRate.setTargetAtTime(0.985 + prox * 0.03, now, 0.08);
        this.sirenGain.gain.setTargetAtTime(prox * 0.36, now, 0.08);
        if (this._sirenFallbackGain) this._sirenFallbackGain.gain.setTargetAtTime(0, now, 0.05);
      } else if (this._sirenFailed && this._sirenFallbackOsc) {
        const wail = 670 + Math.sin(now * 6.4) * 235;
        this._sirenFallbackOsc.frequency.setTargetAtTime(wail, now, 0.02);
        this._sirenFallbackGain.gain.setTargetAtTime(prox * 0.14, now, 0.08);
      }
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      if (this._sirenFallbackGain) this._sirenFallbackGain.gain.setTargetAtTime(0, now, 0.1);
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
    if (this.sirenSrc) {
      try { this.sirenSrc.stop(); } catch (_) {}
      try { this.sirenSrc.disconnect(); } catch (_) {}
    }
    this._stopEngineLoops();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }
  }
}
