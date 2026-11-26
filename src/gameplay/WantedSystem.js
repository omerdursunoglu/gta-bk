import * as THREE from 'three/webgpu';

/**
 * 1–5 Star Wanted system with escalating police pursuit AI,
 * flashing roof lightbars, evade timer, and siren proximity output.
 */
export class WantedSystem {
  constructor(vehicleManager, worldGrid, hud) {
    this.vehicleManager = vehicleManager;
    this.worldGrid = worldGrid;
    this.hud = hud;

    this.stars = 0;
    this.heat = 0;
    this.evadeTimer = 0;
    this.evadeDuration = 14.0;
    this.policeUnits = [];
    this.policeProximity = 0;
    this._crimeCooldown = 0;
  }

  addCrime(heatGain, reasonText) {
    if (this._crimeCooldown > 0 && heatGain < 1.2) return;
    this._crimeCooldown = 1.4;

    const prevStars = this.stars;
    this.heat = Math.min(5.0, this.heat + heatGain);
    this.stars = Math.min(5, Math.max(this.stars, Math.ceil(this.heat)));
    this.evadeTimer = this.evadeDuration;

    if (this.stars > prevStars && this.hud) {
      this.hud.showToast(`ARANMA SEVİYESİ ${this.stars}★ — ${reasonText}`);
    }
    this._syncPoliceCount();
  }

  _syncPoliceCount() {
    const desired = this.stars === 0 ? 0 : Math.min(5, this.stars);
    while (this.policeUnits.length < desired) {
      this._spawnPoliceUnit();
    }
  }

  _spawnPoliceUnit() {
    const ew = this.worldGrid.ewRoads;
    const ns = this.worldGrid.nsRoads;
    const spawnOnEW = Math.random() > 0.5;
    let sx, sz, rotY;
    if (spawnOnEW) {
      sz = ew[Math.floor(Math.random() * ew.length)] + 3.6;
      sx = (Math.random() > 0.5 ? 1 : -1) * (115 + Math.random() * 65);
      rotY = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
      sx = ns[Math.floor(Math.random() * ns.length)] + 3.6;
      sz = (Math.random() > 0.5 ? 1 : -1) * (105 + Math.random() * 50);
      rotY = sz > 0 ? Math.PI : 0;
    }

    const v = this.vehicleManager.spawnVehicle('police', sx, sz, rotY, { isAI: false });
    v.sirenActive = true;
    this.policeUnits.push({ vehicle: v, stuckTimer: 0 });
  }

  update(dt, player, onCrash) {
    this._crimeCooldown = Math.max(0, this._crimeCooldown - dt);

    if (this.stars === 0) {
      this.policeProximity = 0;
      for (let i = 0; i < this.policeUnits.length; i++) {
        this.policeUnits[i].vehicle.sirenActive = false;
      }
      return;
    }

    let nearestDist = Infinity;
    const targetPos = player.position;

    for (let i = this.policeUnits.length - 1; i >= 0; i--) {
      const unit = this.policeUnits[i];
      const v = unit.vehicle;

      // If police car was destroyed or stolen by player, release unit control
      if (v.isDestroyed || v === this.vehicleManager.playerVehicle) {
        this.policeUnits.splice(i, 1);
        continue;
      }

      v.sirenActive = true;
      const dx = targetPos.x - v.position.x;
      const dz = targetPos.z - v.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDist) nearestDist = dist;

      // Pursuit steering toward player
      const desiredYaw = Math.atan2(dx, dz);
      let yawDiff = desiredYaw - v.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      // Check if stuck against building wall -> brief reverse maneuver
      if (Math.abs(v.forwardSpeed) < 1.2) {
        unit.stuckTimer += dt;
      } else {
        unit.stuckTimer = Math.max(0, unit.stuckTimer - dt * 2);
      }

      let throttle = 0.88;
      let steer = THREE.MathUtils.clamp(-yawDiff * 1.45, -1, 1);
      if (unit.stuckTimer > 1.3) {
        throttle = -0.8;
        steer = -steer;
        if (unit.stuckTimer > 2.4) unit.stuckTimer = 0;
      } else if (dist < 4.5) {
        throttle = 0.25;
      }

      this.vehicleManager.stepVehiclePhysics(v, dt, throttle, steer, false, this.stars >= 3, false, onCrash);
    }

    this._syncPoliceCount();
    this.policeProximity = nearestDist < 85 ? THREE.MathUtils.clamp(1 - nearestDist / 85, 0, 1) : 0;

    // Evade cooldown when far from all police
    if (nearestDist > 68) {
      this.evadeTimer -= dt;
      if (this.evadeTimer <= 0) {
        this.stars = 0;
        this.heat = 0;
        this.policeProximity = 0;
        if (this.hud) this.hud.showToast('POLİSTEN KURTULDUN! ARANMA KALKTI');
      }
    } else {
      this.evadeTimer = this.evadeDuration;
    }
  }
}
