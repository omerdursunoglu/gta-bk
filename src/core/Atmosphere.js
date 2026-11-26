import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';

export const WEATHER_MODES = ['sunny', 'rainy'];

const PRESET_STATES = [
  { name: 'Öğlen Güneşli', time: 13.5, weather: 'sunny' },
  { name: 'Vice Gün Batımı', time: 18.25, weather: 'sunny' },
  { name: 'Gece Neon', time: 22.8, weather: 'sunny' },
  { name: 'Yağmurlu Gece', time: 22.2, weather: 'rainy' },
  { name: 'Yağmurlu Gün', time: 15.0, weather: 'rainy' }
];

/**
 * Dynamic Day/Night cycle (with Vice City sunset glow), SkyMesh,
 * PMREM HDRI baking, wet asphalt shader responsiveness, and instanced rain.
 */
export class Atmosphere {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;

    this.timeOfDay = 15.8; // Start at bright late-afternoon sunlit Mediterranean light
    this.timeSpeed = 0.018; // ~1.1 game minutes per real second
    this.weather = 'sunny';
    this.rainIntensity = 0;
    this._presetIndex = 0;

    this.nightFactor = 0; // 0 = day, 1 = full night
    this.sunsetFactor = 0; // 0..1 peak at sunset/sunrise

    this.sunDirection = new THREE.Vector3(0.4, 0.7, 0.5).normalize();

    this.sky = null;
    this.sunLight = null;
    this.hemiLight = null;

    // PMREM caching
    this._envScene = null;
    this._envSky = null;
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
    this._dummy = new THREE.Object3D();
    this._tempColor = new THREE.Color();
    this._fogColorDay = new THREE.Color('#b8d6ea');
    this._fogColorSunset = new THREE.Color('#dc7983');
    this._fogColorNight = new THREE.Color('#0c1124');
    this._fogColorRain = new THREE.Color('#5a6a7b');

    this._initLightingAndSky();
    this._initRainSystem();

    this.engine.onQualityChange((tier, preset) => {
      this._onQualityChanged(preset);
    });
  }

  _initLightingAndSky() {
    this.sky = new SkyMesh();
    this.sky.scale.setScalar(9000);
    this.scene.add(this.sky);

    this.scene.fog = new THREE.Fog(0xb8d6ea, 130, 480);

    this.hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x73695b, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.7);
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
    const preset = this.engine.getPreset();
    this.sunLight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Lightweight scene for PMREM generation
    this._envScene = new THREE.Scene();
    this._envSky = new SkyMesh();
    this._envSky.scale.setScalar(1000);
    this._envSky.showSunDisc.value = false;
    this._envScene.add(this._envSky);

    const envGround = new THREE.Mesh(
      new THREE.PlaneGeometry(2000, 2000),
      new THREE.MeshBasicMaterial({ color: 0x3b4046 })
    );
    envGround.rotation.x = -Math.PI / 2;
    envGround.position.y = -2;
    this._envScene.add(envGround);
  }

  _initRainSystem() {
    const geo = new THREE.CylinderGeometry(0.012, 0.012, 0.85, 4, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbce6ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    this.rainMesh = new THREE.InstancedMesh(geo, mat, this.maxRainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.scene.add(this.rainMesh);

    for (let i = 0; i < this.maxRainCount; i++) {
      this.rainDrops.push({
        ox: (Math.random() - 0.5) * 44,
        y: Math.random() * 22,
        oz: (Math.random() - 0.5) * 44,
        speed: 19 + Math.random() * 10
      });
    }

    this.engine.trackDisposable(geo);
    this.engine.trackDisposable(mat);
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
    this.rainIntensity += (targetRain - this.rainIntensity) * Math.min(1, dt * 1.8);

    // Sun angle: 6:00 sunrise -> 12:00 zenith -> 18:30 sunset
    const sunAngle = ((this.timeOfDay - 6.0) / 24.0) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const sunHoriz = Math.cos(sunAngle);

    // Light position (clamped above horizon for moonlight at night)
    const isDay = sunElev > -0.05;
    this.nightFactor = THREE.MathUtils.clamp((-sunElev + 0.08) / 0.28, 0, 1);
    this.sunsetFactor = THREE.MathUtils.clamp(1.0 - Math.abs(sunElev - 0.04) / 0.24, 0, 1);

    this.sunDirection.set(sunHoriz * 0.82, Math.max(0.12, Math.abs(sunElev) * 0.9 + 0.12), 0.42).normalize();
    const skySunPos = new THREE.Vector3(sunHoriz * 0.82, sunElev, 0.42).normalize().multiplyScalar(4000);

    // Sky uniforms
    const rainyFade = this.rainIntensity;
    this.sky.sunPosition.value.copy(skySunPos);
    this.sky.turbidity.value = THREE.MathUtils.lerp(2.5 + this.sunsetFactor * 6.5, 11.5, rainyFade);
    this.sky.rayleigh.value = THREE.MathUtils.lerp(1.2 + this.sunsetFactor * 1.8, 0.65, rainyFade);
    this.sky.mieCoefficient.value = 0.005 + this.sunsetFactor * 0.011;
    this.sky.mieDirectionalG.value = 0.82;
    this.sky.cloudCoverage.value = THREE.MathUtils.lerp(0.36, 0.82, rainyFade);
    this.sky.cloudDensity.value = THREE.MathUtils.lerp(0.38, 0.85, rainyFade);

    // Sync env sky
    this._envSky.sunPosition.value.copy(skySunPos);
    this._envSky.turbidity.value = this.sky.turbidity.value;
    this._envSky.rayleigh.value = this.sky.rayleigh.value;
    this._envSky.cloudCoverage.value = this.sky.cloudCoverage.value;

    // Directional sun / moon light following player area so shadow resolution stays crisp around player
    const fx = focusPosition ? focusPosition.x : 0;
    const fz = focusPosition ? focusPosition.z : 0;
    this.sunLight.target.position.set(fx, 0, fz);
    this.sunLight.position.set(
      fx + this.sunDirection.x * 110,
      this.sunDirection.y * 110,
      fz + this.sunDirection.z * 110
    );

    if (isDay) {
      const dayColor = new THREE.Color('#fff5e2');
      const sunsetColor = new THREE.Color('#ff7252');
      const rainSun = new THREE.Color('#9db1c4');
      this._tempColor.copy(dayColor).lerp(sunsetColor, this.sunsetFactor).lerp(rainSun, rainyFade * 0.65);
      this.sunLight.color.copy(this._tempColor);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.15, 1.1, this.sunsetFactor * 0.45 + rainyFade * 0.45);
    } else {
      this.sunLight.color.set('#7fa8ff');
      this.sunLight.intensity = THREE.MathUtils.lerp(0.48, 0.28, rainyFade);
    }

    // Hemisphere bounce
    const hemiSkyDay = new THREE.Color('#cbe7ff').lerp(new THREE.Color('#a460b0'), this.sunsetFactor * 0.75);
    const hemiSkyNight = new THREE.Color('#1d2a55');
    this.hemiLight.color.copy(hemiSkyDay).lerp(hemiSkyNight, this.nightFactor);

    const hemiGroundDay = new THREE.Color('#7b7060').lerp(new THREE.Color('#8e4e65'), this.sunsetFactor * 0.45);
    const hemiGroundNight = new THREE.Color('#101322');
    this.hemiLight.groundColor.copy(hemiGroundDay).lerp(hemiGroundNight, this.nightFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.92, 0.34, this.nightFactor);

    // Fog color
    this._tempColor
      .copy(this._fogColorDay)
      .lerp(this._fogColorSunset, this.sunsetFactor * 0.85)
      .lerp(this._fogColorNight, this.nightFactor)
      .lerp(this._fogColorRain, rainyFade * (1 - this.nightFactor * 0.65));
    this.scene.fog.color.copy(this._tempColor);

    // Exposure & environment intensity
    this.engine.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.06, 1.24, this.nightFactor);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.95, 0.38, this.nightFactor) + rainyFade * 0.25;

    // Update wet surfaces (rainy reflections!)
    const wet = this.rainIntensity;
    for (let i = 0; i < this.wetMaterials.length; i++) {
      const entry = this.wetMaterials[i];
      entry.material.roughness = THREE.MathUtils.lerp(entry.baseRoughness, entry.wetRoughness, wet);
      entry.material.envMapIntensity = THREE.MathUtils.lerp(entry.baseEnv, entry.wetEnv, wet);
    }

    // Update night lights & emissives (streets, windows, neon)
    const nightBoost = Math.max(this.nightFactor, this.sunsetFactor * 0.55);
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
    for (let i = 0; i < this.signNightMaterials.length; i++) {
      const s = this.signNightMaterials[i];
      s.frontMat.emissiveIntensity = nightBoost * 0.55;
      s.haloMat.emissiveIntensity = THREE.MathUtils.lerp(0.25, 4.2, nightBoost);
    }

    // Bake PMREM smoothly when crossing key atmosphere buckets
    const bucket = `${Math.round(this.nightFactor * 3)}_${Math.round(this.sunsetFactor * 3)}_${Math.round(rainyFade * 2)}`;
    if (bucket !== this._lastPmremBucket) {
      this._lastPmremBucket = bucket;
      this.bakeEnvironmentNow();
    }

    // Update rain particles around focusPosition
    this._updateRain(dt, fx, fz);
  }

  _updateRain(dt, fx, fz) {
    if (!this.rainMesh) return;
    if (this.rainIntensity < 0.03) {
      this.rainMesh.visible = false;
      return;
    }
    this.rainMesh.visible = true;
    this.rainMesh.material.opacity = 0.45 * this.rainIntensity;

    const count = this.activeRainCount;
    for (let i = 0; i < count; i++) {
      const drop = this.rainDrops[i];
      drop.y -= drop.speed * dt;
      if (drop.y < 0.2) {
        drop.y = 21 + Math.random() * 2;
      }
      this._dummy.position.set(fx + drop.ox, drop.y, fz + drop.oz);
      this._dummy.rotation.set(0.08, 0, -0.09);
      this._dummy.scale.set(1, 0.8 + this.rainIntensity * 0.5, 1);
      this._dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }
}
