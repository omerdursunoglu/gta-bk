import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Collects static meshes sharing the same material and merges them into a single
 * BufferGeometry draw call. Eliminates hundreds of per-mesh draw & shadow passes.
 */
export class StaticMeshBatcher {
  constructor(trackFn) {
    this.track = trackFn || ((r) => r);
    this.buckets = new Map();
    this._mat4 = new THREE.Matrix4();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._pos = new THREE.Vector3();
    this._scale = new THREE.Vector3();
  }

  addGeometry(geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, castShadow = true, receiveShadow = true) {
    const key = `${material.uuid}_${castShadow ? 1 : 0}_${receiveShadow ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { material, castShadow, receiveShadow, geos: [] };
      this.buckets.set(key, bucket);
    }

    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    this._pos.set(x, y, z);
    this._euler.set(rx, ry, rz);
    this._quat.setFromEuler(this._euler);
    this._scale.set(sx, sy, sz);
    this._mat4.compose(this._pos, this._quat, this._scale);
    g.applyMatrix4(this._mat4);

    // Ensure matching attributes for mergeGeometries
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        g.deleteAttribute(attrName);
      }
    }
    bucket.geos.push(g);
  }

  addBox(w, h, d, material, x, y, z, castShadow = true, receiveShadow = true) {
    const g = new THREE.BoxGeometry(w, h, d);
    this.addGeometry(g, material, x, y, z, 0, 0, 0, 1, 1, 1, castShadow, receiveShadow);
    g.dispose();
  }

  flush(parent) {
    for (const bucket of this.buckets.values()) {
      if (bucket.geos.length === 0) continue;
      const merged = bucket.geos.length === 1
        ? bucket.geos[0]
        : mergeGeometries(bucket.geos, false);

      if (bucket.geos.length > 1) {
        for (let i = 0; i < bucket.geos.length; i++) {
          bucket.geos[i].dispose();
        }
      }
      if (!merged) continue;

      merged.computeBoundingSphere();
      this.track(merged);
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      parent.add(mesh);
    }
    this.buckets.clear();
  }
}
