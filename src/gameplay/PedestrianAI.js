import * as THREE from 'three/webgpu';

const PED_WALK = 'WALK';
const PED_PHONE = 'PHONE';
const PED_WINDOW = 'WINDOW';
const PED_PANIC = 'PANIC';
const PED_DEAD = 'DEAD';

/**
 * Smart Pedestrian NPC AI with State Machine:
 * - Walks sidewalks & Baki Binasi courtyard
 * - Pauses to check glowing smartphones or browse shopfronts
 * - Panics and sprints away when a fast car approaches, horn sounds, or shots ring out
 * - Takes weapon/explosion/crash damage with hit particles, collapse animation, and respawn
 */
export class PedestrianAI {
  constructor(engine, worldGrid) {
    this.engine = engine;
    this.worldGrid = worldGrid;
    this.peds = [];

    this._initSharedAssets();
    this._initHitParticlePool();
    this._spawnPedestrians();
  }

  _initSharedAssets() {
    const track = (r) => this.engine.trackDisposable(r);
    this.torsoGeo = track(new THREE.BoxGeometry(0.42, 0.56, 0.22));
    this.headGeo = track(new THREE.BoxGeometry(0.24, 0.26, 0.24));
    this.limbGeo = track(new THREE.BoxGeometry(0.14, 0.58, 0.15));
    this.phoneGeo = track(new THREE.BoxGeometry(0.07, 0.13, 0.02));
    this.phoneMat = track(new THREE.MeshStandardMaterial({
      color: 0xa6f4ff,
      emissive: new THREE.Color(0x5ae2ff),
      emissiveIntensity: 2.2
    }));
    this._tempVec = new THREE.Vector3();
    this.skinMat = track(new THREE.MeshStandardMaterial({ color: 0xdba884, roughness: 0.7 }));
    this.pantsMat = track(new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.8 }));
    this.shirtColors = [0xe84855, 0x3185fc, 0xf9dc5c, 0x4bb543, 0x9b5de5, 0xf4f1de, 0xff7b54];
    this.shirtMats = this.shirtColors.map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 })));
  }

  _initHitParticlePool() {
    const track = (r) => this.engine.trackDisposable(r);
    this.maxBlood = 64;
    this.bloodParticles = [];
    const geo = track(new THREE.BoxGeometry(0.09, 0.09, 0.09));
    const mat = track(new THREE.MeshBasicMaterial({ color: 0xd91e36 }));
    this.bloodMesh = new THREE.InstancedMesh(geo, mat, this.maxBlood);
    this.bloodMesh.frustumCulled = false;
    this._bloodDummy = new THREE.Object3D();
    this._bloodDummy.scale.set(0, 0, 0);
    this._bloodDummy.updateMatrix();
    for (let i = 0; i < this.maxBlood; i++) {
      this.bloodMesh.setMatrixAt(i, this._bloodDummy.matrix);
      this.bloodParticles.push({
        active: false,
        life: 0,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3()
      });
    }
    this.engine.scene.add(this.bloodMesh);
  }

  _emitHitParticles(pos, count = 8) {
    let spawned = 0;
    for (let i = 0; i < this.maxBlood && spawned < count; i++) {
      const b = this.bloodParticles[i];
      if (!b.active) {
        b.active = true;
        b.life = 0.35 + Math.random() * 0.25;
        b.pos.copy(pos);
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.8 + Math.random() * 4.2;
        b.vel.set(Math.cos(ang) * spd, 1.5 + Math.random() * 3.0, Math.sin(ang) * spd);
        spawned++;
      }
    }
  }

  _spawnPedestrians() {
    const track = (r) => this.engine.trackDisposable(r);

    // Sidewalk & courtyard patrol zones
    const zones = [
      { x: -18, z: 34, axis: 'x', min: -35, max: 35 },
      { x: 10, z: 34, axis: 'x', min: -35, max: 35 },
      { x: -24, z: 53.5, axis: 'x', min: -120, max: 120 },
      { x: 35, z: 53.5, axis: 'x', min: -120, max: 120 },
      { x: -45, z: 34.5, axis: 'x', min: -130, max: 130 },
      { x: 60, z: 34.5, axis: 'x', min: -130, max: 130 },
      { x: -69.5, z: 10, axis: 'z', min: -60, max: 135 },
      { x: 69.5, z: 20, axis: 'z', min: -60, max: 135 },
      { x: -20, z: 139.5, axis: 'x', min: -130, max: 130 },
      { x: 40, z: 155, axis: 'x', min: -150, max: 150 }
    ];

    for (let i = 0; i < 28; i++) {
      const zDef = zones[i % zones.length];
      const offset = (i / 28 - 0.5) * 35;
      const sx = zDef.axis === 'x' ? THREE.MathUtils.clamp(zDef.x + offset, zDef.min, zDef.max) : zDef.x;
      const sz = zDef.axis === 'z' ? THREE.MathUtils.clamp(zDef.z + offset, zDef.min, zDef.max) : zDef.z;

      const root = new THREE.Group();
      root.rotation.order = 'YXZ';
      root.position.set(sx, 0.08, sz);

      const shirtMat = this.shirtMats[i % this.shirtMats.length];

      const torso = new THREE.Mesh(this.torsoGeo, shirtMat);
      torso.position.y = 1.05;
      torso.castShadow = true;

      const head = new THREE.Mesh(this.headGeo, this.skinMat);
      head.position.y = 1.5;

      const lLegP = new THREE.Group(); lLegP.position.set(-0.11, 0.75, 0);
      const lLeg = new THREE.Mesh(this.limbGeo, this.pantsMat); lLeg.position.y = -0.3;
      lLegP.add(lLeg);

      const rLegP = new THREE.Group(); rLegP.position.set(0.11, 0.75, 0);
      const rLeg = new THREE.Mesh(this.limbGeo, this.pantsMat); rLeg.position.y = -0.3;
      rLegP.add(rLeg);

      const lArmP = new THREE.Group(); lArmP.position.set(-0.29, 1.3, 0);
      const lArm = new THREE.Mesh(this.limbGeo, shirtMat); lArm.position.y = -0.25;
      lArmP.add(lArm);

      const rArmP = new THREE.Group(); rArmP.position.set(0.29, 1.3, 0);
      const rArm = new THREE.Mesh(this.limbGeo, shirtMat); rArm.position.y = -0.25;
      const phone = new THREE.Mesh(this.phoneGeo, this.phoneMat);
      phone.position.set(0, -0.52, 0.1);
      phone.visible = false;
      rArmP.add(rArm, phone);

      root.add(torso, head, lLegP, rLegP, lArmP, rArmP);
      this.engine.scene.add(root);

      const dir = i % 2 === 0 ? 1 : -1;
      this.peds.push({
        root, lLegP, rLegP, lArmP, rArmP, phone,
        zone: zDef,
        dir,
        yaw: zDef.axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI),
        state: PED_WALK,
        stateTimer: 3 + Math.random() * 8,
        panicTimer: 0,
        fleeDir: new THREE.Vector3(),
        phase: Math.random() * 6.28,
        hitCooldown: 0,
        maxHp: 100,
        hp: 100,
        alive: true,
        deadTimer: 0,
        fallPitch: 0,
        fallDir: 1,
        knockbackVel: new THREE.Vector3()
      });
    }
  }

  /**
   * Applies damage to a pedestrian NPC. Returns true if the hit killed the NPC.
   */
  damagePed(ped, amount, hitDir = null, impulse = 4.5) {
    if (!ped || !ped.alive) return false;

    ped.hp -= amount;
    this._tempVec.set(ped.root.position.x, ped.root.position.y + 1.08, ped.root.position.z);
    this._emitHitParticles(
      this._tempVec,
      amount >= 50 ? 12 : 7
    );

    if (hitDir) {
      const len = Math.hypot(hitDir.x, hitDir.z) || 1;
      const nx = hitDir.x / len;
      const nz = hitDir.z / len;
      ped.knockbackVel.x += nx * impulse;
      ped.knockbackVel.z += nz * impulse;
      ped.fleeDir.set(nx, 0, nz);
    } else if (ped.fleeDir.lengthSq() < 0.01) {
      ped.fleeDir.set(1, 0, 0);
    }

    if (ped.hp <= 0) {
      ped.hp = 0;
      ped.alive = false;
      ped.state = PED_DEAD;
      ped.deadTimer = 14.0;
      ped.phone.visible = false;
      ped.fallPitch = 0;
      ped.fallDir = Math.random() > 0.35 ? -1 : 1;
      if (hitDir) {
        // Face toward or away from shot naturally when collapsing
        ped.yaw = Math.atan2(-ped.fleeDir.x, -ped.fleeDir.z);
      }
      return true;
    }

    ped.state = PED_PANIC;
    ped.panicTimer = 5.5 + Math.random() * 2.5;
    return false;
  }

  /**
   * Applies radial explosion damage and knockback to nearby alive pedestrians.
   */
  applyExplosion(pos, radius, maxDamage = 190) {
    let hitCount = 0;
    let killCount = 0;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (!p.alive) continue;
      const dx = p.root.position.x - pos.x;
      const dz = p.root.position.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius) {
        hitCount++;
        const falloff = Math.max(0.15, 1 - dist / radius);
        const dir = new THREE.Vector3(dx, 0, dz);
        if (dir.lengthSq() < 0.001) dir.set(1, 0, 0);
        const killed = this.damagePed(p, maxDamage * falloff, dir, 13 * falloff);
        if (killed) killCount++;
      }
    }
    return { hitCount, killCount };
  }

  triggerPanicNear(pos, radius = 16) {
    const r2 = radius * radius;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (!p.alive) continue;
      const dx = p.root.position.x - pos.x;
      const dz = p.root.position.z - pos.z;
      if (dx * dx + dz * dz < r2) {
        p.state = PED_PANIC;
        p.panicTimer = 4.0 + Math.random() * 2.5;
        p.fleeDir.set(dx, 0, dz).normalize();
        if (p.fleeDir.lengthSq() < 0.01) p.fleeDir.set(1, 0, 0);
      }
    }
  }

  _respawnPed(p, playerPos) {
    const zDef = p.zone;
    let sx = zDef.x;
    let sz = zDef.z;
    for (let attempt = 0; attempt < 5; attempt++) {
      const t = Math.random();
      const coord = THREE.MathUtils.lerp(zDef.min, zDef.max, t);
      sx = zDef.axis === 'x' ? coord : zDef.x;
      sz = zDef.axis === 'z' ? coord : zDef.z;
      if (!playerPos || Math.hypot(sx - playerPos.x, sz - playerPos.z) > 24) break;
    }

    p.hp = p.maxHp;
    p.alive = true;
    p.state = PED_WALK;
    p.stateTimer = 4 + Math.random() * 6;
    p.panicTimer = 0;
    p.fallPitch = 0;
    p.knockbackVel.set(0, 0, 0);
    p.root.position.set(sx, 0.08, sz);
    p.root.rotation.set(0, p.yaw, 0);
  }

  update(dt, player, vehicleManager, onHitPedestrian) {
    const playerCar = player.inVehicle;
    const hornActive = playerCar && player._hornPressed;

    if (hornActive) {
      this.triggerPanicNear(playerCar.position, 17);
    }

    // Update pooled hit blood particles
    let bloodDirty = false;
    for (let i = 0; i < this.maxBlood; i++) {
      const b = this.bloodParticles[i];
      if (!b.active) continue;
      bloodDirty = true;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        this._bloodDummy.scale.set(0, 0, 0);
        this._bloodDummy.updateMatrix();
        this.bloodMesh.setMatrixAt(i, this._bloodDummy.matrix);
        continue;
      }
      b.vel.y -= 15 * dt;
      b.pos.addScaledVector(b.vel, dt);
      if (b.pos.y < 0.08) {
        b.pos.y = 0.08;
        b.vel.set(0, 0, 0);
      }
      this._bloodDummy.position.copy(b.pos);
      const sc = Math.max(0.15, b.life * 2.0);
      this._bloodDummy.scale.set(sc, sc, sc);
      this._bloodDummy.updateMatrix();
      this.bloodMesh.setMatrixAt(i, this._bloodDummy.matrix);
    }
    if (bloodDirty) {
      this.bloodMesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      p.hitCooldown = Math.max(0, p.hitCooldown - dt);

      // Apply knockback impulse decay
      if (p.knockbackVel.lengthSq() > 0.02) {
        p.root.position.x += p.knockbackVel.x * dt;
        p.root.position.z += p.knockbackVel.z * dt;
        p.knockbackVel.multiplyScalar(Math.exp(-8.5 * dt));
        this.worldGrid.resolveCircleCollision(p.root.position, 0.38, 1.7);
      }

      if (!p.alive) {
        p.fallPitch = THREE.MathUtils.lerp(p.fallPitch, Math.PI * 0.48, Math.min(1, dt * 11));
        p.root.rotation.y = p.yaw;
        p.root.rotation.x = p.fallPitch * p.fallDir;
        p.root.position.y = THREE.MathUtils.lerp(p.root.position.y, 0.19, Math.min(1, dt * 10));
        p.lLegP.rotation.x = THREE.MathUtils.lerp(p.lLegP.rotation.x, 0.2, dt * 8);
        p.rLegP.rotation.x = THREE.MathUtils.lerp(p.rLegP.rotation.x, -0.15, dt * 8);
        p.lArmP.rotation.x = THREE.MathUtils.lerp(p.lArmP.rotation.x, -0.45, dt * 8);
        p.rArmP.rotation.x = THREE.MathUtils.lerp(p.rArmP.rotation.x, 0.35, dt * 8);

        p.deadTimer -= dt;
        if (p.deadTimer <= 0) {
          this._respawnPed(p, player.position);
        }
        continue;
      }

      // Check proximity to fast moving cars (panic & bump/run-over detection)
      for (let vIdx = 0; vIdx < vehicleManager.vehicles.length; vIdx++) {
        const v = vehicleManager.vehicles[vIdx];
        if (v.isDestroyed) continue;
        const spd = Math.abs(v.forwardSpeed);
        if (spd < 3.5) continue;

        const dx = p.root.position.x - v.position.x;
        const dz = p.root.position.z - v.position.z;
        const d2 = dx * dx + dz * dz;

        if (d2 < (v.radius + 0.55) * (v.radius + 0.55) && p.hitCooldown <= 0) {
          p.hitCooldown = 2.0;
          const away = new THREE.Vector3(dx, 0, dz).normalize();
          if (away.lengthSq() < 0.01) away.set(1, 0, 0);
          p.root.position.addScaledVector(away, 1.4);
          if (spd > 11.5) {
            this.damagePed(p, (spd - 7) * 7.5, away, spd * 0.55);
          } else {
            p.state = PED_PANIC;
            p.panicTimer = 6.0;
            p.fleeDir.copy(away);
          }
          if (v === playerCar && onHitPedestrian) {
            onHitPedestrian(p.root.position);
          }
          break;
        } else if (spd > 9.5 && d2 < 85 && p.state !== PED_PANIC) {
          p.state = PED_PANIC;
          p.panicTimer = 4.2;
          p.fleeDir.set(dx, 0, dz).normalize();
        }
      }

      if (!p.alive) continue;

      // State Machine transitions
      if (p.state === PED_PANIC) {
        p.panicTimer -= dt;
        const fleeSpd = 5.4;
        p.root.position.x += p.fleeDir.x * fleeSpd * dt;
        p.root.position.z += p.fleeDir.z * fleeSpd * dt;
        p.yaw = Math.atan2(p.fleeDir.x, p.fleeDir.z);
        this.worldGrid.resolveCircleCollision(p.root.position, 0.38, 1.7);

        p.phone.visible = false;
        p.phase += dt * 15;
        const sw = Math.sin(p.phase) * 0.85;
        p.lLegP.rotation.x = sw;
        p.rLegP.rotation.x = -sw;
        p.lArmP.rotation.x = -2.4 + sw * 0.3; // Arms raised in panic!
        p.rArmP.rotation.x = -2.4 - sw * 0.3;

        if (p.panicTimer <= 0) {
          p.state = PED_WALK;
          p.stateTimer = 4 + Math.random() * 6;
        }
      } else {
        p.stateTimer -= dt;
        if (p.stateTimer <= 0) {
          const r = Math.random();
          if (p.state === PED_WALK) {
            p.state = r < 0.5 ? PED_PHONE : PED_WINDOW;
            p.stateTimer = 3.0 + Math.random() * 3.5;
          } else {
            p.state = PED_WALK;
            p.stateTimer = 5.0 + Math.random() * 7.0;
          }
        }

        if (p.state === PED_WALK) {
          p.phone.visible = false;
          const spd = 1.65;
          if (p.zone.axis === 'x') {
            p.root.position.x += p.dir * spd * dt;
            if (p.root.position.x > p.zone.max) p.dir = -1;
            if (p.root.position.x < p.zone.min) p.dir = 1;
            p.yaw = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          } else {
            p.root.position.z += p.dir * spd * dt;
            if (p.root.position.z > p.zone.max) p.dir = -1;
            if (p.root.position.z < p.zone.min) p.dir = 1;
            p.yaw = p.dir > 0 ? 0 : Math.PI;
          }
          p.phase += dt * 6.2;
          const sw = Math.sin(p.phase) * 0.45;
          p.lLegP.rotation.x = sw;
          p.rLegP.rotation.x = -sw;
          p.lArmP.rotation.x = -sw * 0.7;
          p.rArmP.rotation.x = sw * 0.7;
        } else if (p.state === PED_PHONE) {
          p.phone.visible = true;
          p.lLegP.rotation.x = 0;
          p.rLegP.rotation.x = 0;
          p.lArmP.rotation.x = 0;
          p.rArmP.rotation.x = -0.95; // Holding phone up toward face
        } else {
          // Browsing storefront / looking around
          p.phone.visible = false;
          p.lLegP.rotation.x = 0;
          p.rLegP.rotation.x = 0;
          p.lArmP.rotation.x = 0;
          p.rArmP.rotation.x = 0;
          p.yaw += Math.sin(p.stateTimer * 1.2) * dt * 0.35;
        }
      }

      p.root.rotation.y = p.yaw;
    }
  }
}
