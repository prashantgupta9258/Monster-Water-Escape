import * as THREE from 'three';

export interface ProceduralTextureSet {
  /** Weathered ancient temple sandstone blocks (light beige / pale brown) for platforms */
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneNormal: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  /** Pale warm cream-beige temple flagstone for start deck, bridges, checkpoints & sanctuary */
  cobbleAlbedo: THREE.CanvasTexture;
  cobbleBump: THREE.CanvasTexture;
  cobbleNormal: THREE.CanvasTexture;
  cobbleRoughness: THREE.CanvasTexture;
  /** Carved old-temple fluted/ashlar pillar stone (light beige, pale brown, yellowish-gray) */
  templePillarAlbedo: THREE.CanvasTexture;
  templePillarBump: THREE.CanvasTexture;
  templePillarNormal: THREE.CanvasTexture;
  templePillarRoughness: THREE.CanvasTexture;
  /** Weathered ancient limestone plinth & underside stone */
  cragAlbedo: THREE.CanvasTexture;
  cragBump: THREE.CanvasTexture;
  cragNormal: THREE.CanvasTexture;
  cragRoughness: THREE.CanvasTexture;
  /** Brushed ancient dark bronze/iron metal PBR maps */
  ironNormal: THREE.CanvasTexture;
  ironRoughness: THREE.CanvasTexture;
  /** Industrial/ancient bronze warning stripes for rotating hazard beams */
  hazardBeamAlbedo: THREE.CanvasTexture;
  hazardBeamNormal: THREE.CanvasTexture;
  hazardBeamRoughness: THREE.CanvasTexture;
  /** Soft radial glow sprite for checkpoints, portal particles, and evening mist motes */
  glowSprite: THREE.CanvasTexture;
  /** Warm dusk evening sky backdrop with sunset glow, twilight clouds & misty horizon */
  skyTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureRepeatTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height/bump canvas into a tangent-space RGB Normal Map
 * using a wrapping 3x3 Sobel filter (Linear / NoColorSpace).
 */
export function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d')!;
  const dstImg = oCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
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

  oCtx.putImageData(dstImg, 0, 0);
  return configureRepeatTexture(outCanvas, false, maxAnisotropy, repeatX, repeatY);
}

/**
 * Generates weathered ancient temple sandstone / limestone blocks in light beige,
 * pale brown, and yellowish-gray with eroded mortar seams, cracks, and carved edges.
 */
function createStoneBlockTextures(
  maxAnisotropy: number,
  palette: {
    mortar: string;
    baseR: number;
    baseG: number;
    baseB: number;
    variation: number;
    mossChance: number;
    seed: number;
  },
): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const rows = 8;
  const rowH = size / rows;
  const mortarW = 5;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctxA = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const ctxB = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const ctxR = roughCanvas.getContext('2d')!;

  const rand = seededRand(palette.seed);

  // Recessed ancient temple mortar bed
  ctxA.fillStyle = palette.mortar;
  ctxA.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#181818';
  ctxB.fillRect(0, 0, size, size);

  ctxR.fillStyle = '#f2f2f2';
  ctxR.fillRect(0, 0, size, size);

  for (let row = 0; row < rows; row++) {
    const cols = 4;
    const colW = size / cols;
    const xOffset = (row % 2) * (colW * 0.5);

    for (let c = -1; c <= cols; c++) {
      const x0 = c * colW + xOffset + mortarW * 0.5;
      const y0 = row * rowH + mortarW * 0.5;
      const w = colW - mortarW;
      const h = rowH - mortarW;

      const delta = (rand() - 0.5) * palette.variation;
      const warmShift = (rand() - 0.5) * 10;
      const r = Math.min(255, Math.max(40, Math.round(palette.baseR + delta + warmShift * 0.6)));
      const g = Math.min(255, Math.max(40, Math.round(palette.baseG + delta + warmShift * 0.3)));
      const b = Math.min(255, Math.max(36, Math.round(palette.baseB + delta - warmShift * 0.4)));

      ctxA.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctxA.fillRect(x0, y0, w, h);

      // Warm evening beveled sandstone highlight
      const grad = ctxA.createLinearGradient(x0, y0, x0 + w, y0 + h);
      grad.addColorStop(0, 'rgba(255, 245, 224, 0.22)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(1, 'rgba(72, 56, 38, 0.22)');
      ctxA.fillStyle = grad;
      ctxA.fillRect(x0, y0, w, h);

      ctxA.strokeStyle = 'rgba(250, 238, 214, 0.24)';
      ctxA.lineWidth = 1.2;
      ctxA.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);

      // Subtle weathered yellow-olive temple patina near block seams
      if (rand() < palette.mossChance) {
        ctxA.fillStyle = `rgba(118, 108, 76, ${0.14 + rand() * 0.16})`;
        ctxA.fillRect(x0 + 2, y0 + h - 9, w * (0.3 + rand() * 0.52), 7);
      }

      const bv = Math.round(198 + (rand() - 0.5) * 34);
      ctxB.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      ctxB.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);

      const rv = Math.round(168 + rand() * 52);
      ctxR.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      ctxR.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
    }
  }

  // Sandy stone grain, weathering pits & ancient hairline fractures
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1 + rand() * 5.2;
    const dark = rand() > 0.45;
    ctxA.fillStyle = dark
      ? `rgba(74, 60, 44, ${0.06 + rand() * 0.09})`
      : `rgba(248, 240, 220, ${0.05 + rand() * 0.08})`;
    ctxA.beginPath();
    ctxA.arc(x, y, rad, 0, Math.PI * 2);
    ctxA.fill();

    const bv = dark ? 98 : 224;
    ctxB.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.2)`;
    ctxB.beginPath();
    ctxB.arc(x, y, rad * 0.8, 0, Math.PI * 2);
    ctxB.fill();
  }

  for (let i = 0; i < 28; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctxA.strokeStyle = 'rgba(66, 52, 38, 0.34)';
    ctxA.lineWidth = 1.25;
    ctxB.strokeStyle = '#323232';
    ctxB.lineWidth = 1.6;
    ctxA.beginPath();
    ctxB.beginPath();
    ctxA.moveTo(cx, cy);
    ctxB.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (rand() - 0.5) * 40;
      cy += (rand() - 0.5) * 40;
      ctxA.lineTo(cx, cy);
      ctxB.lineTo(cx, cy);
    }
    ctxA.stroke();
    ctxB.stroke();
  }

  return {
    albedo: configureRepeatTexture(albedoCanvas, true, maxAnisotropy, 1, 1),
    bump: configureRepeatTexture(bumpCanvas, false, maxAnisotropy, 1, 1),
    normal: heightCanvasToNormalTexture(bumpCanvas, 2.2, maxAnisotropy, 1, 1),
    roughness: configureRepeatTexture(roughCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates carved old-temple column stonework: vertical fluted grooves,
 * horizontal stone drum joints, carved temple relief bands, and ancient cracks
 * in light beige, pale brown, and yellowish-gray tones.
 */
function createOldTemplePillarTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const cA = document.createElement('canvas');
  cA.width = size;
  cA.height = size;
  const ctxA = cA.getContext('2d')!;

  const cB = document.createElement('canvas');
  cB.width = size;
  cB.height = size;
  const ctxB = cB.getContext('2d')!;

  const rand = seededRand(5519);

  // Warm light-beige / yellowish-gray base limestone
  ctxA.fillStyle = '#cfc3a7';
  ctxA.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#9a9a9a';
  ctxB.fillRect(0, 0, size, size);

  // Vertical classical temple fluting channels
  const flutes = 12;
  const fluteW = size / flutes;
  for (let i = 0; i < flutes; i++) {
    const x = i * fluteW;
    const fGrad = ctxA.createLinearGradient(x, 0, x + fluteW, 0);
    fGrad.addColorStop(0.0, 'rgba(244, 236, 214, 0.28)');
    fGrad.addColorStop(0.18, 'rgba(130, 114, 88, 0.24)');
    fGrad.addColorStop(0.5, 'rgba(156, 140, 112, 0.14)');
    fGrad.addColorStop(0.82, 'rgba(98, 84, 64, 0.26)');
    fGrad.addColorStop(1.0, 'rgba(244, 236, 214, 0.26)');
    ctxA.fillStyle = fGrad;
    ctxA.fillRect(x, 0, fluteW, size);

    const bGrad = ctxB.createLinearGradient(x, 0, x + fluteW, 0);
    bGrad.addColorStop(0.0, '#dcdcdc');
    bGrad.addColorStop(0.25, '#686868');
    bGrad.addColorStop(0.5, '#525252');
    bGrad.addColorStop(0.75, '#686868');
    bGrad.addColorStop(1.0, '#dcdcdc');
    ctxB.fillStyle = bGrad;
    ctxB.fillRect(x, 0, fluteW, size);
  }

  // Horizontal ancient temple stone drum courses & carved meander/frieze bands
  const drumCourses = 6;
  const drumH = size / drumCourses;
  for (let d = 0; d < drumCourses; d++) {
    const y = Math.round(d * drumH);
    // Slight warm-beige / pale-brown tint shift per stacked drum
    const tint = (rand() - 0.5) * 18;
    ctxA.fillStyle =
      tint > 0
        ? `rgba(222, 206, 174, ${0.14 + rand() * 0.12})`
        : `rgba(146, 126, 98, ${0.12 + rand() * 0.12})`;
    ctxA.fillRect(0, y, size, drumH);

    // Deep recessed horizontal drum seam
    ctxA.fillStyle = 'rgba(72, 58, 42, 0.62)';
    ctxA.fillRect(0, y, size, 5);
    ctxA.fillStyle = 'rgba(248, 238, 216, 0.3)';
    ctxA.fillRect(0, y + 5, size, 3);

    ctxB.fillStyle = '#1e1e1e';
    ctxB.fillRect(0, y, size, 6);

    // Carved ornamental temple relief band every 3rd drum
    if (d === 2 || d === 5) {
      ctxA.fillStyle = 'rgba(112, 96, 72, 0.35)';
      ctxA.fillRect(0, y + 10, size, 16);
      for (let gx = 4; gx < size; gx += 24) {
        ctxA.strokeStyle = 'rgba(242, 232, 206, 0.48)';
        ctxA.lineWidth = 2;
        ctxA.strokeRect(gx, y + 12, 16, 12);
        ctxB.strokeStyle = '#e8e8e8';
        ctxB.lineWidth = 2.5;
        ctxB.strokeRect(gx, y + 12, 16, 12);
      }
    }
  }

  // Aged temple weathering streaks, pitting & stone fractures
  for (let i = 0; i < 520; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 7;
    const isDark = rand() > 0.42;
    ctxA.fillStyle = isDark
      ? `rgba(88, 74, 54, ${0.07 + rand() * 0.1})`
      : `rgba(246, 238, 218, ${0.06 + rand() * 0.08})`;
    ctxA.beginPath();
    ctxA.arc(x, y, r, 0, Math.PI * 2);
    ctxA.fill();
  }

  for (let i = 0; i < 24; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctxA.strokeStyle = 'rgba(64, 50, 36, 0.42)';
    ctxA.lineWidth = 1.4;
    ctxB.strokeStyle = '#222222';
    ctxB.lineWidth = 2;
    ctxA.beginPath();
    ctxB.beginPath();
    ctxA.moveTo(cx, cy);
    ctxB.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 32;
      cy += 6 + rand() * 24;
      ctxA.lineTo(cx, cy);
      ctxB.lineTo(cx, cy);
    }
    ctxA.stroke();
    ctxB.stroke();
  }

  // Roughness map derived from weathering & carved recesses (recessed seams rougher)
  const cR = document.createElement('canvas');
  cR.width = size;
  cR.height = size;
  const ctxR = cR.getContext('2d')!;
  ctxR.fillStyle = '#cfcfcf';
  ctxR.fillRect(0, 0, size, size);
  for (let d = 0; d < drumCourses; d++) {
    const y = Math.round(d * drumH);
    ctxR.fillStyle = '#f2f2f2';
    ctxR.fillRect(0, y, size, 7);
  }
  for (let i = 0; i < 300; i++) {
    const rv = Math.round(165 + rand() * 75);
    ctxR.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.35)`;
    ctxR.fillRect(rand() * size, rand() * size, 6 + rand() * 14, 6 + rand() * 14);
  }

  return {
    albedo: configureRepeatTexture(cA, true, maxAnisotropy, 1, 1),
    bump: configureRepeatTexture(cB, false, maxAnisotropy, 1, 1),
    normal: heightCanvasToNormalTexture(cB, 2.4, maxAnisotropy, 1, 1),
    roughness: configureRepeatTexture(cR, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates weathered pale-brown / yellowish-gray temple base rock for plinths & undersides.
 */
function createCragRockTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 256;
  const cA = document.createElement('canvas');
  cA.width = size;
  cA.height = size;
  const ctxA = cA.getContext('2d')!;

  const cB = document.createElement('canvas');
  cB.width = size;
  cB.height = size;
  const ctxB = cB.getContext('2d')!;

  const rand = seededRand(7129);

  const grad = ctxA.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#c6b79a');
  grad.addColorStop(0.55, '#b2a183');
  grad.addColorStop(1, '#928268');
  ctxA.fillStyle = grad;
  ctxA.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 6 + rand() * 26;
    const h = 4 + rand() * 16;
    const shade = Math.round(115 + rand() * 75);
    ctxA.fillStyle = `rgba(${shade + 12}, ${shade + 4}, ${Math.max(40, shade - 16)}, ${0.18 + rand() * 0.22})`;
    ctxA.fillRect(x, y, w, h);

    const bv = Math.round(60 + rand() * 140);
    ctxB.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.35)`;
    ctxB.fillRect(x, y, w, h);
  }

  const cR = document.createElement('canvas');
  cR.width = size;
  cR.height = size;
  const ctxR = cR.getContext('2d')!;
  ctxR.fillStyle = '#e0e0e0';
  ctxR.fillRect(0, 0, size, size);
  for (let i = 0; i < 200; i++) {
    const rv = Math.round(180 + rand() * 68);
    ctxR.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.35)`;
    ctxR.fillRect(rand() * size, rand() * size, 8 + rand() * 18, 6 + rand() * 12);
  }

  return {
    albedo: configureRepeatTexture(cA, true, maxAnisotropy, 1, 1),
    bump: configureRepeatTexture(cB, false, maxAnisotropy, 1, 1),
    normal: heightCanvasToNormalTexture(cB, 2.3, maxAnisotropy, 1, 1),
    roughness: configureRepeatTexture(cR, false, maxAnisotropy, 1, 1),
  };
}

function createBrushedIronTextures(maxAnisotropy: number): {
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 256;
  const cH = document.createElement('canvas');
  cH.width = size;
  cH.height = size;
  const ctxH = cH.getContext('2d')!;

  const cR = document.createElement('canvas');
  cR.width = size;
  cR.height = size;
  const ctxR = cR.getContext('2d')!;

  const rand = seededRand(6421);
  ctxH.fillStyle = '#808080';
  ctxH.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#5a5a5a';
  ctxR.fillRect(0, 0, size, size);

  // Fine brushed metal grooves + oxidized wear patches
  for (let y = 0; y < size; y += 2) {
    const v = Math.round(112 + (rand() - 0.5) * 44);
    ctxH.fillStyle = `rgb(${v}, ${v}, ${v})`;
    ctxH.fillRect(0, y, size, 1.5);
    const rv = Math.round(70 + rand() * 50);
    ctxR.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.45)`;
    ctxR.fillRect(0, y, size, 1.5);
  }
  for (let i = 0; i < 85; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 14;
    ctxH.fillStyle = `rgba(55, 55, 55, ${0.15 + rand() * 0.2})`;
    ctxH.beginPath();
    ctxH.arc(x, y, r, 0, Math.PI * 2);
    ctxH.fill();
    ctxR.fillStyle = `rgba(185, 185, 185, ${0.22 + rand() * 0.24})`;
    ctxR.beginPath();
    ctxR.arc(x, y, r, 0, Math.PI * 2);
    ctxR.fill();
  }

  return {
    normal: heightCanvasToNormalTexture(cH, 1.5, maxAnisotropy, 2, 2),
    roughness: configureRepeatTexture(cR, false, maxAnisotropy, 2, 2),
  };
}

function createHazardBeamTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  ctx.fillStyle = '#291c18';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, size, size);

  // High-contrast fiery crimson-amber hazard stripes readable in evening mist
  ctx.fillStyle = '#dc531e';
  hCtx.fillStyle = '#c8c8c8';
  rCtx.fillStyle = '#585858';
  for (let i = -size; i < size * 2; i += 44) {
    for (const c of [ctx, hCtx, rCtx]) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + 18, 0);
      c.lineTo(i - 22, size);
      c.lineTo(i - 40, size);
      c.closePath();
      c.fill();
    }
  }

  ctx.strokeStyle = 'rgba(254, 215, 170, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  hCtx.strokeStyle = '#ffffff';
  hCtx.lineWidth = 4;
  hCtx.strokeRect(2, 2, size - 4, size - 4);

  return {
    albedo: configureRepeatTexture(canvas, true, maxAnisotropy, 3, 1),
    normal: heightCanvasToNormalTexture(hCanvas, 1.8, maxAnisotropy, 3, 1),
    roughness: configureRepeatTexture(rCanvas, false, maxAnisotropy, 3, 1),
  };
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(255, 240, 215, 0.8)');
  grad.addColorStop(0.6, 'rgba(235, 195, 155, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a warm golden-hour / dusk EVENING sky with deep twilight violet-indigo
 * zenith, warm amber-rose sunset bands, soft evening clouds, a low setting sun glow,
 * and a misty pale-warm horizon matching `scene.fog` (#d8c6b2).
 */
export function createLevelSkyTexture(theme?: {
  skyStops: Array<[number, string]>;
  cloudWarmRgba: string;
  cloudCoolRgba: string;
  sunColor: string;
  sunGlowRgba: [string, string, string];
  starAlpha: number;
}, lowPower = false): THREE.CanvasTexture {
  const width = lowPower ? 512 : 768;
  const height = lowPower ? 256 : 384;
  const scale = width / 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(2049);

  const stops: Array<[number, string]> = theme?.skyStops ?? [
    [0.0, '#1f2238'],
    [0.22, '#3d3652'],
    [0.38, '#7a5462'],
    [0.47, '#c77f59'],
    [0.52, '#dfba95'],
    [0.58, '#d8c6b2'],
    [1.0, '#cbbba8'],
  ];

  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  for (const [pos, col] of stops) {
    skyGrad.addColorStop(pos, col);
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  const warmCloud = theme?.cloudWarmRgba ?? 'rgba(246, 184, 132, 0.26)';
  const coolCloud = theme?.cloudCoolRgba ?? 'rgba(148, 122, 146, 0.22)';

  const cloudCount = lowPower ? 14 : 20;
  for (let i = 0; i < cloudCount; i++) {
    const cx = rand() * width;
    const cy = height * (0.16 + rand() * 0.28);
    const rx = (65 + rand() * 145) * scale;
    const ry = (12 + rand() * 24) * scale;
    const cloudGrad = ctx.createRadialGradient(cx, cy, 3 * scale, cx, cy, rx);
    const warm = cy > height * 0.32;
    cloudGrad.addColorStop(0, warm ? warmCloud : coolCloud);
    cloudGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cloudGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sun or Moon glow near the horizon
  const sunX = width * 0.5;
  const sunY = height * (theme && theme.starAlpha > 0.5 ? 0.32 : 0.455);
  const haloR = 190 * scale;
  const glow = theme?.sunGlowRgba ?? [
    'rgba(255, 244, 214, 0.96)',
    'rgba(255, 198, 130, 0.65)',
    'rgba(226, 132, 82, 0.26)',
  ];
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 10 * scale, sunX, sunY, haloR);
  sunHalo.addColorStop(0, glow[0]);
  sunHalo.addColorStop(0.16, glow[1]);
  sunHalo.addColorStop(0.45, glow[2]);
  sunHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, haloR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme?.sunColor ?? '#fff5dc';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 22 * scale, 0, Math.PI * 2);
  ctx.fill();

  const starMult = theme?.starAlpha ?? 0.3;
  if (starMult > 0.02) {
    const count = Math.round(45 + starMult * 85);
    for (let i = 0; i < count; i++) {
      const sx = rand() * width;
      const sy = rand() * (height * 0.34);
      const r = (0.7 + rand() * 1.25) * Math.max(0.65, scale);
      ctx.fillStyle = `rgba(255, 246, 232, ${Math.min(0.92, starMult * (0.35 + rand() * 0.65))})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

function createEveningSkyTexture(): THREE.CanvasTexture {
  return createLevelSkyTexture();
}

/**
 * Generates a true High-Dynamic-Range (HalfFloat) procedural Equirectangular HDRI
 * matching each level's sky, sun radiance (>1.0), horizon scattering, and ground water bounce,
 * then pre-filters it via PMREMGenerator for accurate PBR specular/diffuse IBL.
 */
export function createLevelHdriEnvMap(
  renderer: THREE.WebGLRenderer,
  theme: {
    hemiSkyColor: number;
    hemiGroundColor: number;
    sunLightColor: number;
    rimLightColor: number;
    fogColor: number;
    starAlpha: number;
  },
  lowPower = false,
): THREE.Texture {
  const width = lowPower ? 128 : 256;
  const height = lowPower ? 64 : 128;
  const data = new Uint16Array(width * height * 4);

  const skyCol = new THREE.Color(theme.hemiSkyColor);
  const groundCol = new THREE.Color(theme.hemiGroundColor);
  const sunCol = new THREE.Color(theme.sunLightColor);
  const rimCol = new THREE.Color(theme.rimLightColor);
  const fogCol = new THREE.Color(theme.fogColor);

  // Direction of the main sun light (-42, 54, -56 normalized)
  const sunDir = new THREE.Vector3(-42, 54, -56).normalize();
  const rimDir = new THREE.Vector3(48, 24, 52).normalize();
  const dir = new THREE.Vector3();
  const pixelCol = new THREE.Color();

  for (let y = 0; y < height; y++) {
    // v = 0 at bottom (-Y), 1 at top (+Y)
    const v = (y + 0.5) / height;
    const phi = (1.0 - v) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2.0;

      dir.set(-sinPhi * Math.sin(theta), cosPhi, -sinPhi * Math.cos(theta)).normalize();

      if (dir.y >= 0) {
        // Upper sky dome: blend horizon fog into zenith sky + cool rim gradient
        const horizonFactor = Math.pow(1.0 - dir.y, 2.4);
        pixelCol.copy(skyCol).multiplyScalar(0.58).lerp(fogCol, horizonFactor * 0.85);
        // Subtle twilight zenith deepening
        const zenithTint = Math.pow(dir.y, 1.4) * 0.35;
        pixelCol.lerp(rimCol, zenithTint);
      } else {
        // Lower hemisphere: deep water / temple bounce light
        const depthFactor = Math.min(1.0, -dir.y * 2.2);
        pixelCol.copy(fogCol).multiplyScalar(0.75).lerp(groundCol.clone().multiplyScalar(0.55), depthFactor);
      }

      // High-dynamic-range sun disk + atmospheric bloom corona
      const sunDot = Math.max(0, dir.dot(sunDir));
      const sunCorona = Math.pow(sunDot, 10.0) * 1.9 + Math.pow(sunDot, 120.0) * 11.5;
      pixelCol.r += sunCol.r * sunCorona;
      pixelCol.g += sunCol.g * sunCorona;
      pixelCol.b += sunCol.b * sunCorona;

      // Secondary studio/moonlight rim highlight lobe for crisp metal speculars
      const rimDot = Math.max(0, dir.dot(rimDir));
      const rimLobe = Math.pow(rimDot, 14.0) * 1.25;
      pixelCol.r += rimCol.r * rimLobe;
      pixelCol.g += rimCol.g * rimLobe;
      pixelCol.b += rimCol.b * rimLobe;

      const idx = (y * width + x) * 4;
      data[idx] = THREE.DataUtils.toHalfFloat(Math.min(18.0, pixelCol.r));
      data[idx + 1] = THREE.DataUtils.toHalfFloat(Math.min(18.0, pixelCol.g));
      data[idx + 2] = THREE.DataUtils.toHalfFloat(Math.min(18.0, pixelCol.b));
      data[idx + 3] = THREE.DataUtils.toHalfFloat(1.0);
    }
  }

  const hdrTex = new THREE.DataTexture(
    data,
    width,
    height,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.generateMipmaps = false;
  hdrTex.needsUpdate = true;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const envTarget = pmremGenerator.fromEquirectangular(hdrTex);
  hdrTex.dispose();
  pmremGenerator.dispose();
  return envTarget.texture;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // Ancient temple sandstone blocks (pale brown / yellowish-gray) for parkour stones
  const stone = createStoneBlockTextures(maxAnisotropy, {
    mortar: '#6d5e48',
    baseR: 196,
    baseG: 181,
    baseB: 152,
    variation: 26,
    mossChance: 0.22,
    seed: 4091,
  });

  // Brighter light-beige ancient temple flagstone for start deck, narrow bridges & sanctuaries
  const cobble = createStoneBlockTextures(maxAnisotropy, {
    mortar: '#7b6c55',
    baseR: 220,
    baseG: 207,
    baseB: 180,
    variation: 20,
    mossChance: 0.14,
    seed: 8123,
  });

  const templePillar = createOldTemplePillarTextures(maxAnisotropy);
  const crag = createCragRockTextures(maxAnisotropy);
  const iron = createBrushedIronTextures(maxAnisotropy);
  const hazardBeam = createHazardBeamTextures(maxAnisotropy);
  const glowSprite = createGlowSpriteTexture();
  const skyTexture = createEveningSkyTexture();

  return {
    stoneAlbedo: stone.albedo,
    stoneBump: stone.bump,
    stoneNormal: stone.normal,
    stoneRoughness: stone.roughness,
    cobbleAlbedo: cobble.albedo,
    cobbleBump: cobble.bump,
    cobbleNormal: cobble.normal,
    cobbleRoughness: cobble.roughness,
    templePillarAlbedo: templePillar.albedo,
    templePillarBump: templePillar.bump,
    templePillarNormal: templePillar.normal,
    templePillarRoughness: templePillar.roughness,
    cragAlbedo: crag.albedo,
    cragBump: crag.bump,
    cragNormal: crag.normal,
    cragRoughness: crag.roughness,
    ironNormal: iron.normal,
    ironRoughness: iron.roughness,
    hazardBeamAlbedo: hazardBeam.albedo,
    hazardBeamNormal: hazardBeam.normal,
    hazardBeamRoughness: hazardBeam.roughness,
    glowSprite,
    skyTexture,
    dispose: () => {
      stone.albedo.dispose();
      stone.bump.dispose();
      stone.normal.dispose();
      stone.roughness.dispose();
      cobble.albedo.dispose();
      cobble.bump.dispose();
      cobble.normal.dispose();
      cobble.roughness.dispose();
      templePillar.albedo.dispose();
      templePillar.bump.dispose();
      templePillar.normal.dispose();
      templePillar.roughness.dispose();
      crag.albedo.dispose();
      crag.bump.dispose();
      crag.normal.dispose();
      crag.roughness.dispose();
      iron.normal.dispose();
      iron.roughness.dispose();
      hazardBeam.albedo.dispose();
      hazardBeam.normal.dispose();
      hazardBeam.roughness.dispose();
      glowSprite.dispose();
      skyTexture.dispose();
    },
  };
}
