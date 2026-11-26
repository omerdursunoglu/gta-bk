import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ssao } from 'three/addons/tsl/display/SSAONode.js';

export const QUALITY_PRESETS = {
  low: {
    label: 'Düşük',
    pixelRatioMax: 1.0,
    shadowSize: 512,
    usePost: false,
    useSSAO: false,
    useBloom: false,
    drawDistance: 240,
    fogNear: 75,
    fogFar: 230,
    rainCount: 180
  },
  medium: {
    label: 'Orta',
    pixelRatioMax: 1.4,
    shadowSize: 1024,
    usePost: true,
    useSSAO: false,
    useBloom: true,
    drawDistance: 360,
    fogNear: 105,
    fogFar: 350,
    rainCount: 480
  },
  ultra: {
    label: 'Ultra',
    pixelRatioMax: 2.0,
    shadowSize: 2048,
    usePost: true,
    useSSAO: true,
    useBloom: true,
    drawDistance: 520,
    fogNear: 135,
    fogFar: 495,
    rainCount: 900
  }
};

/**
 * Core WebGPU-first / WebGL2-fallback renderer with TSL RenderPipeline (SSAO + Bloom),
 * PMREM environment pipeline, and adaptive 60 FPS auto-quality scaler.
 */
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 520);

    this.renderer = null;
    this.renderPipeline = null;
    this.pmremGenerator = null;
    this.isWebGPU = false;
    this.usePipeline = false;

    this.qualityMode = 'auto'; // 'auto' | 'low' | 'medium' | 'ultra'
    this.activeTier = this._detectInitialTier();
    this.qualityListeners = new Set();

    // Auto FPS scaler tracking
    this._frameCount = 0;
    this._fpsAccum = 0;
    this.currentFPS = 60;
    this._lowFpsStreak = 0;
    this._highFpsStreak = 0;
    this._warmupTimer = 3.0;
    this._pipelineDisabledByError = false;

    // Resource tracking for leak prevention
    this._disposables = new Set();

    this._onResizeBound = () => this.resize();
    window.addEventListener('resize', this._onResizeBound);
  }

  _detectInitialTier() {
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;

    if (isMobile) {
      return (cores >= 6 && mem >= 6) ? 'medium' : 'low';
    }
    if (cores >= 6 && mem >= 8) {
      return 'ultra';
    }
    return 'medium';
  }

  async init(onProgress) {
    if (onProgress) onProgress(8, 'WebGPU / WebGL2 sürücüsü hazırlanıyor...');

    let forceWebGL = false;
    try {
      this.renderer = new THREE.WebGPURenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      await this.renderer.init();
    } catch (err) {
      console.warn('WebGPU init fallback to WebGL2:', err);
      forceWebGL = true;
      this.renderer = new THREE.WebGPURenderer({
        canvas: this.canvas,
        antialias: true,
        forceWebGL: true,
        powerPreference: 'high-performance'
      });
      await this.renderer.init();
    }

    this.isWebGPU = !forceWebGL && !this.renderer.backend?.isWebGLBackend;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);

    this.applyQualityTier(this.activeTier, true);
    this.resize();

    if (onProgress) {
      onProgress(18, `${this.isWebGPU ? 'WebGPU' : 'WebGL2'} grafik motoru aktif`);
    }
  }

  getPreset() {
    return QUALITY_PRESETS[this.activeTier] || QUALITY_PRESETS.medium;
  }

  setQualityMode(mode) {
    this.qualityMode = mode;
    if (mode === 'auto') {
      this.applyQualityTier(this._detectInitialTier(), true);
    } else if (QUALITY_PRESETS[mode]) {
      this.applyQualityTier(mode, true);
    }
  }

  onQualityChange(cb) {
    this.qualityListeners.add(cb);
  }

  applyQualityTier(tier, force = false) {
    if (!force && this.activeTier === tier) return;
    this.activeTier = tier;
    const preset = this.getPreset();

    const dpr = Math.min(window.devicePixelRatio || 1, preset.pixelRatioMax);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.camera.far = preset.drawDistance;
    this.camera.updateProjectionMatrix();

    if (this.scene.fog) {
      this.scene.fog.near = preset.fogNear;
      this.scene.fog.far = preset.fogFar;
    }

    this._rebuildPipeline();

    for (const cb of this.qualityListeners) {
      cb(tier, preset);
    }
  }

  _rebuildPipeline() {
    if (this.renderPipeline) {
      this.renderPipeline.dispose();
      this.renderPipeline = null;
    }

    const preset = this.getPreset();
    if (!preset.usePost || this._pipelineDisabledByError) {
      this.usePipeline = false;
      return;
    }

    try {
      const pipeline = new THREE.RenderPipeline(this.renderer);
      const scenePass = pass(this.scene, this.camera);

      if (preset.useSSAO) {
        scenePass.setMRT(mrt({
          output,
          normal: normalView
        }));

        const scenePassColor = scenePass.getTextureNode('output');
        const scenePassDepth = scenePass.getTextureNode('depth');
        const scenePassNormal = scenePass.getTextureNode('normal');

        const aoPass = ssao(scenePassDepth, scenePassNormal, this.camera);
        aoPass.radius.value = 0.6;
        aoPass.intensity.value = 1.05;
        aoPass.bias.value = 0.03;
        aoPass.samples.value = 10;

        const bloomPass = bloom(scenePassColor, 0.24, 0.32, 1.38);
        pipeline.outputNode = scenePassColor.mul(aoPass.r).add(bloomPass);
      } else {
        const scenePassColor = scenePass.getTextureNode('output');
        const bloomPass = bloom(scenePassColor, 0.20, 0.28, 1.40);
        pipeline.outputNode = scenePassColor.add(bloomPass);
      }

      this.renderPipeline = pipeline;
      this.usePipeline = true;
    } catch (err) {
      console.warn('RenderPipeline fallback to direct render:', err);
      this._pipelineDisabledByError = true;
      this.usePipeline = false;
    }
  }

  async compileShaders() {
    try {
      if (typeof this.renderer.compileAsync === 'function') {
        await this.renderer.compileAsync(this.scene, this.camera);
      }
    } catch (err) {
      console.warn('Shader pre-compilation notice:', err);
    }
  }

  resize() {
    if (!this.renderer) return;
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    const preset = this.getPreset();
    const dpr = Math.min(window.devicePixelRatio || 1, preset.pixelRatioMax);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
  }

  updatePerformance(dt) {
    this._frameCount++;
    this._fpsAccum += dt;

    if (this._warmupTimer > 0) {
      this._warmupTimer -= dt;
      if (this._fpsAccum >= 0.5) {
        this.currentFPS = Math.round(this._frameCount / this._fpsAccum);
        this._frameCount = 0;
        this._fpsAccum = 0;
      }
      return;
    }

    if (this._fpsAccum >= 0.5) {
      this.currentFPS = Math.round(this._frameCount / this._fpsAccum);
      this._frameCount = 0;
      this._fpsAccum = 0;

      if (this.qualityMode === 'auto') {
        if (this.currentFPS < 44) {
          this._lowFpsStreak++;
          this._highFpsStreak = 0;
          if (this._lowFpsStreak >= 3) {
            this._lowFpsStreak = 0;
            if (this.activeTier === 'ultra') {
              this.applyQualityTier('medium');
            } else if (this.activeTier === 'medium') {
              this.applyQualityTier('low');
            }
          }
        } else if (this.currentFPS >= 58) {
          this._highFpsStreak++;
          this._lowFpsStreak = 0;
        } else {
          this._lowFpsStreak = Math.max(0, this._lowFpsStreak - 1);
        }
      }
    }
  }

  render() {
    if (this.usePipeline && this.renderPipeline) {
      try {
        this.renderPipeline.render();
        return;
      } catch (err) {
        console.warn('Pipeline render fallback:', err);
        this._pipelineDisabledByError = true;
        this.usePipeline = false;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  trackDisposable(resource) {
    if (resource) this._disposables.add(resource);
    return resource;
  }

  dispose() {
    window.removeEventListener('resize', this._onResizeBound);
    if (this.renderPipeline) this.renderPipeline.dispose();
    if (this.pmremGenerator) this.pmremGenerator.dispose();
    for (const item of this._disposables) {
      if (typeof item.dispose === 'function') item.dispose();
    }
    this._disposables.clear();
    if (this.renderer) this.renderer.dispose();
  }
}
