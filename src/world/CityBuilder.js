import * as THREE from 'three/webgpu';

/**
 * Builds the entire GTA 6 open-world city around BAKİ BİNASI:
 * - Asphalt roads with markings, crosswalks, raised sidewalks & curbs
 * - Animated cycling traffic lights & night-lit street lamps
 * - Glowing commercial storefronts, neon billboards, city blocks & Mediterranean villas
 * - Coastal Vice-style ocean promenade + animated water + distant green hills
 * - InstancedMesh palms, cypresses, street props & parked vehicles
 */
export function buildOpenWorldCity(engine, atmosphere, textures, worldGrid) {
  const root = new THREE.Group();
  root.name = 'OpenWorldCity';
  const track = (r) => engine.trackDisposable(r);

  // 1. Base Terrain (Mediterranean grassy countryside matching photo background)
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

  // 2. Coastal Ocean Water along South Promenade (Z > 166)
  const oceanGeo = track(new THREE.PlaneGeometry(750, 280, 48, 24));
  const oceanMat = track(new THREE.MeshPhysicalMaterial({
    color: 0x0f5d78,
    roughness: 0.14,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    reflectivity: 0.95,
    envMapIntensity: 1.8
  }));
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.55, 304);
  root.add(ocean);

  // Seawall & Beach Promenade at Z = 162..166
  const sidewalkMat = track(new THREE.MeshStandardMaterial({
    color: 0xd0c9be,
    map: textures.paverMap,
    normalMap: textures.paverNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84,
    metalness: 0.04
  }));
  atmosphere.registerWetMaterial(sidewalkMat, 0.84, 0.38, 0.18, 1.75);

  const seawall = new THREE.Mesh(track(new THREE.BoxGeometry(500, 1.4, 8)), sidewalkMat);
  seawall.position.set(0, 0.2, 163);
  seawall.receiveShadow = true;
  root.add(seawall);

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

  // East-West Roads
  for (const rz of worldGrid.ewRoads) {
    const roadMesh = new THREE.Mesh(track(new THREE.BoxGeometry(480, 0.08, roadW)), asphaltMat);
    roadMesh.position.set(0, 0.01, rz);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);

    // Center yellow double line
    const line = new THREE.Mesh(track(new THREE.PlaneGeometry(460, 0.25)), yellowLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.06, rz);
    root.add(line);

    // Curbs & Sidewalks along both sides of EW roads
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(track(new THREE.BoxGeometry(470, 0.18, 3.6)), sidewalkMat);
      sw.position.set(0, 0.08, rz + side * (roadW * 0.5 + 1.8));
      sw.receiveShadow = true;
      root.add(sw);
    }
  }

  // North-South Roads
  for (const rx of worldGrid.nsRoads) {
    const roadMesh = new THREE.Mesh(track(new THREE.BoxGeometry(roadW, 0.08, 420)), asphaltMat);
    roadMesh.position.set(rx, 0.012, 0);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);

    const line = new THREE.Mesh(track(new THREE.PlaneGeometry(0.25, 400)), yellowLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(rx, 0.062, 0);
    root.add(line);

    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(track(new THREE.BoxGeometry(3.6, 0.18, 410)), sidewalkMat);
      sw.position.set(rx + side * (roadW * 0.5 + 1.8), 0.08, 0);
      sw.receiveShadow = true;
      root.add(sw);
    }
  }

  // Crosswalks at every intersection
  const cwGeo = track(new THREE.PlaneGeometry(2.8, 0.75));
  for (const rx of worldGrid.nsRoads) {
    for (const rz of worldGrid.ewRoads) {
      for (let s = -4.5; s <= 4.5; s += 1.5) {
        const cw1 = new THREE.Mesh(cwGeo, stripeMat);
        cw1.rotation.x = -Math.PI / 2;
        cw1.position.set(rx + s, 0.068, rz - roadW * 0.5 - 1.5);
        cw1.rotation.z = Math.PI / 2;
        root.add(cw1);

        const cw2 = new THREE.Mesh(cwGeo, stripeMat);
        cw2.rotation.x = -Math.PI / 2;
        cw2.position.set(rx + s, 0.068, rz + roadW * 0.5 + 1.5);
        cw2.rotation.z = Math.PI / 2;
        root.add(cw2);
      }
    }
  }

  // 4. Cycling Traffic Lights at Key Intersections
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.45, metalness: 0.78 }));
  const housingMat = track(new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.5, metalness: 0.5 }));
  const tlPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 8));
  const tlArmGeo = track(new THREE.BoxGeometry(2.8, 0.14, 0.14));
  const tlBoxGeo = track(new THREE.BoxGeometry(0.42, 1.15, 0.35));
  const bulbGeo = track(new THREE.SphereGeometry(0.11, 8, 8));

  const addTrafficLight = (x, z, rotY, axis) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const pole = new THREE.Mesh(tlPoleGeo, poleMat);
    pole.position.y = 2.7;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(tlArmGeo, poleMat);
    arm.position.set(1.3, 5.1, 0);
    g.add(arm);

    const box = new THREE.Mesh(tlBoxGeo, housingMat);
    box.position.set(2.2, 4.7, 0);
    g.add(box);

    const redMat = track(new THREE.MeshStandardMaterial({ color: 0xff2b40, emissive: 0xff2b40, emissiveIntensity: 0.1 }));
    const yellowMat = track(new THREE.MeshStandardMaterial({ color: 0xffbe2b, emissive: 0xffbe2b, emissiveIntensity: 0.1 }));
    const greenMat = track(new THREE.MeshStandardMaterial({ color: 0x26f275, emissive: 0x26f275, emissiveIntensity: 0.1 }));

    const rMesh = new THREE.Mesh(bulbGeo, redMat); rMesh.position.set(2.2, 5.02, 0.18);
    const yMesh = new THREE.Mesh(bulbGeo, yellowMat); yMesh.position.set(2.2, 4.7, 0.18);
    const gMesh = new THREE.Mesh(bulbGeo, greenMat); gMesh.position.set(2.2, 4.38, 0.18);
    const rMeshB = rMesh.clone(); rMeshB.position.z = -0.18;
    const yMeshB = yMesh.clone(); yMeshB.position.z = -0.18;
    const gMeshB = gMesh.clone(); gMeshB.position.z = -0.18;
    g.add(rMesh, yMesh, gMesh, rMeshB, yMeshB, gMeshB);

    root.add(g);
    worldGrid.addCircleCollider(x, z, 0.25, 5.5);
    worldGrid.trafficLights.push({
      x, z, axis, state: 'green', redMat, yellowMat, greenMat
    });
  };

  for (const rx of [-60, 60]) {
    for (const rz of [-50, 44, 130]) {
      addTrafficLight(rx - 9.2, rz + 9.2, 0, 'ns');
      addTrafficLight(rx + 9.2, rz - 9.2, Math.PI / 2, 'ew');
    }
  }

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

  const lampPostGeo = track(new THREE.CylinderGeometry(0.08, 0.13, 6.2, 8));
  const lampHeadGeo = track(new THREE.BoxGeometry(0.9, 0.16, 0.38));
  const lampPostsInst = new THREE.InstancedMesh(lampPostGeo, poleMat, lampPositions.length);
  const lampHeadsInst = new THREE.InstancedMesh(lampHeadGeo, lampBulbMat, lampPositions.length);
  lampPostsInst.castShadow = true;

  const dummy = new THREE.Object3D();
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

  // Add real PointLights on Baki Boulevard street lamps (budgeted to 8 key lights for 60fps!)
  [-45, -15, 15, 45].forEach((lx) => {
    const pl = new THREE.PointLight(0xffcb80, 0, 26, 1.7);
    pl.position.set(lx, 6.0, 35.2);
    root.add(pl);
    atmosphere.registerNightLight(pl, 5.5);
  });

  // 6. Instanced Palm Trees & Mediterranean Cypresses + Lush Trees (zero perf bottleneck!)
  const palmPositions = [];
  const cypressPositions = [];
  const roundTreePositions = [];

  // Courtyard front palms (matching the bottom edge of the photo!)
  [-24, -14, -5, 5, 14, 24].forEach((px) => palmPositions.push([px, 31.5, 0.72]));
  // Coastal promenade & main avenue palms
  for (let x = -195; x <= 195; x += 18) {
    palmPositions.push([x, 156, 1.0 + (Math.abs(x * 7) % 5) * 0.08]);
    if (Math.abs(x) > 42 && Math.abs(x - 60) > 12 && Math.abs(x + 60) > 12 && Math.abs(x - 140) > 12 && Math.abs(x + 140) > 12) {
      palmPositions.push([x, 54.5, 0.95]);
    }
  }
  // Cypress & Mediterranean trees around Baki campus and countryside hills
  for (let i = 0; i < 65; i++) {
    const rx = ((i * 73) % 410) - 205;
    const rz = ((i * 137) % 330) - 205;
    // Skip roads & Baki campus footprint
    if (Math.abs(rx) < 48 && rz > -34 && rz < 38) continue;
    if (worldGrid.nsRoads.some((r) => Math.abs(rx - r) < 13)) continue;
    if (worldGrid.ewRoads.some((r) => Math.abs(rz - r) < 13)) continue;
    if (i % 2 === 0) cypressPositions.push([rx, rz, 0.9 + (i % 4) * 0.2]);
    else roundTreePositions.push([rx, rz, 0.9 + (i % 3) * 0.25]);
  }

  // Palm InstancedMesh (Trunk + Crown Fronds)
  const palmTrunkGeo = track(new THREE.CylinderGeometry(0.18, 0.34, 6.8, 7));
  const palmTrunkMat = track(new THREE.MeshStandardMaterial({ color: 0x735b46, roughness: 0.92 }));
  const palmCrownGeo = track(new THREE.ConeGeometry(2.6, 1.7, 7));
  const palmCrownMat = track(new THREE.MeshStandardMaterial({ color: 0x3b7b34, roughness: 0.8 }));

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmPositions.length);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmPositions.length);
  palmTrunks.castShadow = true;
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

  // Cypress & Mediterranean round trees
  const cypGeo = track(new THREE.ConeGeometry(1.1, 5.8, 8));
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

  const rndTrunkGeo = track(new THREE.CylinderGeometry(0.22, 0.3, 2.4, 7));
  const rndTopGeo = track(new THREE.DodecahedronGeometry(2.0, 1));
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

  // 7. City Buildings, Glowing Storefronts & Mediterranean Terracotta Villas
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

  const addVilla = (x, z, w, d, floors) => {
    const h = floors * 3.4;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), villaWallMat);
    body.position.set(x, h * 0.5, z);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const win = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.12, h * 0.68, d * 0.72)), winGlowMat);
    win.position.set(x, h * 0.52, z);
    root.add(win);

    const roof = new THREE.Mesh(track(new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.5, 4)), terracottaMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    roof.position.set(x, h + 1.25, z);
    roof.castShadow = true;
    root.add(roof);

    worldGrid.addBoxCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, h + 2.5, 'villa');
  };

  // Suburban villas in background north & sides (matching photo horizon!)
  [
    [-95, -88, 13, 11, 3], [-18, -86, 15, 11, 3], [22, -88, 12, 10, 3], [96, -86, 14, 12, 4],
    [-96, -165, 16, 12, 4], [-25, -168, 14, 12, 3], [32, -166, 16, 13, 4], [104, -168, 14, 12, 3],
    [-178, -92, 14, 12, 3], [-178, -12, 15, 12, 3], [178, -90, 14, 12, 3], [178, -8, 15, 13, 4]
  ].forEach(([x, z, w, d, fl]) => addVilla(x, z, w, d, fl));

  // Commercial Downtown & Storefront Buildings facing Baki Bulvarı & South Blocks
  const addCommercialBlock = (x, z, w, d, h, storeTex, mat) => {
    const b = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    b.position.set(x, h * 0.5, z);
    b.castShadow = true;
    b.receiveShadow = true;
    root.add(b);

    // Reflective glass facade bands
    const gl = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.14, h - 4.4, d + 0.14)), winGlowMat);
    gl.position.set(x, h * 0.5 + 1.6, z);
    root.add(gl);

    // Ground floor glowing storefront window facing road
    if (storeTex) {
      const storeMat = track(new THREE.MeshStandardMaterial({
        map: storeTex,
        emissiveMap: storeTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.22,
        roughness: 0.15,
        metalness: 0.25,
        envMapIntensity: 1.6
      }));
      atmosphere.registerNightEmissive(storeMat, 0.22, 1.85);
      const sf = new THREE.Mesh(track(new THREE.PlaneGeometry(w * 0.86, 3.6)), storeMat);
      sf.position.set(x, 2.0, z - d * 0.5 - 0.08);
      sf.rotation.y = Math.PI;
      root.add(sf);
    }

    worldGrid.addBoxCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, h, 'commercial');
  };

  addCommercialBlock(-24, 82, 26, 22, 18, textures.storefronts[0], towerMatA);
  addCommercialBlock(24, 82, 26, 22, 22, textures.storefronts[1], towerMatB);
  addCommercialBlock(-100, 82, 28, 22, 26, textures.storefronts[2], towerMatA);
  addCommercialBlock(100, 82, 28, 22, 24, textures.storefronts[0], towerMatB);
  addCommercialBlock(-100, 0, 26, 32, 16, textures.storefronts[1], towerMatB);
  addCommercialBlock(100, 0, 26, 32, 20, textures.storefronts[2], towerMatA);
  addCommercialBlock(-182, 82, 24, 24, 15, textures.storefronts[0], towerMatB);
  addCommercialBlock(182, 82, 24, 24, 19, textures.storefronts[1], towerMatA);

  // 8. Neon Billboards along Boulevard
  const bbPostGeo = track(new THREE.CylinderGeometry(0.28, 0.34, 7.5, 8));
  const addBillboard = (x, z, rotY, tex) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const p = new THREE.Mesh(bbPostGeo, poleMat);
    p.position.y = 3.75;
    p.castShadow = true;
    g.add(p);

    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(10.6, 5.4, 0.45)), darkMetalMatForFrame());
    frame.position.y = 8.4;
    frame.castShadow = true;
    g.add(frame);

    const screenMat = track(new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.45,
      roughness: 0.25
    }));
    atmosphere.registerNightEmissive(screenMat, 0.45, 2.4);
    const face = new THREE.Mesh(track(new THREE.PlaneGeometry(10.0, 4.9)), screenMat);
    face.position.set(0, 8.4, 0.24);
    g.add(face);
    const back = face.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.24;
    g.add(back);

    root.add(g);
    worldGrid.addCircleCollider(x, z, 0.45, 8);
  };

  function darkMetalMatForFrame() {
    return track(new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.5, metalness: 0.7 }));
  }

  addBillboard(-45, 57, 0.22, textures.billboards[0]);
  addBillboard(45, 57, -0.22, textures.billboards[1]);
  addBillboard(86, 146, -0.35, textures.billboards[2]);

  // 9. Street Trash Bins & Benches (InstancedMesh)
  const binGeo = track(new THREE.CylinderGeometry(0.28, 0.24, 0.9, 8));
  const binMat = track(new THREE.MeshStandardMaterial({ color: 0x2c6e49, roughness: 0.55, metalness: 0.35 }));
  const binCoords = [
    [-34, 34.8], [-12, 34.8], [12, 34.8], [34, 34.8],
    [-40, 53.2], [0, 53.2], [40, 53.2], [-30, 139.2], [30, 139.2]
  ];
  const binsInst = new THREE.InstancedMesh(binGeo, binMat, binCoords.length);
  binsInst.castShadow = true;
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

  return {
    group: root,
    update(time) {
      // Gentle coastal swell shimmer
      ocean.position.y = -0.58 + Math.sin(time * 1.1) * 0.08;
    }
  };
}
