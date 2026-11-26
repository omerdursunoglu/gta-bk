import * as THREE from 'three/webgpu';

const STATE_CRUISE = 'CRUISE';
const STATE_WAIT_LIGHT = 'WAIT_LIGHT';
const STATE_BLOCKED = 'BLOCKED';

/**
 * Lane-following traffic AI state machine.
 * Obeys intersection traffic signals, stops & honks when blocked by player/cars,
 * and allows stealing any AI car seamlessly!
 */
export class TrafficAI {
  constructor(vehicleManager, worldGrid, audioEngine) {
    this.vehicleManager = vehicleManager;
    this.worldGrid = worldGrid;
    this.audio = audioEngine;
    this.agents = [];
    this._respawnQueue = [];

    this._spawnTraffic();
  }

  _spawnTraffic() {
    const types = ['sedan', 'suv', 'sports', 'sedan', 'suv'];
    const ns = this.worldGrid.nsRoads;
    const ew = this.worldGrid.ewRoads;
    const lane = this.worldGrid.laneOffset;

    // 7 East-West lane vehicles
    ew.forEach((rz, idx) => {
      const dir = idx % 2 === 0 ? 1 : -1;
      const x = -120 + idx * 55;
      const z = rz + (dir > 0 ? lane : -lane);
      const rotY = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const v = this.vehicleManager.spawnVehicle(types[idx % types.length], x, z, rotY, {
        isAI: true,
        colorIndex: idx + 1
      });
      this.agents.push({
        vehicle: v,
        axis: 'ew',
        dir,
        roadCoord: rz,
        targetSpeed: 13 + (idx % 3) * 2.2,
        state: STATE_CRUISE,
        honkTimer: 0
      });
    });

    // 7 North-South lane vehicles
    ns.forEach((rx, idx) => {
      const dir = idx % 2 === 0 ? 1 : -1;
      const z = -110 + idx * 55;
      const x = rx + (dir > 0 ? -lane : lane);
      const rotY = dir > 0 ? 0 : Math.PI;
      const v = this.vehicleManager.spawnVehicle(types[(idx + 2) % types.length], x, z, rotY, {
        isAI: true,
        colorIndex: idx + 3
      });
      this.agents.push({
        vehicle: v,
        axis: 'ns',
        dir,
        roadCoord: rx,
        targetSpeed: 12.5 + (idx % 3) * 2,
        state: STATE_CRUISE,
        honkTimer: 0
      });
    });
  }

  _isPathBlocked(agent, player) {
    const v = agent.vehicle;
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);

    // Check against player on foot
    if (!player.inVehicle) {
      const dx = player.position.x - v.position.x;
      const dz = player.position.z - v.position.z;
      const along = dx * fwdX + dz * fwdZ;
      const perp = Math.abs(dx * fwdZ - dz * fwdX);
      if (along > 1.5 && along < 12.5 && perp < 2.2) return true;
    }

    // Check against all other vehicles
    for (let i = 0; i < this.vehicleManager.vehicles.length; i++) {
      const o = this.vehicleManager.vehicles[i];
      if (o === v) continue;
      const dx = o.position.x - v.position.x;
      const dz = o.position.z - v.position.z;
      const along = dx * fwdX + dz * fwdZ;
      const perp = Math.abs(dx * fwdZ - dz * fwdX);
      if (along > 1.8 && along < 13.5 && perp < 2.5) return true;
    }

    return false;
  }

  _isRedLightAhead(agent) {
    const v = agent.vehicle;
    if (!this.worldGrid.isAxisRedLight(agent.axis)) return false;

    const crossings = agent.axis === 'ew' ? this.worldGrid.nsRoads : this.worldGrid.ewRoads;
    const coord = agent.axis === 'ew' ? v.position.x : v.position.z;

    for (let i = 0; i < crossings.length; i++) {
      const cross = crossings[i];
      const stopLine = cross - agent.dir * 10.5;
      const distToStop = (stopLine - coord) * agent.dir;
      if (distToStop > 0.5 && distToStop < 11.0) {
        return true;
      }
    }
    return false;
  }

  _spawnReplacementAgent(info) {
    const types = ['sedan', 'suv', 'sports'];
    const type = types[Math.floor(Math.random() * types.length)];
    const lane = this.worldGrid.laneOffset;
    let x, z, rotY;
    if (info.axis === 'ew') {
      x = info.dir > 0 ? -210 : 210;
      z = info.roadCoord + (info.dir > 0 ? lane : -lane);
      rotY = info.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      z = info.dir > 0 ? -205 : 150;
      x = info.roadCoord + (info.dir > 0 ? -lane : lane);
      rotY = info.dir > 0 ? 0 : Math.PI;
    }
    const v = this.vehicleManager.spawnVehicle(type, x, z, rotY, { isAI: true });
    this.agents.push({
      vehicle: v,
      axis: info.axis,
      dir: info.dir,
      roadCoord: info.roadCoord,
      targetSpeed: 12.5 + Math.random() * 4.5,
      state: STATE_CRUISE,
      honkTimer: 0
    });
  }

  update(dt, player, onCrash) {
    for (let i = this._respawnQueue.length - 1; i >= 0; i--) {
      this._respawnQueue[i].timer -= dt;
      if (this._respawnQueue[i].timer <= 0) {
        const info = this._respawnQueue.splice(i, 1)[0];
        this._spawnReplacementAgent(info);
      }
    }

    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      const v = a.vehicle;

      // If destroyed, schedule a fresh traffic car on the perimeter
      if (v.isDestroyed) {
        this._respawnQueue.push({ axis: a.axis, dir: a.dir, roadCoord: a.roadCoord, timer: 8.0 });
        this.agents.splice(i, 1);
        continue;
      }

      // If player hijacked this vehicle, release AI slot cleanly!
      if (!v.isAI || v === this.vehicleManager.playerVehicle) {
        this.agents.splice(i, 1);
        continue;
      }

      const blocked = this._isPathBlocked(a, player);
      const redLight = this._isRedLightAhead(a);

      if (blocked) {
        a.state = STATE_BLOCKED;
        a.honkTimer -= dt;
        if (a.honkTimer <= 0) {
          a.honkTimer = 2.6 + Math.random() * 1.5;
          // Soft ambient traffic honk if near player
          if (v.position.distanceTo(player.position) < 35) {
            this.audio.playFootstep(false); // subtle tactile cue without flooding horn channel
          }
        }
      } else if (redLight) {
        a.state = STATE_WAIT_LIGHT;
      } else {
        a.state = STATE_CRUISE;
      }

      // Compute throttle & lane-keeping steering
      const desiredSpd = a.state === STATE_CRUISE ? a.targetSpeed : 0;
      const throttle = desiredSpd > v.forwardSpeed + 0.8 ? 0.65 : (desiredSpd < v.forwardSpeed - 0.5 ? -0.8 : 0);

      // Lane centering
      let laneError = 0;
      let targetYaw = 0;
      if (a.axis === 'ew') {
        const laneZ = a.roadCoord + (a.dir > 0 ? this.worldGrid.laneOffset : -this.worldGrid.laneOffset);
        laneError = (laneZ - v.position.z) * a.dir;
        targetYaw = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        const laneX = a.roadCoord + (a.dir > 0 ? -this.worldGrid.laneOffset : this.worldGrid.laneOffset);
        laneError = (v.position.x - laneX) * a.dir;
        targetYaw = a.dir > 0 ? 0 : Math.PI;
      }

      let yawDiff = targetYaw - v.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const steer = THREE.MathUtils.clamp(-yawDiff * 1.8 + laneError * 0.14, -0.7, 0.7);
      this.vehicleManager.stepVehiclePhysics(v, dt, throttle, steer, false, false, false, onCrash);

      // Wrap cleanly around map perimeter so traffic keeps flowing continuously
      if (a.axis === 'ew') {
        if (v.position.x > 215 && a.dir > 0) v.position.x = -215;
        if (v.position.x < -215 && a.dir < 0) v.position.x = 215;
      } else {
        if (v.position.z > 155 && a.dir > 0) v.position.z = -210;
        if (v.position.z < -210 && a.dir < 0) v.position.z = 155;
      }
    }
  }
}
