/**
 * Open-world spatial collision registry, road lane graph, intersections,
 * traffic light bindings, and sidewalk pedestrian network.
 */
export class WorldGrid {
  constructor() {
    this.colliders = []; // Static AABB boxes { minX, maxX, minZ, maxZ, height, tag }
    this.circleColliders = []; // Poles, trees { x, z, r, height }
    this.trafficLights = []; // { x, z, axis: 'x'|'z', state: 'green'|'yellow'|'red', bulbMeshes... }

    // Road coordinates matching CityBuilder
    this.nsRoads = [-140, -60, 60, 140];
    this.ewRoads = [-130, -50, 44, 130];
    this.roadHalfWidth = 7.5; // 15m wide roads (2-way, 3.6m lane center offset)
    this.laneOffset = 3.6;

    this.parkingSpots = [];
    this.missionAnchorPoints = [];

    this._trafficTimer = 0;
    this._trafficPhase = 0; // 0: NS green, 1: NS yellow, 2: EW green, 3: EW yellow
  }

  addBoxCollider(minX, maxX, minZ, maxZ, height = 10, tag = 'building', minY = 0) {
    this.colliders.push({
      minX: Math.min(minX, maxX),
      maxX: Math.max(minX, maxX),
      minZ: Math.min(minZ, maxZ),
      maxZ: Math.max(minZ, maxZ),
      minY,
      height,
      tag
    });
  }

  addCircleCollider(x, z, r, height = 6) {
    this.circleColliders.push({ x, z, r, height });
  }

  /**
   * Resolves 2D circle vs static box/circle collisions for player and vehicles.
   */
  resolveCircleCollision(pos, radius, entityHeight = 2.0, entityMinY = 0) {
    let hit = false;

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (entityHeight <= b.minY || entityMinY >= b.height) continue;

      const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hit = true;
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        } else {
          // Inside box fallback: push to nearest edge
          const dLeft = Math.abs(pos.x - b.minX);
          const dRight = Math.abs(b.maxX - pos.x);
          const dTop = Math.abs(pos.z - b.minZ);
          const dBottom = Math.abs(b.maxZ - pos.z);
          const m = Math.min(dLeft, dRight, dTop, dBottom);
          if (m === dLeft) pos.x = b.minX - radius;
          else if (m === dRight) pos.x = b.maxX + radius;
          else if (m === dTop) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }

    for (let i = 0; i < this.circleColliders.length; i++) {
      const c = this.circleColliders[i];
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const minDist = radius + c.r;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        hit = true;
        const dist = Math.sqrt(distSq) || 0.001;
        const overlap = minDist - dist;
        pos.x += (dx / dist) * overlap;
        pos.z += (dz / dist) * overlap;
      }
    }

    // World bounds keep player & cars within playable coastline/hills
    const minBound = -225;
    const maxBoundX = 225;
    const maxBoundZ = 162; // Ocean seawall along south
    if (pos.x < minBound + radius) { pos.x = minBound + radius; hit = true; }
    if (pos.x > maxBoundX - radius) { pos.x = maxBoundX - radius; hit = true; }
    if (pos.z < minBound + radius) { pos.z = minBound + radius; hit = true; }
    if (pos.z > maxBoundZ - radius) { pos.z = maxBoundZ - radius; hit = true; }

    return hit;
  }

  /**
   * Raycast segment from origin -> target against static building boxes
   * for spring-arm camera wall collision prevention.
   * Returns fraction t in [0.15, 1.0].
   */
  raycastCamera(origin, target) {
    let minT = 1.0;
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      let tmin = 0.0;
      let tmax = 1.0;

      // X slab
      if (Math.abs(dx) < 1e-6) {
        if (origin.x < b.minX || origin.x > b.maxX) continue;
      } else {
        const inv = 1 / dx;
        let t1 = (b.minX - origin.x) * inv;
        let t2 = (b.maxX - origin.x) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      // Y slab [b.minY, b.height]
      if (Math.abs(dy) < 1e-6) {
        if (origin.y < b.minY || origin.y > b.height) continue;
      } else {
        const inv = 1 / dy;
        let t1 = (b.minY - origin.y) * inv;
        let t2 = (b.height - origin.y) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      // Z slab
      if (Math.abs(dz) < 1e-6) {
        if (origin.z < b.minZ || origin.z > b.maxZ) continue;
      } else {
        const inv = 1 / dz;
        let t1 = (b.minZ - origin.z) * inv;
        let t2 = (b.maxZ - origin.z) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (tmin > 0.02 && tmin < minT) {
        minT = tmin;
      }
    }

    return Math.max(0.22, minT * 0.92);
  }

  /**
   * Raycast against static world boxes & ground plane (y = 0.18 / 0) for weapons/projectiles.
   */
  raycastStatic(origin, dir, maxDist = 120) {
    let bestT = maxDist;
    let hitTag = null;

    if (dir.y < -1e-4 && origin.y > 0.1) {
      const gt = (0.1 - origin.y) / dir.y;
      if (gt > 0.05 && gt < bestT) {
        bestT = gt;
        hitTag = 'ground';
      }
    }

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      let tmin = 0.0;
      let tmax = bestT;

      if (Math.abs(dir.x) < 1e-6) {
        if (origin.x < b.minX || origin.x > b.maxX) continue;
      } else {
        const inv = 1 / dir.x;
        let t1 = (b.minX - origin.x) * inv;
        let t2 = (b.maxX - origin.x) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dir.y) < 1e-6) {
        if (origin.y < b.minY || origin.y > b.height) continue;
      } else {
        const inv = 1 / dir.y;
        let t1 = (b.minY - origin.y) * inv;
        let t2 = (b.height - origin.y) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dir.z) < 1e-6) {
        if (origin.z < b.minZ || origin.z > b.maxZ) continue;
      } else {
        const inv = 1 / dir.z;
        let t1 = (b.minZ - origin.z) * inv;
        let t2 = (b.maxZ - origin.z) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (tmin > 0.08 && tmin < bestT) {
        bestT = tmin;
        hitTag = b.tag;
      }
    }

    return {
      hit: hitTag !== null,
      distance: bestT,
      tag: hitTag
    };
  }

  updateTrafficLights(dt) {
    this._trafficTimer += dt;
    const durations = [9.0, 2.2, 9.0, 2.2];
    if (this._trafficTimer >= durations[this._trafficPhase]) {
      this._trafficTimer = 0;
      this._trafficPhase = (this._trafficPhase + 1) % 4;
    }

    const nsState = this._trafficPhase === 0 ? 'green' : this._trafficPhase === 1 ? 'yellow' : 'red';
    const ewState = this._trafficPhase === 2 ? 'green' : this._trafficPhase === 3 ? 'yellow' : 'red';

    for (let i = 0; i < this.trafficLights.length; i++) {
      const tl = this.trafficLights[i];
      const st = tl.axis === 'ns' ? nsState : ewState;
      if (tl.state !== st) {
        tl.state = st;
        tl.redMat.emissiveIntensity = st === 'red' ? 3.2 : 0.08;
        tl.yellowMat.emissiveIntensity = st === 'yellow' ? 3.2 : 0.08;
        tl.greenMat.emissiveIntensity = st === 'green' ? 3.2 : 0.08;
      }
    }
  }

  isAxisRedLight(axis) {
    if (axis === 'ns') return this._trafficPhase !== 0;
    return this._trafficPhase !== 2;
  }

  isAxisGreenLight(axis) {
    if (axis === 'ns') return this._trafficPhase === 0;
    return this._trafficPhase === 2;
  }
}
