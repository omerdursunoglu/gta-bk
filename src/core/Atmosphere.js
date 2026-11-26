import * as THREE from 'three/webgpu';
import {
  Fn,
  vec2,
  vec3,
  vec4,
  uniform,
  positionWorld,
  cameraPosition,
  normalize,
  smoothstep,
  mix,
  clamp,
  max,
  dot,
  fract,
  sin,
  floor,
  step,
  pow,
  length
} from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';

export const WEATHER_MODES = ['sunny', 'rainy'];

const PRESET_STATES = [
  { name: 'Öğlen Güneşli', time: 13.5, weather: 'sunny' },
  { name: 'Vice Gün Batımı', time: 17.55, weather: 'sunny' },
  { name: 'Gece Neon', time: 22.8, weather: 'sunny' },
  { name: 'Yağmurlu Gece', time: 22.2, weather: 'rainy' },
  { name: 'Yağmurlu Gün', time: 15.0, weather: 'rainy' }
];

/**
 * Dynamic Day/Night cycle (with Vice City sunset glow), HDR-compressed TSL SkyMesh,
 * PMREM HDRI baking, wet asphalt shader responsiveness, and camera-focused rain + splashes.
 */
export class Atmosphere {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;

    this.timeOfDay = 15.6; // Start at bright late-afternoon sunlit Mediterranean light
    this.timeSpeed = 0.018; // ~1.1 game minutes per real second
    this.weather = 'sunny';
    this.rainIntensity = 0;
    this._presetIndex = 0;

    this.nightFactor = 0; // 0 = day, 1 = full night
    this.sunsetFactor = 0; // 0..1 peak at sunset/sunrise

    this.sunDirection = new THREE.Vector3(0.4, 0.7, -0.45).normalize();

    this.sky = null;
    this.sunLight = null;
    this.hemiLight = null;

    // Shared TSL SkyMesh calibration uniforms
    this._uSkyScale = uniform(0.92);
    this._uSkyTint = uniform(new THREE.Color('#eef7ff'));
    this._uSunsetAmount = uniform(0.0);
    this._uNightAmount = uniform(0.0);
    this._uNightHorizon = uniform(new THREE.Color('#223b73'));
    this._uNightZenith = uniform(new THREE.Color('#081026'));
    this._uStarVisibility = uniform(0.0);

    // PMREM caching
    this._envScene = null;
    this._envSky = null;
    this._envGround = null;
    this._envTarget = null;
    this._lastPmremBucket = '';

    // Wetness responsive targets
    this.wetMaterials = [];
    this.nightEmissives = [];
    this.nightLights = [];
    this.signNightMaterials = [];

    // Pooled rain streaks & ground splashes
    this.rainMesh = null;
    this.rainDrops = [];
    this.maxRainCount = 900;
    this.activeRainCount = 900;

    this.splashMesh = null;
    this.rainSplashes = [];
    this.maxSplashCount = 180;
    this.activeSplashCount = 180;

    this._dummy = new THREE.Object3D();
    this._camDir = new THREE.Vector3(0, 0, -1);
    this._skySunPos = new THREE.Vector3();
    this._tempColor = new THREE.Color();
    this._tempColorB = new THREE.Color();

    // Reusable palette colors (zero per-frame GC allocations)
    this._fogColorDay = new THREE.Color('#9ec4e4');
    this._fogColorSunset = new THREE.Color('#d6788e');
    this._fogColorNight = new THREE.Color('#192a52');
    this._fogColorRainDay = new THREE.Color('#526273');
    this._fogColorRainNight = new THREE.Color('#101829');

    this._skyTintDay = new THREE.Color('#eef7ff');
    this._skyTintSunset = new THREE.Color('#ffbfd0');
    this._skyTintRain = new THREE.Color('#6c8096');
    this._nightHorizonClear = new THREE.Color('#223b73');
    this._nightHorizonRain = new THREE.Color('#141e33');
    this._nightZenithClear = new THREE.Color('#081026');
    this._nightZenithRain = new THREE.Color('#060a14');

    this._sunColorDay = new THREE.Color('#fff5e3');
    this._sunColorSunset = new THREE.Color('#ff844f');
    this._sunColorRain = new THREE.Color('#9bb0c7');
    this._moonColorClear = new THREE.Color('#7ca6ff');
    this._moonColorRain = new THREE.Color('#5d7da8');

    this._hemiSkyDay = new THREE.Color('#9ed2ff');
    this._hemiSkySunset = new THREE.Color('#d889b8');
    this._hemiSkyRain = new THREE.Color('#687c91');
    this._hemiSkyNight = new THREE.Color('#243870');
    this._hemiSkyNightRain = new THREE.Color('#192642');

    this._hemiGndDay = new THREE.Color('#6c6252');
    this._hemiGndSunset = new THREE.Color('#5e3c4c');
    this._hemiGndRain = new THREE.Color('#39414a');
    this._hemiGndNight = new THREE.Color('#0f1526');
    this._hemiGndNightRain = new THREE.Color('#0b0f1a');

    this._envGndDay = new THREE.Color('#4a5042');
    this._envGndRain = new THREE.Color('#2d353e');
    this._envGndNight = new THREE.Color('#111624');

    this._rainColorDay = new THREE.Color('#c2daf0');
    this._rainColorNight = new THREE.Color('#d4ecff');
    this._splashColorDay = new THREE.Color('#5c738a');
    this._splashColorNight = new THREE.Color('#cce6ff');

    this._initLightingAndSky();
    this._initRainSystem();

    this.engine.onQualityChange((tier, preset) => {
      this._onQualityChanged(preset);
    });
  }

  _enhanceSkyMaterial(skyMesh, includeStars) {
    const baseColorNode = skyMesh.material.colorNode;
    const uSkyScale = this._uSkyScale;
    const uSkyTint = this._uSkyTint;
    const uSunsetAmount = this._uSunsetAmount;
    const uNightAmount = this._uNightAmount;
    const uNightHorizon = this._uNightHorizon;
    const uNightZenith = this._uNightZenith;
    const uStarVisibility = this._uStarVisibility;

    skyMesh.material.colorNode = Fn(() => {
      const base = baseColorNode;
      const dir = normalize(positionWorld.sub(cameraPosition));
      const up = clamp(dir.y, 0.0, 1.0);

      // Soft Reinhard HDR compression keeps Preetham horizon peaks (10-40+) bounded
      // so sunny/rainy skies stay crisp and atmospheric instead of blowing out white.
      const compressed = base.rgb.div(base.rgb.add(1.0));
      const scaled = compressed.mul(uSkyScale).mul(uSkyTint);

      // Vice City warm coral-orange sunset horizon band
      const horizonBand = smoothstep(0.45, 0.0, up);
      const sunsetGlow = mix(vec3(0.48, 0.14, 0.42), vec3(0.95, 0.44, 0.24), smoothstep(0.32, 0.0, up));
      const withSunset = scaled.add(sunsetGlow.mul(horizonBand).mul(uSunsetAmount).mul(0.55));

      // Night sky twilight gradient
      const nightDome = mix(uNightHorizon, uNightZenith, pow(up, 0.55));
      let finalRgb = mix(withSunset, withSunset.add(nightDome), uNightAmount);

      if (includeStars) {
        const starGrid = dir.div(max(dir.y, 0.12)).xz.mul(68.0);
        const cell = floor(starGrid);
        const local = fract(starGrid).sub(0.5);
        const hash = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453));
        const starDot = step(0.955, hash).mul(smoothstep(0.32, 0.04, length(local)));
        const horizonMask = smoothstep(0.04, 0.28, dir.y).mul(uStarVisibility);
        finalRgb = finalRgb.add(vec3(0.86, 0.92, 1.0).mul(starDot).mul(horizonMask).mul(0.95));
      }

      return vec4(finalRgb, base.a);
    })();
  }

  _initLightingAndSky() {
    this.sky = new SkyMesh();
    this.sky.scale.setScalar(9000);
    this._enhanceSkyMaterial(this.sky, true);
    this.scene.add(this.sky);

    const preset = this.engine.getPreset();
    this.scene.fog = new THREE.Fog(0x9ec4e4, preset.fogNear, preset.fogFar);

    this.hemiLight = new THREE.HemisphereLight(0x9ed2ff, 0x6c6252, 0.54);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e3, 1.45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 260;
    const d = 88;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Lightweight scene for PMREM generation (shares calibrated sky scale/tint)
    this._envScene = new THREE.Scene();
    this._envSky = new SkyMesh();
    this._envSky.scale.setScalar(1000);
    this._envSky.showSunDisc.value = false;
    this._enhanceSkyMaterial(this._envSky, false);
    this._envScene.add(this._envSky);

    this._envGround = new THREE.Mesh(
      new THREE.PlaneGeometry(2000, 2000),
      new THREE.MeshBasicMaterial({ color: 0x4a5042 })
    );
    this._envGround.rotation.x = -Math.PI / 2;
    this._envGround.position.y = -2;
    this._envScene.add(this._envGround);
  }

  _initRainSystem() {
    const geo = new THREE.CylinderGeometry(0.011, 0.019, 1.15, 4, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xc2daf0,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    });
    this.rainMesh = new THREE.InstancedMesh(geo, mat, this.maxRainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.scene.add(this.rainMesh);

    for (let i = 0; i < this.maxRainCount; i++) {
      this.rainDrops.push({
        ox: (Math.random() - 0.5) * 28,
        y: Math.random() * 18,
        oz: (Math.random() - 0.5) * 28,
        speed: 22 + Math.random() * 11
      });
    }

    // Ground rain splash ripples
    const splashGeo = new THREE.RingGeometry(0.07, 0.13, 8);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0x5c738a,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, this.maxSplashCount);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.scene.add(this.splashMesh);

    for (let i = 0; i < this.maxSplashCount; i++) {
      this.rainSplashes.push({
        ox: (Math.random() - 0.5) * 24,
        oz: (Math.random() - 0.5) * 24,
        phase: Math.random(),
        speed: 2.4 + Math.random() * 1.4
      });
    }

    this._onQualityChanged(this.engine.getPreset());

    this.engine.trackDisposable(geo);
    this.engine.trackDisposable(mat);
    this.engine.trackDisposable(splashGeo);
    this.engine.trackDisposable(splashMat);
  }

  _onQualityChanged(preset) {
    if (this.sunLight) {
      this.sunLight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.activeRainCount = Math.min(this.maxRainCount, preset.rainCount);
    if (this.rainMesh) {
      this.rainMesh.count = this.activeRainCount;
    }
    this.activeSplashCount = Math.min(this.maxSplashCount, Math.max(40, Math.round(this.activeRainCount * 0.2)));
    if (this.splashMesh) {
      this.splashMesh.count = this.activeSplashCount;
    }
  }

  registerWetMaterial(material, baseRoughness = 0.85, baseEnv = 0.35, wetRoughness = 0.14, wetEnv = 2.0) {
    this.wetMaterials.push({ material, baseRoughness, baseEnv, wetRoughness, wetEnv });
  }

  registerNightEmissive(material, dayIntensity = 0.05, nightIntensity = 2.2) {
    this.nightEmissives.push({ material, dayIntensity, nightIntensity });
  }

  registerNightLight(light, maxIntensity) {
    this.nightLights.push({ light, maxIntensity });
  }

  registerSignMaterials(frontMat, haloMat) {
    this.signNightMaterials.push({ frontMat, haloMat });
  }

  cyclePreset() {
    this._presetIndex = (this._presetIndex + 1) % PRESET_STATES.length;
    const p = PRESET_STATES[this._presetIndex];
    this.timeOfDay = p.time;
    this.weather = p.weather;
    this.rainIntensity = p.weather === 'rainy' ? 1 : 0;
    this._lastPmremBucket = '';
    return p;
  }

  getFormattedTime() {
    const totalMinutes = Math.floor(((this.timeOfDay % 24) + 24) % 24 * 60);
    const h = Math.floor(totalMinutes / 60).toString().padStart(2, '0');
    const m = (totalMinutes % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  getWeatherLabel() {
    if (this.weather === 'rainy') return 'Yağmurlu';
    if (this.sunsetFactor > 0.45) return 'Gün Batımı';
    if (this.nightFactor > 0.6) return 'Açık Gece';
    return 'Güneşli';
  }

  bakeEnvironmentNow() {
    if (!this.engine.pmremGenerator || !this.engine.renderer?.hasInitialized?.()) return;
    const target = this.engine.pmremGenerator.fromScene(this._envScene, 0.04, 0.1, 2200);
    if (this._envTarget) {
      this._envTarget.dispose();
    }
    this._envTarget = target;
    this.scene.environment = target.texture;
  }

  update(dt, focusPosition) {
    this.timeOfDay = (this.timeOfDay + dt * this.timeSpeed) % 24;

    const targetRain = this.weather === 'rainy' ? 1 : 0;
    this.rainIntensity += (targetRain - this.rainIntensity) * Math.min(1, dt * 3.0);

    // Sun angle: 6:00 sunrise -> 12:00 zenith -> 18:00 sunset
    const sunAngle = ((this.timeOfDay - 6.0) / 24.0) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const sunHoriz = Math.cos(sunAngle);

    // Smooth twilight/night and golden-hour factors (zero hard pops at horizon crossing)
    this.nightFactor = THREE.MathUtils.clamp((-sunElev + 0.03) / 0.22, 0, 1);
    this.sunsetFactor = THREE.MathUtils.clamp(1.0 - Math.abs(sunElev - 0.08) / 0.24, 0, 1);
    const rainyFade = this.rainIntensity;
    const dayAmount = 1.0 - this.nightFactor;

    // -0.48 Z frames sunset/sunrise along the northern city horizon behind BAKİ BİNASI
    this.sunDirection.set(sunHoriz * 0.84, Math.max(0.16, Math.abs(sunElev) * 0.88 + 0.14), -0.48).normalize();
    this._skySunPos.set(sunHoriz * 0.84, sunElev, -0.48).normalize().multiplyScalar(4000);

    // SkyMesh physical uniforms
    this.sky.sunPosition.value.copy(this._skySunPos);
    const clearTurbidity = 2.2 + this.sunsetFactor * 4.5;
    this.sky.turbidity.value = THREE.MathUtils.lerp(clearTurbidity, 4.2, rainyFade);
    const clearRayleigh = 1.35 + this.sunsetFactor * 0.95;
    this.sky.rayleigh.value = THREE.MathUtils.lerp(clearRayleigh, 0.55, rainyFade);
    this.sky.mieCoefficient.value = THREE.MathUtils.lerp(0.004 + this.sunsetFactor * 0.008, 0.0025, rainyFade);
    this.sky.mieDirectionalG.value = 0.82;
    this.sky.cloudCoverage.value = THREE.MathUtils.lerp(0.34 + this.sunsetFactor * 0.08, 0.92, rainyFade);
    this.sky.cloudDensity.value = THREE.MathUtils.lerp(0.38 + this.sunsetFactor * 0.08, 0.90, rainyFade);

    // TSL Sky calibration uniforms (applied after Reinhard compression)
    const clearDayScale = THREE.MathUtils.lerp(0.92, 1.05, this.sunsetFactor);
    const dayRainScale = THREE.MathUtils.lerp(clearDayScale, 0.44, rainyFade);
    const nightScale = THREE.MathUtils.lerp(0.24, 0.16, rainyFade);
    this._uSkyScale.value = THREE.MathUtils.lerp(dayRainScale, nightScale, this.nightFactor);

    this._uSkyTint.value
      .copy(this._skyTintDay)
      .lerp(this._skyTintSunset, this.sunsetFactor * 0.85)
      .lerp(this._skyTintRain, rainyFade * (1 - this.nightFactor * 0.5));

    this._uSunsetAmount.value = this.sunsetFactor * (1 - rainyFade * 0.85) * (1 - this.nightFactor * 0.6);
    this._uNightAmount.value = this.nightFactor;
    this._uNightHorizon.value.copy(this._nightHorizonClear).lerp(this._nightHorizonRain, rainyFade);
    this._uNightZenith.value.copy(this._nightZenithClear).lerp(this._nightZenithRain, rainyFade);
    this._uStarVisibility.value = THREE.MathUtils.clamp((this.nightFactor - 0.35) / 0.65, 0, 1) * (1 - rainyFade);

    // Sync env sky for PMREM
    this._envSky.sunPosition.value.copy(this._skySunPos);
    this._envSky.turbidity.value = this.sky.turbidity.value;
    this._envSky.rayleigh.value = this.sky.rayleigh.value;
    this._envSky.mieCoefficient.value = this.sky.mieCoefficient.value;
    this._envSky.cloudCoverage.value = this.sky.cloudCoverage.value;
    this._envSky.cloudDensity.value = this.sky.cloudDensity.value;
    if (this._envGround) {
      this._envGround.material.color
        .copy(this._envGndDay)
        .lerp(this._envGndRain, rainyFade)
        .lerp(this._envGndNight, this.nightFactor);
    }

    // Directional sun / moon light following player area so shadow resolution stays crisp around player
    const fx = focusPosition ? focusPosition.x : 0;
    const fz = focusPosition ? focusPosition.z : 0;
    this.sunLight.target.position.set(fx, 0, fz);
    this.sunLight.position.set(
      fx + this.sunDirection.x * 110,
      this.sunDirection.y * 110,
      fz + this.sunDirection.z * 110
    );

    // Smooth day -> sunset -> rain -> night directional light blending
    this._tempColor
      .copy(this._sunColorDay)
      .lerp(this._sunColorSunset, this.sunsetFactor)
      .lerp(this._sunColorRain, rainyFade * 0.8);
    this._tempColorB.copy(this._moonColorClear).lerp(this._moonColorRain, rainyFade);
    this.sunLight.color.copy(this._tempColor).lerp(this._tempColorB, this.nightFactor);

    const dayLightInt = THREE.MathUtils.lerp(1.45, 1.20, this.sunsetFactor);
    const dayRainLightInt = THREE.MathUtils.lerp(dayLightInt, 0.44, rainyFade);
    const nightLightInt = THREE.MathUtils.lerp(0.34, 0.22, rainyFade);
    this.sunLight.intensity = THREE.MathUtils.lerp(dayRainLightInt, nightLightInt, this.nightFactor);

    // Hemisphere bounce
    this._tempColor
      .copy(this._hemiSkyDay)
      .lerp(this._hemiSkySunset, this.sunsetFactor * 0.85)
      .lerp(this._hemiSkyRain, rainyFade);
    this._tempColorB.copy(this._hemiSkyNight).lerp(this._hemiSkyNightRain, rainyFade);
    this.hemiLight.color.copy(this._tempColor).lerp(this._tempColorB, this.nightFactor);

    this._tempColor
      .copy(this._hemiGndDay)
      .lerp(this._hemiGndSunset, this.sunsetFactor * 0.65)
      .lerp(this._hemiGndRain, rainyFade);
    this._tempColorB.copy(this._hemiGndNight).lerp(this._hemiGndNightRain, rainyFade);
    this.hemiLight.groundColor.copy(this._tempColor).lerp(this._tempColorB, this.nightFactor);

    const hemiDayInt = THREE.MathUtils.lerp(0.54, 0.44, this.sunsetFactor * 0.35 + rainyFade * 0.65);
    const hemiNightInt = THREE.MathUtils.lerp(0.28, 0.24, rainyFade);
    this.hemiLight.intensity = THREE.MathUtils.lerp(hemiDayInt, hemiNightInt, this.nightFactor);

    // Fog color & dynamic rain/night visibility distance
    this._tempColor
      .copy(this._fogColorDay)
      .lerp(this._fogColorSunset, this.sunsetFactor * 0.88)
      .lerp(this._fogColorRainDay, rainyFade);
    this._tempColorB.copy(this._fogColorNight).lerp(this._fogColorRainNight, rainyFade);
    this.scene.fog.color.copy(this._tempColor).lerp(this._tempColorB, this.nightFactor);

    const preset = this.engine.getPreset();
    const fogNearMult = THREE.MathUtils.lerp(1.0, 0.40, rainyFade) * THREE.MathUtils.lerp(1.0, 0.85, this.nightFactor);
    const fogFarMult = THREE.MathUtils.lerp(1.0, 0.52, rainyFade) * THREE.MathUtils.lerp(1.0, 0.88, this.nightFactor);
    this.scene.fog.near = preset.fogNear * fogNearMult;
    this.scene.fog.far = preset.fogFar * fogFarMult;

    // Calibrated exposure & PMREM environment intensity
    const dayExp = THREE.MathUtils.lerp(0.90, 0.96, this.sunsetFactor * (1 - rainyFade));
    const dayRainExp = THREE.MathUtils.lerp(dayExp, 0.88, rainyFade);
    const nightExp = THREE.MathUtils.lerp(1.06, 1.08, rainyFade);
    this.engine.renderer.toneMappingExposure = THREE.MathUtils.lerp(dayRainExp, nightExp, this.nightFactor);

    const dayEnv = THREE.MathUtils.lerp(0.48, 0.38, rainyFade);
    const nightEnv = THREE.MathUtils.lerp(0.34, 0.34, rainyFade);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(dayEnv, nightEnv, this.nightFactor);

    // Update wet surfaces (rainy reflections!)
    const wet = this.rainIntensity;
    for (let i = 0; i < this.wetMaterials.length; i++) {
      const entry = this.wetMaterials[i];
      entry.material.roughness = THREE.MathUtils.lerp(entry.baseRoughness, entry.wetRoughness, wet);
      entry.material.envMapIntensity = THREE.MathUtils.lerp(entry.baseEnv, entry.wetEnv, wet);
    }

    // Update night lights & emissives (streets, windows, neon)
    const nightBoost = Math.max(this.nightFactor, this.sunsetFactor * 0.65, rainyFade * 0.25 * dayAmount);
    for (let i = 0; i < this.nightEmissives.length; i++) {
      const e = this.nightEmissives[i];
      e.material.emissiveIntensity = THREE.MathUtils.lerp(e.dayIntensity, e.nightIntensity, nightBoost);
    }
    for (let i = 0; i < this.nightLights.length; i++) {
      const nl = this.nightLights[i];
      nl.light.intensity = nl.maxIntensity * nightBoost;
      nl.light.visible = nightBoost > 0.08;
    }

    // Iconic "BAKİ BİNASI" sign: metallic by day, backlit LED neon bloom at dusk/night
    const signNightBoost = Math.max(this.nightFactor, this.sunsetFactor * 0.72);
    for (let i = 0; i < this.signNightMaterials.length; i++) {
      const s = this.signNightMaterials[i];
      s.frontMat.emissiveIntensity = signNightBoost * 0.55;
      s.haloMat.emissiveIntensity = THREE.MathUtils.lerp(0.18, 3.8, signNightBoost);
    }

    // Bake PMREM smoothly when crossing key atmosphere buckets
    const bucket = `${Math.round(this.nightFactor * 3)}_${Math.round(this.sunsetFactor * 3)}_${Math.round(rainyFade * 2)}`;
    if (bucket !== this._lastPmremBucket) {
      this._lastPmremBucket = bucket;
      this.bakeEnvironmentNow();
    }

    // Update rain streaks & ground splashes around camera/player
    const fy = focusPosition ? focusPosition.y : 0.18;
    this._updateRain(dt, fx, fy, fz);
  }

  _updateRain(dt, fx, fy, fz) {
    if (!this.rainMesh) return;
    if (this.rainIntensity < 0.03) {
      this.rainMesh.visible = false;
      if (this.splashMesh) this.splashMesh.visible = false;
      return;
    }

    this.engine.camera.getWorldDirection(this._camDir);
    const centerX = fx + this._camDir.x * 8.5;
    const centerZ = fz + this._camDir.z * 8.5;
    const groundY = Math.min(fy, 0.22) + 0.04;

    this.rainMesh.visible = true;
    this.rainMesh.material.color.copy(this._rainColorDay).lerp(this._rainColorNight, this.nightFactor);
    this.rainMesh.material.opacity = THREE.MathUtils.lerp(0.56, 0.62, this.nightFactor) * this.rainIntensity;

    const count = this.activeRainCount;
    for (let i = 0; i < count; i++) {
      const drop = this.rainDrops[i];
      drop.y -= drop.speed * dt;
      if (drop.y < groundY) {
        drop.y = groundY + 17 + Math.random() * 2;
      }
      this._dummy.position.set(centerX + drop.ox, drop.y, centerZ + drop.oz);
      this._dummy.rotation.set(0.11, 0, -0.14);
      this._dummy.scale.set(1, 0.85 + this.rainIntensity * 0.45, 1);
      this._dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    if (this.splashMesh) {
      this.splashMesh.visible = true;
      this.splashMesh.material.color.copy(this._splashColorDay).lerp(this._splashColorNight, this.nightFactor);
      this.splashMesh.material.opacity = THREE.MathUtils.lerp(0.38, 0.46, this.nightFactor) * this.rainIntensity;

      const sCount = this.activeSplashCount;
      for (let i = 0; i < sCount; i++) {
        const sp = this.rainSplashes[i];
        sp.phase += sp.speed * dt;
        if (sp.phase >= 1) {
          sp.phase -= 1;
          sp.ox = (Math.random() - 0.5) * 24;
          sp.oz = (Math.random() - 0.5) * 24;
        }
        const scale = 0.25 + sp.phase * 1.65;
        this._dummy.position.set(centerX + sp.ox, groundY + 0.02, centerZ + sp.oz);
        this._dummy.rotation.set(0, 0, 0);
        this._dummy.scale.set(scale, 1, scale);
        this._dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
