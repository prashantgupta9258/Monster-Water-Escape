import * as THREE from 'three';

export interface ProceduralTextureSet {
  /** Weathered moonlit ashlar stone blocks for floating islands & jumping stones */
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  /** Pale moonlit flagstone cobble for start deck, narrow bridges, and sanctuary */
  cobbleAlbedo: THREE.CanvasTexture;
  cobbleBump: THREE.CanvasTexture;
  /** Dark rugged sea-cliff basalt for tapered floating-island undersides & boundary crags */
  cragAlbedo: THREE.CanvasTexture;
  cragBump: THREE.CanvasTexture;
  /** Industrial warning stripes for rotating hazard beams */
  hazardBeamAlbedo: THREE.CanvasTexture;
  /** Soft radial glow sprite for checkpoints, portal particles, and mist motes */
  glowSprite: THREE.CanvasTexture;
  /** Moonlit horror night sky backdrop with pale glowing moon & faint stars */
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
 * Generates weathered ancient carved slate-stone blocks with mortar joints,
 * subtle mineral speckles, damp crevices, and crisp bump/roughness maps so
 * floating stone platforms remain richly detailed and legible under moonlight.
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

  // Dark recessed mortar bed
  ctxA.fillStyle = palette.mortar;
  ctxA.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#141414';
  ctxB.fillRect(0, 0, size, size);

  ctxR.fillStyle = '#f0f0f0';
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
      const r = Math.min(255, Math.max(20, Math.round(palette.baseR + delta)));
      const g = Math.min(255, Math.max(24, Math.round(palette.baseG + delta)));
      const b = Math.min(255, Math.max(30, Math.round(palette.baseB + delta + 4)));

      ctxA.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctxA.fillRect(x0, y0, w, h);

      // Moonlit beveled stone sheen
      const grad = ctxA.createLinearGradient(x0, y0, x0 + w, y0 + h);
      grad.addColorStop(0, 'rgba(215, 232, 255, 0.16)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(1, 'rgba(8, 14, 24, 0.24)');
      ctxA.fillStyle = grad;
      ctxA.fillRect(x0, y0, w, h);

      ctxA.strokeStyle = 'rgba(186, 212, 245, 0.18)';
      ctxA.lineWidth = 1.2;
      ctxA.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);

      // Subtle damp blue-green moss near selected edges
      if (rand() < palette.mossChance) {
        ctxA.fillStyle = `rgba(38, 78, 72, ${0.14 + rand() * 0.18})`;
        ctxA.fillRect(x0 + 2, y0 + h - 8, w * (0.3 + rand() * 0.5), 6);
      }

      // Bump height
      const bv = Math.round(196 + (rand() - 0.5) * 34);
      ctxB.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      ctxB.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);

      // Stone roughness (damp moonlit stone catches subtle highlights)
      const rv = Math.round(145 + rand() * 55);
      ctxR.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      ctxR.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
    }
  }

  // Fine mineral pitting & hairline cracks
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1 + rand() * 5.5;
    const dark = rand() > 0.45;
    ctxA.fillStyle = dark
      ? `rgba(12, 18, 28, ${0.06 + rand() * 0.1})`
      : `rgba(195, 215, 240, ${0.04 + rand() * 0.08})`;
    ctxA.beginPath();
    ctxA.arc(x, y, rad, 0, Math.PI * 2);
    ctxA.fill();

    const bv = dark ? 95 : 225;
    ctxB.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.2)`;
    ctxB.beginPath();
    ctxB.arc(x, y, rad * 0.8, 0, Math.PI * 2);
    ctxB.fill();
  }

  for (let i = 0; i < 24; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctxA.strokeStyle = 'rgba(10, 14, 22, 0.34)';
    ctxA.lineWidth = 1.2;
    ctxB.strokeStyle = '#303030';
    ctxB.lineWidth = 1.6;
    ctxA.beginPath();
    ctxB.beginPath();
    ctxA.moveTo(cx, cy);
    ctxB.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (rand() - 0.5) * 38;
      cy += (rand() - 0.5) * 38;
      ctxA.lineTo(cx, cy);
      ctxB.lineTo(cx, cy);
    }
    ctxA.stroke();
    ctxB.stroke();
  }

  return {
    albedo: configureRepeatTexture(albedoCanvas, true, maxAnisotropy, 1, 1),
    bump: configureRepeatTexture(bumpCanvas, false, maxAnisotropy, 1, 1),
    roughness: configureRepeatTexture(roughCanvas, false, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates dark fractured coastal basalt/crag texture for floating-island
 * undersides and perimeter sea stacks.
 */
function createCragRockTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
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
  grad.addColorStop(0, '#364458');
  grad.addColorStop(0.55, '#263143');
  grad.addColorStop(1, '#141c2a');
  ctxA.fillStyle = grad;
  ctxA.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 6 + rand() * 26;
    const h = 4 + rand() * 16;
    const shade = Math.round(30 + rand() * 48);
    ctxA.fillStyle = `rgba(${shade}, ${shade + 8}, ${shade + 18}, ${0.22 + rand() * 0.25})`;
    ctxA.fillRect(x, y, w, h);

    const bv = Math.round(60 + rand() * 140);
    ctxB.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.35)`;
    ctxB.fillRect(x, y, w, h);
  }

  return {
    albedo: configureRepeatTexture(cA, true, maxAnisotropy, 1, 1),
    bump: configureRepeatTexture(cB, false, maxAnisotropy, 1, 1),
  };
}

function createHazardBeamTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181e2b';
  ctx.fillRect(0, 0, size, size);

  // High-contrast warning stripes visible clearly under moonlight
  ctx.fillStyle = '#d97706';
  for (let i = -size; i < size * 2; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 18, 0);
    ctx.lineTo(i - 22, size);
    ctx.lineTo(i - 40, size);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  return configureRepeatTexture(canvas, true, maxAnisotropy, 3, 1);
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
  grad.addColorStop(0.28, 'rgba(200, 225, 255, 0.8)');
  grad.addColorStop(0.6, 'rgba(110, 155, 255, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an atmospheric moonlit horror night sky with deep indigo zenith,
 * misty horizon matching scene.fog, faint stars, and a pale glowing moon.
 */
function createMoonlitHorrorSkyTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(2049);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0.0, '#030712');
  skyGrad.addColorStop(0.32, '#071022');
  skyGrad.addColorStop(0.52, '#0b1830');
  skyGrad.addColorStop(0.65, '#091529');
  skyGrad.addColorStop(1.0, '#030a18');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle cold night stars in upper hemisphere
  for (let i = 0; i < 240; i++) {
    const sx = rand() * width;
    const sy = rand() * (height * 0.44);
    const r = 0.6 + rand() * 1.4;
    const alpha = 0.25 + rand() * 0.65;
    ctx.fillStyle = `rgba(215, 232, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft pale moon halo positioned over the northern portal horizon
  const moonX = width * 0.5;
  const moonY = height * 0.25;
  const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 120);
  halo.addColorStop(0, 'rgba(226, 238, 255, 0.92)');
  halo.addColorStop(0.18, 'rgba(186, 212, 255, 0.42)');
  halo.addColorStop(0.55, 'rgba(90, 130, 195, 0.12)');
  halo.addColorStop(1, 'rgba(9, 20, 38, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 120, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e8f1ff';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 18, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // Weathered moonlit blue-grey slate stone for floating islands & jumping stones
  const stone = createStoneBlockTextures(maxAnisotropy, {
    mortar: '#171f2e',
    baseR: 112,
    baseG: 124,
    baseB: 142,
    variation: 26,
    mossChance: 0.28,
    seed: 4091,
  });

  // Slightly brighter moonlit flagstone for starting platform, narrow bridges & portal dais
  const cobble = createStoneBlockTextures(maxAnisotropy, {
    mortar: '#202a3d',
    baseR: 136,
    baseG: 148,
    baseB: 168,
    variation: 22,
    mossChance: 0.14,
    seed: 8123,
  });

  const crag = createCragRockTextures(maxAnisotropy);
  const hazardBeamAlbedo = createHazardBeamTexture(maxAnisotropy);
  const glowSprite = createGlowSpriteTexture();
  const skyTexture = createMoonlitHorrorSkyTexture();

  return {
    stoneAlbedo: stone.albedo,
    stoneBump: stone.bump,
    stoneRoughness: stone.roughness,
    cobbleAlbedo: cobble.albedo,
    cobbleBump: cobble.bump,
    cragAlbedo: crag.albedo,
    cragBump: crag.bump,
    hazardBeamAlbedo,
    glowSprite,
    skyTexture,
    dispose: () => {
      stone.albedo.dispose();
      stone.bump.dispose();
      stone.roughness.dispose();
      cobble.albedo.dispose();
      cobble.bump.dispose();
      cobble.roughness.dispose();
      crag.albedo.dispose();
      crag.bump.dispose();
      hazardBeamAlbedo.dispose();
      glowSprite.dispose();
      skyTexture.dispose();
    },
  };
}
