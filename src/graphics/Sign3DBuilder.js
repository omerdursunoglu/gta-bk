import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function rectPath(x0, y0, x1, y1) {
  const p = new THREE.Path();
  p.moveTo(x0, y0);
  p.lineTo(x1, y0);
  p.lineTo(x1, y1);
  p.lineTo(x0, y1);
  p.closePath();
  return p;
}

/**
 * Generates clean bold architectural 3D shapes for Turkish/Latin uppercase glyphs
 * so "BAKİ BİNASI" renders as crisp beveled 3D extruded geometry without external font URLs.
 */
function buildGlyphShapes(ch) {
  const shapes = [];
  const t = 0.21;

  if (ch === ' ') return { shapes, advance: 0.55 };

  if (ch === 'B') {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.62, 0);
    s.lineTo(0.74, 0.1);
    s.lineTo(0.74, 0.41);
    s.lineTo(0.62, 0.5);
    s.lineTo(0.72, 0.59);
    s.lineTo(0.72, 0.9);
    s.lineTo(0.6, 1.0);
    s.lineTo(0, 1.0);
    s.closePath();
    const h1 = new THREE.Path();
    h1.moveTo(t, 0.16);
    h1.lineTo(t, 0.42);
    h1.lineTo(0.51, 0.42);
    h1.lineTo(0.55, 0.36);
    h1.lineTo(0.55, 0.22);
    h1.lineTo(0.51, 0.16);
    h1.closePath();
    const h2 = new THREE.Path();
    h2.moveTo(t, 0.58);
    h2.lineTo(t, 0.84);
    h2.lineTo(0.49, 0.84);
    h2.lineTo(0.53, 0.78);
    h2.lineTo(0.53, 0.64);
    h2.lineTo(0.49, 0.58);
    h2.closePath();
    s.holes.push(h1, h2);
    shapes.push(s);
    return { shapes, advance: 0.9 };
  }

  if (ch === 'A') {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.21, 0);
    s.lineTo(0.26, 0.23);
    s.lineTo(0.54, 0.23);
    s.lineTo(0.59, 0);
    s.lineTo(0.8, 0);
    s.lineTo(0.51, 1.0);
    s.lineTo(0.29, 1.0);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(0.3, 0.4);
    hole.lineTo(0.4, 0.79);
    hole.lineTo(0.5, 0.4);
    hole.closePath();
    s.holes.push(hole);
    shapes.push(s);
    return { shapes, advance: 0.94 };
  }

  if (ch === 'K') {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(t, 0);
    s.lineTo(t, 0.42);
    s.lineTo(0.53, 0);
    s.lineTo(0.76, 0);
    s.lineTo(0.37, 0.5);
    s.lineTo(0.75, 1.0);
    s.lineTo(0.52, 1.0);
    s.lineTo(t, 0.58);
    s.lineTo(t, 1.0);
    s.lineTo(0, 1.0);
    s.closePath();
    shapes.push(s);
    return { shapes, advance: 0.9 };
  }

  if (ch === 'I' || ch === 'İ') {
    const stem = new THREE.Shape();
    stem.moveTo(0, 0);
    stem.lineTo(0.24, 0);
    stem.lineTo(0.24, 1.0);
    stem.lineTo(0, 1.0);
    stem.closePath();
    shapes.push(stem);

    if (ch === 'İ') {
      const dot = new THREE.Shape();
      dot.moveTo(0.01, 1.09);
      dot.lineTo(0.23, 1.09);
      dot.lineTo(0.23, 1.28);
      dot.lineTo(0.01, 1.28);
      dot.closePath();
      shapes.push(dot);
    }
    return { shapes, advance: 0.42 };
  }

  if (ch === 'N') {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.2, 0);
    s.lineTo(0.2, 0.65);
    s.lineTo(0.54, 0);
    s.lineTo(0.74, 0);
    s.lineTo(0.74, 1.0);
    s.lineTo(0.54, 1.0);
    s.lineTo(0.54, 0.35);
    s.lineTo(0.2, 1.0);
    s.lineTo(0, 1.0);
    s.closePath();
    shapes.push(s);
    return { shapes, advance: 0.92 };
  }

  if (ch === 'S') {
    const s = new THREE.Shape();
    s.moveTo(0.04, 0.08);
    s.lineTo(0.14, 0);
    s.lineTo(0.62, 0);
    s.lineTo(0.72, 0.1);
    s.lineTo(0.72, 0.48);
    s.lineTo(0.6, 0.58);
    s.lineTo(0.21, 0.58);
    s.lineTo(0.21, 0.82);
    s.lineTo(0.68, 0.82);
    s.lineTo(0.68, 1.0);
    s.lineTo(0.14, 1.0);
    s.lineTo(0.03, 0.9);
    s.lineTo(0.03, 0.52);
    s.lineTo(0.14, 0.42);
    s.lineTo(0.53, 0.42);
    s.lineTo(0.53, 0.18);
    s.lineTo(0.04, 0.18);
    s.closePath();
    shapes.push(s);
    return { shapes, advance: 0.88 };
  }

  const fallback = new THREE.Shape();
  fallback.moveTo(0, 0);
  fallback.lineTo(0.5, 0);
  fallback.lineTo(0.5, 1.0);
  fallback.lineTo(0, 1.0);
  fallback.closePath();
  shapes.push(fallback);
  return { shapes, advance: 0.65 };
}

/**
 * Builds an iconic 3D beveled metallic sign ("BAKİ BİNASI") with merged geometries
 * (2 draw calls total instead of 24+) and a rear backlit LED/neon halo layer.
 */
export function createBaki3DSign({
  text = 'BAKİ BİNASI',
  scale = 1.0,
  depth = 0.24,
  haloColor = 0x24e8ff,
  withEmblem = true,
  castShadow = true,
  textures,
  atmosphere,
  engine
}) {
  const group = new THREE.Group();

  const frontMat = new THREE.MeshStandardMaterial({
    color: 0xd9dfe8,
    map: textures.metalMap,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 0.88,
    roughness: 0.28,
    emissive: new THREE.Color(0x88b4e6),
    emissiveIntensity: 0.0
  });

  const haloMat = new THREE.MeshStandardMaterial({
    color: haloColor,
    emissive: new THREE.Color(haloColor),
    emissiveIntensity: 0.3,
    roughness: 0.4,
    metalness: 0.1
  });

  engine.trackDisposable(frontMat);
  engine.trackDisposable(haloMat);
  atmosphere.registerSignMaterials(frontMat, haloMat);

  const lettersGroup = new THREE.Group();
  let cursorX = 0;

  const frontGeos = [];
  const haloGeos = [];

  if (withEmblem) {
    const emblemOuter = new THREE.Shape();
    emblemOuter.moveTo(0, 0);
    emblemOuter.lineTo(1.0, 0);
    emblemOuter.lineTo(1.0, 1.0);
    emblemOuter.lineTo(0, 1.0);
    emblemOuter.closePath();
    emblemOuter.holes.push(rectPath(0.18, 0.18, 0.82, 0.82));

    const emblemGeo = new THREE.ExtrudeGeometry(emblemOuter, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1,
      curveSegments: 4
    });
    const emblemHaloGeo = new THREE.ExtrudeGeometry(emblemOuter, {
      depth: depth * 0.45,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.06,
      bevelSegments: 1,
      curveSegments: 4
    });
    engine.trackDisposable(emblemGeo);
    engine.trackDisposable(emblemHaloGeo);

    const emblemAccentMat = new THREE.MeshStandardMaterial({
      color: 0xc22c6a,
      emissive: new THREE.Color(0xff4fd8),
      emissiveIntensity: 0.25,
      metalness: 0.65,
      roughness: 0.3
    });
    engine.trackDisposable(emblemAccentMat);
    atmosphere.registerNightEmissive(emblemAccentMat, 0.15, 2.8);

    const emblemMesh = new THREE.Mesh(emblemGeo, emblemAccentMat);
    emblemMesh.castShadow = castShadow;
    const emblemHalo = new THREE.Mesh(emblemHaloGeo, haloMat);
    emblemHalo.position.z = -depth * 0.35;

    lettersGroup.add(emblemMesh, emblemHalo);
    cursorX += 1.45;
  }

  const extrudeOpts = {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 1,
    curveSegments: 4
  };

  const haloOpts = {
    depth: depth * 0.45,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.065,
    bevelSegments: 1,
    curveSegments: 4
  };

  for (const ch of text) {
    const { shapes, advance } = buildGlyphShapes(ch);
    for (const shape of shapes) {
      const geo = new THREE.ExtrudeGeometry(shape, extrudeOpts);
      geo.translate(cursorX, 0, 0);
      frontGeos.push(geo);

      const haloGeo = new THREE.ExtrudeGeometry(shape, haloOpts);
      haloGeo.translate(cursorX, 0, -depth * 0.38);
      haloGeos.push(haloGeo);
    }
    cursorX += advance;
  }

  if (frontGeos.length > 0) {
    const mergedFront = mergeGeometries(frontGeos, false);
    for (let i = 0; i < frontGeos.length; i++) frontGeos[i].dispose();
    if (mergedFront) {
      engine.trackDisposable(mergedFront);
      const frontMesh = new THREE.Mesh(mergedFront, frontMat);
      frontMesh.castShadow = castShadow;
      frontMesh.receiveShadow = true;
      lettersGroup.add(frontMesh);
    }
  }

  if (haloGeos.length > 0) {
    const mergedHalo = mergeGeometries(haloGeos, false);
    for (let i = 0; i < haloGeos.length; i++) haloGeos[i].dispose();
    if (mergedHalo) {
      engine.trackDisposable(mergedHalo);
      const haloMesh = new THREE.Mesh(mergedHalo, haloMat);
      lettersGroup.add(haloMesh);
    }
  }

  lettersGroup.position.x = -cursorX * 0.5;
  group.add(lettersGroup);
  group.scale.setScalar(scale);
  group.userData.totalWidth = cursorX * scale;
  return group;
}
