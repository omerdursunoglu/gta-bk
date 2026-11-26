import * as THREE from 'three/webgpu';
import { createBaki3DSign } from '../graphics/Sign3DBuilder.js';

/**
 * Enterable 3D architectural recreation of the landmark "BAKİ BİNASI":
 * - Exterior matches the reference photograph (U-wings, brown standing-seam roofs,
 *   white cornices, perforated triangular-lattice arches & central portal, twin flagpoles,
 *   courtyard markings & side kids playground)
 * - Ground floor (y: 0.18..4.15m) is completely ENTERABLE with 5 connected furnished rooms:
 *   1. Ana Lobi & Resepsiyon (Central Atrium)
 *   2. Yönetici / Baki Ofisi (Front-Left Wing)
 *   3. Toplantı & Konferans Salonu (Back-Left Wing)
 *   4. Bilişim & Tasarım Laboratuvarı (Front-Right Wing)
 *   5. Baki Kafeterya & Lounge (Back-Right Wing)
 */
export function buildBakiLandmark(engine, atmosphere, textures, worldGrid) {
  const root = new THREE.Group();
  root.name = 'BakiBinasiLandmark';

  const track = (obj) => engine.trackDisposable(obj);

  // Exterior & Interior PBR Materials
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

  const glassMat = track(new THREE.MeshPhysicalMaterial({
    color: 0x16222c,
    map: textures.glassMap,
    roughnessMap: textures.glassRough,
    roughness: 0.12,
    metalness: 0.25,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.75
  }));

  const clearDoorGlassMat = track(new THREE.MeshPhysicalMaterial({
    color: 0x9ed6ea,
    transparent: true,
    opacity: 0.36,
    roughness: 0.06,
    metalness: 0.15,
    reflectivity: 0.95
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

  const addBox = (w, h, d, mat, x, y, z, parent = root, cast = true) => {
    const geo = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addWallWithCollider = (cx, cz, w, d, h, mat, tag = 'baki-wall') => {
    addBox(w, h, d, mat, cx, h * 0.5, cz, root);
    worldGrid.addBoxCollider(cx - w * 0.5, cx + w * 0.5, cz - d * 0.5, cz + d * 0.5, h, tag, 0);
  };

  // 1. Wide Concrete Courtyard + Interior Marble Ground Slab
  const courtSlab = addBox(74, 0.18, 62, courtyardMat, 0, 0.09, 5, root, false);
  courtSlab.receiveShadow = true;

  // Polished interior floor covering the entire U-building footprint
  addBox(60, 0.04, 15.6, marbleFloorMat, 0, 0.19, -15.5, root, false);
  addBox(15.2, 0.04, 42.6, marbleFloorMat, -22.5, 0.19, -2.0, root, false);
  addBox(15.2, 0.04, 42.6, marbleFloorMat, 22.5, 0.19, -2.0, root, false);

  // Ground-floor continuous interior ceiling slab at y = 4.18 (keeps rain/sun shadows crisp)
  addBox(60.5, 0.25, 15.8, innerWallMat, 0, 4.18, -15.5, root, false);
  addBox(15.6, 0.25, 42.8, innerWallMat, -22.5, 4.18, -2.0, root, false);
  addBox(15.6, 0.25, 42.8, innerWallMat, 22.5, 4.18, -2.0, root, false);

  // 2. Build Left & Right Wings (Hollow Enterable Ground Floor + Upper 2-3 Floors)
  const buildWing = (sideSign) => {
    const wing = new THREE.Group();
    const wx = sideSign * 22.5;
    wing.position.set(wx, 0, -2);

    const wingW = 15.6;
    const wingD = 43.0;
    const wingH = 12.6;
    const groundH = 4.15;

    // Upper 2nd & 3rd floor solid exterior massing (y = 4.15 .. 12.6)
    const upperH = wingH - groundH;
    addBox(wingW - 0.6, upperH, wingD - 4.0, stuccoMat, 0, groundH + upperH * 0.5, -1.6, wing);

    // 3 horizontal ribbon glass bands (floors 1, 2, 3 — ground floor uses recessed openable/perimeter walls)
    for (let floor = 1; floor < 3; floor++) {
      const fy = 2.0 + floor * 3.9;
      addBox(wingW - 0.35, 2.15, wingD - 5.0, glassMat, 0, fy, -1.6, wing, false);
      addBox(wingW + 0.15, 0.85, wingD - 3.6, trimWhiteMat, 0, fy + 1.55, -1.5, wing);
    }
    // Ground floor spandrel slab above open ground rooms
    addBox(wingW + 0.15, 0.65, wingD - 3.6, trimWhiteMat, 0, groundH - 0.1, -1.5, wing);

    // Thick overhanging white roof cornice/parapet frame
    addBox(wingW + 0.8, 1.15, wingD + 0.8, trimWhiteMat, 0, wingH + 0.45, 0, wing);

    // Dark brown standing-seam hipped roof inside parapet
    const roofBaseW = wingW - 0.9;
    const roofBaseD = wingD - 1.2;
    const roofShape = new THREE.ConeGeometry(1, 2.3, 4);
    roofShape.rotateY(Math.PI / 4);
    track(roofShape);
    const roofMesh = new THREE.Mesh(roofShape, darkRoofMat);
    roofMesh.scale.set(roofBaseW * 0.72, 1, roofBaseD * 0.72);
    roofMesh.position.set(0, wingH + 1.95, 0);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    wing.add(roofMesh);

    // Monumental Front Semicircular Perforated Lattice Arch Wall (z = +21.15 in local -> world Z = +19.15)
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

    const archGeo = track(new THREE.ExtrudeGeometry(archShape, {
      depth: 0.75,
      bevelEnabled: false
    }));
    const uvAttr = archGeo.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 0.14, uvAttr.getY(i) * 0.14);
    }
    const archMesh = new THREE.Mesh(archGeo, latticeMat);
    archMesh.position.set(0, 0, archWallZ - 0.35);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    wing.add(archMesh);

    // Solid white corner pilasters flanking the arch
    addBox(2.2, wingH, 0.95, trimWhiteMat, -hw + 1.1, wingH * 0.5, archWallZ, wing);
    addBox(2.2, wingH, 0.95, trimWhiteMat, hw - 1.1, wingH * 0.5, archWallZ, wing);

    // Upper Arch Glass (Y: 3.7 .. 9.3, leaving ground entrance open underneath!)
    addBox(10.6, 5.5, 0.45, glassMat, 0, 6.5, archWallZ - 1.35, wing, false);

    // Ground Floor Front Entrance Walls flanking the 4.8m wide open double doorway!
    addBox(3.0, groundH, 0.5, glassMat, -4.1, groundH * 0.5, archWallZ - 1.35, wing, false);
    addBox(3.0, groundH, 0.5, glassMat, 4.1, groundH * 0.5, archWallZ - 1.35, wing, false);
    addBox(5.2, 0.75, 0.5, trimWhiteMat, 0, 3.78, archWallZ - 1.35, wing, false);
    // Open sliding glass doors tucked on sides
    addBox(1.2, 3.3, 0.08, clearDoorGlassMat, -2.5, 1.85, archWallZ - 1.35, wing, false);
    addBox(1.2, 3.3, 0.08, clearDoorGlassMat, 2.5, 1.85, archWallZ - 1.35, wing, false);

    // Projecting White Entrance Canopy Portico + Steps inside Arch
    addBox(7.2, 0.52, 4.0, trimWhiteMat, 0, 3.65, archWallZ + 1.2, wing);
    addBox(6.8, 0.2, 3.6, darkMetalMat, 0, 3.35, archWallZ + 1.15, wing, false);
    addBox(6.6, 0.22, 2.2, trimWhiteMat, 0, 0.22, archWallZ + 0.7, wing, false);
    addBox(7.0, 0.14, 2.9, trimWhiteMat, 0, 0.08, archWallZ + 0.9, wing, false);

    // Ground floor outer & inner perimeter walls (with open corridor into Central Lobby!)
    const outerX = sideSign > 0 ? wx + 7.4 : wx - 7.4;
    const innerX = sideSign > 0 ? wx - 7.4 : wx + 7.4;

    // Outer full-length ground wall
    addWallWithCollider(outerX, -2.0, 0.6, wingD - 1.5, groundH, innerWallMat, 'baki-interior');
    // Inner courtyard wall (from Z = -8.2 to Z = +18.2; Z = -22..-8.2 stays OPEN corridor to lobby!)
    addWallWithCollider(innerX, 5.0, 0.6, 26.4, groundH, innerWallMat, 'baki-interior');
    // Ground-floor glass ribbon visual strip along courtyard wall
    addBox(0.2, 2.2, 25.0, glassMat, innerX - sideSign * 0.25, 2.3, 5.0, root, false);

    // Front arch flanking colliders (leaving X: wx-2.5 .. wx+2.5 completely open doorway!)
    const frontZ = -2 + archWallZ - 0.6;
    worldGrid.addBoxCollider(wx - hw - 0.3, wx - 2.5, frontZ - 1.0, frontZ + 1.0, groundH, 'baki-interior', 0);
    worldGrid.addBoxCollider(wx + 2.5, wx + hw + 0.3, frontZ - 1.0, frontZ + 1.0, groundH, 'baki-interior', 0);

    // Room divider wall at Z = +1.5 (with open doorway on the courtyard-facing side!)
    const divOuterW = 10.6;
    const divCx = sideSign > 0 ? (wx + 2.3) : (wx - 2.3);
    addWallWithCollider(divCx, 1.5, divOuterW, 0.45, groundH, innerWallMat, 'baki-interior');

    // Upper floor solid collider (minY = 4.15 so player walks freely inside ground floor!)
    worldGrid.addBoxCollider(
      wx - wingW * 0.5 - 0.3,
      wx + wingW * 0.5 + 0.3,
      -2 - wingD * 0.5,
      -2 + wingD * 0.5 + 1.2,
      wingH + 2,
      'baki-wing-upper',
      groundH
    );

    root.add(wing);
  };

  buildWing(-1);
  buildWing(1);

  // 3. Central Connecting Block (Enterable Atrium Lobby, x: -15..15, z: -23.5..-8.2)
  const centerBlock = new THREE.Group();
  const cWidth = 30.0;
  const cDepth = 16.0;
  const cHeight = 15.0;
  const cZ = -15.5;
  const groundH = 4.15;

  // Rear solid wall across entire back of U-complex (Z = -23.2)
  addWallWithCollider(0, -23.2, 60.6, 0.9, groundH, stuccoMat, 'baki-interior');
  // Upper floors rear & central massing (y = 4.15 .. 15.0)
  addBox(cWidth, cHeight - groundH, cDepth - 2.0, stuccoMat, 0, groundH + (cHeight - groundH) * 0.5, cZ - 1.0, centerBlock);

  // Central Upper Atrium Glass (above main open doorway, y = 3.9 .. 11.4)
  addBox(16.2, 7.5, 0.65, glassMat, 0, 7.65, cZ + cDepth * 0.5 - 1.8, centerBlock, false);

  // Ground-floor left & right glazed portal wings flanking the 6.4m wide central open entrance!
  addBox(5.2, groundH, 0.55, glassMat, -5.8, groundH * 0.5, cZ + cDepth * 0.5 - 1.8, centerBlock, false);
  addBox(5.2, groundH, 0.55, glassMat, 5.8, groundH * 0.5, cZ + cDepth * 0.5 - 1.8, centerBlock, false);
  // Open sliding glass doors tucked on sides
  addBox(1.5, 3.4, 0.08, clearDoorGlassMat, -3.5, 1.9, cZ + cDepth * 0.5 - 1.8, centerBlock, false);
  addBox(1.5, 3.4, 0.08, clearDoorGlassMat, 3.5, 1.9, cZ + cDepth * 0.5 - 1.8, centerBlock, false);

  // Central Monumental Perforated Lattice Frame (piers + top lintel)
  addBox(4.2, 12.2, 0.9, latticeMat, -9.8, 6.1, cZ + cDepth * 0.5 - 0.4, centerBlock);
  addBox(4.2, 12.2, 0.9, latticeMat, 9.8, 6.1, cZ + cDepth * 0.5 - 0.4, centerBlock);
  addBox(23.8, 2.3, 0.9, latticeMat, 0, 11.05, cZ + cDepth * 0.5 - 0.4, centerBlock);

  // Top Frieze Band holding front "BAKİ BİNASI" 3D sign
  addBox(cWidth + 0.6, 2.7, 1.5, trimWhiteMat, 0, cHeight - 1.2, cZ + cDepth * 0.5 - 0.35, centerBlock);
  // Raised Central Penthouse Block on roof
  addBox(19.0, 2.8, 10.5, trimWhiteMat, 0, cHeight + 1.4, cZ - 1.2, centerBlock);
  addBox(18.0, 0.4, 9.5, darkRoofMat, 0, cHeight + 2.9, cZ - 1.2, centerBlock);

  // Central Projecting Entrance Portico Canopy & Steps
  const mainEntryZ = cZ + cDepth * 0.5 + 1.8;
  addBox(8.6, 0.62, 5.2, trimWhiteMat, 0, 3.85, mainEntryZ, centerBlock);
  addBox(8.2, 0.2, 4.8, darkMetalMat, 0, 3.5, mainEntryZ, centerBlock, false);
  addBox(0.28, 3.8, 0.28, trimWhiteMat, -3.9, 1.9, mainEntryZ + 2.1, centerBlock);
  addBox(0.28, 3.8, 0.28, trimWhiteMat, 3.9, 1.9, mainEntryZ + 2.1, centerBlock);
  addBox(8.4, 0.32, 3.8, trimWhiteMat, 0, 0.16, mainEntryZ + 0.5, centerBlock, false);

  // Front central wall colliders leaving X: -3.2 .. +3.2 completely open!
  const cFrontZ = cZ + cDepth * 0.5 - 1.1;
  worldGrid.addBoxCollider(-15.2, -3.2, cFrontZ - 0.9, cFrontZ + 0.9, groundH, 'baki-interior', 0);
  worldGrid.addBoxCollider(3.2, 15.2, cFrontZ - 0.9, cFrontZ + 0.9, groundH, 'baki-interior', 0);
  // Upper floors central collider (minY = 4.15)
  worldGrid.addBoxCollider(-15.5, 15.5, cZ - cDepth * 0.5, cZ + cDepth * 0.5 + 0.8, cHeight + 3, 'baki-center-upper', groundH);
  root.add(centerBlock);

  // 4. FURNISHED INTERIOR ROOMS (5 Rooms + Interior Lights)
  const addCeilingPanel = (x, z, w = 2.8, d = 1.2) => {
    addBox(w, 0.08, d, ceilingLightMat, x, 4.04, z, root, false);
  };
  const addInteriorLight = (x, z, color = 0xfff0d4, intensity = 7.5) => {
    const pt = new THREE.PointLight(color, intensity, 22, 1.45);
    pt.position.set(x, 3.65, z);
    root.add(pt);
    addCeilingPanel(x, z);
  };

  // ROOM 1: Central Ana Lobi & Resepsiyon
  addInteriorLight(-6.0, -14.5, 0xfff2dc, 7.0);
  addInteriorLight(6.0, -14.5, 0xfff2dc, 7.0);
  // Reception Desk + Monitors
  addBox(6.4, 1.08, 1.1, woodWalnutMat, 0, 0.72, -17.5, root);
  addBox(6.6, 0.08, 1.3, trimWhiteMat, 0, 1.28, -17.5, root);
  worldGrid.addBoxCollider(-3.3, 3.3, -18.2, -16.8, 1.5, 'furniture', 0);
  addBox(0.75, 0.48, 0.06, screenGlowMat, -1.2, 1.55, -17.5, root);
  addBox(0.75, 0.48, 0.06, screenGlowMat, 1.2, 1.55, -17.5, root);
  // Interior backlit BAKİ BİNASI wall logo behind reception
  const lobbySign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 0.46,
    depth: 0.14,
    haloColor: 0x24e8ff,
    withEmblem: true,
    textures,
    atmosphere,
    engine
  });
  lobbySign.position.set(0, 2.35, -22.6);
  root.add(lobbySign);
  // Lounge Sofas & Coffee Tables
  [-9.8, 9.8].forEach((lx) => {
    addBox(2.6, 0.46, 1.0, fabricBlueMat, lx, 0.41, -12.0, root);
    addBox(2.6, 0.45, 0.25, fabricBlueMat, lx, 0.78, -11.6, root);
    addBox(1.5, 0.36, 0.9, glassMat, lx, 0.36, -13.6, root);
    worldGrid.addBoxCollider(lx - 1.4, lx + 1.4, -14.1, -11.4, 1.2, 'furniture', 0);
  });

  // ROOM 2 (Front-Left): Yönetici / Baki Ofisi (x: -22.5, z: +3..+18)
  addInteriorLight(-22.5, 10.5, 0xfff0d4, 7.5);
  // Executive Desk + Chair + Dual Monitor + Rug
  addBox(4.8, 0.04, 6.2, fabricBurgundyMat, -22.5, 0.21, 10.5, root, false);
  addBox(3.4, 0.78, 1.4, woodWalnutMat, -22.5, 0.58, 7.8, root);
  addBox(0.9, 1.15, 0.85, leatherDarkMat, -22.5, 0.78, 6.3, root);
  addBox(1.1, 0.55, 0.07, screenGlowMat, -22.5, 1.28, 7.9, root);
  worldGrid.addBoxCollider(-24.3, -20.7, 7.0, 8.6, 1.4, 'furniture', 0);
  // Bookshelf along outer left wall
  addBox(0.8, 2.8, 4.6, woodWalnutMat, -29.2, 1.58, 10.5, root);
  // Visitor armchairs
  addBox(0.9, 0.65, 0.9, fabricBlueMat, -23.6, 0.5, 10.2, root);
  addBox(0.9, 0.65, 0.9, fabricBlueMat, -21.4, 0.5, 10.2, root);

  // ROOM 3 (Back-Left): Toplantı & Konferans Salonu (x: -22.5, z: -21..-1)
  addInteriorLight(-22.5, -10.5, 0xeef6ff, 7.5);
  // Long Conference Table + 8 Chairs
  addBox(2.4, 0.78, 8.6, woodWalnutMat, -22.5, 0.58, -10.5, root);
  worldGrid.addBoxCollider(-23.8, -21.2, -14.9, -6.1, 1.4, 'furniture', 0);
  for (let cz = -13.5; cz <= -7.5; cz += 2.0) {
    addBox(0.65, 0.95, 0.65, leatherDarkMat, -24.4, 0.66, cz, root);
    addBox(0.65, 0.95, 0.65, leatherDarkMat, -20.6, 0.66, cz, root);
  }
  // Wall Presentation Screen
  addBox(4.8, 2.2, 0.14, screenGlowMat, -22.5, 2.2, -22.5, root);

  // ROOM 4 (Front-Right): Bilişim & Tasarım Laboratuvarı (x: +22.5, z: +3..+18)
  addInteriorLight(22.5, 10.5, 0xe8f8ff, 7.8);
  // 2 rows of workstation desks with glowing monitors
  [7.0, 12.2].forEach((rz) => {
    addBox(5.8, 0.76, 1.1, trimWhiteMat, 22.5, 0.56, rz, root);
    worldGrid.addBoxCollider(19.5, 25.5, rz - 0.6, rz + 0.6, 1.4, 'furniture', 0);
    [-1.8, 0, 1.8].forEach((ox) => {
      addBox(0.85, 0.5, 0.06, screenGlowMat, 22.5 + ox, 1.22, rz, root);
      addBox(0.6, 0.85, 0.6, leatherDarkMat, 22.5 + ox, 0.62, rz + 1.0, root);
    });
  });
  // Server rack cabinet
  addBox(1.1, 2.5, 1.2, darkMetalMat, 29.0, 1.43, 9.5, root);

  // ROOM 5 (Back-Right): Baki Kafeterya & Dinlenme Salonu (x: +22.5, z: -21..-1)
  addInteriorLight(22.5, -10.5, 0xffebd1, 7.5);
  // Espresso Bar Counter
  addBox(1.3, 1.1, 6.2, woodWalnutMat, 28.4, 0.73, -11.0, root);
  addBox(1.4, 0.1, 6.4, trimWhiteMat, 28.4, 1.32, -11.0, root);
  worldGrid.addBoxCollider(27.6, 29.2, -14.2, -7.8, 1.5, 'furniture', 0);
  // Espresso machine + illuminated sign
  addBox(0.65, 0.58, 0.9, darkMetalMat, 28.5, 1.65, -11.0, root);
  // 3 Café round tables
  [-15.0, -10.5, -6.0].forEach((tz) => {
    const tbl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 14)), trimWhiteMat);
    tbl.position.set(22.0, 0.95, tz);
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.25, 0.76, 10)), darkMetalMat);
    leg.position.set(22.0, 0.56, tz);
    root.add(tbl, leg);
    worldGrid.addCircleCollider(22.0, tz, 0.8, 1.2);
  });

  // 5. ICONIC EXTERIOR 3D EMBOSSED "BAKİ BİNASI" SIGNS
  const frontSign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 1.05,
    depth: 0.28,
    haloColor: 0x24e8ff,
    withEmblem: true,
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
    textures,
    atmosphere,
    engine
  });
  canopySign.position.set(0, 3.7, mainEntryZ + 2.65);
  root.add(canopySign);

  const roofSignY = cHeight + 3.1;
  addBox(17.5, 0.25, 0.4, darkMetalMat, 0, roofSignY + 0.45, cZ + 2.4, root);
  for (let px = -7.5; px <= 7.5; px += 3.75) {
    addBox(0.22, 2.5, 0.22, darkMetalMat, px, roofSignY + 1.25, cZ + 2.4, root);
  }
  const rooftopSign = createBaki3DSign({
    text: 'BAKİ BİNASI',
    scale: 1.72,
    depth: 0.42,
    haloColor: 0xff4fd8,
    withEmblem: false,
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
  const poleGeo = track(new THREE.CylinderGeometry(0.06, 0.09, 10.5, 10));
  const flagGeo = track(new THREE.PlaneGeometry(2.1, 1.35, 10, 4));
  const flagMeshes = [];

  [6.6, 8.2].forEach((fx, idx) => {
    const pole = new THREE.Mesh(poleGeo, trimWhiteMat);
    pole.position.set(fx, 5.25, -2.5);
    pole.castShadow = true;
    root.add(pole);
    worldGrid.addCircleCollider(fx, -2.5, 0.22, 10);

    if (idx === 0) {
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(fx + 1.05, 9.5, -2.5);
      flag.castShadow = true;
      root.add(flag);
      flagMeshes.push(flag);
    }
  });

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
  for (let i = 0; i < 6; i++) {
    const sqMat = track(new THREE.MeshStandardMaterial({
      color: hopColors[i % hopColors.length],
      roughness: 0.75
    }));
    const sq = new THREE.Mesh(track(new THREE.PlaneGeometry(1.1, 1.1)), sqMat);
    sq.rotation.x = -Math.PI / 2;
    sq.position.set(-10.5 + (i % 2) * 1.18, 0.2, 17.5 + Math.floor(i / 2) * 1.18);
    sq.receiveShadow = true;
    root.add(sq);
  }

  const chessMat = track(new THREE.MeshStandardMaterial({
    map: textures.courtyardChess,
    roughness: 0.72
  }));
  const chessBoard = new THREE.Mesh(track(new THREE.PlaneGeometry(5.8, 5.8)), chessMat);
  chessBoard.rotation.x = -Math.PI / 2;
  chessBoard.position.set(11.0, 0.2, 16.5);
  chessBoard.receiveShadow = true;
  root.add(chessBoard);

  const pieceGeo = track(new THREE.CylinderGeometry(0.14, 0.24, 0.72, 10));
  const whitePieceMat = track(new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.45 }));
  const blackPieceMat = track(new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.45 }));
  for (let p = 0; p < 8; p++) {
    const isWhite = p < 4;
    const pm = new THREE.Mesh(pieceGeo, isWhite ? whitePieceMat : blackPieceMat);
    pm.position.set(8.8 + (p % 4) * 1.45, 0.55, isWhite ? 14.3 : 18.7);
    pm.castShadow = true;
    root.add(pm);
  }

  // 8. Right-Side Wooden Deck Kids Playground
  const deckMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3328, roughness: 0.86 }));
  addBox(12.0, 0.28, 17.0, deckMat, 36.6, 0.14, 15.0, root, false);

  const fencePostGeo = track(new THREE.BoxGeometry(0.16, 1.05, 0.16));
  addBox(12.0, 0.12, 0.1, trimWhiteMat, 36.6, 0.78, 23.4, root);
  addBox(0.1, 0.12, 17.0, trimWhiteMat, 42.5, 0.78, 15.0, root);
  for (let px = 31.0; px <= 42.5; px += 0.75) {
    const picket = new THREE.Mesh(fencePostGeo, trimWhiteMat);
    picket.position.set(px, 0.52, 23.4);
    picket.castShadow = true;
    root.add(picket);
  }
  for (let pz = 6.8; pz <= 23.4; pz += 0.75) {
    const picket = new THREE.Mesh(fencePostGeo, trimWhiteMat);
    picket.position.set(42.5, 0.52, pz);
    picket.castShadow = true;
    root.add(picket);
  }

  const slideYellowMat = track(new THREE.MeshStandardMaterial({ color: 0xf4b622, roughness: 0.4 }));
  const slideRedMat = track(new THREE.MeshStandardMaterial({ color: 0xd9383a, roughness: 0.45 }));
  const slideBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x2a76cf, roughness: 0.45 }));
  addBox(2.2, 2.4, 2.2, slideRedMat, 37.5, 1.35, 14.5, root);
  addBox(2.6, 0.6, 2.6, slideBlueMat, 37.5, 2.75, 14.5, root);
  const slideChute = addBox(1.0, 0.25, 3.6, slideYellowMat, 35.4, 1.35, 16.4, root);
  slideChute.rotation.x = 0.45;
  slideChute.rotation.y = -0.5;
  worldGrid.addBoxCollider(30.6, 42.7, 6.5, 23.7, 3.0, 'playground');

  // 9. Shrubs, Hedges, Courtyard Benches, Perimeter Walls
  const hedgeMat = track(new THREE.MeshStandardMaterial({ color: 0x3b6928, roughness: 0.85 }));
  const redBushMat = track(new THREE.MeshStandardMaterial({ color: 0xb61e34, roughness: 0.8 }));
  const cypressGeo = track(new THREE.ConeGeometry(0.85, 3.4, 9));
  track(cypressGeo);

  for (const sx of [-14.2, 14.2]) {
    addBox(1.1, 0.75, 28.0, hedgeMat, sx, 0.45, 2.0, root);
    for (const bz of [-2, 8]) {
      const benchMat = track(new THREE.MeshStandardMaterial({ color: 0xb0322b, roughness: 0.6 }));
      addBox(0.7, 0.45, 2.1, benchMat, sx + (sx < 0 ? 1.1 : -1.1), 0.35, bz, root);
    }
  }

  [[-29.5, 20.5], [-15.8, 20.5], [15.8, 20.5], [29.5, 20.5]].forEach(([cx, cz]) => {
    const cy = new THREE.Mesh(cypressGeo, hedgeMat);
    cy.position.set(cx, 1.7, cz);
    cy.castShadow = true;
    root.add(cy);
  });

  const redBush = new THREE.Mesh(track(new THREE.SphereGeometry(1.35, 10, 8)), redBushMat);
  redBush.scale.set(1.2, 0.85, 1.2);
  redBush.position.set(16.6, 0.9, 17.5);
  redBush.castShadow = true;
  root.add(redBush);

  const wallMat = track(new THREE.MeshStandardMaterial({ color: 0xded9cf, roughness: 0.82 }));
  addBox(1.0, 1.2, 58, wallMat, -36.5, 0.6, 4, root);
  addBox(1.0, 1.2, 42, wallMat, 43.2, 0.6, -4, root);
  worldGrid.addBoxCollider(-37.2, -35.8, -25, 33, 2.5, 'campus-wall');
  worldGrid.addBoxCollider(42.5, 43.9, -25, 17, 2.5, 'campus-wall');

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
    update(time) {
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
