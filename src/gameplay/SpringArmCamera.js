import * as THREE from 'three/webgpu';

/**
 * GTA-style third-person spring-arm camera with building/wall raycast collision,
 * 3 camera presets (Normal / Wide / Hood-Close), vehicle speed FOV, and impact shake.
 */
export class SpringArmCamera {
  constructor(camera, worldGrid) {
    this.camera = camera;
    this.worldGrid = worldGrid;

    this.yaw = 0; // 0 looks north (-Z) straight at Baki Binasi facade!
    this.pitch = 0.08;
    this.mode = 0; // 0: Normal TPS, 1: Wide Action, 2: Close/Hood

    this.currentDistance = 6.2;
    this._pivot = new THREE.Vector3(0, 2, 35);
    this._desiredPivot = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._shakeIntensity = 0;
  }

  cycleMode() {
    this.mode = (this.mode + 1) % 3;
    return ['Yakın TPS', 'Geniş Aksiyon', 'Kaput / Omuz'][this.mode];
  }

  addShake(amount) {
    this._shakeIntensity = Math.min(0.65, this._shakeIntensity + amount);
  }

  update(dt, input, player) {
    const { dx, dy } = input.consumeLookDelta();
    const sens = 0.0026;
    const hasLookInput = Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01;

    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sens, -0.22, 1.05);

    const vehicle = player.inVehicle;
    let targetDist;
    let targetHeight;

    if (vehicle) {
      targetDist = [8.2, 11.4, 3.3][this.mode];
      targetHeight = [2.35, 2.85, 1.65][this.mode];

      // Gentle auto-align behind moving vehicle when user isn't actively orbiting
      if (!hasLookInput && Math.abs(vehicle.forwardSpeed) > 3.5) {
        const desiredYaw = vehicle.yaw + (vehicle.forwardSpeed < -2 ? 0 : Math.PI);
        let diff = desiredYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 2.4);
      }
    } else {
      targetDist = [5.4, 7.6, 2.9][this.mode];
      targetHeight = [1.85, 2.25, 1.62][this.mode];
    }

    const basePos = vehicle ? vehicle.position : player.position;
    this._desiredPivot.set(basePos.x, basePos.y + targetHeight, basePos.z);
    this._pivot.lerp(this._desiredPivot, Math.min(1, dt * 14));

    // Spherical offset around pivot (yaw=0 -> camera behind at +Z looking toward -Z)
    const cosP = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cosP * targetDist;
    const offsetY = Math.sin(this.pitch) * targetDist;
    const offsetZ = Math.cos(this.yaw) * cosP * targetDist;

    this._desiredPos.set(
      this._pivot.x + offsetX,
      Math.max(0.55, this._pivot.y + offsetY),
      this._pivot.z + offsetZ
    );

    // Wall collision spring-arm pull-in
    const hitFraction = this.worldGrid.raycastCamera(this._pivot, this._desiredPos);
    const clampedDist = targetDist * hitFraction;

    // Pull in fast when colliding, extend smoothly when clear
    const rate = clampedDist < this.currentDistance ? 22 : 7;
    this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, clampedDist, Math.min(1, dt * rate));

    // Clamp camera under interior ceiling (4.0m) when inside Baki Binasi ground floor!
    const isInsideBaki =
      this._pivot.z > -23.2 &&
      this._pivot.z < 19.2 &&
      ((this._pivot.x >= -15 && this._pivot.x <= 15 && this._pivot.z <= -8.0) ||
        Math.abs(this._pivot.x) > 15 && Math.abs(this._pivot.x) < 30.2);

    const maxCamY = isInsideBaki ? 3.85 : 90;
    const finalX = this._pivot.x + Math.sin(this.yaw) * cosP * this.currentDistance;
    const finalY = THREE.MathUtils.clamp(this._pivot.y + Math.sin(this.pitch) * this.currentDistance, 0.55, maxCamY);
    const finalZ = this._pivot.z + Math.cos(this.yaw) * cosP * this.currentDistance;

    this.camera.position.set(finalX, finalY, finalZ);

    // Subtle impact camera shake
    if (this._shakeIntensity > 0.004) {
      this.camera.position.x += (Math.random() - 0.5) * this._shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this._shakeIntensity * 0.7;
      this._shakeIntensity = Math.max(0, this._shakeIntensity - dt * 2.2);
    }

    // Dynamic FOV boost at high vehicle speeds or nitro
    const targetFov = vehicle
      ? 60 + Math.min(14, (Math.abs(vehicle.forwardSpeed) / 45) * 10 + (vehicle.nitroActive ? 5 : 0))
      : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
    }

    this._lookTarget.set(this._pivot.x, this._pivot.y - 0.15, this._pivot.z);
    this.camera.lookAt(this._lookTarget);
  }
}
