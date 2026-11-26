import * as THREE from 'three/webgpu';
import { createBaki3DSign } from '../graphics/Sign3DBuilder.js';
import { StaticMeshBatcher } from '../graphics/StaticMeshBatcher.js';

/**
 * Enterable 3D architectural recreation of the landmark "BAKİ BİNASI":
 * Batched into minimal static draw calls and proximity-culled interior lights.
 */
export function buildBakiLandmark(engine, atmosphere, textures, worldGrid) {
  const root = new THREE.Group();
  root.name = 'BakiBinasiLandmark';

  const track = (obj) => engine.trackDisposable(obj);
  const batcher = new StaticMeshBatcher(track);

  // Exterior & Interior PBR Materials (MeshStandardMaterial for high FPS without clearcoat overhead)
  const stuccoMat = track(new THREE.MeshStandardMaterial({
    color: 0xe5dfd3,
    map: textures.stuccoMap,
    normalMap: textures.stuccoNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.82,
    metalness: 0.04
  }));

  const trimWhiteMat = track(new THREE.MeshStandardMaterial({
    color: 0xebe7de,
    roughness: 0.65,
    metalness: 0.06
  }));

  const darkRoofMat = track(new THREE.MeshStandardMaterial({
    color: 0x5c4237,
    map: textures.roofMap,
    normalMap: textures.roofNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.58,
    metalness: 0.35
  }));

  const latticeMat = track(new THREE.MeshStandardMaterial({
    color: 0xf2eee5,
    map: textures.latticeMap,
    alphaMap: textures.latticeAlpha,
    alphaTest: 0.45,
    roughness: 0.6,
    metalness: 0.1,
    side: THREE.DoubleSide
  }));

  const glassMat = track(new THREE.MeshStandardMaterial({
    color: 0x16222c,
    map: textures.glassMap,
    roughnessMap: textures.glassRough,
    roughness: 0.1,
    metalness: 0.42,
    envMapIntensity: 1.75
  }));

  const clearDoorGlassMat = track(new THREE.MeshStandardMaterial({
    color: 0x9ed6ea,
    transparent: true,
    opacity: 0.36,
    roughness: 0.08,
    metalness: 0.25
  }));

  const courtyardMat = track(new THREE.MeshStandardMaterial({
    color: 0xd9d2c6,
    map: textures.paverMap,
    normalMap: textures.paverNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.85,
    metalness: 0.04
  }));
  atmosphere.registerWetMaterial(courtyardMat, 0.85, 0.4, 0.18, 1.85);

  const darkMetalMat = track(new THREE.MeshStandardMaterial({
    color: 0x262a31,
    roughness: 0.42,
    metalness: 0.72
  }));

  // Interior Materials
  const marbleFloorMat = track(new THREE.MeshStandardMaterial({
    color: 0xe6e1d7,
    map: textures.paverMap,
    roughness: 0.28,
    metalness: 0.08,
    envMapIntensity: 1.15
  }));
  const innerWallMat = track(new THREE.MeshStandardMaterial({
    color: 0xf0ece3,
    roughness: 0.76
  }));
  const woodWalnutMat = track(new THREE.MeshStandardMaterial({
    color: 0x5c3a27,
    roughness: 0.52,
    metalness: 0.08
  }));
  const leatherDarkMat = track(new THREE.MeshStandardMaterial({
    color: 0x1e222a,
    roughness: 0.48
  }));
  const fabricBlueMat = track(new THREE.MeshStandardMaterial({
    color: 0x274e78,
    roughness: 0.85
  }));
  const fabricBurgundyMat = track(new THREE.MeshStandardMaterial({
    color: 0x87293c,
    roughness: 0.82
  }));
  const screenGlowMat = track(new THREE.MeshStandardMaterial({
    color: 0x18344a,
    emissive: new THREE.Color(0x24e8ff),
    emissiveIntensity: 1.8,
    roughness: 0.18
  }));
  const ceilingLightMat = track(new THREE.MeshStandardMaterial({
    color: 0xfff8ea,
    emissive: new THREE.Color(0xffe9c2),
    emissiveIntensity: 2.2
  }));

  const addBox = (w, h, d, mat, x, y, z, ox = 0, oz = 0, cast = true, receive = true) => {
    batcher.addBox(w, h, d, mat, ox + x, y, oz + z, cast, receive);
  };

  const addWallWithCollider = (cx, cz, w, d, h, mat, tag = 'baki-wall') => {
    addBox(w, h, d, mat, cx, h * 0.5, cz, 0, 0, true, true);
    worldGrid.addBoxCollider(cx - w * 0.5, cx + w * 0.5, cz - d * 0.5, cz + d * 0.5, h, tag, 0);
  };

  // 1. Wide Concrete Courtyard + Interior Marble Ground Slab
  addBox(74, 0.18, 62, courtyardMat, 0, 0.09, 5, 0, 0, false, true);

  // Polished interior floor covering the entire U-building footprint
  addBox(60, 0.04, 15.6, marbleFloorMat, 0, 0.19, -15.5, 0, 0, false, true);
  addBox(15.2, 0.04, 42.6, marbleFloorMat, -22.5, 0.19, -2.0, 0, 0, false, true);
  addBox(15.2, 0.04, 42.6, marbleFloorMat, 22.5, 0.19, -2.0, 0, 0, false, true);

  // Ground-floor continuous interior ceiling slab at y = 4.18
  addBox(60.5, 0.25, 15.8, innerWallMat, 0, 4.18, -15.5, 0, 0, false, true);
  addBox(15.6, 0.25, 42.8, innerWallMat, -22.5, 4.18, -2.0, 0, 0, false, true);
  addBox(15.6, 0.25, 42.8, innerWallMat, 22.5, 4.18, -2.0, 0, 0, false, true);

  // 2. Build Left & Right Wings (Hollow Enterable Ground Floor + Upper 2-3 Floors)
  const roofShapeProto = new THREE.ConeGeometry(1, 2.3, 4);
  roofShapeProto.rotateY(Math.PI / 4);

  const buildWing = (sideSign) => {
    const wx = sideSign * 22.5;
    const wz = -2;

    const wingW = 15.6;
    const wingD = 43.0;
    const wingH = 12.6;
    const groundH = 4.15;

    // Upper 2nd & 3rd floor solid exterior massing
    const upperH = wingH - groundH;
    addBox(wingW - 0.6, upperH, wingD - 4.0, stuccoMat, 0, groundH + upperH * 0.5, -1.6, wx, wz);

    // Horizontal ribbon glass bands (floors 1, 2)
    for (let floor = 1; floor < 3; floor++) {
      const fy = 2.0 + floor * 3.9;
      addBox(wingW - 0.35, 2.15, wingD - 5.0, glassMat, 0, fy, -1.6, wx, wz, false, true);
      addBox(wingW + 0.15, 0.85, wingD - 3.6, trimWhiteMat, 0, fy + 1.55, -1.5, wx, wz);
    }
    // Ground floor spandrel slab above open ground rooms
    addBox(wingW + 0.15, 0.65, wingD - 3.6, trimWhiteMat, 0, groundH - 0.1, -1.5, wx, wz);

    // Thick overhanging white roof cornice/parapet frame
    addBox(wingW + 0.8, 1.15, wingD + 0.8, trimWhiteMat, 0, wingH + 0.45, 0, wx, wz);

    // Dark brown standing-seam hipped roof inside parapet
    const roofBaseW = wingW - 0.9;
    const roofBaseD = wingD - 1.2;
    batcher.addGeometry(
      roofShapeProto,
      darkRoofMat,
      wx, wingH + 1.95, wz,
      0, 0, 0,
      roofBaseW * 0.72, 1, roofBaseD * 0.72,
      true, true
    );

    // Monumental Front Semicircular Perforated Lattice Arch Wall
    const archWallZ = wingD * 0.5 - 0.35;
    const archShape = new THREE.Shape();
    const hw = wingW * 0.5;
    archShape.moveTo(-hw, 0);
    archShape.lineTo(-5.3, 0);
    archShape.lineTo(-5.3, 4.1);
    archShape.absarc(0, 4.1, 5.3, Math.PI, 0, true);
    archShape.lineTo(5.3, 0);
    archShape.lineTo(hw, 0);
    archShape.lineTo(hw, wingH);
    archShape.lineTo(-hw, wingH);
    archShape.closePath();

    const archGeo = new THREE.ExtrudeGeometry(archShape, {
      depth: 0.75,
      bevelEnabled: false,
      curveSegments: 10
    });
    const uvAttr = archGeo.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 0.14, uvAttr.getY(i) * 0.14);
    }
    batcher.addGeometry(archGeo, latticeMat, wx, 0, wz + archWallZ - 0.35, 0, 0, 0, 1, 1, 1, true, true);
    archGeo.dispose();

    // Solid white corner pilasters flanking the arch
    addBox(2.2, wingH, 0.95, trimWhiteMat, -hw + 1.1, wingH * 0.5, archWallZ, wx, wz);
    addBox(2.2, wingH, 0.95, trimWhiteMat, hw - 1.1, wingH * 0.5, archWallZ, wx, wz);

    // Upper Arch Glass
    addBox(10.6, 5.5, 0.45, glassMat, 0, 6.5, archWallZ - 1.35, wx, wz, false, true);

    // Ground Floor Front Entrance Walls
    addBox(3.0, groundH, 0.5, glassMat, -4.1, groundH * 0.5, archWallZ - 1.35, wx, wz, false, true);
    addBox(3.0, groundH, 0.5, glassMat, 4.1, groundH * 0.5, archWallZ - 1.35, wx, wz, false, true);
    addBox(5.2, 0.75, 0.5, trimWhiteMat, 0, 3.78, archWallZ - 1.35, wx, wz, false, true);
    // Open sliding glass doors
    addBox(1.2, 3.3, 0.08, clearDoorGlassMat, -2.5, 1.85, archWallZ - 1.35, wx, wz, false, false);
    addBox(1.2, 3.3, 0.08, clearDoorGlassMat, 2.5, 1.85, archWallZ - 1.35, wx, wz, false, false);

    // Projecting White Entrance Canopy Portico + Steps inside Arch
    addBox(7.2, 0.52, 4.0, trimWhiteMat, 0, 3.65, archWallZ + 1.2, wx, wz);
    addBox(6.8, 0.2, 3.6, darkMetalMat, 0, 3.35, archWallZ + 1.15, wx, wz, false, true);
    addBox(6.6, 0.22, 2.2, trimWhiteMat, 0, 0.22, archWallZ + 0.7, wx, wz, false, true);
    addBox(7.0, 0.14, 2.9, trimWhiteMat, 0, 0.08, archWallZ + 0.9, wx, wz, false, true);

    // Ground floor outer & inner perimeter walls
    const outerX = sideSign > 0 ? wx + 7.4 : wx - 7.4;
    const innerX = sideSign > 0 ? wx - 7.4 : wx + 7.4;

    addWallWithCollider(outerX, -2.0, 0.6, wingD - 1.5, groundH, innerWallMat, 'baki-interior');
    addWallWithCollider(innerX, 5.0, 0.6, 26.4, groundH, innerWallMat, 'baki-interior');
    addBox(0.2, 2.2, 25.0, glassMat, innerX - sideSign * 0.25, 2.3, 5.0, 0, 0, false, true);

    // Front arch flanking colliders
    const frontZ = wz + archWallZ - 0.6;
    worldGrid.addBoxCollider(wx - hw - 0.3, wx - 2.5, frontZ - 1.0, frontZ + 1.0, groundH, 'baki-interior', 0);
    worldGrid.addBoxCollider(wx + 2.5, wx + hw + 0.3, frontZ - 1.0, frontZ + 1.0, groundH, 'baki-interior', 0);

    // Room divider wall at Z = +1.5
    const divOuterW = 10.6;
    const divCx = sideSign > 0 ? (wx + 2.3) : (wx - 2.3);
    addWallWithCollider(divCx, 1.5, divOuterW, 0.45, groundH, innerWallMat, 'baki-interior');

    // Upper floor solid collider
    worldGrid.addBoxCollider(
      wx - wingW * 0.5 - 0.3,
      wx + wingW * 0.5 + 0.3,
      wz - wingD * 0.5,
      wz + wingD * 0.5 + 1.2,
      wingH + 2,
      'baki-wing-upper',
      groundH
    );
  };

  buildWing(-1);
  buildWing(1);
  roofShapeProto.dispose();

  // 3. Central Connecting Block
  const cWidth = 30.0;
  const cDepth = 16.0;
  const cHeight = 15.0;
  const cZ = -15.5;
  const groundH = 4.15;

  addWallWithCollider(0, -23.2, 60.6, 0.9, groundH, stuccoMat, 'baki-interior');
  addBox(cWidth, cHeight - groundH, cDepth - 2.0, stuccoMat, 0, groundH + (cHeight - groundH) * 0.5, cZ - 1.0);
  addBox(16.2, 7.5, 0.65, glassMat, 0, 7.65, cZ + cDepth * 0.5 - 1.8, 0, 0, false, true);

  addBox(5.2, groundH, 0.55, glassMat, -5.8, groundH * 0.5, cZ + cDepth * 0.5 - 1.8, 0, 0, false, true);
  addBox(5.2, groundH, 0.55, glassMat, 5.8, groundH * 0.5, cZ + cDepth * 0.5 - 1.8, 0, 0, false, true);
  addBox(1.5, 3.4, 0.08, clearDoorGlassMat, -3.5, 1.9, cZ + cDepth * 0.5 - 1.8, 0, 0, false, false);
  addBox(1.5, 3.4, 0.08, clearDoorGlassMat, 3.5, 1.9, cZ + cDepth * 0.5 - 1.8, 0, 0, false, false);

  addBox(4.2, 12.2, 0.9, latticeMat, -9.8, 6.1, cZ + cDepth * 0.5 - 0.4);
  addBox(4.2, 12.2, 0.9, latticeMat, 9.8, 6.1, cZ + cDepth * 0.5 - 0.4);
  addBox(23.8, 2.3, 0.9, latticeMat, 0, 11.05, cZ + cDepth * 0.5 - 0.4);

  addBox(cWidth + 0.6, 2.7, 1.5, trimWhiteMat, 0, cHeight - 1.2, cZ + cDepth * 0.5 - 0.35);
  addBox(19.0, 2.8, 10.5, trimWhiteMat, 0, cHeight + 1.4, cZ - 1.2);
  addBox(18.0, 0.4, 9.5, darkRoofMat, 0, cHeight + 2.9, cZ - 1.2);

  const mainEntryZ = cZ + cDepth * 0.5 + 1.8;
  addBox(8.6, 0.62, 5.2, trimWhiteMat, 0, 3.85, mainEntryZ);
  addBox(8.2, 0.2, 4.8, darkMetalMat, 0, 3.5, mainEntryZ, 0, 0, false, true);
  addBox(0.28, 3.8, 0.28, trimWhiteMat, -3.9, 1.9, mainEntryZ + 2.1);
  addBox(0.28, 3.8, 0.28, trimWhiteMat, 3.9, 1.9, mainEntryZ + 2.1);
  addBox(8.4, 0.32, 3.8, trimWhiteMat, 0, 0.16, mainEntryZ + 0.5, 0, 0, false, true);

  const cFrontZ = cZ + cDepth * 0.5 - 1.1;
  worldGrid.addBoxCollider(-15.2, -3.2, cFrontZ - 0.9, cFrontZ + 0.9, groundH, 'baki-interior', 0);
  worldGrid.addBoxCollider(3.2, 15.2, cFrontZ - 0.9, cFrontZ + 0.9, groundH, 'baki-interior', 0);
  worldGrid.addBoxCollider(-15.5, 15.5, cZ - cDepth * 0.5, cZ + cDepth * 0.5 + 0.8, cHeight + 3, 'baki-center-upper', groundH);

  // 4. FURNISHED INTERIOR ROOMS (4 proximity-culled PointLights + batched furniture)
  const interiorLights = [];
  const addCeilingPanel = (x, z, w = 2.8, d = 1.2) => {
    addBox(w, 0.08, d, ceilingLightMat, x, 4.04, z, 0, 0, false, false);
  };
  const addInteriorLight = (x, z, color = 0xfff0d4, intensity = 8.2, distance = 26) => {
    const pt = new THREE.PointLight(color, intensity, distance, 1.4);
    pt.position.set(x, 3.65, z);
    root.add(pt);
    interiorLights.push(pt);
  };

  // Light panels in all 5 rooms; 4 pooled PointLights cover all interior zones
  addInteriorLight(0, -14.5, 0xfff2dc, 8.8, 28);
  addInteriorLight(-22.5, 8.0, 0xfff0d4, 8.0, 25);
  addInteriorLight(-22.5, -10.5, 0xeef6ff, 8.0, 25);
  addInteriorLight(22.5, 0.0, 0xf2f4f8, 9.0, 32);

  addCeilingPanel(-6.0, -14.5);
  addCeilingPanel(6.0, -14.5);
  addCeilingPanel(-22.5, 10.5);
  addCeilingPanel(-22.5, -10.5);
  addCeilingPanel(22.5, 10.5);
  addCeilingPanel(22.5, -10.5);

  // ROOM 1: Central Ana Lobi & Resepsiyon
  addBox(6.4, 1.08, 1.1, woodWalnutMat, 0, 0.72, -17.5, 0, 0, false, true);
  addBox(6.6, 0.08, 1.3, trimWhiteMat, 0, 1.28, -17.5, 0, 0, false, true);
  worldGrid.addBoxCollider(-3.3, 3.3, -18.2, -16.8, 1.5, 'furniture', 0);
  addBox(0.75, 0.48, 0.06, screenGlowMat, -1.2, 1.55, -17.5, 0, 0, false, false);
  addBox(0.75, 0.48, 0.06, screenGlowMat, 1.2, 1.55, -17.5, 0, 0, false, false);

  const lobbySign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 0.46,
    depth: 0.14,
    haloColor: 0x24e8ff,
    withEmblem: true,
    castShadow: false,
    textures,
    atmosphere,
    engine
  });
  lobbySign.position.set(0, 2.35, -22.6);
  root.add(lobbySign);

  [-9.8, 9.8].forEach((lx) => {
    addBox(2.6, 0.46, 1.0, fabricBlueMat, lx, 0.41, -12.0, 0, 0, false, true);
    addBox(2.6, 0.45, 0.25, fabricBlueMat, lx, 0.78, -11.6, 0, 0, false, true);
    addBox(1.5, 0.36, 0.9, glassMat, lx, 0.36, -13.6, 0, 0, false, true);
    worldGrid.addBoxCollider(lx - 1.4, lx + 1.4, -14.1, -11.4, 1.2, 'furniture', 0);
  });

  // ROOM 2: Yönetici / Baki Ofisi
  addBox(4.8, 0.04, 6.2, fabricBurgundyMat, -22.5, 0.21, 10.5, 0, 0, false, true);
  addBox(3.4, 0.78, 1.4, woodWalnutMat, -22.5, 0.58, 7.8, 0, 0, false, true);
  addBox(0.9, 1.15, 0.85, leatherDarkMat, -22.5, 0.78, 6.3, 0, 0, false, true);
  addBox(1.1, 0.55, 0.07, screenGlowMat, -22.5, 1.28, 7.9, 0, 0, false, false);
  worldGrid.addBoxCollider(-24.3, -20.7, 7.0, 8.6, 1.4, 'furniture', 0);
  addBox(0.8, 2.8, 4.6, woodWalnutMat, -29.2, 1.58, 10.5, 0, 0, false, true);
  addBox(0.9, 0.65, 0.9, fabricBlueMat, -23.6, 0.5, 10.2, 0, 0, false, true);
  addBox(0.9, 0.65, 0.9, fabricBlueMat, -21.4, 0.5, 10.2, 0, 0, false, true);

  // ROOM 3: Toplantı & Konferans Salonu
  addBox(2.4, 0.78, 8.6, woodWalnutMat, -22.5, 0.58, -10.5, 0, 0, false, true);
  worldGrid.addBoxCollider(-23.8, -21.2, -14.9, -6.1, 1.4, 'furniture', 0);
  for (let cz = -13.5; cz <= -7.5; cz += 2.0) {
    addBox(0.65, 0.95, 0.65, leatherDarkMat, -24.4, 0.66, cz, 0, 0, false, true);
    addBox(0.65, 0.95, 0.65, leatherDarkMat, -20.6, 0.66, cz, 0, 0, false, true);
  }
  addBox(4.8, 2.2, 0.14, screenGlowMat, -22.5, 2.2, -22.5, 0, 0, false, false);

  // ROOM 4: Bilişim & Tasarım Laboratuvarı
  [7.0, 12.2].forEach((rz) => {
    addBox(5.8, 0.76, 1.1, trimWhiteMat, 22.5, 0.56, rz, 0, 0, false, true);
    worldGrid.addBoxCollider(19.5, 25.5, rz - 0.6, rz + 0.6, 1.4, 'furniture', 0);
    [-1.8, 0, 1.8].forEach((ox) => {
      addBox(0.85, 0.5, 0.06, screenGlowMat, 22.5 + ox, 1.22, rz, 0, 0, false, false);
      addBox(0.6, 0.85, 0.6, leatherDarkMat, 22.5 + ox, 0.62, rz + 1.0, 0, 0, false, true);
    });
  });
  addBox(1.1, 2.5, 1.2, darkMetalMat, 29.0, 1.43, 9.5, 0, 0, false, true);

  // ROOM 5: Baki Kafeterya & Dinlenme Salonu
  addBox(1.3, 1.1, 6.2, woodWalnutMat, 28.4, 0.73, -11.0, 0, 0, false, true);
  addBox(1.4, 0.1, 6.4, trimWhiteMat, 28.4, 1.32, -11.0, 0, 0, false, true);
  worldGrid.addBoxCollider(27.6, 29.2, -14.2, -7.8, 1.5, 'furniture', 0);
  addBox(0.65, 0.58, 0.9, darkMetalMat, 28.5, 1.65, -11.0, 0, 0, false, true);

  const cafeTopGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.08, 12);
  const cafeLegGeo = new THREE.CylinderGeometry(0.08, 0.25, 0.76, 8);
  [-15.0, -10.5, -6.0].forEach((tz) => {
    batcher.addGeometry(cafeTopGeo, trimWhiteMat, 22.0, 0.95, tz, 0, 0, 0, 1, 1, 1, false, true);
    batcher.addGeometry(cafeLegGeo, darkMetalMat, 22.0, 0.56, tz, 0, 0, 0, 1, 1, 1, false, true);
    worldGrid.addCircleCollider(22.0, tz, 0.8, 1.2);
  });
  cafeTopGeo.dispose();
  cafeLegGeo.dispose();

  // 5. ICONIC EXTERIOR 3D EMBOSSED "BAKİ BİNASI" SIGNS
  const frontSign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 1.05,
    depth: 0.28,
    haloColor: 0x24e8ff,
    withEmblem: true,
    castShadow: true,
    textures,
    atmosphere,
    engine
  });
  frontSign.position.set(0, cHeight - 1.65, cZ + cDepth * 0.5 + 0.42);
  root.add(frontSign);

  const friezeWash = new THREE.PointLight(0x3be8ff, 0, 18, 1.8);
  friezeWash.position.set(0, cHeight - 0.7, cZ + cDepth * 0.5 + 2.5);
  root.add(friezeWash);
  atmosphere.registerNightLight(friezeWash, 6.5);

  const canopySign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 0.34,
    depth: 0.12,
    haloColor: 0xff4fd8,
    withEmblem: true,
    castShadow: false,
    textures,
    atmosphere,
    engine
  });
  canopySign.position.set(0, 3.7, mainEntryZ + 2.65);
  root.add(canopySign);

  const roofSignY = cHeight + 3.1;
  addBox(17.5, 0.25, 0.4, darkMetalMat, 0, roofSignY + 0.45, cZ + 2.4);
  for (let px = -7.5; px <= 7.5; px += 3.75) {
    addBox(0.22, 2.5, 0.22, darkMetalMat, px, roofSignY + 1.25, cZ + 2.4);
  }
  const rooftopSign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 1.72,
    depth: 0.42,
    haloColor: 0xff4fd8,
    withEmblem: false,
    castShadow: true,
    textures,
    atmosphere,
    engine
  });
  rooftopSign.position.set(0, roofSignY + 0.7, cZ + 2.65);
  root.add(rooftopSign);

  const rooftopGlow = new THREE.PointLight(0xff4fd8, 0, 32, 1.5);
  rooftopGlow.position.set(0, roofSignY + 2.4, cZ + 5.2);
  root.add(rooftopGlow);
  atmosphere.registerNightLight(rooftopGlow, 10.0);

  [-22.5, 0, 22.5].forEach((ux, i) => {
    const uplight = new THREE.PointLight(i === 1 ? 0x9bdcff : 0xffe0b2, 0, 22, 1.6);
    uplight.position.set(ux, 2.5, i === 1 ? -4.5 : 22.5);
    root.add(uplight);
    atmosphere.registerNightLight(uplight, 4.8);
  });

  // 6. Twin White Flagpoles
  const flagMat = track(new THREE.MeshStandardMaterial({
    color: 0xd61f2c,
    roughness: 0.65,
    side: THREE.DoubleSide
  }));
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 10.5, 8);
  const flagGeo = track(new THREE.PlaneGeometry(2.1, 1.35, 8, 3));
  const flagMeshes = [];

  [6.6, 8.2].forEach((fx, idx) => {
    batcher.addGeometry(poleGeo, trimWhiteMat, fx, 5.25, -2.5, 0, 0, 0, 1, 1, 1, true, true);
    worldGrid.addCircleCollider(fx, -2.5, 0.22, 10);

    if (idx === 0) {
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(fx + 1.05, 9.5, -2.5);
      flag.castShadow = true;
      root.add(flag);
      flagMeshes.push(flag);
    }
  });
  poleGeo.dispose();

  // 7. Courtyard Signature Markings
  const emblemMat = track(new THREE.MeshStandardMaterial({
    map: textures.courtyardEmblem,
    transparent: true,
    roughness: 0.78
  }));
  const emblemPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(5.6, 5.6)), emblemMat);
  emblemPlane.rotation.x = -Math.PI / 2;
  emblemPlane.position.set(0, 0.2, 13.5);
  emblemPlane.receiveShadow = true;
  root.add(emblemPlane);

  const hopColors = [0xd63c37, 0x3b82d6, 0xf2b729, 0x45a85f];
  const hopMats = hopColors.map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })));
  const hopGeo = new THREE.PlaneGeometry(1.1, 1.1);
  for (let i = 0; i < 6; i++) {
    batcher.addGeometry(
      hopGeo,
      hopMats[i % hopMats.length],
      -10.5 + (i % 2) * 1.18, 0.2, 17.5 + Math.floor(i / 2) * 1.18,
      -Math.PI / 2, 0, 0, 1, 1, 1, false, true
    );
  }
  hopGeo.dispose();

  const chessMat = track(new THREE.MeshStandardMaterial({
    map: textures.courtyardChess,
    roughness: 0.72
  }));
  const chessBoard = new THREE.Mesh(track(new THREE.PlaneGeometry(5.8, 5.8)), chessMat);
  chessBoard.rotation.x = -Math.PI / 2;
  chessBoard.position.set(11.0, 0.2, 16.5);
  chessBoard.receiveShadow = true;
  root.add(chessBoard);

  const pieceGeo = new THREE.CylinderGeometry(0.14, 0.24, 0.72, 8);
  const whitePieceMat = track(new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.45 }));
  const blackPieceMat = track(new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.45 }));
  for (let p = 0; p < 8; p++) {
    const isWhite = p < 4;
    batcher.addGeometry(
      pieceGeo,
      isWhite ? whitePieceMat : blackPieceMat,
      8.8 + (p % 4) * 1.45, 0.55, isWhite ? 14.3 : 18.7,
      0, 0, 0, 1, 1, 1, true, true
    );
  }
  pieceGeo.dispose();

  // 8. Right-Side Wooden Deck Kids Playground (fence pickets batched!)
  const deckMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3328, roughness: 0.86 }));
  addBox(12.0, 0.28, 17.0, deckMat, 36.6, 0.14, 15.0, 0, 0, false, true);

  const fencePostGeo = new THREE.BoxGeometry(0.16, 1.05, 0.16);
  addBox(12.0, 0.12, 0.1, trimWhiteMat, 36.6, 0.78, 23.4, 0, 0, false, true);
  addBox(0.1, 0.12, 17.0, trimWhiteMat, 42.5, 0.78, 15.0, 0, 0, false, true);
  for (let px = 31.0; px <= 42.5; px += 0.75) {
    batcher.addGeometry(fencePostGeo, trimWhiteMat, px, 0.52, 23.4, 0, 0, 0, 1, 1, 1, false, true);
  }
  for (let pz = 6.8; pz <= 23.4; pz += 0.75) {
    batcher.addGeometry(fencePostGeo, trimWhiteMat, 42.5, 0.52, pz, 0, 0, 0, 1, 1, 1, false, true);
  }
  fencePostGeo.dispose();

  const slideYellowMat = track(new THREE.MeshStandardMaterial({ color: 0xf4b622, roughness: 0.4 }));
  const slideRedMat = track(new THREE.MeshStandardMaterial({ color: 0xd9383a, roughness: 0.45 }));
  const slideBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x2a76cf, roughness: 0.45 }));
  addBox(2.2, 2.4, 2.2, slideRedMat, 37.5, 1.35, 14.5);
  addBox(2.6, 0.6, 2.6, slideBlueMat, 37.5, 2.75, 14.5);
  const chuteGeo = new THREE.BoxGeometry(1.0, 0.25, 3.6);
  batcher.addGeometry(chuteGeo, slideYellowMat, 35.4, 1.35, 16.4, 0.45, -0.5, 0, 1, 1, 1, true, true);
  chuteGeo.dispose();
  worldGrid.addBoxCollider(30.6, 42.7, 6.5, 23.7, 3.0, 'playground');

  // 9. Shrubs, Hedges, Courtyard Benches, Perimeter Walls
  const hedgeMat = track(new THREE.MeshStandardMaterial({ color: 0x3b6928, roughness: 0.85 }));
  const redBushMat = track(new THREE.MeshStandardMaterial({ color: 0xb61e34, roughness: 0.8 }));
  const benchMat = track(new THREE.MeshStandardMaterial({ color: 0xb0322b, roughness: 0.6 }));
  const cypressGeo = new THREE.ConeGeometry(0.85, 3.4, 8);

  for (const sx of [-14.2, 14.2]) {
    addBox(1.1, 0.75, 28.0, hedgeMat, sx, 0.45, 2.0);
    for (const bz of [-2, 8]) {
      addBox(0.7, 0.45, 2.1, benchMat, sx + (sx < 0 ? 1.1 : -1.1), 0.35, bz);
    }
  }

  [[-29.5, 20.5], [-15.8, 20.5], [15.8, 20.5], [29.5, 20.5]].forEach(([cx, cz]) => {
    batcher.addGeometry(cypressGeo, hedgeMat, cx, 1.7, cz, 0, 0, 0, 1, 1, 1, true, true);
  });
  cypressGeo.dispose();

  const redBushGeo = new THREE.SphereGeometry(1.35, 10, 8);
  batcher.addGeometry(redBushGeo, redBushMat, 16.6, 0.9, 17.5, 0, 0, 0, 1.2, 0.85, 1.2, true, true);
  redBushGeo.dispose();

  const wallMat = track(new THREE.MeshStandardMaterial({ color: 0xded9cf, roughness: 0.82 }));
  addBox(1.0, 1.2, 58, wallMat, -36.5, 0.6, 4);
  addBox(1.0, 1.2, 42, wallMat, 43.2, 0.6, -4);
  worldGrid.addBoxCollider(-37.2, -35.8, -25, 33, 2.5, 'campus-wall');
  worldGrid.addBoxCollider(42.5, 43.9, -25, 17, 2.5, 'campus-wall');

  // Flush all batched Baki Binasi static meshes into minimal draw calls
  batcher.flush(root);

  return {
    group: root,
    getInteriorRoomName(pos) {
      if (pos.z < -23.0 || pos.z > 19.2 || Math.abs(pos.x) > 30.2) return null;
      if (pos.x >= -14.8 && pos.x <= 14.8 && pos.z <= -8.2) {
        return 'BAKİ BİNASI • Ana Lobi';
      }
      if (pos.x < -14.8) {
        return pos.z > 1.5 ? 'BAKİ BİNASI • Yönetici Ofisi' : 'BAKİ BİNASI • Toplantı Salonu';
      }
      if (pos.x > 14.8) {
        return pos.z > 1.5 ? 'BAKİ BİNASI • Bilişim Lab' : 'BAKİ BİNASI • Kafeterya';
      }
      return null;
    },
    update(time, playerPos) {
      // Enable interior lights only when player is near or inside Baki Binasi
      const px = playerPos ? playerPos.x : 0;
      const pz = playerPos ? playerPos.z : 0;
      const nearInterior = Math.abs(px) < 46 && pz > -34 && pz < 32;
      for (let i = 0; i < interiorLights.length; i++) {
        interiorLights[i].visible = nearInterior;
      }

      // Skip vertex buffer upload for flag if player is far away
      const distSq = (px - 6.6) * (px - 6.6) + (pz + 2.5) * (pz + 2.5);
      if (distSq > 85 * 85) return;

      for (const flag of flagMeshes) {
        const pos = flag.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const distFromPole = x + 1.05;
          pos.setZ(i, Math.sin(time * 4.2 - distFromPole * 2.4) * 0.16 * (distFromPole / 2.1));
        }
        pos.needsUpdate = true;
      }
    }
  };
}
