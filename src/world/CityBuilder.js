import * as THREE from 'three/webgpu';
import { StaticMeshBatcher } from '../graphics/StaticMeshBatcher.js';

/**
 * Builds the entire GTA 6 open-world city around BAKİ BİNASI with batched static geometry
 * and InstancedMesh props/crosswalks for minimal draw calls.
 */
export function buildOpenWorldCity(engine, atmosphere, textures, worldGrid) {
  const root = new THREE.Group();
  root.name = 'OpenWorldCity';
  const track = (r) => engine.trackDisposable(r);
  const batcher = new StaticMeshBatcher(track);

  // 1. Base Terrain
  const terrainMat = track(new THREE.MeshStandardMaterial({
    color: 0x76924a,
    map: textures.terrainMap,
    roughness: 0.94,
    metalness: 0.02
  }));
  const terrain = new THREE.Mesh(track(new THREE.PlaneGeometry(650, 650)), terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.04;
  terrain.receiveShadow = true;
  root.add(terrain);

  // 2. Coastal Ocean Water along South Promenade (fast reflective StandardMaterial)
  const oceanGeo = track(new THREE.PlaneGeometry(750, 280, 16, 8));
  const oceanMat = track(new THREE.MeshStandardMaterial({
    color: 0x0f5d78,
    roughness: 0.14,
    metalness: 0.3,
    envMapIntensity: 1.75
  }));
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.55, 304);
  root.add(ocean);

  // Seawall & Sidewalk Material
  const sidewalkMat = track(new THREE.MeshStandardMaterial({
    color: 0xd0c9be,
    map: textures.paverMap,
    normalMap: textures.paverNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84,
    metalness: 0.04
  }));
  atmosphere.registerWetMaterial(sidewalkMat, 0.84, 0.38, 0.18, 1.75);
  batcher.addBox(500, 1.4, 8, sidewalkMat, 0, 0.2, 163, false, true);

  // 3. Road Network (Wet-responsive PBR Asphalt!)
  const asphaltMat = track(new THREE.MeshStandardMaterial({
    color: 0x353942,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: textures.asphaltRough,
    roughness: 0.86,
    metalness: 0.08,
    envMapIntensity: 0.45
  }));
  atmosphere.registerWetMaterial(asphaltMat, 0.86, 0.42, 0.14, 2.35);

  const stripeMat = track(new THREE.MeshStandardMaterial({
    color: 0xebe6d6,
    roughness: 0.7
  }));
  const yellowLineMat = track(new THREE.MeshStandardMaterial({
    color: 0xf4b62e,
    roughness: 0.65
  }));

  const roadW = worldGrid.roadHalfWidth * 2; // 15m
  const ewLineGeo = new THREE.PlaneGeometry(460, 0.25);
  const nsLineGeo = new THREE.PlaneGeometry(0.25, 400);

  // East-West Roads (batched)
  for (const rz of worldGrid.ewRoads) {
    batcher.addBox(480, 0.08, roadW, asphaltMat, 0, 0.01, rz, false, true);
    batcher.addGeometry(ewLineGeo, yellowLineMat, 0, 0.06, rz, -Math.PI / 2, 0, 0, 1, 1, 1, false, false);
    for (const side of [-1, 1]) {
      batcher.addBox(470, 0.18, 3.6, sidewalkMat, 0, 0.08, rz + side * (roadW * 0.5 + 1.8), false, true);
    }
  }

  // North-South Roads (batched)
  for (const rx of worldGrid.nsRoads) {
    batcher.addBox(roadW, 0.08, 420, asphaltMat, rx, 0.012, 0, false, true);
    batcher.addGeometry(nsLineGeo, yellowLineMat, rx, 0.062, 0, -Math.PI / 2, 0, 0, 1, 1, 1, false, false);
    for (const side of [-1, 1]) {
      batcher.addBox(3.6, 0.18, 410, sidewalkMat, rx + side * (roadW * 0.5 + 1.8), 0.08, 0, false, true);
    }
  }
  ewLineGeo.dispose();
  nsLineGeo.dispose();

  // Crosswalks at every intersection (1 InstancedMesh instead of 224 meshes!)
  const cwGeo = track(new THREE.PlaneGeometry(2.8, 0.75));
  const cwCount = worldGrid.nsRoads.length * worldGrid.ewRoads.length * 7 * 2;
  const cwInst = new THREE.InstancedMesh(cwGeo, stripeMat, cwCount);
  const dummy = new THREE.Object3D();
  let cwIdx = 0;
  for (const rx of worldGrid.nsRoads) {
    for (const rz of worldGrid.ewRoads) {
      for (let s = -4.5; s <= 4.5; s += 1.5) {
        dummy.position.set(rx + s, 0.068, rz - roadW * 0.5 - 1.5);
        dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cwInst.setMatrixAt(cwIdx++, dummy.matrix);

        dummy.position.set(rx + s, 0.068, rz + roadW * 0.5 + 1.5);
        dummy.updateMatrix();
        cwInst.setMatrixAt(cwIdx++, dummy.matrix);
      }
    }
  }
  cwInst.count = cwIdx;
  root.add(cwInst);

  // 4. Cycling Traffic Lights (shared axis materials + batched poles/housings/bulbs!)
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.45, metalness: 0.78 }));
  const housingMat = track(new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.5, metalness: 0.5 }));
  const tlPoleGeo = new THREE.CylinderGeometry(0.11, 0.14, 5.4, 7);
  const tlArmGeo = new THREE.BoxGeometry(2.8, 0.14, 0.14);
  const tlBoxGeo = new THREE.BoxGeometry(0.42, 1.15, 0.35);
  const bulbGeo = new THREE.SphereGeometry(0.11, 6, 6);

  const axisMats = {
    ns: {
      redMat: track(new THREE.MeshStandardMaterial({ color: 0xff2b40, emissive: 0xff2b40, emissiveIntensity: 0.1 })),
      yellowMat: track(new THREE.MeshStandardMaterial({ color: 0xffbe2b, emissive: 0xffbe2b, emissiveIntensity: 0.1 })),
      greenMat: track(new THREE.MeshStandardMaterial({ color: 0x26f275, emissive: 0x26f275, emissiveIntensity: 3.2 }))
    },
    ew: {
      redMat: track(new THREE.MeshStandardMaterial({ color: 0xff2b40, emissive: 0xff2b40, emissiveIntensity: 3.2 })),
      yellowMat: track(new THREE.MeshStandardMaterial({ color: 0xffbe2b, emissive: 0xffbe2b, emissiveIntensity: 0.1 })),
      greenMat: track(new THREE.MeshStandardMaterial({ color: 0x26f275, emissive: 0x26f275, emissiveIntensity: 0.1 }))
    }
  };
  worldGrid.trafficLights.push(
    { axis: 'ns', state: 'green', ...axisMats.ns },
    { axis: 'ew', state: 'red', ...axisMats.ew }
  );

  const addTrafficLight = (x, z, rotY, axis) => {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const toWorld = (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];

    batcher.addGeometry(tlPoleGeo, poleMat, x, 2.7, z, 0, rotY, 0, 1, 1, 1, false, true);
    const [ax, ay, az] = toWorld(1.3, 5.1, 0);
    batcher.addGeometry(tlArmGeo, poleMat, ax, ay, az, 0, rotY, 0, 1, 1, 1, false, false);
    const [bx, by, bz] = toWorld(2.2, 4.7, 0);
    batcher.addGeometry(tlBoxGeo, housingMat, bx, by, bz, 0, rotY, 0, 1, 1, 1, false, false);

    const mats = axisMats[axis];
    for (const faceZ of [0.18, -0.18]) {
      const [rx, ry, rz] = toWorld(2.2, 5.02, faceZ);
      const [yx, yy, yz] = toWorld(2.2, 4.7, faceZ);
      const [gx, gy, gz] = toWorld(2.2, 4.38, faceZ);
      batcher.addGeometry(bulbGeo, mats.redMat, rx, ry, rz, 0, rotY, 0, 1, 1, 1, false, false);
      batcher.addGeometry(bulbGeo, mats.yellowMat, yx, yy, yz, 0, rotY, 0, 1, 1, 1, false, false);
      batcher.addGeometry(bulbGeo, mats.greenMat, gx, gy, gz, 0, rotY, 0, 1, 1, 1, false, false);
    }

    worldGrid.addCircleCollider(x, z, 0.25, 5.5);
  };

  for (const rx of [-60, 60]) {
    for (const rz of [-50, 44, 130]) {
      addTrafficLight(rx - 9.2, rz + 9.2, 0, 'ns');
      addTrafficLight(rx + 9.2, rz - 9.2, Math.PI / 2, 'ew');
    }
  }
  tlPoleGeo.dispose();
  tlArmGeo.dispose();
  tlBoxGeo.dispose();
  bulbGeo.dispose();

  // 5. Instanced Street Lamps along Boulevards + Dynamic Night Glow Bulbs + Key Real Lights
  const lampBulbMat = track(new THREE.MeshStandardMaterial({
    color: 0xffe4b3,
    emissive: new THREE.Color(0xffca7a),
    emissiveIntensity: 0.1
  }));
  atmosphere.registerNightEmissive(lampBulbMat, 0.1, 3.6);

  const lampPositions = [];
  for (let x = -180; x <= 180; x += 28) {
    if (Math.abs(x) === 60 || Math.abs(x) === 140) continue;
    lampPositions.push([x, 44 - 9.3, 0]);
    lampPositions.push([x, 44 + 9.3, Math.PI]);
    lampPositions.push([x, 130 - 9.3, 0]);
    lampPositions.push([x, -50 + 9.3, Math.PI]);
  }
  for (let z = -110; z <= 145; z += 30) {
    if (Math.abs(z - 44) < 12 || Math.abs(z + 50) < 12 || Math.abs(z - 130) < 12) continue;
    lampPositions.push([-60 + 9.3, z, -Math.PI / 2]);
    lampPositions.push([60 - 9.3, z, Math.PI / 2]);
  }

  const lampPostGeo = track(new THREE.CylinderGeometry(0.08, 0.13, 6.2, 6));
  const lampHeadGeo = track(new THREE.BoxGeometry(0.9, 0.16, 0.38));
  const lampPostsInst = new THREE.InstancedMesh(lampPostGeo, poleMat, lampPositions.length);
  const lampHeadsInst = new THREE.InstancedMesh(lampHeadGeo, lampBulbMat, lampPositions.length);

  lampPositions.forEach(([lx, lz, rotY], idx) => {
    dummy.position.set(lx, 3.1, lz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPostsInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lx + Math.sin(rotY) * 0.45, 6.15, lz + Math.cos(rotY) * 0.45);
    dummy.updateMatrix();
    lampHeadsInst.setMatrixAt(idx, dummy.matrix);

    worldGrid.addCircleCollider(lx, lz, 0.22, 6);
  });
  root.add(lampPostsInst, lampHeadsInst);

  // Real PointLights on Baki Boulevard street lamps (distance-culled by Atmosphere)
  [-45, -15, 15, 45].forEach((lx) => {
    const pl = new THREE.PointLight(0xffcb80, 0, 26, 1.7);
    pl.position.set(lx, 6.0, 35.2);
    root.add(pl);
    atmosphere.registerNightLight(pl, 5.5);
  });

  // 6. Instanced Palm Trees & Mediterranean Cypresses + Lush Trees
  const palmPositions = [];
  const cypressPositions = [];
  const roundTreePositions = [];

  [-24, -14, -5, 5, 14, 24].forEach((px) => palmPositions.push([px, 31.5, 0.72]));
  for (let x = -195; x <= 195; x += 18) {
    palmPositions.push([x, 156, 1.0 + (Math.abs(x * 7) % 5) * 0.08]);
    if (Math.abs(x) > 42 && Math.abs(x - 60) > 12 && Math.abs(x + 60) > 12 && Math.abs(x - 140) > 12 && Math.abs(x + 140) > 12) {
      palmPositions.push([x, 54.5, 0.95]);
    }
  }
  for (let i = 0; i < 65; i++) {
    const rx = ((i * 73) % 410) - 205;
    const rz = ((i * 137) % 330) - 205;
    if (Math.abs(rx) < 48 && rz > -34 && rz < 38) continue;
    if (worldGrid.nsRoads.some((r) => Math.abs(rx - r) < 13)) continue;
    if (worldGrid.ewRoads.some((r) => Math.abs(rz - r) < 13)) continue;
    if (i % 2 === 0) cypressPositions.push([rx, rz, 0.9 + (i % 4) * 0.2]);
    else roundTreePositions.push([rx, rz, 0.9 + (i % 3) * 0.25]);
  }

  const palmTrunkGeo = track(new THREE.CylinderGeometry(0.18, 0.34, 6.8, 6));
  const palmTrunkMat = track(new THREE.MeshStandardMaterial({ color: 0x735b46, roughness: 0.92 }));
  const palmCrownGeo = track(new THREE.ConeGeometry(2.6, 1.7, 7));
  const palmCrownMat = track(new THREE.MeshStandardMaterial({ color: 0x3b7b34, roughness: 0.8 }));

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmPositions.length);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmPositions.length);
  palmCrowns.castShadow = true;

  palmPositions.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, 3.4 * sc, z);
    dummy.rotation.set(0.03 * Math.sin(idx), idx * 0.7, 0.03 * Math.cos(idx));
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 6.9 * sc, z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    palmCrowns.setMatrixAt(idx, dummy.matrix);
    worldGrid.addCircleCollider(x, z, 0.42 * sc, 7);
  });
  root.add(palmTrunks, palmCrowns);

  const cypGeo = track(new THREE.ConeGeometry(1.1, 5.8, 7));
  const cypMat = track(new THREE.MeshStandardMaterial({ color: 0x2d5a29, roughness: 0.88 }));
  const cypInst = new THREE.InstancedMesh(cypGeo, cypMat, cypressPositions.length);
  cypInst.castShadow = true;
  cypressPositions.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, 2.9 * sc, z);
    dummy.rotation.set(0, idx, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    cypInst.setMatrixAt(idx, dummy.matrix);
    worldGrid.addCircleCollider(x, z, 0.7 * sc, 5);
  });
  root.add(cypInst);

  const rndTrunkGeo = track(new THREE.CylinderGeometry(0.22, 0.3, 2.4, 6));
  const rndTopGeo = track(new THREE.DodecahedronGeometry(2.0, 0));
  const rndTopMat = track(new THREE.MeshStandardMaterial({ color: 0x4b7e34, roughness: 0.84 }));
  const rndTrunks = new THREE.InstancedMesh(rndTrunkGeo, palmTrunkMat, roundTreePositions.length);
  const rndTops = new THREE.InstancedMesh(rndTopGeo, rndTopMat, roundTreePositions.length);
  rndTops.castShadow = true;
  roundTreePositions.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, 1.2 * sc, z);
    dummy.rotation.set(0, idx, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    rndTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 3.2 * sc, z);
    dummy.updateMatrix();
    rndTops.setMatrixAt(idx, dummy.matrix);
    worldGrid.addCircleCollider(x, z, 0.55 * sc, 4);
  });
  root.add(rndTrunks, rndTops);

  // 7. City Buildings, Glowing Storefronts & Mediterranean Terracotta Villas (batched!)
  const villaWallMat = track(new THREE.MeshStandardMaterial({
    color: 0xf0ece2,
    map: textures.stuccoMap,
    roughness: 0.8
  }));
  const terracottaMat = track(new THREE.MeshStandardMaterial({
    color: 0xa64935,
    roughness: 0.72
  }));
  const towerMatA = track(new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.6, metalness: 0.2 }));
  const towerMatB = track(new THREE.MeshStandardMaterial({ color: 0xcabca8, roughness: 0.72 }));
  const winGlowMat = track(new THREE.MeshStandardMaterial({
    color: 0x1a2836,
    map: textures.glassMap,
    roughness: 0.14,
    metalness: 0.4,
    emissive: new THREE.Color(0xffe0a6),
    emissiveIntensity: 0.08,
    envMapIntensity: 1.5
  }));
  atmosphere.registerNightEmissive(winGlowMat, 0.08, 1.25);

  const villaRoofProto = new THREE.ConeGeometry(1, 2.5, 4);
  const addVilla = (x, z, w, d, floors) => {
    const h = floors * 3.4;
    batcher.addBox(w, h, d, villaWallMat, x, h * 0.5, z, true, true);
    batcher.addBox(w + 0.12, h * 0.68, d * 0.72, winGlowMat, x, h * 0.52, z, false, false);
    const maxDim = Math.max(w, d);
    batcher.addGeometry(
      villaRoofProto,
      terracottaMat,
      x, h + 1.25, z,
      0, Math.PI / 4, 0,
      w * 0.76, 1, d * 0.76,
      true, true
    );
    worldGrid.addBoxCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, h + 2.5, 'villa');
  };

  [
    [-95, -88, 13, 11, 3], [-18, -86, 15, 11, 3], [22, -88, 12, 10, 3], [96, -86, 14, 12, 4],
    [-96, -165, 16, 12, 4], [-25, -168, 14, 12, 3], [32, -166, 16, 13, 4], [104, -168, 14, 12, 3],
    [-178, -92, 14, 12, 3], [-178, -12, 15, 12, 3], [178, -90, 14, 12, 3], [178, -8, 15, 13, 4]
  ].forEach(([x, z, w, d, fl]) => addVilla(x, z, w, d, fl));
  villaRoofProto.dispose();

  const storeMats = textures.storefronts.map((storeTex) => {
    const mat = track(new THREE.MeshStandardMaterial({
      map: storeTex,
      emissiveMap: storeTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.22,
      roughness: 0.15,
      metalness: 0.25,
      envMapIntensity: 1.6
    }));
    atmosphere.registerNightEmissive(mat, 0.22, 1.85);
    return mat;
  });

  const addCommercialBlock = (x, z, w, d, h, storeIndex, mat) => {
    batcher.addBox(w, h, d, mat, x, h * 0.5, z, true, true);
    batcher.addBox(w + 0.14, h - 4.4, d + 0.14, winGlowMat, x, h * 0.5 + 1.6, z, false, false);

    if (storeIndex >= 0) {
      const sfGeo = new THREE.PlaneGeometry(w * 0.86, 3.6);
      batcher.addGeometry(sfGeo, storeMats[storeIndex], x, 2.0, z - d * 0.5 - 0.08, 0, Math.PI, 0, 1, 1, 1, false, false);
      sfGeo.dispose();
    }

    worldGrid.addBoxCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, h, 'commercial');
  };

  addCommercialBlock(-24, 82, 26, 22, 18, 0, towerMatA);
  addCommercialBlock(24, 82, 26, 22, 22, 1, towerMatB);
  addCommercialBlock(-100, 82, 28, 22, 26, 2, towerMatA);
  addCommercialBlock(100, 82, 28, 22, 24, 0, towerMatB);
  addCommercialBlock(-100, 0, 26, 32, 16, 1, towerMatB);
  addCommercialBlock(100, 0, 26, 32, 20, 2, towerMatA);
  addCommercialBlock(-182, 82, 24, 24, 15, 0, towerMatB);
  addCommercialBlock(182, 82, 24, 24, 19, 1, towerMatA);

  // 8. Neon Billboards along Boulevard
  const bbPostGeo = new THREE.CylinderGeometry(0.28, 0.34, 7.5, 8);
  const bbFrameGeo = new THREE.BoxGeometry(10.6, 5.4, 0.45);
  const bbFaceGeo = new THREE.PlaneGeometry(10.0, 4.9);
  const bbFrameMat = track(new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.5, metalness: 0.7 }));

  const addBillboard = (x, z, rotY, tex) => {
    const s = Math.sin(rotY);
    const c = Math.cos(rotY);
    batcher.addGeometry(bbPostGeo, poleMat, x, 3.75, z, 0, rotY, 0, 1, 1, 1, true, true);
    batcher.addGeometry(bbFrameGeo, bbFrameMat, x, 8.4, z, 0, rotY, 0, 1, 1, 1, true, true);

    const screenMat = track(new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.45,
      roughness: 0.25
    }));
    atmosphere.registerNightEmissive(screenMat, 0.45, 2.4);

    batcher.addGeometry(bbFaceGeo, screenMat, x + s * 0.24, 8.4, z + c * 0.24, 0, rotY, 0, 1, 1, 1, false, false);
    batcher.addGeometry(bbFaceGeo, screenMat, x - s * 0.24, 8.4, z - c * 0.24, 0, rotY + Math.PI, 0, 1, 1, 1, false, false);

    worldGrid.addCircleCollider(x, z, 0.45, 8);
  };

  addBillboard(-45, 57, 0.22, textures.billboards[0]);
  addBillboard(45, 57, -0.22, textures.billboards[1]);
  addBillboard(86, 146, -0.35, textures.billboards[2]);
  bbPostGeo.dispose();
  bbFrameGeo.dispose();
  bbFaceGeo.dispose();

  // 9. Street Trash Bins (InstancedMesh, no shadows on tiny bins)
  const binGeo = track(new THREE.CylinderGeometry(0.28, 0.24, 0.9, 7));
  const binMat = track(new THREE.MeshStandardMaterial({ color: 0x2c6e49, roughness: 0.55, metalness: 0.35 }));
  const binCoords = [
    [-34, 34.8], [-12, 34.8], [12, 34.8], [34, 34.8],
    [-40, 53.2], [0, 53.2], [40, 53.2], [-30, 139.2], [30, 139.2]
  ];
  const binsInst = new THREE.InstancedMesh(binGeo, binMat, binCoords.length);
  binCoords.forEach(([bx, bz], i) => {
    dummy.position.set(bx, 0.55, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    binsInst.setMatrixAt(i, dummy.matrix);
    worldGrid.addCircleCollider(bx, bz, 0.32, 1.0);
  });
  root.add(binsInst);

  // 10. Parking Spots around Baki Campus & Street Bays
  worldGrid.parkingSpots.push(
    { x: -16, z: 30, rotY: Math.PI, type: 'sports' },
    { x: 18, z: 30, rotY: Math.PI * 0.92, type: 'sedan' },
    { x: -34, z: 48.5, rotY: Math.PI / 2, type: 'suv' },
    { x: 46, z: 48.5, rotY: -Math.PI / 2, type: 'police' },
    { x: -78, z: 48.5, rotY: Math.PI / 2, type: 'sports' },
    { x: 12, z: 135, rotY: Math.PI / 2, type: 'suv' }
  );

  // Flush all batched city meshes
  batcher.flush(root);

  return {
    group: root,
    update(time) {
      ocean.position.y = -0.58 + Math.sin(time * 1.1) * 0.08;
    }
  };
}
