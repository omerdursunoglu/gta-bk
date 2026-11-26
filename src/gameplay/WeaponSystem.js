import * as THREE from 'three/webgpu';

export const WEAPONS = [
  {
    id: 'pistol',
    slot: 1,
    name: '9mm Taktik Tabanca',
    shortName: 'Tabanca',
    fireRate: 4.2,
    damage: 28,
    spread: 0.015,
    pellets: 1,
    range: 85,
    magSize: 15,
    reloadTime: 0.95,
    auto: false,
    color: 0xffd166
  },
  {
    id: 'smg',
    slot: 2,
    name: 'Viper Micro-SMG',
    shortName: 'SMG',
    fireRate: 12.5,
    damage: 16,
    spread: 0.048,
    pellets: 1,
    range: 68,
    magSize: 32,
    reloadTime: 1.25,
    auto: true,
    color: 0x24e8ff
  },
  {
    id: 'shotgun',
    slot: 3,
    name: 'Savaş Pompalısı',
    shortName: 'Pompalı',
    fireRate: 1.25,
    damage: 22,
    spread: 0.115,
    pellets: 7,
    range: 38,
    magSize: 8,
    reloadTime: 1.55,
    auto: false,
    color: 0xff7b54
  },
  {
    id: 'rifle',
    slot: 4,
    name: 'M4 Saldırı Tüfeği',
    shortName: 'Tüfek',
    fireRate: 8.8,
    damage: 26,
    spread: 0.022,
    pellets: 1,
    range: 115,
    magSize: 30,
    reloadTime: 1.4,
    auto: true,
    color: 0x6df99d
  },
  {
    id: 'rpg',
    slot: 5,
    name: 'RPG-7 Roketatar',
    shortName: 'Roketatar',
    fireRate: 0.75,
    damage: 180,
    spread: 0.008,
    pellets: 1,
    range: 140,
    magSize: 1,
    reloadTime: 1.85,
    auto: false,
    isRocket: true,
    rocketSpeed: 42,
    blastRadius: 12.5,
    color: 0xff3b5c
  }
];

/**
 * 5-Weapon Combat System:
 * - Procedural 3D held weapon models mounted to player's right arm
 * - Hitscan ballistics (Pistol, SMG, Shotgun, Assault Rifle) & 3D Rocket projectiles (RPG-7)
 * - Pooled bullet tracers, muzzle flash light, and explosion fireball/shockwaves
 */
export class WeaponSystem {
  constructor(engine, worldGrid, vehicleManager, pedestrianAI, wantedSystem, audioEngine, camRig) {
    this.engine = engine;
    this.worldGrid = worldGrid;
    this.vehicleManager = vehicleManager;
    this.pedestrianAI = pedestrianAI;
    this.wantedSystem = wantedSystem;
    this.audio = audioEngine;
    this.camRig = camRig;

    this.activeIndex = 0;
    this.ammoInMag = WEAPONS.map((w) => w.magSize);
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this._wasFiring = false;
    this._muzzleTimer = 0;

    this.weaponModels = [];
    this.muzzleFlash = null;
    this.muzzlePointLight = null;

    this.rockets = [];
    this.explosions = [];
    this.onHitFeedback = null;
    this._camDir = new THREE.Vector3();
    this._origin = new THREE.Vector3();
    this._aimTarget = new THREE.Vector3();
    this._baseDir = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._toEntity = new THREE.Vector3();
    this._endPoint = new THREE.Vector3();
    this._mid = new THREE.Vector3();
    this._rocketDir = new THREE.Vector3();
    this._initPools();
  }

  _initPools() {
    const track = (r) => this.engine.trackDisposable(r);

    // Pooled Bullet Tracers
    this.maxTracers = 48;
    this.tracers = [];
    const tracerGeo = track(new THREE.BoxGeometry(0.035, 0.035, 1.0));
    const tracerMat = track(new THREE.MeshBasicMaterial({ color: 0xffe484 }));
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, this.maxTracers);
    this.tracerMesh.frustumCulled = false;
    this._dummy = new THREE.Object3D();
    this._dummy.scale.set(0, 0, 0);
    this._dummy.updateMatrix();
    for (let i = 0; i < this.maxTracers; i++) {
      this.tracerMesh.setMatrixAt(i, this._dummy.matrix);
      this.tracers.push({ active: false, life: 0, start: new THREE.Vector3(), end: new THREE.Vector3() });
    }
    this.engine.scene.add(this.tracerMesh);

    // Pooled Explosion Fireballs + Shockwave Rings
    const expGeo = track(new THREE.SphereGeometry(1, 14, 12));
    const ringGeo = track(new THREE.RingGeometry(0.75, 1.0, 24));
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = track(new THREE.MeshBasicMaterial({
        color: 0xff7b29,
        transparent: true,
        opacity: 0,
        depthWrite: false
      }));
      const mesh = new THREE.Mesh(expGeo, mat);
      mesh.visible = false;
      this.engine.scene.add(mesh);

      const ringMat = track(new THREE.MeshBasicMaterial({
        color: 0xffd27d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      }));
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.visible = false;
      this.engine.scene.add(ringMesh);

      this.explosions.push({ active: false, life: 0, maxLife: 0.6, mesh, mat, ringMesh, ringMat });
    }

    // Explosion flash dynamic light
    this.explosionLight = new THREE.PointLight(0xff8c33, 0, 32, 1.6);
    this.engine.scene.add(this.explosionLight);
    this._explosionLightTimer = 0;

    // Muzzle Flash sprite + dynamic light
    this.muzzlePointLight = new THREE.PointLight(0xffbe55, 0, 12, 2);
    this.engine.scene.add(this.muzzlePointLight);

    // Rocket Projectile Shared Mesh Template
    this.rocketGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 8));
    this.rocketGeo.rotateX(Math.PI / 2);
    this.rocketMat = track(new THREE.MeshStandardMaterial({
      color: 0x3b4d2b,
      emissive: new THREE.Color(0xff5a1f),
      emissiveIntensity: 1.5
    }));
  }

  attachToPlayer(player) {
    const track = (r) => this.engine.trackDisposable(r);
    const mount = player.weaponMount;
    if (!mount) return;

    const darkGun = track(new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.38, metalness: 0.8 }));
    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x555e6b, roughness: 0.3, metalness: 0.9 }));
    const woodGrip = track(new THREE.MeshStandardMaterial({ color: 0x5e3b24, roughness: 0.72 }));
    const oliveMat = track(new THREE.MeshStandardMaterial({ color: 0x3d4d2c, roughness: 0.65, metalness: 0.3 }));

    // 0: Pistol
    const pistol = new THREE.Group();
    const pSlide = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.07, 0.28)), darkGun);
    pSlide.position.set(0, 0.04, 0.1);
    const pGrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.14, 0.07)), darkGun);
    pGrip.position.set(0, -0.04, 0.01);
    pGrip.rotation.x = 0.22;
    pistol.add(pSlide, pGrip);

    // 1: SMG
    const smg = new THREE.Group();
    const sBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.1, 0.36)), darkGun);
    sBody.position.set(0, 0.04, 0.14);
    const sBarrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 8)), steelMat);
    sBarrel.rotation.x = Math.PI / 2;
    sBarrel.position.set(0, 0.05, 0.38);
    const sMag = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.22, 0.06)), darkGun);
    sMag.position.set(0, -0.09, 0.14);
    smg.add(sBody, sBarrel, sMag);

    // 2: Shotgun
    const shotgun = new THREE.Group();
    const shBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.09, 0.48)), darkGun);
    shBody.position.set(0, 0.04, 0.18);
    const shBarrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8)), steelMat);
    shBarrel.rotation.x = Math.PI / 2;
    shBarrel.position.set(0, 0.06, 0.42);
    const shPump = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.06, 0.2)), woodGrip);
    shPump.position.set(0, 0.01, 0.44);
    const shStock = new THREE.Mesh(track(new THREE.BoxGeometry(0.065, 0.11, 0.24)), woodGrip);
    shStock.position.set(0, 0.01, -0.14);
    shotgun.add(shBody, shBarrel, shPump, shStock);

    // 3: Assault Rifle
    const rifle = new THREE.Group();
    const rBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.1, 0.52)), darkGun);
    rBody.position.set(0, 0.04, 0.18);
    const rBarrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 8)), steelMat);
    rBarrel.rotation.x = Math.PI / 2;
    rBarrel.position.set(0, 0.05, 0.56);
    const rMag = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.2, 0.07)), steelMat);
    rMag.position.set(0, -0.08, 0.24);
    rMag.rotation.x = -0.2;
    const rScope = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.05, 0.16)), darkGun);
    rScope.position.set(0, 0.12, 0.15);
    rifle.add(rBody, rBarrel, rMag, rScope);

    // 4: RPG-7
    const rpg = new THREE.Group();
    const tube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 10)), oliveMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.08, 0.22);
    const warhead = new THREE.Mesh(track(new THREE.ConeGeometry(0.095, 0.28, 10)), darkGun);
    warhead.rotation.x = Math.PI / 2;
    warhead.position.set(0, 0.08, 0.92);
    rpg.add(tube, warhead);

    this.weaponModels = [pistol, smg, shotgun, rifle, rpg];
    this.weaponModels.forEach((m, idx) => {
      m.visible = idx === this.activeIndex;
      mount.add(m);
    });

    // Muzzle flash cone attached to mount
    const flashGeo = track(new THREE.ConeGeometry(0.11, 0.34, 6));
    flashGeo.rotateX(Math.PI / 2);
    const flashMat = track(new THREE.MeshBasicMaterial({
      color: 0xffd56b,
      transparent: true,
      opacity: 0.9
    }));
    this.muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlash.visible = false;
    mount.add(this.muzzleFlash);
  }

  getActiveWeapon() {
    return WEAPONS[this.activeIndex];
  }

  selectWeapon(index) {
    const next = ((index % WEAPONS.length) + WEAPONS.length) % WEAPONS.length;
    if (next === this.activeIndex) return;
    this.activeIndex = next;
    this.reloadTimer = 0;
    this.weaponModels.forEach((m, i) => { m.visible = i === next; });
  }

  cycleWeapon(delta = 1) {
    this.selectWeapon(this.activeIndex + delta);
  }

  startReload() {
    const w = this.getActiveWeapon();
    if (this.reloadTimer > 0 || this.ammoInMag[this.activeIndex] >= w.magSize) return;
    this.reloadTimer = w.reloadTime;
    this.audio.playReload();
  }

  _spawnTracer(start, end) {
    for (let i = 0; i < this.maxTracers; i++) {
      const t = this.tracers[i];
      if (!t.active) {
        t.active = true;
        t.life = 0.085;
        t.start.copy(start);
        t.end.copy(end);
        return;
      }
    }
  }

  /**
   * Triggers a full explosion at `pos` with radial damage to NPCs and vehicles.
   * `sourceVehicle` is skipped to prevent self-recursion during vehicle detonations.
   */
  triggerExplosion(pos, radius = 12.0, sourceVehicle = null) {
    this.audio.playExplosion();
    this.camRig.addShake(0.62);
    this.vehicleManager.emitSparks(pos, 26);
    this.vehicleManager.emitFire(pos, 12, 1.6);
    this.vehicleManager.emitSmoke(pos, 10, 1.5, 3.2);
    this.pedestrianAI.triggerPanicNear(pos, 34);

    this.explosionLight.position.set(pos.x, pos.y + 1.4, pos.z);
    this.explosionLight.intensity = 28;
    this._explosionLightTimer = 0.28;

    for (let i = 0; i < this.explosions.length; i++) {
      const e = this.explosions[i];
      if (!e.active) {
        e.active = true;
        e.life = e.maxLife;
        e.mesh.position.copy(pos);
        e.mesh.visible = true;
        e.mesh.scale.setScalar(1.3);
        e.mat.opacity = 0.94;

        e.ringMesh.position.set(pos.x, Math.max(0.22, pos.y + 0.12), pos.z);
        e.ringMesh.visible = true;
        e.ringMesh.scale.setScalar(1.0);
        e.ringMat.opacity = 0.88;
        break;
      }
    }

    // Blast force & damage to nearby vehicles (triggers staggered chain explosions!)
    let hitVehicles = 0;
    let destroyedVehicles = 0;
    for (let i = 0; i < this.vehicleManager.vehicles.length; i++) {
      const v = this.vehicleManager.vehicles[i];
      if (v === sourceVehicle || v.isDestroyed) continue;
      const dx = v.position.x - pos.x;
      const dz = v.position.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius) {
        hitVehicles++;
        const falloff = Math.max(0.18, 1 - dist / radius);
        const nx = dist > 0.1 ? dx / dist : 1;
        const nz = dist > 0.1 ? dz / dist : 0;
        const force = falloff * 26;
        v.velocity.x += nx * force;
        v.velocity.z += nz * force;
        const destroyed = this.vehicleManager.damageVehicle(
          v,
          falloff * 235,
          v.position,
          null,
          true
        );
        if (destroyed) destroyedVehicles++;
      }
    }

    // Blast damage & knockback to nearby pedestrians
    const pedResult = this.pedestrianAI.applyExplosion(pos, radius, 195);

    if (!sourceVehicle) {
      const hasCasualties = pedResult.hitCount > 0 || hitVehicles > 0;
      this.wantedSystem.addCrime(
        pedResult.killCount > 0 || destroyedVehicles > 0 ? 2.4 : hasCasualties ? 1.8 : 1.3,
        'PATLAMA / ROKET SALDIRISI'
      );
      if (hasCasualties && this.onHitFeedback) {
        this.onHitFeedback(pedResult.killCount > 0 || destroyedVehicles > 0);
      }
    }
  }

  _computeCrosshairTarget(origin, camDir, maxRange) {
    const camPos = this.engine.camera.position;
    const minFromCam = camPos.distanceTo(origin) + 0.4;
    const totalRange = minFromCam + maxRange;

    const staticHit = this.worldGrid.raycastStatic(camPos, camDir, totalRange);
    let bestDist = staticHit.hit && staticHit.distance > minFromCam ? staticHit.distance : totalRange;

    for (let vi = 0; vi < this.vehicleManager.vehicles.length; vi++) {
      const v = this.vehicleManager.vehicles[vi];
      this._toEntity.set(
        v.position.x - camPos.x,
        v.position.y + v.spec.height * 0.48 - camPos.y,
        v.position.z - camPos.z
      );
      const proj = this._toEntity.dot(camDir);
      if (proj > minFromCam && proj < bestDist) {
        const perpSq = this._toEntity.lengthSq() - proj * proj;
        if (perpSq < v.radius * v.radius * 1.25) {
          bestDist = proj;
        }
      }
    }

    for (let pi = 0; pi < this.pedestrianAI.peds.length; pi++) {
      const ped = this.pedestrianAI.peds[pi];
      if (!ped.alive) continue;
      this._toEntity.set(
        ped.root.position.x - camPos.x,
        ped.root.position.y + 0.98 - camPos.y,
        ped.root.position.z - camPos.z
      );
      const proj = this._toEntity.dot(camDir);
      if (proj > minFromCam && proj < bestDist) {
        const perpSq = this._toEntity.lengthSq() - proj * proj;
        if (perpSq < 0.24) {
          bestDist = proj;
        }
      }
    }

    return this._aimTarget.copy(camPos).addScaledVector(camDir, bestDist);
  }

  _fire(player, camYaw, camPitch) {
    const w = this.getActiveWeapon();
    if (this.ammoInMag[this.activeIndex] <= 0) {
      this.startReload();
      return;
    }

    this.ammoInMag[this.activeIndex]--;
    this.fireCooldown = 1 / w.fireRate;
    player.triggerAim(camYaw);

    this.audio.playWeaponShot(w.id);
    this.camRig.addShake(w.id === 'rpg' ? 0.25 : w.id === 'shotgun' ? 0.16 : 0.045);

    // Muzzle flash
    this._muzzleTimer = 0.06;
    if (this.muzzleFlash) {
      const zOff = w.id === 'rpg' ? 1.05 : w.id === 'rifle' ? 0.8 : w.id === 'shotgun' ? 0.74 : 0.35;
      this.muzzleFlash.position.set(0, 0.06, zOff);
      this.muzzleFlash.visible = true;
    }

    const fwdX = -Math.sin(camYaw) * Math.cos(camPitch);
    const fwdY = -Math.sin(camPitch);
    const fwdZ = -Math.cos(camYaw) * Math.cos(camPitch);
    const camDir = this._camDir.set(fwdX, fwdY, fwdZ).normalize();

    const origin = this._origin.set(
      player.position.x + Math.cos(camYaw) * 0.34,
      player.position.y + 1.42,
      player.position.z - Math.sin(camYaw) * 0.34
    ).addScaledVector(camDir, 0.65);

    const aimTarget = this._computeCrosshairTarget(origin, camDir, w.range);
    const baseDir = this._baseDir.copy(aimTarget).sub(origin);
    if (baseDir.lengthSq() < 0.01) baseDir.copy(camDir);
    baseDir.normalize();

    this.muzzlePointLight.position.copy(origin);
    this.muzzlePointLight.intensity = 7.5;

    if (w.isRocket) {
      const mesh = new THREE.Mesh(this.rocketGeo, this.rocketMat);
      mesh.position.copy(origin);
      this._endPoint.copy(origin).add(baseDir);
      mesh.lookAt(this._endPoint);
      this.engine.scene.add(mesh);
      this.rockets.push({
        mesh,
        pos: origin.clone(),
        vel: baseDir.clone().multiplyScalar(w.rocketSpeed),
        life: 3.4,
        blastRadius: w.blastRadius
      });
      if (this.ammoInMag[this.activeIndex] === 0) {
        this.startReload();
      }
      return;
    }

    // Hitscan pellets
    let anyCrime = false;
    let hitAnyTarget = false;
    let criticalHit = false;

    for (let p = 0; p < w.pellets; p++) {
      const dir = this._dir.copy(baseDir);
      dir.x += (Math.random() - 0.5) * w.spread;
      dir.y += (Math.random() - 0.5) * w.spread * 0.7;
      dir.z += (Math.random() - 0.5) * w.spread;
      dir.normalize();

      const staticHit = this.worldGrid.raycastStatic(origin, dir, w.range);
      let bestDist = staticHit.distance;
      let hitTarget = staticHit.hit ? 'static' : null;
      let hitObj = null;

      // Check vehicle intersection (sphere proxy around body center)
      for (let vi = 0; vi < this.vehicleManager.vehicles.length; vi++) {
        const v = this.vehicleManager.vehicles[vi];
        this._toEntity.set(
          v.position.x - origin.x,
          v.position.y + v.spec.height * 0.48 - origin.y,
          v.position.z - origin.z
        );
        const proj = this._toEntity.dot(dir);
        if (proj > 0 && proj < bestDist) {
          const perpSq = this._toEntity.lengthSq() - proj * proj;
          if (perpSq < v.radius * v.radius * 1.25) {
            bestDist = proj;
            hitTarget = 'vehicle';
            hitObj = v;
          }
        }
      }

      // Check alive pedestrian intersection
      for (let pi = 0; pi < this.pedestrianAI.peds.length; pi++) {
        const ped = this.pedestrianAI.peds[pi];
        if (!ped.alive) continue;
        this._toEntity.set(
          ped.root.position.x - origin.x,
          ped.root.position.y + 0.98 - origin.y,
          ped.root.position.z - origin.z
        );
        const proj = this._toEntity.dot(dir);
        if (proj > 0 && proj < bestDist) {
          const perpSq = this._toEntity.lengthSq() - proj * proj;
          if (perpSq < 0.24) {
            bestDist = proj;
            hitTarget = 'ped';
            hitObj = ped;
          }
        }
      }

      const endPoint = this._endPoint.copy(origin).addScaledVector(dir, bestDist);
      this._spawnTracer(origin, endPoint);

      if (hitTarget === 'vehicle' && hitObj) {
        this.audio.playImpact(true);
        if (!hitObj.isDestroyed) {
          const destroyed = this.vehicleManager.damageVehicle(hitObj, w.damage, endPoint, dir, false);
          hitAnyTarget = true;
          if (destroyed) criticalHit = true;
          anyCrime = true;
        } else {
          this.vehicleManager.emitSparks(endPoint, 4);
        }
      } else if (hitTarget === 'ped' && hitObj) {
        const killed = this.pedestrianAI.damagePed(hitObj, w.damage, dir, w.id === 'shotgun' ? 8.5 : 4.2);
        this.audio.playImpact(false);
        this.pedestrianAI.triggerPanicNear(endPoint, 24);
        hitAnyTarget = true;
        if (killed) criticalHit = true;
        anyCrime = true;
      } else if (hitTarget === 'static') {
        this.vehicleManager.emitSparks(endPoint, 3);
      }
    }

    if (hitAnyTarget && this.onHitFeedback) {
      this.onHitFeedback(criticalHit);
    }

    if (anyCrime) {
      this.wantedSystem.addCrime(criticalHit ? 1.4 : 0.8, criticalHit ? 'ÖLÜMCÜL SALDIRI' : 'SİLAHLI SALDIRI');
    } else {
      this.pedestrianAI.triggerPanicNear(player.position, 22);
    }

    if (this.ammoInMag[this.activeIndex] === 0) {
      this.startReload();
    }
  }

  update(dt, input, player, camYaw, camPitch) {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (this._muzzleTimer > 0) {
      this._muzzleTimer -= dt;
      if (this._muzzleTimer <= 0) {
        if (this.muzzleFlash) this.muzzleFlash.visible = false;
        this.muzzlePointLight.intensity = 0;
      }
    }

    // Weapon switching (1-5 or scroll wheel)
    for (let s = 1; s <= 5; s++) {
      if (input.consumeJustPressed(`Digit${s}`)) {
        this.selectWeapon(s - 1);
      }
    }
    const wheelDelta = input.consumeWeaponWheel();
    if (wheelDelta !== 0) {
      this.cycleWeapon(wheelDelta);
    }
    if (input.consumeJustPressed('KeyR')) {
      this.startReload();
    }

    // Reload timer
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this.ammoInMag[this.activeIndex] = this.getActiveWeapon().magSize;
      }
    }

    // Firing when on foot
    const firing = !player.inVehicle && input.isFiring();
    const w = this.getActiveWeapon();
    if (firing && this.fireCooldown <= 0 && this.reloadTimer <= 0) {
      if (w.auto || !this._wasFiring) {
        this._fire(player, camYaw, camPitch);
      }
    }
    this._wasFiring = firing;

    if (this._explosionLightTimer > 0) {
      this._explosionLightTimer -= dt;
      if (this._explosionLightTimer <= 0) {
        this.explosionLight.intensity = 0;
      } else {
        this.explosionLight.intensity = (this._explosionLightTimer / 0.28) * 28;
      }
    }

    // Update Rocket Projectiles
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      const stepDist = r.vel.length() * dt;
      this._rocketDir.copy(r.vel).normalize();
      const staticHit = this.worldGrid.raycastStatic(r.pos, this._rocketDir, stepDist + 0.4);
      let detonated = staticHit.hit || r.life <= 0;

      if (!detonated) {
        r.pos.addScaledVector(r.vel, dt);
        r.mesh.position.copy(r.pos);
        for (let vi = 0; vi < this.vehicleManager.vehicles.length; vi++) {
          const v = this.vehicleManager.vehicles[vi];
          const dx = v.position.x - r.pos.x;
          const dy = (v.position.y + v.spec.height * 0.45) - r.pos.y;
          const dz = v.position.z - r.pos.z;
          if (Math.hypot(dx, dy, dz) < v.radius + 0.75) {
            detonated = true;
            break;
          }
        }
        if (!detonated) {
          for (let pi = 0; pi < this.pedestrianAI.peds.length; pi++) {
            const p = this.pedestrianAI.peds[pi];
            if (!p.alive) continue;
            const dx = p.root.position.x - r.pos.x;
            const dz = p.root.position.z - r.pos.z;
            if (Math.hypot(dx, dz) < 1.05 && Math.abs((p.root.position.y + 0.95) - r.pos.y) < 1.25) {
              detonated = true;
              break;
            }
          }
        }
      }

      if (detonated) {
        this.triggerExplosion(r.pos.clone(), r.blastRadius, null);
        this.engine.scene.remove(r.mesh);
        this.rockets.splice(i, 1);
      }
    }

    // Update Tracers InstancedMesh
    let tracerDirty = false;
    for (let i = 0; i < this.maxTracers; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      tracerDirty = true;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      this._mid.copy(t.start).lerp(t.end, 0.5);
      const len = t.start.distanceTo(t.end);
      this._dummy.position.copy(this._mid);
      this._dummy.lookAt(t.end);
      this._dummy.scale.set(1, 1, Math.max(0.2, len));
      this._dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (tracerDirty) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
    }

    // Update Explosions
    for (let i = 0; i < this.explosions.length; i++) {
      const e = this.explosions[i];
      if (!e.active) continue;
      e.life -= dt;
      if (e.life <= 0) {
        e.active = false;
        e.mesh.visible = false;
        e.ringMesh.visible = false;
        continue;
      }
      const p = 1 - e.life / e.maxLife;
      e.mesh.scale.setScalar(1.3 + p * 9.8);
      e.mat.opacity = (1 - p) * 0.88;
      e.ringMesh.scale.setScalar(1.0 + p * 12.5);
      e.ringMat.opacity = (1 - p) * 0.78;
    }
  }
}
