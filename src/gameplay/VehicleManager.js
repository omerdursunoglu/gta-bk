import * as THREE from 'three/webgpu';

export const VEHICLE_SPECS = {
  sports: {
    name: 'Vice Bullet GT',
    width: 1.98,
    length: 4.35,
    height: 1.24,
    accel: 30,
    maxSpeed: 46,
    turnRate: 2.55,
    grip: 7.4,
    driftGrip: 2.3,
    mass: 1.0,
    maxHp: 140,
    palette: [0xff2e63, 0x00d9ff, 0xffbe2b, 0x9b5de5, 0xf7f7f7]
  },
  sedan: {
    name: 'Baki Touring',
    width: 1.92,
    length: 4.5,
    height: 1.44,
    accel: 23,
    maxSpeed: 37,
    turnRate: 2.25,
    grip: 8.2,
    driftGrip: 2.7,
    mass: 1.2,
    maxHp: 165,
    palette: [0x2a528a, 0x8a95a5, 0x1e242b, 0xb83834, 0xdad5ca]
  },
  suv: {
    name: 'Coastal Rover SUV',
    width: 2.1,
    length: 4.75,
    height: 1.78,
    accel: 20,
    maxSpeed: 34,
    turnRate: 2.0,
    grip: 8.6,
    driftGrip: 3.1,
    mass: 1.65,
    maxHp: 230,
    palette: [0x243b2c, 0x454a54, 0xd1cab8, 0x6b3228, 0x161922]
  },
  police: {
    name: 'Baki Polis Devriye',
    width: 1.98,
    length: 4.6,
    height: 1.48,
    accel: 28,
    maxSpeed: 43,
    turnRate: 2.45,
    grip: 8.5,
    driftGrip: 2.5,
    mass: 1.4,
    maxHp: 205,
    palette: [0x111521]
  }
};

/**
 * Manages all drivable, parked, traffic, and police vehicles,
 * including suspension physics, working lights, drift skid marks, collision sparks,
 * damage states (smoke/fire), and explosive destruction.
 */
export class VehicleManager {
  constructor(engine, atmosphere, worldGrid, audioEngine) {
    this.engine = engine;
    this.atmosphere = atmosphere;
    this.worldGrid = worldGrid;
    this.audio = audioEngine;

    this.vehicles = [];
    this.playerVehicle = null;
    this.playerHeadlight = null;
    this.onExplodeCallback = null;
    this._nextVehicleId = 1;

    this._initSharedAssets();
    this._initSkidPool();
    this._initSparkPool();
    this._initSmokeFirePools();
    this._spawnInitialParkedFleet();
  }

  _initSharedAssets() {
    const track = (r) => this.engine.trackDisposable(r);
    this._tempVec = new THREE.Vector3();
    this._typeGeos = {};
    this.wheelGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 10));
    this.wheelGeo.rotateZ(Math.PI / 2);
    this.tireMat = track(new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.85 }));
    this.rimMat = track(new THREE.MeshStandardMaterial({ color: 0xd0d6df, metalness: 0.85, roughness: 0.25 }));
    this.glassMat = track(new THREE.MeshStandardMaterial({
      color: 0x111922,
      roughness: 0.08,
      metalness: 0.45,
      envMapIntensity: 1.75
    }));
    this.bumperMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.55, metalness: 0.35 }));

    // Dedicated real SpotLight attached to active player vehicle headlights
    this.playerHeadlight = new THREE.SpotLight(0xfff4d6, 0, 52, Math.PI / 4.8, 0.55, 1.3);
    this.playerHeadlight.castShadow = false;
    this.engine.scene.add(this.playerHeadlight);
    this.engine.scene.add(this.playerHeadlight.target);
  }

  _getSharedTypeGeos(type, spec) {
    if (this._typeGeos[type]) return this._typeGeos[type];
    const track = (r) => this.engine.trackDisposable(r);
    const w = spec.width;
    const len = spec.length;
    const h = spec.height;
    const lowerH = type === 'suv' ? 0.68 : 0.56;
    const cabinW = w * 0.86;
    const cabinLen = type === 'suv' ? len * 0.64 : type === 'sports' ? len * 0.44 : len * 0.52;
    const cabinH = h - lowerH;

    const geos = {
      lowerH,
      cabinH,
      cabinZ: type === 'suv' ? -0.25 : -0.15,
      chassis: track(new THREE.BoxGeometry(w, lowerH, len)),
      bumper: track(new THREE.BoxGeometry(w * 0.98, 0.22, 0.18)),
      cabin: track(new THREE.BoxGeometry(cabinW, cabinH, cabinLen)),
      cabinGlass: track(new THREE.BoxGeometry(cabinW + 0.04, cabinH * 0.72, cabinLen + 0.04)),
      light: track(new THREE.BoxGeometry(0.36, 0.14, 0.08)),
      revLight: track(new THREE.BoxGeometry(0.24, 0.1, 0.08)),
      spoiler: type === 'sports' ? track(new THREE.BoxGeometry(w * 0.9, 0.08, 0.32)) : null,
      policeDoors: type === 'police' ? track(new THREE.BoxGeometry(w + 0.02, lowerH * 0.92, len * 0.46)) : null,
      sirenBase: type === 'police' ? track(new THREE.BoxGeometry(1.26, 0.12, 0.28)) : null,
      sirenPod: type === 'police' ? track(new THREE.BoxGeometry(0.56, 0.14, 0.26)) : null
    };
    this._typeGeos[type] = geos;
    return geos;
  }

  _initSkidPool() {
    const track = (r) => this.engine.trackDisposable(r);
    this.maxSkids = 320;
    this.skidIndex = 0;
    const geo = track(new THREE.PlaneGeometry(0.28, 0.95));
    geo.rotateX(-Math.PI / 2);
    const mat = track(new THREE.MeshBasicMaterial({
      color: 0x121316,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    }));
    this.skidMesh = new THREE.InstancedMesh(geo, mat, this.maxSkids);
    this.skidMesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    for (let i = 0; i < this.maxSkids; i++) this.skidMesh.setMatrixAt(i, dummy.matrix);
    this.engine.scene.add(this.skidMesh);
    this._skidDummy = new THREE.Object3D();
  }

  _initSparkPool() {
    const track = (r) => this.engine.trackDisposable(r);
    this.maxSparks = 96;
    this.sparks = [];
    const geo = track(new THREE.BoxGeometry(0.08, 0.08, 0.32));
    const mat = track(new THREE.MeshStandardMaterial({
      color: 0xffc845,
      emissive: new THREE.Color(0xff9a1f),
      emissiveIntensity: 3.5
    }));
    this.sparkMesh = new THREE.InstancedMesh(geo, mat, this.maxSparks);
    this.sparkMesh.frustumCulled = false;
    this.engine.scene.add(this.sparkMesh);
    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks.push({ active: false, life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() });
    }
    this._sparkDummy = new THREE.Object3D();
  }

  emitSparks(pos, count = 14) {
    let spawned = 0;
    for (let i = 0; i < this.maxSparks && spawned < count; i++) {
      const s = this.sparks[i];
      if (!s.active) {
        s.active = true;
        s.life = 0.28 + Math.random() * 0.25;
        s.pos.set(pos.x, pos.y + 0.5, pos.z);
        const angle = Math.random() * Math.PI * 2;
        const spd = 4 + Math.random() * 9;
        s.vel.set(Math.cos(angle) * spd, 3 + Math.random() * 5, Math.sin(angle) * spd);
        spawned++;
      }
    }
  }

  _initSmokeFirePools() {
    const track = (r) => this.engine.trackDisposable(r);
    const dummy = new THREE.Object3D();
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();

    // Smoke puffs pool
    this.maxSmoke = 110;
    this.smokes = [];
    const smokeGeo = track(new THREE.SphereGeometry(0.45, 7, 6));
    const smokeMat = track(new THREE.MeshBasicMaterial({
      color: 0x262930,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    }));
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.maxSmoke);
    this.smokeMesh.frustumCulled = false;
    for (let i = 0; i < this.maxSmoke; i++) {
      this.smokeMesh.setMatrixAt(i, dummy.matrix);
      this.smokes.push({ active: false, life: 0, maxLife: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), baseScale: 1 });
    }
    this.engine.scene.add(this.smokeMesh);

    // Engine fire flames pool
    this.maxFire = 70;
    this.fires = [];
    const fireGeo = track(new THREE.SphereGeometry(0.32, 7, 6));
    const fireMat = track(new THREE.MeshBasicMaterial({
      color: 0xff7315
    }));
    this.fireMesh = new THREE.InstancedMesh(fireGeo, fireMat, this.maxFire);
    this.fireMesh.frustumCulled = false;
    for (let i = 0; i < this.maxFire; i++) {
      this.fireMesh.setMatrixAt(i, dummy.matrix);
      this.fires.push({ active: false, life: 0, maxLife: 0.4, pos: new THREE.Vector3(), vel: new THREE.Vector3(), baseScale: 1 });
    }
    this.engine.scene.add(this.fireMesh);

    this._particleDummy = new THREE.Object3D();
  }

  emitSmoke(pos, count = 2, scale = 1.0, speedY = 2.6) {
    let spawned = 0;
    for (let i = 0; i < this.maxSmoke && spawned < count; i++) {
      const p = this.smokes[i];
      if (!p.active) {
        p.active = true;
        p.maxLife = 0.9 + Math.random() * 0.7;
        p.life = p.maxLife;
        p.pos.set(
          pos.x + (Math.random() - 0.5) * 0.55,
          pos.y + Math.random() * 0.3,
          pos.z + (Math.random() - 0.5) * 0.55
        );
        p.vel.set((Math.random() - 0.5) * 1.1, speedY + Math.random() * 1.4, (Math.random() - 0.5) * 1.1);
        p.baseScale = scale * (0.7 + Math.random() * 0.6);
        spawned++;
      }
    }
  }

  emitFire(pos, count = 2, scale = 1.0) {
    let spawned = 0;
    for (let i = 0; i < this.maxFire && spawned < count; i++) {
      const p = this.fires[i];
      if (!p.active) {
        p.active = true;
        p.maxLife = 0.25 + Math.random() * 0.25;
        p.life = p.maxLife;
        p.pos.set(
          pos.x + (Math.random() - 0.5) * 0.5,
          pos.y + Math.random() * 0.25,
          pos.z + (Math.random() - 0.5) * 0.5
        );
        p.vel.set((Math.random() - 0.5) * 1.4, 2.8 + Math.random() * 2.4, (Math.random() - 0.5) * 1.4);
        p.baseScale = scale * (0.75 + Math.random() * 0.65);
        spawned++;
      }
    }
  }

  _spawnInitialParkedFleet() {
    for (let i = 0; i < this.worldGrid.parkingSpots.length; i++) {
      const sp = this.worldGrid.parkingSpots[i];
      this.spawnVehicle(sp.type, sp.x, sp.z, sp.rotY, { isParked: true, colorIndex: i });
    }
  }

  spawnVehicle(type, x, z, rotY = 0, options = {}) {
    const spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.sedan;
    const track = (r) => this.engine.trackDisposable(r);
    const geos = this._getSharedTypeGeos(type, spec);

    const group = new THREE.Group();
    group.position.set(x, 0.06, z);
    group.rotation.y = rotY;

    const bodyGroup = new THREE.Group();
    group.add(bodyGroup);

    const palette = spec.palette;
    const bodyColor = palette[(options.colorIndex ?? Math.floor(Math.random() * palette.length)) % palette.length];
    const paintMat = track(new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.2,
      metalness: 0.62,
      envMapIntensity: 1.55
    }));

    const w = spec.width;
    const len = spec.length;
    const { lowerH, cabinH, cabinZ } = geos;

    // Lower chassis
    const chassis = new THREE.Mesh(geos.chassis, paintMat);
    chassis.position.y = 0.58;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    bodyGroup.add(chassis);

    // Bumpers
    const fBumper = new THREE.Mesh(geos.bumper, this.bumperMat);
    fBumper.position.set(0, 0.36, len * 0.5 + 0.04);
    const rBumper = new THREE.Mesh(geos.bumper, this.bumperMat);
    rBumper.position.set(0, 0.36, -len * 0.5 - 0.04);
    bodyGroup.add(fBumper, rBumper);

    // Cabin / Greenhouse
    const cabinMat = type === 'police'
      ? track(new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.25, metalness: 0.3 }))
      : paintMat;
    const cabin = new THREE.Mesh(geos.cabin, cabinMat);
    cabin.position.set(0, 0.58 + lowerH * 0.5 + cabinH * 0.45, cabinZ);
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    // Police white doors contrast
    let whiteDoorsMat = null;
    if (type === 'police') {
      whiteDoorsMat = track(new THREE.MeshStandardMaterial({ color: 0xf6f7fb, roughness: 0.3, metalness: 0.2 }));
      const whiteDoors = new THREE.Mesh(geos.policeDoors, whiteDoorsMat);
      whiteDoors.position.set(0, 0.58, -0.05);
      bodyGroup.add(whiteDoors);
    }

    // Windshields & Side Glass
    const cabinGlass = new THREE.Mesh(geos.cabinGlass, this.glassMat);
    cabinGlass.position.copy(cabin.position);
    bodyGroup.add(cabinGlass);

    // Sports rear wing spoiler
    if (type === 'sports' && geos.spoiler) {
      const wing = new THREE.Mesh(geos.spoiler, this.bumperMat);
      wing.position.set(0, 1.06, -len * 0.45);
      bodyGroup.add(wing);
    }

    // Headlight, Taillight, Reverse Light materials
    const headMat = track(new THREE.MeshStandardMaterial({
      color: 0xfff8e4,
      emissive: new THREE.Color(0xfff1c4),
      emissiveIntensity: 0.4
    }));
    const tailMat = track(new THREE.MeshStandardMaterial({
      color: 0xff1e2d,
      emissive: new THREE.Color(0xff1e2d),
      emissiveIntensity: 0.35
    }));
    const revMat = track(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.05
    }));

    [-w * 0.34, w * 0.34].forEach((lx) => {
      const hl = new THREE.Mesh(geos.light, headMat);
      hl.position.set(lx, 0.62, len * 0.5 + 0.01);
      const tl = new THREE.Mesh(geos.light, tailMat);
      tl.position.set(lx, 0.65, -len * 0.5 - 0.01);
      bodyGroup.add(hl, tl);
    });
    const rl = new THREE.Mesh(geos.revLight, revMat);
    rl.position.set(0, 0.62, -len * 0.5 - 0.01);
    bodyGroup.add(rl);

    // Police roof lightbar
    let sirenRedMat = null;
    let sirenBlueMat = null;
    if (type === 'police') {
      const barBase = new THREE.Mesh(geos.sirenBase, this.bumperMat);
      barBase.position.set(0, cabin.position.y + cabinH * 0.5 + 0.06, cabinZ);
      sirenRedMat = track(new THREE.MeshStandardMaterial({ color: 0xff1a36, emissive: 0xff1a36, emissiveIntensity: 0.2 }));
      sirenBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x249bff, emissive: 0x249bff, emissiveIntensity: 0.2 }));
      const redPod = new THREE.Mesh(geos.sirenPod, sirenRedMat);
      redPod.position.set(-0.32, barBase.position.y + 0.02, cabinZ);
      const bluePod = new THREE.Mesh(geos.sirenPod, sirenBlueMat);
      bluePod.position.set(0.32, barBase.position.y + 0.02, cabinZ);
      bodyGroup.add(barBase, redPod, bluePod);
    }

    // 4 Wheels (Front two pivot for steering!)
    const wheelPositions = [
      [-w * 0.48, 0.36, len * 0.31, true],
      [w * 0.48, 0.36, len * 0.31, true],
      [-w * 0.48, 0.36, -len * 0.31, false],
      [w * 0.48, 0.36, -len * 0.31, false]
    ];
    const frontWheelPivots = [];
    const allWheels = [];

    wheelPositions.forEach(([wx, wy, wz, isFront]) => {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy, wz);
      const tire = new THREE.Mesh(this.wheelGeo, this.tireMat);
      const rim = new THREE.Mesh(this.wheelGeo, this.rimMat);
      rim.scale.set(1.04, 0.58, 0.58);
      pivot.add(tire, rim);
      group.add(pivot);
      allWheels.push(tire);
      if (isFront) frontWheelPivots.push(pivot);
    });

    this.engine.scene.add(group);

    const maxHp = spec.maxHp || 165;
    const vehicle = {
      id: this._nextVehicleId++,
      type,
      spec,
      group,
      bodyGroup,
      paintMat,
      cabinMat,
      whiteDoorsMat,
      frontWheelPivots,
      allWheels,
      headMat,
      tailMat,
      revMat,
      sirenRedMat,
      sirenBlueMat,
      sirenActive: false,
      position: group.position,
      velocity: new THREE.Vector3(),
      yaw: rotY,
      steerAngle: 0,
      forwardSpeed: 0,
      lateralSpeed: 0,
      nitro: 1.0,
      nitroActive: false,
      driftSlip: 0,
      braking: false,
      reversing: false,
      isParked: !!options.isParked,
      isAI: !!options.isAI,
      isPolice: type === 'police',
      radius: w * 0.62,
      suspPitch: 0,
      suspRoll: 0,
      wheelSpin: 0,
      skidCooldown: 0,
      maxHp,
      hp: maxHp,
      isBurning: false,
      isDestroyed: false,
      chainExplodeTimer: 0,
      wreckTimer: 0,
      hopVel: 0,
      smokeAccum: 0,
      fireAccum: 0
    };

    this.vehicles.push(vehicle);
    return vehicle;
  }

  /**
   * Applies bullet or blast damage to a vehicle. Returns true if the hit destroyed it.
   */
  damageVehicle(v, amount, hitPos = null, dir = null, delayChain = false) {
    if (!v || v.isDestroyed) return false;

    v.hp = Math.max(0, v.hp - amount);
    this.emitSparks(hitPos || v.position, amount >= 60 ? 14 : 6);

    if (dir) {
      const push = Math.min(8, amount * 0.06);
      v.velocity.x += dir.x * push;
      v.velocity.z += dir.z * push;
      v.suspPitch += 0.045;
      v.suspRoll += (Math.random() - 0.5) * 0.07;
    }

    if (v.hp <= 0) {
      if (delayChain) {
        v.isBurning = true;
        if (v.chainExplodeTimer <= 0) {
          v.chainExplodeTimer = 0.14 + Math.random() * 0.14;
        }
        return true;
      }
      this.explodeVehicle(v);
      return true;
    }

    if (v.hp < v.maxHp * 0.28) {
      v.isBurning = true;
    }
    return false;
  }

  /**
   * Immediately detonates a vehicle into a charred, smoking wreck and notifies the explosion handler.
   */
  explodeVehicle(v) {
    if (!v || v.isDestroyed) return;

    v.isDestroyed = true;
    v.isBurning = false;
    v.hp = 0;
    v.chainExplodeTimer = 0;
    v.isAI = false;
    v.isParked = false;
    v.sirenActive = false;
    v.nitroActive = false;
    v.forwardSpeed = 0;
    v.lateralSpeed = 0;
    v.wreckTimer = 24.0;
    v.hopVel = 5.4 + Math.random() * 2.2;

    // Charred wreck appearance
    v.paintMat.color.setHex(0x16171a);
    v.paintMat.roughness = 0.95;
    v.paintMat.metalness = 0.1;
    if ('clearcoat' in v.paintMat) v.paintMat.clearcoat = 0;
    if (v.cabinMat && v.cabinMat !== v.paintMat) {
      v.cabinMat.color.setHex(0x1a1b1f);
      v.cabinMat.roughness = 0.95;
    }
    if (v.whiteDoorsMat) {
      v.whiteDoorsMat.color.setHex(0x1c1d21);
      v.whiteDoorsMat.roughness = 0.95;
    }

    v.headMat.emissiveIntensity = 0;
    v.tailMat.emissiveIntensity = 0;
    v.revMat.emissiveIntensity = 0;
    if (v.sirenRedMat) v.sirenRedMat.emissiveIntensity = 0;
    if (v.sirenBlueMat) v.sirenBlueMat.emissiveIntensity = 0;

    v.bodyGroup.position.y = -0.14;
    v.bodyGroup.rotation.z = (Math.random() > 0.5 ? 1 : -1) * 0.085;
    v.bodyGroup.rotation.x = (Math.random() - 0.5) * 0.06;

    const blastPos = new THREE.Vector3(v.position.x, v.position.y + 0.8, v.position.z);
    this.emitSparks(blastPos, 28);
    this.emitFire(blastPos, 16, 1.8);
    this.emitSmoke(blastPos, 14, 1.7, 3.8);

    if (this.onExplodeCallback) {
      this.onExplodeCallback(v);
    }
  }

  setPlayerVehicle(vehicle) {
    this.playerVehicle = vehicle;
    if (vehicle) {
      vehicle.isParked = false;
      vehicle.isAI = false;
    }
  }

  findNearestVehicle(pos, maxDist = 4.6) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isDestroyed) continue;
      const dx = v.position.x - pos.x;
      const dz = v.position.z - pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = v;
      }
    }
    return best;
  }

  resolveEntityVsVehicles(pos, radius) {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const dx = pos.x - v.position.x;
      const dz = pos.z - v.position.z;
      const minDist = radius + v.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDist * minDist) {
        const d = Math.sqrt(d2) || 0.001;
        const overlap = minDist - d;
        pos.x += (dx / d) * overlap;
        pos.z += (dz / d) * overlap;
      }
    }
  }

  /**
   * Simulates physics for any actively driven vehicle (player or police/AI pursuit)
   */
  stepVehiclePhysics(v, dt, throttle, steerInput, handbrake, nitroWant, isPlayer, onCrash) {
    if (v.isDestroyed) return;
    const spec = v.spec;
    const wetPenalty = this.atmosphere.rainIntensity * 0.42;

    // Nitro boost
    v.nitroActive = nitroWant && v.nitro > 0.05 && throttle > 0.1;
    if (v.nitroActive) {
      v.nitro = Math.max(0, v.nitro - dt * 0.34);
    } else {
      v.nitro = Math.min(1, v.nitro + dt * 0.11);
    }

    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);

    // Project current world velocity onto local axes
    let fwdVel = v.velocity.x * fwdX + v.velocity.z * fwdZ;
    let latVel = v.velocity.x * rightX + v.velocity.z * rightZ;

    // Acceleration & braking
    const accelMult = v.nitroActive ? 1.68 : 1.0;
    const maxSpd = spec.maxSpeed * (v.nitroActive ? 1.24 : 1.0);
    v.braking = false;
    v.reversing = false;

    if (throttle > 0.05) {
      if (fwdVel < -1.0) {
        fwdVel += 38 * dt;
        v.braking = true;
      } else {
        fwdVel += throttle * spec.accel * accelMult * dt;
      }
    } else if (throttle < -0.05) {
      if (fwdVel > 1.2) {
        fwdVel -= 42 * dt;
        v.braking = true;
      } else {
        fwdVel += throttle * 16 * dt;
        v.reversing = true;
      }
    } else {
      // Natural coasting drag
      fwdVel *= Math.exp(-1.15 * dt);
    }

    if (handbrake) {
      fwdVel *= Math.exp(-2.1 * dt);
      v.braking = true;
    }

    fwdVel = THREE.MathUtils.clamp(fwdVel, -15, maxSpd);

    // Steering response scales cleanly with speed
    const targetSteer = -steerInput * 0.46;
    v.steerAngle = THREE.MathUtils.lerp(v.steerAngle, targetSteer, Math.min(1, dt * 10));

    const speedFactor = Math.min(1, Math.abs(fwdVel) / 6.5);
    const dirSign = fwdVel >= -0.2 ? 1 : -1;
    const yawRate = -steerInput * spec.turnRate * speedFactor * dirSign * (handbrake ? 1.38 : 1.0);
    v.yaw += yawRate * dt;

    // Lateral tire grip (drifting when handbrake or wet roads!)
    const activeGrip = (handbrake ? spec.driftGrip : spec.grip) * (1 - wetPenalty);
    latVel *= Math.exp(-activeGrip * dt);

    // Rebuild world velocity along updated heading
    const nFwdX = Math.sin(v.yaw);
    const nFwdZ = Math.cos(v.yaw);
    const nRightX = Math.cos(v.yaw);
    const nRightZ = -Math.sin(v.yaw);

    v.velocity.set(
      nFwdX * fwdVel + nRightX * latVel,
      0,
      nFwdZ * fwdVel + nRightZ * latVel
    );

    const prevX = v.position.x;
    const prevZ = v.position.z;
    v.position.x += v.velocity.x * dt;
    v.position.z += v.velocity.z * dt;

    v.forwardSpeed = fwdVel;
    v.lateralSpeed = latVel;
    v.driftSlip = Math.abs(latVel) / 8.0 + (handbrake && Math.abs(fwdVel) > 8 ? 0.55 : 0);

    // Static world collision check (passing minY so upper overhanging canopies/floors work cleanly)
    const hitWall = this.worldGrid.resolveCircleCollision(v.position, v.radius, v.position.y + v.spec.height, v.position.y);
    if (hitWall) {
      const speedMag = v.velocity.length();
      if (speedMag > 6.5) {
        this.emitSparks(v.position, 14);
        if (onCrash) onCrash(v, null, speedMag);
      }
      v.velocity.multiplyScalar(0.32);
      v.forwardSpeed *= 0.32;
    }

    // Vehicle-vs-vehicle collision
    for (let j = 0; j < this.vehicles.length; j++) {
      const other = this.vehicles[j];
      if (other === v) continue;
      const dx = v.position.x - other.position.x;
      const dz = v.position.z - other.position.z;
      const minD = v.radius + other.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d;
        const nz = dz / d;
        const overlap = minD - d;

        const totalMass = v.spec.mass + other.spec.mass;
        v.position.x += nx * overlap * (other.spec.mass / totalMass);
        v.position.z += nz * overlap * (other.spec.mass / totalMass);
        other.position.x -= nx * overlap * (v.spec.mass / totalMass);
        other.position.z -= nz * overlap * (v.spec.mass / totalMass);

        const relVx = v.velocity.x - other.velocity.x;
        const relVz = v.velocity.z - other.velocity.z;
        const relNormal = relVx * nx + relVz * nz;
        if (relNormal < 0) {
          const impulse = -(1.35) * relNormal / (1 / v.spec.mass + 1 / other.spec.mass);
          v.velocity.x += (impulse / v.spec.mass) * nx;
          v.velocity.z += (impulse / v.spec.mass) * nz;
          other.velocity.x -= (impulse / other.spec.mass) * nx;
          other.velocity.z -= (impulse / other.spec.mass) * nz;

          const impact = Math.abs(relNormal);
          if (impact > 5.0) {
            this._tempVec.set((v.position.x + other.position.x) * 0.5, 0.3, (v.position.z + other.position.z) * 0.5);
            this.emitSparks(this._tempVec, 16);
            if (onCrash) onCrash(v, other, impact);
          }
        }
      }
    }

    // Keep within ground height
    v.position.y = (Math.abs(v.position.x) < 37 && v.position.z > -26 && v.position.z < 36) ? 0.18 : 0.06;
    v.group.rotation.y = v.yaw;

    // Suspension roll/pitch feel
    const targetPitch = (v.braking ? 0.035 : throttle > 0.2 ? -0.028 : 0) * Math.min(1, Math.abs(fwdVel) / 10 + 0.3);
    const targetRoll = THREE.MathUtils.clamp(latVel * 0.012 + steerInput * (fwdVel / 40) * 0.045, -0.09, 0.09);
    v.suspPitch = THREE.MathUtils.lerp(v.suspPitch, targetPitch, Math.min(1, dt * 9));
    v.suspRoll = THREE.MathUtils.lerp(v.suspRoll, targetRoll, Math.min(1, dt * 9));
    v.bodyGroup.rotation.x = v.suspPitch;
    v.bodyGroup.rotation.z = v.suspRoll;

    // Wheel spin & steering visual
    v.wheelSpin += (fwdVel / 0.36) * dt;
    for (let i = 0; i < v.allWheels.length; i++) v.allWheels[i].rotation.x = v.wheelSpin;
    for (let i = 0; i < v.frontWheelPivots.length; i++) v.frontWheelPivots[i].rotation.y = v.steerAngle;

    // Drift skid mark laying (only if moved)
    v.skidCooldown -= dt;
    if (isPlayer && v.driftSlip > 0.42 && Math.hypot(v.position.x - prevX, v.position.z - prevZ) > 0.04 && v.skidCooldown <= 0) {
      v.skidCooldown = 0.025;
      const rearDist = -v.spec.length * 0.31;
      const halfW = v.spec.width * 0.46;
      [-halfW, halfW].forEach((side) => {
        const sx = v.position.x + nFwdX * rearDist + nRightX * side;
        const sz = v.position.z + nFwdZ * rearDist + nRightZ * side;
        this._skidDummy.position.set(sx, v.position.y + 0.03, sz);
        this._skidDummy.rotation.set(0, v.yaw, 0);
        this._skidDummy.scale.set(1, 1, 1);
        this._skidDummy.updateMatrix();
        this.skidMesh.setMatrixAt(this.skidIndex, this._skidDummy.matrix);
        this.skidIndex = (this.skidIndex + 1) % this.maxSkids;
      });
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt, time, input, onCrash) {
    const nightBoost = Math.max(this.atmosphere.nightFactor, this.atmosphere.rainIntensity * 0.65, this.atmosphere.sunsetFactor * 0.5);

    // Step player vehicle if seated
    if (this.playerVehicle) {
      const axis = input.getAxis();
      const throttle = axis.y;
      const steer = axis.x;
      const handbrake = input.isJumpOrHandbrake();
      const nitro = input.isSprintOrNitro();

      this.stepVehiclePhysics(this.playerVehicle, dt, throttle, steer, handbrake, nitro, true, onCrash);

      // Update player vehicle SpotLight headlights
      const v = this.playerVehicle;
      const fwdX = Math.sin(v.yaw);
      const fwdZ = Math.cos(v.yaw);
      this.playerHeadlight.position.set(v.position.x + fwdX * 1.9, v.position.y + 0.85, v.position.z + fwdZ * 1.9);
      this.playerHeadlight.target.position.set(v.position.x + fwdX * 22, v.position.y + 0.1, v.position.z + fwdZ * 22);
      this.playerHeadlight.intensity = nightBoost > 0.12 ? 32 * nightBoost : 0;
      this.playerHeadlight.visible = nightBoost > 0.12;
    } else {
      this.playerHeadlight.visible = false;
      this.playerHeadlight.intensity = 0;
    }

    // Update vehicle lights, damage smoke/fire, chain explosions, wreck physics, & police siren strobes
    const strobe = Math.sin(time * 18) > 0;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];

      if (v.isDestroyed) {
        // Hop & slide physics for exploded wreck
        const groundY = (Math.abs(v.position.x) < 37 && v.position.z > -26 && v.position.z < 36) ? 0.18 : 0.06;
        if (v.position.y > groundY || v.hopVel > 0) {
          v.hopVel -= 20 * dt;
          v.position.y += v.hopVel * dt;
          if (v.position.y <= groundY) {
            v.position.y = groundY;
            v.hopVel = v.hopVel < -3 ? -v.hopVel * 0.28 : 0;
          }
        }
        if (v.velocity.lengthSq() > 0.01) {
          v.position.x += v.velocity.x * dt;
          v.position.z += v.velocity.z * dt;
          this.worldGrid.resolveCircleCollision(v.position, v.radius, v.position.y + v.spec.height, v.position.y);
          v.velocity.multiplyScalar(Math.exp(-3.5 * dt));
        }

        // Lingering black wreck smoke
        v.wreckTimer -= dt;
        if (v.wreckTimer > 6.0) {
          v.smokeAccum += dt;
          if (v.smokeAccum >= 0.16) {
            v.smokeAccum = 0;
            this._tempVec.set(
              v.position.x + Math.sin(v.yaw) * (v.spec.length * 0.25),
              v.position.y + 0.9,
              v.position.z + Math.cos(v.yaw) * (v.spec.length * 0.25)
            );
            this.emitSmoke(this._tempVec, 1, 1.25, 2.2);
          }
        }
        if (v.wreckTimer <= 0 && v !== this.playerVehicle) {
          this.engine.scene.remove(v.group);
          this.vehicles.splice(i, 1);
        }
        continue;
      }

      // Staggered chain explosion fuse
      if (v.chainExplodeTimer > 0) {
        v.chainExplodeTimer -= dt;
        if (v.chainExplodeTimer <= 0) {
          this.explodeVehicle(v);
          continue;
        }
      }

      // Engine smoke & fire when damaged
      const hpRatio = v.hp / v.maxHp;
      if (hpRatio < 0.58) {
        const hoodX = v.position.x + Math.sin(v.yaw) * (v.spec.length * 0.34);
        const hoodZ = v.position.z + Math.cos(v.yaw) * (v.spec.length * 0.34);
        this._tempVec.set(hoodX, v.position.y + 0.95, hoodZ);

        v.smokeAccum += dt;
        const smokeInterval = hpRatio < 0.28 ? 0.07 : 0.15;
        if (v.smokeAccum >= smokeInterval) {
          v.smokeAccum = 0;
          this.emitSmoke(this._tempVec, 1, hpRatio < 0.28 ? 1.15 : 0.78, 2.7);
        }

        if (v.isBurning || hpRatio < 0.28) {
          v.isBurning = true;
          v.fireAccum += dt;
          if (v.fireAccum >= 0.055) {
            v.fireAccum = 0;
            this.emitFire(this._tempVec, 1, 1.0);
          }
          // Burn down remaining HP until explosion
          v.hp -= 12 * dt;
          if (v.hp <= 0) {
            this.explodeVehicle(v);
            continue;
          }
        }
      }

      // Integrate velocity for parked/abandoned vehicles pushed by blasts or shots
      if (!v.isAI && v !== this.playerVehicle && !v.sirenActive && v.velocity.lengthSq() > 0.02) {
        v.position.x += v.velocity.x * dt;
        v.position.z += v.velocity.z * dt;
        this.worldGrid.resolveCircleCollision(v.position, v.radius, v.position.y + v.spec.height, v.position.y);
        v.velocity.multiplyScalar(Math.exp(-4.2 * dt));
      }

      const activeHead = (v === this.playerVehicle || v.isAI || v.sirenActive) ? (0.35 + nightBoost * 2.8) : 0.08;
      v.headMat.emissiveIntensity = activeHead;
      v.tailMat.emissiveIntensity = v.braking ? 3.2 : (0.25 + nightBoost * 1.1);
      v.revMat.emissiveIntensity = v.reversing ? 2.8 : 0.05;

      if (v.isPolice && v.sirenRedMat && v.sirenBlueMat) {
        if (v.sirenActive) {
          v.sirenRedMat.emissiveIntensity = strobe ? 4.4 : 0.1;
          v.sirenBlueMat.emissiveIntensity = strobe ? 0.1 : 4.4;
        } else {
          v.sirenRedMat.emissiveIntensity = 0.15;
          v.sirenBlueMat.emissiveIntensity = 0.15;
        }
      }
    }

    // Update pooled smoke particles
    let smokeDirty = false;
    for (let i = 0; i < this.maxSmoke; i++) {
      const p = this.smokes[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._particleDummy.scale.set(0, 0, 0);
        this._particleDummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this._particleDummy.matrix);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      const sc = p.baseScale * (0.6 + t * 1.9) * (1 - t * 0.45);
      this._particleDummy.position.copy(p.pos);
      this._particleDummy.rotation.set(0, 0, 0);
      this._particleDummy.scale.setScalar(Math.max(0.05, sc));
      this._particleDummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this._particleDummy.matrix);
    }
    if (smokeDirty) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
    }

    // Update pooled fire particles
    let fireDirty = false;
    for (let i = 0; i < this.maxFire; i++) {
      const p = this.fires[i];
      if (!p.active) continue;
      fireDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._particleDummy.scale.set(0, 0, 0);
        this._particleDummy.updateMatrix();
        this.fireMesh.setMatrixAt(i, this._particleDummy.matrix);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      const sc = p.baseScale * (1.15 - t * 0.85);
      this._particleDummy.position.copy(p.pos);
      this._particleDummy.rotation.set(0, 0, 0);
      this._particleDummy.scale.setScalar(Math.max(0.05, sc));
      this._particleDummy.updateMatrix();
      this.fireMesh.setMatrixAt(i, this._particleDummy.matrix);
    }
    if (fireDirty) {
      this.fireMesh.instanceMatrix.needsUpdate = true;
    }

    // Update pooled collision sparks
    let sparkDirty = false;
    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparkDirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this._sparkDummy.scale.set(0, 0, 0);
        this._sparkDummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this._sparkDummy.matrix);
        continue;
      }
      s.vel.y -= 18 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.05) {
        s.pos.y = 0.05;
        s.vel.y *= -0.45;
      }
      this._sparkDummy.position.copy(s.pos);
      this._sparkDummy.lookAt(s.pos.x + s.vel.x, s.pos.y + s.vel.y, s.pos.z + s.vel.z);
      const sc = Math.max(0.2, s.life * 2.5);
      this._sparkDummy.scale.set(sc, sc, sc);
      this._sparkDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this._sparkDummy.matrix);
    }
    if (sparkDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
