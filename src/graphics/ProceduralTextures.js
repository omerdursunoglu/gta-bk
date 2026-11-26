import * as THREE from 'three/webgpu';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(canvas, srgb = true, repeatX = 1, repeatY = 1, anisotropy = 4) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a Sobel tangent-space NormalMap from a grayscale height canvas.
 */
function heightToNormalTexture(heightCanvas, strength = 2.2, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d');
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = makeCanvas(w, h);
  const oCtx = outCanvas.getContext('2d');
  const out = oCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x, y) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  oCtx.putImageData(out, 0, 0);
  return toTexture(outCanvas, false, repeatX, repeatY, 2);
}

/**
 * Generates all procedural PBR maps (Albedo, Normal, Roughness, Emissive, Alpha)
 * so the game relies on ZERO external texture URLs.
 */
export function createProceduralTextureLibrary(engine) {
  const rng = mulberry32(202606);
  const track = (t) => engine.trackDisposable(t);

  // 1. Asphalt Road + Puddle Roughness Map + Normal
  const asphaltAlbedo = makeCanvas(512, 512);
  const asphaltHeight = makeCanvas(512, 512);
  const asphaltRough = makeCanvas(512, 512);
  {
    const aCtx = asphaltAlbedo.getContext('2d');
    const hCtx = asphaltHeight.getContext('2d');
    const rCtx = asphaltRough.getContext('2d');

    aCtx.fillStyle = '#2d3138';
    aCtx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 512, 512);
    rCtx.fillStyle = '#d6d6d6';
    rCtx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 18000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const s = 1 + rng() * 2.2;
      const v = Math.floor(34 + rng() * 34);
      aCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      aCtx.fillRect(x, y, s, s);

      const hv = Math.floor(95 + rng() * 70);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, s, s);
    }

    // Subtle puddle glossiness variations for rainy weather
    for (let p = 0; p < 16; p++) {
      const px = rng() * 512;
      const py = rng() * 512;
      const pr = 30 + rng() * 65;
      const grad = rCtx.createRadialGradient(px, py, 4, px, py, pr);
      grad.addColorStop(0, 'rgba(38,38,38,0.85)');
      grad.addColorStop(1, 'rgba(220,220,220,0)');
      rCtx.fillStyle = grad;
      rCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
  }

  // 2. Courtyard & Sidewalk Warm Concrete Pavers (matching photo)
  const paverAlbedo = makeCanvas(512, 512);
  const paverHeight = makeCanvas(512, 512);
  {
    const aCtx = paverAlbedo.getContext('2d');
    const hCtx = paverHeight.getContext('2d');
    aCtx.fillStyle = '#d4cec3';
    aCtx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#9a9a9a';
    hCtx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 7000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const shade = Math.floor(196 + rng() * 28);
      aCtx.fillStyle = `rgb(${shade},${shade - 5},${shade - 12})`;
      aCtx.fillRect(x, y, 2, 2);
    }

    aCtx.strokeStyle = 'rgba(130,122,112,0.45)';
    aCtx.lineWidth = 3;
    hCtx.strokeStyle = '#383838';
    hCtx.lineWidth = 4;
    for (let g = 0; g <= 512; g += 128) {
      aCtx.beginPath(); aCtx.moveTo(g, 0); aCtx.lineTo(g, 512); aCtx.stroke();
      aCtx.beginPath(); aCtx.moveTo(0, g); aCtx.lineTo(512, g); aCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(g, 0); hCtx.lineTo(g, 512); hCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(0, g); hCtx.lineTo(512, g); hCtx.stroke();
    }
  }

  // 3. Cream Stucco Wall (Baki Binasi exterior)
  const stuccoAlbedo = makeCanvas(512, 512);
  const stuccoHeight = makeCanvas(512, 512);
  {
    const aCtx = stuccoAlbedo.getContext('2d');
    const hCtx = stuccoHeight.getContext('2d');
    aCtx.fillStyle = '#ece7dd';
    aCtx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#888888';
    hCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 8000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const v = Math.floor(225 + rng() * 22);
      aCtx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      aCtx.fillRect(x, y, 2, 2);
      const hv = Math.floor(115 + rng() * 35);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, 2, 2);
    }
    // Subtle architectural panel grooves
    aCtx.strokeStyle = 'rgba(175,168,156,0.35)';
    aCtx.lineWidth = 2;
    for (let y = 128; y < 512; y += 128) {
      aCtx.beginPath(); aCtx.moveTo(0, y); aCtx.lineTo(512, y); aCtx.stroke();
    }
  }

  // 4. Dark Brown Standing-Seam Metal Roof (exact color from photo)
  const roofAlbedo = makeCanvas(512, 512);
  const roofHeight = makeCanvas(512, 512);
  {
    const aCtx = roofAlbedo.getContext('2d');
    const hCtx = roofHeight.getContext('2d');
    aCtx.fillStyle = '#563d32';
    aCtx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#757575';
    hCtx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 24) {
      aCtx.fillStyle = '#442f26';
      aCtx.fillRect(x, 0, 4, 512);
      aCtx.fillStyle = '#664a3d';
      aCtx.fillRect(x + 4, 0, 3, 512);
      hCtx.fillStyle = '#e0e0e0';
      hCtx.fillRect(x, 0, 5, 512);
    }
    for (let i = 0; i < 3500; i++) {
      aCtx.fillStyle = `rgba(255,255,255,${(rng() * 0.03).toFixed(3)})`;
      aCtx.fillRect(rng() * 512, rng() * 512, 3, 3);
    }
  }

  // 5. Geometric Triangular Lattice Screen (signature pattern on Baki Binasi facade & arches!)
  const latticeAlpha = makeCanvas(512, 512);
  const latticeAlbedo = makeCanvas(512, 512);
  {
    const alCtx = latticeAlpha.getContext('2d');
    const abCtx = latticeAlbedo.getContext('2d');
    alCtx.fillStyle = '#ffffff';
    alCtx.fillRect(0, 0, 512, 512);
    abCtx.fillStyle = '#efebe2';
    abCtx.fillRect(0, 0, 512, 512);

    const stepX = 64;
    const stepY = 56;
    alCtx.fillStyle = '#000000';
    abCtx.fillStyle = '#20262c';

    for (let row = -1; row < 12; row++) {
      for (let col = -1; col < 10; col++) {
        const cx = col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5);
        const cy = row * stepY;

        // Upward triangle cutout
        alCtx.beginPath();
        alCtx.moveTo(cx, cy + 8);
        alCtx.lineTo(cx + 21, cy + 44);
        alCtx.lineTo(cx - 21, cy + 44);
        alCtx.closePath();
        alCtx.fill();

        // Small inverted triangle cutout
        alCtx.beginPath();
        alCtx.moveTo(cx + stepX * 0.5, cy + 40);
        alCtx.lineTo(cx + stepX * 0.5 + 14, cy + 16);
        alCtx.lineTo(cx + stepX * 0.5 - 14, cy + 16);
        alCtx.closePath();
        alCtx.fill();
      }
    }
  }

  // 6. Smoked Curtain-Wall Glass with mullions
  const glassAlbedo = makeCanvas(512, 512);
  const glassRough = makeCanvas(512, 512);
  {
    const aCtx = glassAlbedo.getContext('2d');
    const rCtx = glassRough.getContext('2d');
    const grad = aCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#192632');
    grad.addColorStop(0.5, '#131d26');
    grad.addColorStop(1, '#1e2c38');
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, 512, 512);

    rCtx.fillStyle = '#181818';
    rCtx.fillRect(0, 0, 512, 512);

    aCtx.strokeStyle = '#33404c';
    aCtx.lineWidth = 8;
    rCtx.strokeStyle = '#b0b0b0';
    rCtx.lineWidth = 8;
    for (let x = 0; x <= 512; x += 128) {
      aCtx.beginPath(); aCtx.moveTo(x, 0); aCtx.lineTo(x, 512); aCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(x, 0); rCtx.lineTo(x, 512); rCtx.stroke();
    }
    for (let y = 0; y <= 512; y += 256) {
      aCtx.beginPath(); aCtx.moveTo(0, y); aCtx.lineTo(512, y); aCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(0, y); rCtx.lineTo(512, y); rCtx.stroke();
    }
  }

  // 7. Brushed Weathered Metal (Daytime BAKİ BİNASI 3D letters)
  const brushedMetal = makeCanvas(512, 512);
  const brushedHeight = makeCanvas(512, 512);
  {
    const mCtx = brushedMetal.getContext('2d');
    const hCtx = brushedHeight.getContext('2d');
    mCtx.fillStyle = '#cfd5df';
    mCtx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 1400; i++) {
      const y = rng() * 512;
      const len = 30 + rng() * 200;
      const x = rng() * 512;
      const v = Math.floor(175 + rng() * 65);
      mCtx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.35)`;
      mCtx.fillRect(x, y, len, 1.4);
      hCtx.fillStyle = `rgb(${v},${v},${v})`;
      hCtx.fillRect(x, y, len, 1.4);
    }
    // Slight weathered edge patina
    for (let i = 0; i < 65; i++) {
      mCtx.fillStyle = `rgba(92,84,76,${(0.05 + rng() * 0.08).toFixed(3)})`;
      mCtx.beginPath();
      mCtx.arc(rng() * 512, rng() * 512, 4 + rng() * 14, 0, Math.PI * 2);
      mCtx.fill();
    }
  }

  // 8. Courtyard Painted Markings (Center emblem, Hopscotch, Chessboard)
  const emblemCanvas = makeCanvas(256, 256);
  {
    const c = emblemCanvas.getContext('2d');
    c.clearRect(0, 0, 256, 256);
    c.fillStyle = '#2f6ec4';
    c.fillRect(14, 14, 228, 228);
    c.fillStyle = '#ece6db';
    c.fillRect(46, 46, 164, 164);
    c.fillStyle = '#d96432';
    c.fillRect(72, 72, 112, 112);
    c.fillStyle = '#ece6db';
    c.fillRect(102, 102, 52, 52);
  }

  const chessCanvas = makeCanvas(256, 256);
  {
    const c = chessCanvas.getContext('2d');
    const sq = 32;
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        c.fillStyle = (r + col) % 2 === 0 ? '#ebe7de' : '#24272c';
        c.fillRect(col * sq, r * sq, sq, sq);
      }
    }
    c.strokeStyle = '#8b8378';
    c.lineWidth = 4;
    c.strokeRect(2, 2, 252, 252);
  }

  // 9. Storefront & Billboard Textures (with Vice/Baki glow)
  const makeBillboard = (title, sub, bg1, bg2, accent) => {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, bg1);
    g.addColorStop(1, bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, 488, 232);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 118);

    ctx.fillStyle = accent;
    ctx.font = '700 26px sans-serif';
    ctx.fillText(sub, 256, 178);
    return track(toTexture(c, true, 1, 1));
  };

  const makeStorefront = (label, colorA, colorB) => {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#121923';
    ctx.fillRect(0, 0, 512, 256);
    // Warm lit interior silhouette
    const g = ctx.createLinearGradient(0, 60, 0, 256);
    g.addColorStop(0, colorA);
    g.addColorStop(1, '#10151d');
    ctx.fillStyle = g;
    ctx.fillRect(24, 72, 464, 172);
    // Neon sign header
    ctx.fillStyle = '#0d1018';
    ctx.fillRect(0, 0, 512, 66);
    ctx.fillStyle = colorB;
    ctx.font = '900 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 256, 46);
    // Mullions
    ctx.fillStyle = '#252c34';
    ctx.fillRect(170, 66, 10, 190);
    ctx.fillRect(332, 66, 10, 190);
    return track(toTexture(c, true, 1, 1));
  };

  // 10. Grass/Hills terrain texture
  const terrainCanvas = makeCanvas(512, 512);
  {
    const tCtx = terrainCanvas.getContext('2d');
    tCtx.fillStyle = '#5d7738';
    tCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6500; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 1 + rng() * 5;
      tCtx.fillStyle = rng() > 0.3 ? `rgba(74,102,42,0.38)` : `rgba(142,126,90,0.28)`;
      tCtx.fillRect(x, y, r, r);
    }
  }

  return {
    asphaltMap: track(toTexture(asphaltAlbedo, true, 20, 20)),
    asphaltNormal: track(heightToNormalTexture(asphaltHeight, 2.1, 20, 20)),
    asphaltRough: track(toTexture(asphaltRough, false, 20, 20)),

    paverMap: track(toTexture(paverAlbedo, true, 12, 12)),
    paverNormal: track(heightToNormalTexture(paverHeight, 1.8, 12, 12)),

    stuccoMap: track(toTexture(stuccoAlbedo, true, 4, 2)),
    stuccoNormal: track(heightToNormalTexture(stuccoHeight, 1.5, 4, 2)),

    roofMap: track(toTexture(roofAlbedo, true, 4, 3)),
    roofNormal: track(heightToNormalTexture(roofHeight, 2.5, 4, 3)),

    latticeMap: track(toTexture(latticeAlbedo, true, 3, 2)),
    latticeAlpha: track(toTexture(latticeAlpha, false, 3, 2)),

    glassMap: track(toTexture(glassAlbedo, true, 3, 2)),
    glassRough: track(toTexture(glassRough, false, 3, 2)),

    metalMap: track(toTexture(brushedMetal, true, 2, 2)),
    metalNormal: track(heightToNormalTexture(brushedHeight, 1.6, 2, 2)),

    courtyardEmblem: track(toTexture(emblemCanvas, true, 1, 1)),
    courtyardChess: track(toTexture(chessCanvas, true, 1, 1)),
    terrainMap: track(toTexture(terrainCanvas, true, 24, 24)),

    billboards: [
      makeBillboard('BAKİ PLAZA', 'GELECEĞİN KAMPÜSÜ', '#141736', '#4c164b', '#ff4fd8'),
      makeBillboard('VICE COAST', 'SUNSET MOTORS • 2026', '#0c233a', '#164d59', '#24e8ff'),
      makeBillboard('BAKİ COFFEE', '24 SAAT AÇIK', '#2e1612', '#5b2a19', '#ffbe3b')
    ],
    storefronts: [
      makeStorefront('BAKİ ESPRESSO', '#c87f47', '#ffbe3b'),
      makeStorefront('NEON AUTO STUDIO', '#1d6f9e', '#24e8ff'),
      makeStorefront('VICE BOUTIQUE', '#a7317f', '#ff4fd8')
    ]
  };
}
