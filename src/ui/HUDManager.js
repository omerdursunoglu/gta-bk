import { WEAPONS } from '../gameplay/WeaponSystem.js';
import { ENGINE_SOUND_PROFILES } from '../core/AudioEngine.js';

/**
 * GTA-style HUD controller:
 * - Real-time rotating Canvas Mini-Map (roads, ocean, Baki Binasi icon, cars, police, mission waypoint)
 * - Wanted stars with red/blue police strobe
 * - 5-Weapon selector bar, live ammo/reload & crosshair + Baki Binasi interior room indicator
 * - Digital speedometer, gear & nitro gauge
 * - Quality selector, live FPS + WebGPU/WebGL2 badge, Time/Weather & Radio toggles
 */
export class HUDManager {
  constructor(engine, atmosphere, audioEngine, worldGrid) {
    this.engine = engine;
    this.atmosphere = atmosphere;
    this.audio = audioEngine;
    this.worldGrid = worldGrid;

    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.mmCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this.fpsEl = document.getElementById('fps-counter');
    this.backendEl = document.getElementById('backend-badge');
    this.qualitySelect = document.getElementById('quality-select');
    this.cashEl = document.getElementById('cash-display');
    this.starsContainer = document.getElementById('wanted-stars');
    this.timeEl = document.getElementById('time-display');
    this.weatherEl = document.getElementById('weather-display');
    this.envPill = document.getElementById('env-pill');
    this.radioPill = document.getElementById('radio-pill');
    this.radioStatusEl = document.getElementById('radio-status');
    this.fullscreenBtn = document.getElementById('btn-fullscreen');
    this.camMobileBtn = document.getElementById('btn-cam-mobile');
    this.helpMobileBtn = document.getElementById('btn-help-mobile');
    this.helpModalEl = document.getElementById('mobile-help-modal');
    this.helpCloseBtn = document.getElementById('mobile-help-close');

    this.onCameraCycle = null;
    this.onReloadTap = null;

    this.missionTitleEl = document.getElementById('mission-title');
    this.missionDescEl = document.getElementById('mission-desc');
    this.missionMetaEl = document.getElementById('mission-meta');

    this.speedoCard = document.getElementById('speedo-card');
    this.speedNumEl = document.getElementById('speed-num');
    this.gearBadgeEl = document.getElementById('gear-badge');
    this.carNameEl = document.getElementById('car-name');
    this.nitroFillEl = document.getElementById('nitro-fill');
    this.carHpFillEl = document.getElementById('car-hp-fill');

    this.crosshairEl = document.getElementById('crosshair');
    this._hitmarkerTimer = 0;
    this.roomBadgeEl = document.getElementById('room-badge');
    this.ammoPillEl = document.getElementById('ammo-pill');
    this.weaponBarEl = document.getElementById('weapon-bar');
    this._weaponSlots = [];
    this.onWeaponSelect = null;

    this.engineBtnRowEl = document.getElementById('engine-btn-row');
    this._engineButtons = [];
    this.onEngineSelect = null;

    this.promptEl = document.getElementById('interaction-prompt');
    this.toastEl = document.getElementById('toast-banner');
    this._toastTimer = 0;
    this._minimapAccum = 0;

    this._initBindings();
    this._initWeaponBar();
    this._initEngineSelector();
  }

  _initEngineSelector() {
    if (!this.engineBtnRowEl) return;
    this.engineBtnRowEl.innerHTML = '';
    this._engineButtons = ENGINE_SOUND_PROFILES.map((profile) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `engine-btn${profile.id === this.audio?.activeEngineProfile ? ' active' : ''}`;
      btn.textContent = profile.shortLabel;
      btn.title = `${profile.fullName} [G]`;
      btn.dataset.profileId = profile.id;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onEngineSelect) this.onEngineSelect(profile.id);
      });
      this.engineBtnRowEl.appendChild(btn);
      return btn;
    });
  }

  _initWeaponBar() {
    if (!this.weaponBarEl) return;
    this.weaponBarEl.innerHTML = '';
    this._weaponSlots = WEAPONS.map((w, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `weapon-slot${idx === 0 ? ' active' : ''}`;
      btn.innerHTML = `<span class="weapon-slot-num">[${w.slot}]</span><span>${w.shortName}</span>`;
      btn.addEventListener('click', () => {
        if (this.onWeaponSelect) this.onWeaponSelect(idx);
      });
      this.weaponBarEl.appendChild(btn);
      return btn;
    });
  }

  _initBindings() {
    if (this.backendEl) {
      this.backendEl.textContent = this.engine.isWebGPU ? 'WebGPU' : 'WebGL2';
    }

    if (this.qualitySelect) {
      this.qualitySelect.value = 'auto';
      this.qualitySelect.addEventListener('change', (e) => {
        this.engine.setQualityMode(e.target.value);
        this.showToast(`Grafik Kalitesi: ${this.engine.getPreset().label}`);
      });
    }

    if (this.envPill) {
      this.envPill.addEventListener('click', () => {
        const p = this.atmosphere.cyclePreset();
        this.showToast(`Atmosfer: ${p.name}`);
      });
    }

    if (this.radioPill) {
      this.radioPill.addEventListener('click', () => {
        const on = this.audio.toggleRadio();
        this.updateRadioStatus(on);
      });
    }

    if (this.camMobileBtn) {
      this.camMobileBtn.addEventListener('click', () => {
        if (this.onCameraCycle) this.onCameraCycle();
      });
    }

    if (this.ammoPillEl) {
      this.ammoPillEl.addEventListener('click', () => {
        if (this.onReloadTap) this.onReloadTap();
      });
    }

    if (this.helpMobileBtn && this.helpModalEl) {
      this.helpMobileBtn.addEventListener('click', () => {
        this.helpModalEl.classList.add('visible');
      });
      this.helpModalEl.addEventListener('click', (e) => {
        if (e.target === this.helpModalEl) {
          this.helpModalEl.classList.remove('visible');
        }
      });
    }

    if (this.helpCloseBtn && this.helpModalEl) {
      this.helpCloseBtn.addEventListener('click', () => {
        this.helpModalEl.classList.remove('visible');
      });
    }

    if (this.fullscreenBtn) {
      this.fullscreenBtn.addEventListener('click', () => {
        this.toggleFullscreen();
      });
      const onFsChange = () => {
        this._syncFullscreenIcon();
        this.engine.resize();
        setTimeout(() => this.engine.resize(), 80);
      };
      document.addEventListener('fullscreenchange', onFsChange);
      document.addEventListener('webkitfullscreenchange', onFsChange);
      this._syncFullscreenIcon();
    }

    this.updateRadioStatus(this.audio?.radioEnabled || false);
  }

  _isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  _syncFullscreenIcon() {
    if (!this.fullscreenBtn) return;
    const active = this._isFullscreen();
    this.fullscreenBtn.classList.toggle('active', active);
    this.fullscreenBtn.title = active ? 'Tam Ekrandan Çık' : 'Tam Ekran';
    this.fullscreenBtn.innerHTML = active
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
  }

  async enterFullscreenSafe(silent = true) {
    if (this._isFullscreen()) return true;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (!req) {
      if (!silent) {
        this.showToast("iPhone Safari'de tam ekran için Paylaş → Ana Ekrana Ekle'yi kullan");
      }
      return false;
    }
    try {
      await req.call(el, { navigationUI: 'hide' });
      if (document.body.classList.contains('is-touch') && screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
      return true;
    } catch (_) {
      try {
        await req.call(el);
        return true;
      } catch (err) {
        if (!silent) {
          this.showToast('Tarayıcı tam ekrana izin vermedi');
        }
        return false;
      }
    }
  }

  async toggleFullscreen() {
    if (this._isFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (exit) {
        try { await exit.call(document); } catch (_) {}
      }
    } else {
      await this.enterFullscreenSafe(false);
    }
  }

  updateRadioStatus(on) {
    if (this.radioStatusEl) {
      const isTouch = document.body.classList.contains('is-touch');
      if (isTouch) {
        this.radioStatusEl.textContent = on ? 'FM: AÇIK' : 'FM';
      } else {
        this.radioStatusEl.textContent = on ? 'VICE SYNTH FM: ÇALIYOR [M]' : 'VICE SYNTH FM: KAPALI [M]';
      }
    }
  }

  showToast(msg) {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    this._toastTimer = 3.0;
  }

  triggerHitmarker(isKillOrExplode = false) {
    if (!this.crosshairEl) return;
    this._hitmarkerTimer = isKillOrExplode ? 0.18 : 0.11;
    this.crosshairEl.classList.remove('hit', 'kill');
    this.crosshairEl.classList.add(isKillOrExplode ? 'kill' : 'hit');
  }

  setPrompt(text) {
    if (!this.promptEl) return;
    if (text) {
      this.promptEl.textContent = text;
      this.promptEl.classList.add('visible');
    } else {
      this.promptEl.classList.remove('visible');
    }
  }

  update(dt, time, state) {
    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0 && this.toastEl) {
        this.toastEl.classList.remove('visible');
      }
    }

    if (this._hitmarkerTimer > 0) {
      this._hitmarkerTimer -= dt;
      if (this._hitmarkerTimer <= 0 && this.crosshairEl) {
        this.crosshairEl.classList.remove('hit', 'kill');
      }
    }

    // FPS & Quality badge
    if (this.fpsEl) {
      const fps = this.engine.currentFPS;
      this.fpsEl.textContent = `${fps} FPS`;
      this.fpsEl.style.color = fps >= 50 ? '#6df99d' : fps >= 35 ? '#ffbe3b' : '#ff4c6a';
    }

    // Cash & Wanted Stars
    if (this.cashEl) {
      this.cashEl.textContent = `$${state.cash.toLocaleString('en-US')}`;
    }

    if (this.starsContainer) {
      const starEls = this.starsContainer.children;
      const strobe = Math.floor(time * 5) % 2 === 0;
      for (let i = 0; i < starEls.length; i++) {
        const el = starEls[i];
        el.classList.remove('active', 'flash-red', 'flash-blue');
        if (i < state.stars) {
          el.classList.add('active');
          if (state.policeProximity > 0.1) {
            el.classList.add(strobe ? 'flash-red' : 'flash-blue');
          }
        }
      }
    }

    // Time & Weather
    if (this.timeEl) this.timeEl.textContent = this.atmosphere.getFormattedTime();
    if (this.weatherEl) this.weatherEl.textContent = this.atmosphere.getWeatherLabel();

    // Mission card
    if (state.missionInfo && this.missionTitleEl) {
      this.missionTitleEl.textContent = state.missionInfo.title;
      this.missionDescEl.textContent = state.missionInfo.desc;
      this.missionMetaEl.textContent = state.missionInfo.meta;
    }

    // Speedometer vs Weapon HUD & Crosshair
    const car = state.player.inVehicle;
    if (this.crosshairEl) {
      this.crosshairEl.classList.toggle('hidden', !!car);
    }
    if (this.roomBadgeEl) {
      if (state.roomName) {
        this.roomBadgeEl.textContent = state.roomName;
        this.roomBadgeEl.classList.add('visible');
      } else {
        this.roomBadgeEl.classList.remove('visible');
      }
    }
    if (state.weaponSystem && this.ammoPillEl && this.weaponBarEl) {
      const ws = state.weaponSystem;
      const activeW = ws.getActiveWeapon();
      this.weaponBarEl.style.display = car ? 'none' : '';
      this.ammoPillEl.style.display = car ? 'none' : 'block';
      if (!car) {
        const ammo = ws.ammoInMag[ws.activeIndex];
        this.ammoPillEl.textContent = ws.reloadTimer > 0
          ? `${activeW.name} • DOLDURULUYOR...`
          : `${activeW.name} • ${ammo}/${activeW.magSize}`;
        for (let i = 0; i < this._weaponSlots.length; i++) {
          this._weaponSlots[i].classList.toggle('active', i === ws.activeIndex);
        }
      }
    }

    if (this.speedoCard) {
      if (car) {
        this.speedoCard.classList.add('visible');
        const kmh = Math.round(Math.abs(car.forwardSpeed) * 3.6);
        this.speedNumEl.textContent = kmh;
        this.carNameEl.textContent = car.spec.name;
        this.gearBadgeEl.textContent = car.reversing ? 'R' : kmh < 2 ? 'N' : Math.min(5, 1 + Math.floor(kmh / 32));
        this.nitroFillEl.style.width = `${Math.round(car.nitro * 100)}%`;
        if (this.carHpFillEl) {
          const hpPct = Math.max(0, Math.min(100, Math.round((car.hp / car.maxHp) * 100)));
          this.carHpFillEl.style.width = `${hpPct}%`;
          this.carHpFillEl.style.backgroundColor = hpPct > 55 ? '#6df99d' : hpPct > 28 ? '#ffbe3b' : '#ff3b5c';
        }
        for (let i = 0; i < this._engineButtons.length; i++) {
          const btn = this._engineButtons[i];
          btn.classList.toggle('active', btn.dataset.profileId === state.engineProfile);
        }
      } else {
        this.speedoCard.classList.remove('visible');
      }
    }

    // Rotating Minimap (~30 Hz for buttery HUD with minimal canvas overhead)
    this._minimapAccum += dt;
    if (this.mmCtx && this._minimapAccum >= 0.033) {
      this._minimapAccum = 0;
      this._drawMinimap(state);
    }
  }

  _drawMinimap(state) {
    const ctx = this.mmCtx;
    const size = this.minimapCanvas.width;
    const half = size * 0.5;
    const scale = 1.05; // pixels per world meter

    const px = state.player.position.x;
    const pz = state.player.position.z;
    const camYaw = state.cameraYaw;

    ctx.clearRect(0, 0, size, size);

    // Background city grass/block tone
    ctx.fillStyle = '#192232';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    // Rotate map opposite camera yaw so camera forward is always UP on radar!
    ctx.rotate(-camYaw);

    const toX = (wx) => (wx - px) * scale;
    const toY = (wz) => (wz - pz) * scale;

    // Coastline Ocean (Z > 162)
    ctx.fillStyle = '#0e4d6c';
    ctx.fillRect(toX(-350), toY(162), 700 * scale, 220 * scale);

    // Roads
    ctx.fillStyle = '#3c4354';
    const rw = this.worldGrid.roadHalfWidth * 2 * scale;
    for (const rz of this.worldGrid.ewRoads) {
      ctx.fillRect(toX(-240), toY(rz) - rw * 0.5, 480 * scale, rw);
    }
    for (const rx of this.worldGrid.nsRoads) {
      ctx.fillRect(toX(rx) - rw * 0.5, toY(-240), rw, 440 * scale);
    }

    // Baki Binasi U-Shape Footprint & Gold Badge
    ctx.fillStyle = '#ebe6dc';
    ctx.fillRect(toX(-30), toY(-23), 15.6 * scale, 43 * scale); // Left wing
    ctx.fillRect(toX(14.7), toY(-23), 15.6 * scale, 43 * scale); // Right wing
    ctx.fillRect(toX(-15), toY(-23), 30 * scale, 16 * scale); // Central block

    // Baki Landmark Star Icon
    ctx.fillStyle = '#ffbe3b';
    ctx.beginPath();
    ctx.arc(toX(0), toY(-8), 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b0e18';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('B', toX(0), toY(-7.5));

    // Vehicles
    for (let i = 0; i < state.vehicles.length; i++) {
      const v = state.vehicles[i];
      if (v === state.player.inVehicle) continue;
      const vx = toX(v.position.x);
      const vy = toY(v.position.z);
      if (Math.hypot(vx, vy) > half + 10) continue;

      if (v.isDestroyed) {
        ctx.fillStyle = '#3b404c';
        ctx.fillRect(vx - 2, vy - 2, 4, 4);
      } else if (v.isPolice && v.sirenActive) {
        ctx.fillStyle = Math.floor(performance.now() * 0.01) % 2 === 0 ? '#ff3b5c' : '#24e8ff';
        ctx.beginPath();
        ctx.arc(vx, vy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = v.isPolice ? '#4fa8ff' : '#8ea0bc';
        ctx.fillRect(vx - 2, vy - 2, 4, 4);
      }
    }

    // Active Mission Waypoint
    if (state.waypoint) {
      const mx = toX(state.waypoint.x);
      const my = toY(state.waypoint.z);
      const clampDist = Math.min(half - 10, Math.hypot(mx, my));
      const ang = Math.atan2(my, mx);
      ctx.fillStyle = '#ff4fd8';
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * clampDist, Math.sin(ang) * clampDist, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();

    // Player Center FOV Cone & Arrow (always pointing straight up)
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = 'rgba(36, 232, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-22, -46);
    ctx.lineTo(22, -46);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b0e18';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
