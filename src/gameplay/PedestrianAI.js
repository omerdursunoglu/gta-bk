import * as THREE from 'three/webgpu';

const PED_WALK = 'WALK';
const PED_PHONE = 'PHONE';
const PED_WINDOW = 'WINDOW';
const PED_PANIC = 'PANIC';

/**
 * Smart Pedestrian NPC AI with State Machine:
 * - Walks sidewalks & Baki Binasi courtyard
 * - Pauses to check glowing smartphones or browse shopfronts
 * - Panics and sprints away when a fast car approaches, horn sounds, or crash occurs!
 */
export class PedestrianAI {
  constructor(engine, worldGrid) {
    this.engine = engine;
    this.worldGrid = worldGrid;
    this.peds = [];

    this._initSharedAssets();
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
    this.skinMat = track(new THREE.MeshStandardMaterial({ color: 0xdba884, roughness: 0.7 }));
    this.pantsMat = track(new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.8 }));
    this.shirtColors = [0xe84855, 0x3185fc, 0xf9dc5c, 0x4bb543, 0x9b5de5, 0xf4f1de, 0xff7b54];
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
      root.position.set(sx, 0.08, sz);

      const shirtMat = track(new THREE.MeshStandardMaterial({
        color: this.shirtColors[i % this.shirtColors.length],
        roughness: 0.72
      }));

      const torso = new THREE.Mesh(this.torsoGeo, shirtMat);
      torso.position.y = 1.05;
      torso.castShadow = true;

      const head = new THREE.Mesh(this.headGeo, this.skinMat);
      head.position.y = 1.5;
      head.castShadow = true;

      const lLegP = new THREE.Group(); lLegP.position.set(-0.11, 0.75, 0);
      const lLeg = new THREE.Mesh(this.limbGeo, this.pantsMat); lLeg.position.y = -0.3; lLeg.castShadow = true;
      lLegP.add(lLeg);

      const rLegP = new THREE.Group(); rLegP.position.set(0.11, 0.75, 0);
      const rLeg = new THREE.Mesh(this.limbGeo, this.pantsMat); rLeg.position.y = -0.3; rLeg.castShadow = true;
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
        hitCooldown: 0
      });
    }
  }

  triggerPanicNear(pos, radius = 16) {
    const r2 = radius * radius;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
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

  update(dt, player, vehicleManager, onHitPedestrian) {
    const playerCar = player.inVehicle;
    const hornActive = playerCar && player._hornPressed;

    if (hornActive) {
      this.triggerPanicNear(playerCar.position, 17);
    }

    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      p.hitCooldown = Math.max(0, p.hitCooldown - dt);

      // Check proximity to fast moving cars (panic & bump detection)
      for (let vIdx = 0; vIdx < vehicleManager.vehicles.length; vIdx++) {
        const v = vehicleManager.vehicles[vIdx];
        const spd = Math.abs(v.forwardSpeed);
        if (spd < 3.5) continue;

        const dx = p.root.position.x - v.position.x;
        const dz = p.root.position.z - v.position.z;
        const d2 = dx * dx + dz * dz;

        if (d2 < (v.radius + 0.55) * (v.radius + 0.55) && p.hitCooldown <= 0) {
          p.hitCooldown = 2.0;
          p.state = PED_PANIC;
          p.panicTimer = 6.0;
          p.fleeDir.set(dx, 0, dz).normalize();
          p.root.position.addScaledVector(p.fleeDir, 1.4);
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
