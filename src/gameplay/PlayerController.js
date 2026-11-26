import * as THREE from 'three/webgpu';

/**
 * Third-person articulated character controller with walk/run/jump physics,
 * smooth wall & vehicle collision resolution, and seamless vehicle entry/exit.
 */
export class PlayerController {
  constructor(engine, worldGrid) {
    this.engine = engine;
    this.worldGrid = worldGrid;

    // Spawn at courtyard plaza edge framing the full U-shaped Baki Binasi complex
    this.position = new THREE.Vector3(0, 0.18, 35);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI; // Facing north toward Baki Binasi initially, turns with input
    this.grounded = true;
    this.inVehicle = null;

    this.radius = 0.45;
    this.footSpeed = 0;
    this.sprinting = false;
    this._animPhase = 0;
    this._aimTimer = 0;
    this._aimYaw = Math.PI;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    this.weaponMount = new THREE.Group();
    this._buildCharacterMesh();
    this.engine.scene.add(this.group);

    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._moveDir = new THREE.Vector3();
  }

  _buildCharacterMesh() {
    const track = (r) => this.engine.trackDisposable(r);

    const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xdba783, roughness: 0.65 }));
    const jacketMat = track(new THREE.MeshStandardMaterial({ color: 0x1e96b8, roughness: 0.55 }));
    const shirtMat = track(new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.7 }));
    const pantsMat = track(new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.75 }));
    const hairMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1715, roughness: 0.85 }));
    const shoeMat = track(new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.6 }));

    this.bodyPivot = new THREE.Group();
    this.group.add(this.bodyPivot);

    // Legs
    const legGeo = track(new THREE.BoxGeometry(0.18, 0.76, 0.2));
    this.leftLegPivot = new THREE.Group();
    this.leftLegPivot.position.set(-0.12, 0.78, 0);
    const lLeg = new THREE.Mesh(legGeo, pantsMat);
    lLeg.position.y = -0.38;
    lLeg.castShadow = true;
    const lShoe = new THREE.Mesh(track(new THREE.BoxGeometry(0.19, 0.12, 0.28)), shoeMat);
    lShoe.position.set(0, -0.74, 0.04);
    this.leftLegPivot.add(lLeg, lShoe);

    this.rightLegPivot = new THREE.Group();
    this.rightLegPivot.position.set(0.12, 0.78, 0);
    const rLeg = new THREE.Mesh(legGeo, pantsMat);
    rLeg.position.y = -0.38;
    rLeg.castShadow = true;
    const rShoe = new THREE.Mesh(track(new THREE.BoxGeometry(0.19, 0.12, 0.28)), shoeMat);
    rShoe.position.set(0, -0.74, 0.04);
    this.rightLegPivot.add(rLeg, rShoe);

    // Torso
    const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.62, 0.25)), jacketMat);
    torso.position.y = 1.1;
    torso.castShadow = true;
    const innerShirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.56, 0.265)), shirtMat);
    innerShirt.position.set(0, 1.1, 0.01);

    // Head + Sunglasses
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.3, 0.28)), skinMat);
    head.position.y = 1.58;
    head.castShadow = true;
    const hair = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.12, 0.3)), hairMat);
    hair.position.set(0, 1.72, -0.01);
    const shades = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.26, 0.07, 0.06)),
      track(new THREE.MeshStandardMaterial({ color: 0x0b0e16, roughness: 0.15, metalness: 0.8 }))
    );
    shades.position.set(0, 1.6, 0.13);

    // Arms
    const armGeo = track(new THREE.BoxGeometry(0.14, 0.58, 0.15));
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.32, 1.36, 0);
    const lArm = new THREE.Mesh(armGeo, jacketMat);
    lArm.position.y = -0.26;
    lArm.castShadow = true;
    this.leftArmPivot.add(lArm);

    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.32, 1.36, 0);
    const rArm = new THREE.Mesh(armGeo, jacketMat);
    rArm.position.y = -0.26;
    rArm.castShadow = true;
    this.weaponMount.position.set(0, -0.52, 0.08);
    this.weaponMount.rotation.x = Math.PI / 2;
    this.rightArmPivot.add(rArm, this.weaponMount);

    this.bodyPivot.add(
      this.leftLegPivot,
      this.rightLegPivot,
      torso,
      innerShirt,
      head,
      hair,
      shades,
      this.leftArmPivot,
      this.rightArmPivot
    );
  }

  triggerAim(camYaw) {
    this._aimTimer = 0.45;
    this._aimYaw = camYaw + Math.PI;
  }

  enterVehicle(vehicle) {
    this.inVehicle = vehicle;
    this.group.visible = false;
    this.velocity.set(0, 0, 0);
  }

  exitVehicle(vehicleManager) {
    if (!this.inVehicle) return;
    const v = this.inVehicle;
    // Try driver left side, else right side, else rear
    const offsets = [
      new THREE.Vector3(-2.1, 0, 0),
      new THREE.Vector3(2.1, 0, 0),
      new THREE.Vector3(0, 0, -3.2)
    ];
    let chosen = v.position.clone().add(offsets[0].clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw));
    for (const off of offsets) {
      const cand = v.position.clone().add(off.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw));
      const test = cand.clone();
      if (!this.worldGrid.resolveCircleCollision(test, this.radius, 1.8)) {
        chosen = test;
        break;
      }
    }

    this.position.set(chosen.x, this._getGroundY(chosen.x, chosen.z), chosen.z);
    this.yaw = v.yaw;
    this.inVehicle = null;
    this.group.visible = true;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    if (vehicleManager) {
      vehicleManager.setPlayerVehicle(null);
    }
  }

  _getGroundY(x, z) {
    // Slightly elevated courtyard slab at Baki Binasi or sidewalks
    if (Math.abs(x) < 37 && z > -26 && z < 36) return 0.18;
    return 0.06;
  }

  update(dt, input, cameraYaw, vehicleManager) {
    if (this.inVehicle) {
      this.position.copy(this.inVehicle.position);
      this.yaw = this.inVehicle.yaw;
      this.footSpeed = 0;
      return;
    }

    const axis = input.getAxis();
    this.sprinting = input.isSprintOrNitro();
    const maxSpeed = this.sprinting ? 9.6 : 4.8;

    this._forward.set(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    this._right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));

    // Camera looks along (-sin(yaw), 0, -cos(yaw)) when yaw=0 faces -Z
    const camForwardX = -Math.sin(cameraYaw);
    const camForwardZ = -Math.cos(cameraYaw);
    const camRightX = Math.cos(cameraYaw);
    const camRightZ = -Math.sin(cameraYaw);

    this._moveDir.set(
      camForwardX * axis.y + camRightX * axis.x,
      0,
      camForwardZ * axis.y + camRightZ * axis.x
    );

    const hasInput = this._moveDir.lengthSq() > 0.005;
    if (hasInput) {
      this._moveDir.normalize();
      const targetYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 12);

      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this._moveDir.x * maxSpeed, Math.min(1, dt * 10));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this._moveDir.z * maxSpeed, Math.min(1, dt * 10));
    } else {
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * 12));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * 12));
    }

    // Jump & gravity
    if (input.isJumpOrHandbrake() && this.grounded) {
      this.velocity.y = 7.4;
      this.grounded = false;
    }
    this.velocity.y -= 22.0 * dt;

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.position.y += this.velocity.y * dt;

    // Collide with static world (passing minY so 2nd+ floor slabs allow interior entry!) & vehicles
    this.worldGrid.resolveCircleCollision(this.position, this.radius, this.position.y + 1.85, this.position.y);
    if (vehicleManager) {
      vehicleManager.resolveEntityVsVehicles(this.position, this.radius);
    }

    const groundY = this._getGroundY(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    }

    this._aimTimer = Math.max(0, this._aimTimer - dt);
    if (this._aimTimer > 0) {
      let diff = this._aimYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 18);
    }

    this.footSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    // Procedural limb animation + Aiming pose when shooting
    if (this.footSpeed > 0.35 && this.grounded) {
      this._animPhase += dt * (this.sprinting ? 13.5 : 8.5);
      const swing = Math.sin(this._animPhase) * (this.sprinting ? 0.72 : 0.45);
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftArmPivot.rotation.x = -swing * 0.8;
      this.rightArmPivot.rotation.x = this._aimTimer > 0 ? -1.48 : swing * 0.8;
      this.bodyPivot.position.y = Math.abs(Math.cos(this._animPhase)) * 0.05;
    } else {
      this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, 0, dt * 10);
      this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, 0, dt * 10);
      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, 0, dt * 10);
      const targetRightArm = this._aimTimer > 0 ? -1.48 : 0;
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, targetRightArm, dt * 14);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0, dt * 10);
    }
  }
}
