import * as THREE from 'three';

export interface PlayerAnimExtras {
  verticalVel?: number;
  justLanded?: boolean;
  caught?: boolean;
}

export interface PlayerRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  contactShadow: THREE.Mesh;
  setFirstPersonMode: (isFirstPerson: boolean) => void;
  updateAnimation: (
    dt: number,
    horizontalSpeed: number,
    grounded: boolean,
    inWater: boolean,
    squashY: number,
    climbing?: boolean,
    climbSpeed?: number,
    extras?: PlayerAnimExtras,
  ) => void;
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

/**
 * Procedural natural-skin face texture matching the serious Roblox-inspired expression
 * from the reference sheet (determined angled dark eyebrows, crisp eyes, serious closed mouth).
 */
function createPlayerFaceTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm natural skin base with gentle cheek/forehead shading
  const skinGrad = ctx.createLinearGradient(0, 0, 0, size);
  skinGrad.addColorStop(0, '#e3b896');
  skinGrad.addColorStop(0.45, '#ebc4a4');
  skinGrad.addColorStop(1, '#d8a986');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle upper-forehead hair shadow & soft jaw shading
  const browShade = ctx.createLinearGradient(0, 0, 0, 74);
  browShade.addColorStop(0, 'rgba(65, 38, 22, 0.24)');
  browShade.addColorStop(1, 'rgba(65, 38, 22, 0)');
  ctx.fillStyle = browShade;
  ctx.fillRect(0, 0, size, 74);

  // Draw sharp anime/Roblox determined eyes (left & right)
  const drawEye = (cx: number, dir: -1 | 1) => {
    ctx.save();

    // White sclera with crisp serious upper slant
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx - dir * 28, 128);
    ctx.quadraticCurveTo(cx, 118, cx + dir * 26, 134);
    ctx.quadraticCurveTo(cx + dir * 18, 154, cx - dir * 4, 152);
    ctx.quadraticCurveTo(cx - dir * 22, 150, cx - dir * 28, 128);
    ctx.closePath();
    ctx.fill();

    // Dark charcoal-black iris
    ctx.fillStyle = '#15181e';
    ctx.beginPath();
    ctx.ellipse(cx + dir * 4, 137, 13, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep pupil core
    ctx.fillStyle = '#07080a';
    ctx.beginPath();
    ctx.arc(cx + dir * 4, 138, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp bright white eye catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + dir * 4 - 4.5, 132, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + dir * 4 + 4.5, 143, 1.7, 0, Math.PI * 2);
    ctx.fill();

    // Bold upper eyelid outline
    ctx.strokeStyle = '#0c0d11';
    ctx.lineWidth = 6.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - dir * 30, 127);
    ctx.quadraticCurveTo(cx, 115, cx + dir * 27, 134);
    ctx.stroke();

    // Subtle lower eyelid line
    ctx.strokeStyle = 'rgba(22, 18, 18, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - dir * 20, 150);
    ctx.quadraticCurveTo(cx, 154, cx + dir * 18, 151);
    ctx.stroke();

    // Bold angled serious black eyebrow sloping toward center nose bridge
    ctx.fillStyle = '#0e1015';
    ctx.beginPath();
    ctx.moveTo(cx - dir * 34, 108);
    ctx.lineTo(cx + dir * 28, 122);
    ctx.lineTo(cx + dir * 26, 131);
    ctx.lineTo(cx - dir * 32, 118);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  };

  drawEye(84, 1);
  drawEye(172, -1);

  // Subtle nose bridge accent shadow
  ctx.fillStyle = 'rgba(138, 92, 62, 0.34)';
  ctx.beginPath();
  ctx.moveTo(128, 158);
  ctx.lineTo(132, 169);
  ctx.lineTo(125, 169);
  ctx.closePath();
  ctx.fill();

  // Slightly serious determined closed mouth line
  ctx.strokeStyle = '#6f422b';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(106, 198);
  ctx.quadraticCurveTo(128, 192, 150, 199);
  ctx.stroke();

  // Soft lower-lip shadow
  ctx.strokeStyle = 'rgba(125, 78, 52, 0.25)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(118, 206);
  ctx.quadraticCurveTo(128, 209, 138, 206);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Matte dark cotton fleece / woven cargo fabric texture with subtle folds & seams.
 */
function createDarkClothTexture(
  baseHex: string,
  seed: number,
  addPocketStitch = false,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Fine textile grain
  for (let i = 0; i < 600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = Math.round(12 + rand() * 34);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.22)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Soft fabric drape folds
  for (let i = 0; i < 10; i++) {
    const y = rand() * size;
    const grad = ctx.createLinearGradient(0, y - 8, 0, y + 8);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - 8, size, 16);
  }

  if (addPocketStitch) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(8, 8, size - 16, size - 16);
    ctx.setLineDash([]);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean white cotton T-shirt texture with subtle vertical drape shading.
 */
function createWhiteShirtTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#eff3f8';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
  grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(0.5, 'rgba(148, 163, 184, 0.14)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1, 'rgba(148, 163, 184, 0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal hem wrinkles
  for (const y of [86, 102, 114]) {
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.15)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.quadraticCurveTo(64, y + 4, 120, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Complete game-ready Roblox-inspired blocky muscular young adult male character
 * matching the reference sheet:
 * - Short spiky jet-black hair (front, side, back)
 * - Natural skin tone with slightly serious facial expression
 * - Open black hoodie with resting back hood & white hoodie drawstrings
 * - White T-shirt visible underneath
 * - Broad muscular shoulders, sleeves & blocky fists
 * - Black cargo pants with 3D side cargo pockets & flaps
 * - Crisp white sneakers with tongue, laces & outsole tread
 *
 * Pivoted at bottom-center (y = 0 at sneaker soles), facing local -Z.
 */
export function createPlayerRig(): PlayerRig {
  const disposables: Array<{ dispose: () => void }> = [];

  const faceTex = createPlayerFaceTexture();
  const hoodieTex = createDarkClothTexture('#181a20', 4109, false);
  const cargoTex = createDarkClothTexture('#13151a', 7221, true);
  const shirtTex = createWhiteShirtTexture();
  disposables.push(faceTex, hoodieTex, cargoTex, shirtTex);

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6be9c,
    roughness: 0.62,
    metalness: 0.02,
  });

  const faceFrontMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: faceTex,
    roughness: 0.56,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.52,
    metalness: 0.12,
  });

  const hoodieMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f26,
    map: hoodieTex,
    roughness: 0.86,
    metalness: 0.04,
  });

  const hoodieTrimMat = new THREE.MeshStandardMaterial({
    color: 0x121419,
    roughness: 0.9,
    metalness: 0.05,
  });

  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fb,
    map: shirtTex,
    roughness: 0.78,
    metalness: 0.02,
  });

  const stringMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.48,
    metalness: 0.05,
  });

  const agletMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.3,
    metalness: 0.75,
  });

  const cargoMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    map: cargoTex,
    roughness: 0.88,
    metalness: 0.04,
  });

  const pocketMat = new THREE.MeshStandardMaterial({
    color: 0x1d2029,
    map: cargoTex,
    roughness: 0.85,
    metalness: 0.05,
  });

  const sneakerMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.45,
    metalness: 0.04,
  });

  const soleMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    roughness: 0.68,
    metalness: 0.03,
  });

  disposables.push(
    skinMat,
    faceFrontMat,
    hairMat,
    hoodieMat,
    hoodieTrimMat,
    shirtMat,
    stringMat,
    agletMat,
    cargoMat,
    pocketMat,
    sneakerMat,
    soleMat,
  );

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // =========================================================================
  // 1. PELVIS & ARTICULATED MUSCULAR LEGS (BLACK CARGO PANTS + WHITE SNEAKERS)
  // =========================================================================
  const pelvisGeo = trackGeo(new THREE.BoxGeometry(0.6, 0.16, 0.36));
  const pelvis = new THREE.Mesh(pelvisGeo, cargoMat);
  pelvis.position.y = 0.74;
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  const thighGeo = trackGeo(new THREE.BoxGeometry(0.285, 0.38, 0.31));
  const pocketBodyGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.2, 0.22));
  const pocketFlapGeo = trackGeo(new THREE.BoxGeometry(0.078, 0.055, 0.23));
  const shinGeo = trackGeo(new THREE.BoxGeometry(0.27, 0.27, 0.295));
  const cuffGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.305));
  const shoeUpperGeo = trackGeo(new THREE.BoxGeometry(0.265, 0.115, 0.38));
  const shoeToeGeo = trackGeo(new THREE.BoxGeometry(0.255, 0.085, 0.12));
  const shoeSoleGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.045, 0.42));
  const shoeTongueGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.06, 0.1));
  const shoeLaceGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.018, 0.025));

  const createLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.165, 0.71, 0);

    const thigh = new THREE.Mesh(thighGeo, cargoMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    // Prominent 3D Side Cargo Pocket + Flap on outer thigh (front, side, back readable!)
    const pocket = new THREE.Mesh(pocketBodyGeo, pocketMat);
    pocket.position.set(side * 0.155, -0.2, 0.0);
    pocket.castShadow = true;
    hip.add(pocket);

    const flap = new THREE.Mesh(pocketFlapGeo, hoodieTrimMat);
    flap.position.set(side * 0.158, -0.095, 0.0);
    hip.add(flap);

    // Knee Pivot for crisp Walk, Run, Jump, Fall & Landing bend!
    const shin = new THREE.Group();
    shin.position.set(0, -0.36, 0);
    hip.add(shin);

    const shinMesh = new THREE.Mesh(shinGeo, cargoMat);
    shinMesh.position.y = -0.135;
    shinMesh.castShadow = true;
    shinMesh.receiveShadow = true;
    shin.add(shinMesh);

    // Subtle lower-leg cargo crease / cuff
    const pantCuff = new THREE.Mesh(cuffGeo, hoodieTrimMat);
    pantCuff.position.y = -0.24;
    shin.add(pantCuff);

    // Crisp White Sneakers facing -Z (forward)
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.285, -0.045);
    shin.add(shoeGroup);

    const shoeUpper = new THREE.Mesh(shoeUpperGeo, sneakerMat);
    shoeUpper.position.set(0, 0.005, 0);
    shoeUpper.castShadow = true;
    shoeUpper.receiveShadow = true;
    shoeGroup.add(shoeUpper);

    const shoeToe = new THREE.Mesh(shoeToeGeo, sneakerMat);
    shoeToe.position.set(0, -0.01, -0.2);
    shoeToe.castShadow = true;
    shoeGroup.add(shoeToe);

    const shoeSole = new THREE.Mesh(shoeSoleGeo, soleMat);
    shoeSole.position.set(0, -0.048, -0.018);
    shoeSole.castShadow = true;
    shoeGroup.add(shoeSole);

    const tongue = new THREE.Mesh(shoeTongueGeo, sneakerMat);
    tongue.position.set(0, 0.065, -0.075);
    tongue.rotation.x = 0.25;
    shoeGroup.add(tongue);

    // Subtle front lace bars
    for (let i = 0; i < 3; i++) {
      const lace = new THREE.Mesh(shoeLaceGeo, soleMat);
      lace.position.set(0, 0.064 - i * 0.012, -0.1 - i * 0.042);
      shoeGroup.add(lace);
    }

    bodyPivot.add(hip);
    return { hip, shin };
  };

  const legL = createLeg(-1);
  const legR = createLeg(1);

  // =========================================================================
  // 2. MUSCULAR UPPER TORSO: OPEN BLACK HOODIE + WHITE T-SHIRT + DRAWSTRINGS
  // =========================================================================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.78, 0);
  bodyPivot.add(torsoGroup);

  // White T-shirt core clearly visible down the open front center of the black hoodie
  const shirtCoreGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.62, 0.34));
  const shirtCore = new THREE.Mesh(shirtCoreGeo, shirtMat);
  shirtCore.position.set(0, 0.33, -0.025);
  shirtCore.castShadow = true;
  shirtCore.receiveShadow = true;
  torsoGroup.add(shirtCore);

  // Broad muscular black hoodie back panel (solid clean black hoodie from Back View!)
  const hoodieBackGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.63, 0.22));
  const hoodieBack = new THREE.Mesh(hoodieBackGeo, hoodieMat);
  hoodieBack.position.set(0, 0.335, 0.09);
  hoodieBack.castShadow = true;
  hoodieBack.receiveShadow = true;
  torsoGroup.add(hoodieBack);

  // Sculpted open left & right muscular hoodie front panels framing the white T-shirt
  const lapelGeo = trackGeo(new THREE.BoxGeometry(0.225, 0.63, 0.22));
  const pocketHalfGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.18, 0.045));
  const hemSideGeo = trackGeo(new THREE.BoxGeometry(0.23, 0.075, 0.23));
  const stringGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.3, 6));
  const agletGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.036, 6));

  for (const side of [-1, 1] as const) {
    const lapel = new THREE.Mesh(lapelGeo, hoodieMat);
    lapel.position.set(side * 0.228, 0.335, -0.095);
    lapel.castShadow = true;
    lapel.receiveShadow = true;
    torsoGroup.add(lapel);

    const kPocket = new THREE.Mesh(pocketHalfGeo, hoodieTrimMat);
    kPocket.position.set(side * 0.23, 0.145, -0.2);
    torsoGroup.add(kPocket);

    const hemSide = new THREE.Mesh(hemSideGeo, hoodieTrimMat);
    hemSide.position.set(side * 0.228, 0.035, -0.095);
    torsoGroup.add(hemSide);

    // Crisp white hoodie drawstring with metallic tip hanging over front lapel
    const stringMesh = new THREE.Mesh(stringGeo, stringMat);
    stringMesh.position.set(side * 0.118, 0.455, -0.214);
    stringMesh.rotation.z = side * 0.03;
    torsoGroup.add(stringMesh);

    const aglet = new THREE.Mesh(agletGeo, agletMat);
    aglet.position.set(side * 0.112, 0.295, -0.214);
    torsoGroup.add(aglet);
  }

  // Ribbed black bottom back hem
  const backHemGeo = trackGeo(new THREE.BoxGeometry(0.67, 0.075, 0.225));
  const backHem = new THREE.Mesh(backHemGeo, hoodieTrimMat);
  backHem.position.set(0, 0.035, 0.09);
  torsoGroup.add(backHem);

  // Sculpted 3D Hood Collar & Draped Back Hood resting cleanly on shoulders (Side & Back Views!)
  const collarSideGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.36));
  for (const side of [-1, 1] as const) {
    const collarSide = new THREE.Mesh(collarSideGeo, hoodieMat);
    collarSide.position.set(side * 0.21, 0.65, 0.02);
    collarSide.castShadow = true;
    torsoGroup.add(collarSide);
  }

  const hoodCrownGeo = trackGeo(new THREE.BoxGeometry(0.5, 0.16, 0.24));
  const hoodCrown = new THREE.Mesh(hoodCrownGeo, hoodieMat);
  hoodCrown.position.set(0, 0.64, 0.175);
  hoodCrown.rotation.x = 0.22;
  hoodCrown.castShadow = true;
  torsoGroup.add(hoodCrown);

  const hoodDrapeGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.15, 0.16));
  const hoodDrape = new THREE.Mesh(hoodDrapeGeo, hoodieTrimMat);
  hoodDrape.position.set(0, 0.54, 0.24);
  hoodDrape.rotation.x = 0.42;
  hoodDrape.castShadow = true;
  torsoGroup.add(hoodDrape);

  // =========================================================================
  // 3. BROAD MUSCULAR ARMS (BLACK HOODIE SLEEVES + RIBBED CUFFS + BLOCKY FISTS)
  // =========================================================================
  const deltoidGeo = trackGeo(new THREE.BoxGeometry(0.285, 0.24, 0.29));
  const upperSleeveGeo = trackGeo(new THREE.BoxGeometry(0.265, 0.28, 0.275));
  const forearmSleeveGeo = trackGeo(new THREE.BoxGeometry(0.245, 0.24, 0.255));
  const wristCuffGeo = trackGeo(new THREE.BoxGeometry(0.21, 0.07, 0.22));
  const fistGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.175, 0.21));
  const thumbGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.09, 0.085));

  const createArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.465, 0.57, 0.0);

    // Broad muscular deltoid shoulder cap
    const deltoid = new THREE.Mesh(deltoidGeo, hoodieMat);
    deltoid.position.set(side * 0.01, -0.04, 0);
    deltoid.castShadow = true;
    deltoid.receiveShadow = true;
    shoulder.add(deltoid);

    const upperSleeve = new THREE.Mesh(upperSleeveGeo, hoodieMat);
    upperSleeve.position.set(side * 0.015, -0.2, 0);
    upperSleeve.castShadow = true;
    shoulder.add(upperSleeve);

    // Elbow Pivot for crisp Run/Jump/Fall arm bending!
    const forearm = new THREE.Group();
    forearm.position.set(side * 0.015, -0.32, 0);
    shoulder.add(forearm);

    const lowerSleeve = new THREE.Mesh(forearmSleeveGeo, hoodieMat);
    lowerSleeve.position.y = -0.11;
    lowerSleeve.castShadow = true;
    forearm.add(lowerSleeve);

    const cuff = new THREE.Mesh(wristCuffGeo, hoodieTrimMat);
    cuff.position.y = -0.24;
    forearm.add(cuff);

    // Muscular Roblox blocky hand/fist in natural skin tone
    const fist = new THREE.Mesh(fistGeo, skinMat);
    fist.position.set(0, -0.345, -0.005);
    fist.castShadow = true;
    fist.receiveShadow = true;
    forearm.add(fist);

    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(-side * 0.1, -0.33, -0.075);
    forearm.add(thumb);

    torsoGroup.add(shoulder);
    return { shoulder, forearm };
  };

  const armL = createArm(-1);
  const armR = createArm(1);

  // =========================================================================
  // 4. HEAD, SERIOUS EXPRESSION & SHORT SPIKY JET-BLACK HAIR (360° ACCURATE)
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.67, -0.01);
  torsoGroup.add(headGroup);

  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = 0.02;
  headGroup.add(neck);

  // Blocky Roblox head: face index 5 is -Z (forward face with serious expression texture)
  const headGeo = trackGeo(new THREE.BoxGeometry(0.41, 0.42, 0.4));
  const headMaterials = [
    skinMat,      // +X
    skinMat,      // -X
    skinMat,      // +Y
    skinMat,      // -Y
    skinMat,      // +Z (back)
    faceFrontMat, // -Z (front face)
  ];
  const headMesh = new THREE.Mesh(headGeo, headMaterials);
  headMesh.position.y = 0.25;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Subtle side ears
  const earGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.1, 0.08));
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.215, 0.22, 0.02);
    headGroup.add(ear);
  }

  // Dense jet-black spiky hair volume (cap + 20 sculpted directional 3D spikes covering front, sides, crown & back)
  const hairCapTopGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.16, 0.44));
  const hairCapTop = new THREE.Mesh(hairCapTopGeo, hairMat);
  hairCapTop.position.set(0, 0.44, 0.015);
  hairCapTop.castShadow = true;
  headGroup.add(hairCapTop);

  const hairBackGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.34, 0.15));
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.position.set(0, 0.27, 0.17);
  hairBack.castShadow = true;
  headGroup.add(hairBack);

  const hairSideGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.26, 0.34));
  for (const side of [-1, 1] as const) {
    const hairSide = new THREE.Mesh(hairSideGeo, hairMat);
    hairSide.position.set(side * 0.215, 0.33, 0.055);
    hairSide.castShadow = true;
    headGroup.add(hairSide);
  }

  // Shared 4-sided pyramid spike geometry scaled & angled cleanly into anime/Roblox spiky hair
  const spikeGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.24, 4));
  const spikeSpecs: Array<{
    pos: [number, number, number];
    rot: [number, number, number];
    scale: [number, number, number];
  }> = [
    // Forehead bangs sweeping downward & slightly outward across brow
    { pos: [-0.14, 0.39, -0.21], rot: [-2.45, 0.2, 0.28], scale: [0.95, 1.05, 0.7] },
    { pos: [-0.045, 0.41, -0.225], rot: [-2.55, 0.05, 0.12], scale: [1.05, 1.12, 0.7] },
    { pos: [0.055, 0.405, -0.225], rot: [-2.52, -0.06, -0.14], scale: [1.0, 1.08, 0.7] },
    { pos: [0.15, 0.39, -0.205], rot: [-2.42, -0.22, -0.3], scale: [0.95, 1.02, 0.7] },

    // Iconic energetic spiky crown & top tufts
    { pos: [-0.14, 0.54, -0.07], rot: [-0.35, 0.2, 0.48], scale: [1.1, 1.15, 0.9] },
    { pos: [0.0, 0.56, -0.05], rot: [-0.28, 0, -0.06], scale: [1.2, 1.25, 0.95] },
    { pos: [0.14, 0.54, -0.06], rot: [-0.32, -0.2, -0.5], scale: [1.1, 1.18, 0.9] },
    { pos: [-0.16, 0.52, 0.08], rot: [0.32, -0.2, 0.65], scale: [1.1, 1.15, 0.9] },
    { pos: [0.0, 0.55, 0.1], rot: [0.38, 0, 0.05], scale: [1.22, 1.24, 0.95] },
    { pos: [0.16, 0.52, 0.09], rot: [0.32, 0.2, -0.65], scale: [1.1, 1.15, 0.9] },

    // Left & right temple/side spikes (clearly visible in Front & Side views)
    { pos: [-0.245, 0.42, -0.07], rot: [-0.45, 0, 1.25], scale: [0.92, 1.05, 0.8] },
    { pos: [0.245, 0.42, -0.07], rot: [-0.45, 0, -1.25], scale: [0.92, 1.05, 0.8] },
    { pos: [-0.255, 0.34, 0.08], rot: [0.2, 0, 1.45], scale: [0.95, 1.05, 0.85] },
    { pos: [0.255, 0.34, 0.08], rot: [0.2, 0, -1.45], scale: [0.95, 1.05, 0.85] },

    // Back crown & nape spikes (clearly visible in Side & Back views)
    { pos: [-0.15, 0.43, 0.23], rot: [1.2, 0, 0.45], scale: [1.05, 1.1, 0.85] },
    { pos: [0.0, 0.45, 0.245], rot: [1.15, 0, 0], scale: [1.15, 1.18, 0.9] },
    { pos: [0.15, 0.43, 0.23], rot: [1.2, 0, -0.45], scale: [1.05, 1.1, 0.85] },
    { pos: [-0.14, 0.26, 0.23], rot: [1.65, 0, 0.35], scale: [0.95, 0.95, 0.8] },
    { pos: [0.0, 0.24, 0.24], rot: [1.72, 0, 0], scale: [1.05, 1.0, 0.82] },
    { pos: [0.14, 0.26, 0.23], rot: [1.65, 0, -0.35], scale: [0.95, 0.95, 0.8] },
  ];

  for (const s of spikeSpecs) {
    const spike = new THREE.Mesh(spikeGeo, hairMat);
    spike.position.set(s.pos[0], s.pos[1], s.pos[2]);
    spike.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    spike.scale.set(s.scale[0], s.scale[1], s.scale[2]);
    spike.castShadow = true;
    headGroup.add(spike);
  }

  // =========================================================================
  // 5. GROUNDED RADIAL CONTACT SHADOW
  // =========================================================================
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 64, 64);

  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.15, 1.15));
  disposables.push(shadowTex, shadowMat);

  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // =========================================================================
  // 6. FULL PROCEDURAL ANIMATOR (IDLE, WALK, RUN, JUMP, FALL, LAND, CAUGHT)
  // =========================================================================
  let walkPhase = 0;
  let idleTime = 0;
  let landTimer = 0;
  let caughtTime = 0;

  const setFirstPersonMode = (isFirstPerson: boolean) => {
    // Hide the full character in First-Person eye camera so hair, hood, and shoulders never clip/obstruct view
    root.visible = !isFirstPerson;
    headGroup.visible = !isFirstPerson;
  };

  const updateAnimation = (
    dt: number,
    horizontalSpeed: number,
    grounded: boolean,
    inWater: boolean,
    squashY: number,
    climbing = false,
    climbSpeed = 0,
    extras?: PlayerAnimExtras,
  ) => {
    idleTime += dt;
    const verticalVel = extras?.verticalVel ?? 0;
    const isCaught = extras?.caught ?? false;

    if (extras?.justLanded) {
      landTimer = 0.22;
    } else if (landTimer > 0) {
      landTimer = Math.max(0, landTimer - dt);
    }

    const lerpRate = 1 - Math.exp(-15 * dt);

    // 1. DEATH / CAUGHT ANIMATION
    if (isCaught) {
      caughtTime += dt;
      const slump = Math.min(1, caughtTime * 2.4);
      const shudder = Math.sin(caughtTime * 26) * 0.05;

      bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, -0.45 * slump, lerpRate);
      bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, -0.68 * slump, lerpRate);
      bodyPivot.rotation.z = THREE.MathUtils.lerp(bodyPivot.rotation.z, 0.22 * slump + shudder, lerpRate);
      torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, -0.25 * slump, lerpRate);
      torsoGroup.rotation.y = THREE.MathUtils.lerp(torsoGroup.rotation.y, 0, lerpRate);
      headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, -0.48 * slump, lerpRate);
      headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, shudder * 2, lerpRate);

      armL.shoulder.rotation.x = THREE.MathUtils.lerp(armL.shoulder.rotation.x, -1.65 * slump, lerpRate);
      armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, -1.45 * slump, lerpRate);
      armL.shoulder.rotation.z = THREE.MathUtils.lerp(armL.shoulder.rotation.z, -0.75 * slump, lerpRate);
      armR.shoulder.rotation.z = THREE.MathUtils.lerp(armR.shoulder.rotation.z, 0.75 * slump, lerpRate);
      armL.forearm.rotation.x = THREE.MathUtils.lerp(armL.forearm.rotation.x, -0.45, lerpRate);
      armR.forearm.rotation.x = THREE.MathUtils.lerp(armR.forearm.rotation.x, -0.55, lerpRate);

      legL.hip.rotation.x = THREE.MathUtils.lerp(legL.hip.rotation.x, 0.45 * slump, lerpRate);
      legR.hip.rotation.x = THREE.MathUtils.lerp(legR.hip.rotation.x, 0.2 * slump, lerpRate);
      legL.shin.rotation.x = THREE.MathUtils.lerp(legL.shin.rotation.x, 0.55 * slump, lerpRate);
      legR.shin.rotation.x = THREE.MathUtils.lerp(legR.shin.rotation.x, 0.35 * slump, lerpRate);

      bodyPivot.scale.set(1, 1, 1);
      contactShadow.visible = false;
      return;
    }

    caughtTime = 0;

    // 2. COMPUTE LOCOMOTION STATE (IDLE, WALK, RUN, JUMP, FALL, LAND, WATER, CLIMB)
    const speedNorm = THREE.MathUtils.clamp(horizontalSpeed / 8.8, 0, 1);
    const isRunning = grounded && !inWater && speedNorm > 0.56;
    const isMoving = climbing
      ? Math.abs(climbSpeed) > 0.2
      : speedNorm > 0.06;

    if (isMoving) {
      const rate = climbing ? 11.5 : inWater ? 6.8 : isRunning ? 13.0 : 8.5;
      walkPhase += dt * rate * (0.45 + speedNorm * 0.65);
    }

    let targetLegL = 0;
    let targetLegR = 0;
    let targetShinL = 0;
    let targetShinR = 0;
    let targetArmL = 0;
    let targetArmR = 0;
    let targetArmLZ = -0.06;
    let targetArmRZ = 0.06;
    let targetForeL = -0.14;
    let targetForeR = -0.14;
    let targetTorsoX = 0;
    let targetTorsoY = 0;
    let targetHeadX = 0;
    let targetHeadY = 0;
    let targetBodyY = 0;

    if (climbing) {
      const wave = Math.sin(walkPhase);
      targetLegL = 0.35 + wave * 0.52;
      targetLegR = 0.35 - wave * 0.52;
      targetShinL = 0.5;
      targetShinR = 0.5;
      targetArmL = -2.05 + wave * 0.55;
      targetArmR = -2.05 - wave * 0.55;
      targetForeL = -0.65;
      targetForeR = -0.65;
    } else if (!grounded && !inWater) {
      if (verticalVel > 1.2) {
        // JUMP (matches "JUMP" inset: energetic upward reach, tucked front knee, trailing rear leg)
        targetTorsoX = -0.14;
        targetHeadX = 0.1;
        targetArmL = -1.35;
        targetArmR = 0.65;
        targetArmLZ = -0.32;
        targetArmRZ = 0.24;
        targetForeL = -0.55;
        targetForeR = -0.75;
        targetLegL = -0.78;
        targetShinL = 1.08;
        targetLegR = 0.42;
        targetShinR = 0.32;
      } else {
        // FALL (matches "FALL" inset: arms flared wide for balance, legs kicked outward/down)
        targetTorsoX = 0.12;
        targetHeadX = -0.16;
        targetArmL = -0.82;
        targetArmR = -0.72;
        targetArmLZ = -0.78;
        targetArmRZ = 0.78;
        targetForeL = -0.35;
        targetForeR = -0.35;
        targetLegL = -0.34;
        targetShinL = 0.52;
        targetLegR = 0.28;
        targetShinR = 0.65;
      }
    } else if (inWater) {
      // WADING / SWIMMING TREAD
      const swim = Math.sin(walkPhase);
      targetTorsoX = -0.12 * speedNorm;
      targetLegL = swim * 0.48 * Math.max(0.35, speedNorm);
      targetLegR = -swim * 0.48 * Math.max(0.35, speedNorm);
      targetShinL = 0.35 + Math.max(0, -swim) * 0.45;
      targetShinR = 0.35 + Math.max(0, swim) * 0.45;
      targetArmL = -0.35 - swim * 0.55 * Math.max(0.35, speedNorm);
      targetArmR = -0.35 + swim * 0.55 * Math.max(0.35, speedNorm);
      targetArmLZ = -0.38;
      targetArmRZ = 0.38;
      targetForeL = -0.65;
      targetForeR = -0.65;
      targetBodyY = Math.sin(idleTime * 2.8) * 0.04;
    } else if (isMoving) {
      // WALK vs RUN (smoothly scaled by horizontalSpeed; RUN matches the "RUN" action inset!)
      const s = Math.sin(walkPhase);
      const c = Math.cos(walkPhase);
      const runFactor = THREE.MathUtils.clamp((speedNorm - 0.35) / 0.55, 0, 1);

      const legAmp = THREE.MathUtils.lerp(0.52, 0.92, runFactor) * Math.min(1, speedNorm * 1.4);
      const armAmp = THREE.MathUtils.lerp(0.48, 0.95, runFactor) * Math.min(1, speedNorm * 1.4);

      targetLegL = s * legAmp;
      targetLegR = -s * legAmp;
      targetShinL = Math.max(0, -c) * THREE.MathUtils.lerp(0.45, 1.05, runFactor) + 0.08;
      targetShinR = Math.max(0, c) * THREE.MathUtils.lerp(0.45, 1.05, runFactor) + 0.08;

      targetArmL = -s * armAmp;
      targetArmR = s * armAmp;
      targetArmLZ = -0.08 - runFactor * 0.08;
      targetArmRZ = 0.08 + runFactor * 0.08;
      targetForeL = -THREE.MathUtils.lerp(0.28, 0.95, runFactor) - Math.max(0, s) * 0.25;
      targetForeR = -THREE.MathUtils.lerp(0.28, 0.95, runFactor) - Math.max(0, -s) * 0.25;

      targetTorsoX = -THREE.MathUtils.lerp(0.05, 0.22, runFactor);
      targetTorsoY = s * THREE.MathUtils.lerp(0.05, 0.14, runFactor);
      targetHeadX = -targetTorsoX * 0.55;
      targetBodyY = Math.abs(s) * THREE.MathUtils.lerp(0.045, 0.1, runFactor);
    } else {
      // IDLE (matches "IDLE" inset: confident muscular stance, subtle breathing & natural head micro-motion)
      const breathe = Math.sin(idleTime * 2.1);
      targetBodyY = breathe * 0.014;
      targetTorsoX = breathe * 0.018;
      targetHeadY = Math.sin(idleTime * 0.72) * 0.09;
      targetHeadX = Math.sin(idleTime * 1.05) * 0.03;
      targetArmLZ = -0.09 - breathe * 0.015;
      targetArmRZ = 0.09 + breathe * 0.015;
      targetForeL = -0.16;
      targetForeR = -0.16;
    }

    // LANDING IMPACT COMPRESSION BLEND
    if (landTimer > 0 && grounded && !inWater) {
      const landFactor = Math.sin((landTimer / 0.22) * Math.PI);
      targetBodyY -= landFactor * 0.14;
      targetTorsoX -= landFactor * 0.18;
      targetLegL -= landFactor * 0.34;
      targetLegR -= landFactor * 0.34;
      targetShinL += landFactor * 0.68;
      targetShinR += landFactor * 0.68;
      targetArmLZ -= landFactor * 0.22;
      targetArmRZ += landFactor * 0.22;
    }

    // Apply smooth damped joint rotations (zero GC allocations)
    bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, targetBodyY, lerpRate);
    bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, 0, lerpRate);
    bodyPivot.rotation.z = THREE.MathUtils.lerp(bodyPivot.rotation.z, 0, lerpRate);

    torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, targetTorsoX, lerpRate);
    torsoGroup.rotation.y = THREE.MathUtils.lerp(torsoGroup.rotation.y, targetTorsoY, lerpRate);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, targetHeadX, lerpRate);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, targetHeadY, lerpRate);

    legL.hip.rotation.x = THREE.MathUtils.lerp(legL.hip.rotation.x, targetLegL, lerpRate);
    legR.hip.rotation.x = THREE.MathUtils.lerp(legR.hip.rotation.x, targetLegR, lerpRate);
    legL.shin.rotation.x = THREE.MathUtils.lerp(legL.shin.rotation.x, targetShinL, lerpRate);
    legR.shin.rotation.x = THREE.MathUtils.lerp(legR.shin.rotation.x, targetShinR, lerpRate);

    armL.shoulder.rotation.x = THREE.MathUtils.lerp(armL.shoulder.rotation.x, targetArmL, lerpRate);
    armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, targetArmR, lerpRate);
    armL.shoulder.rotation.z = THREE.MathUtils.lerp(armL.shoulder.rotation.z, targetArmLZ, lerpRate);
    armR.shoulder.rotation.z = THREE.MathUtils.lerp(armR.shoulder.rotation.z, targetArmRZ, lerpRate);
    armL.forearm.rotation.x = THREE.MathUtils.lerp(armL.forearm.rotation.x, targetForeL, lerpRate);
    armR.forearm.rotation.x = THREE.MathUtils.lerp(armR.forearm.rotation.x, targetForeR, lerpRate);

    const invXZ = 1 / Math.sqrt(Math.max(0.7, squashY));
    bodyPivot.scale.set(invXZ, squashY, invXZ);
    contactShadow.visible = grounded && !inWater && !climbing;
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    root,
    bodyPivot,
    torsoGroup,
    headGroup,
    leftArm: armL.shoulder,
    leftForearm: armL.forearm,
    rightArm: armR.shoulder,
    rightForearm: armR.forearm,
    leftLeg: legL.hip,
    leftShin: legL.shin,
    rightLeg: legR.hip,
    rightShin: legR.shin,
    contactShadow,
    setFirstPersonMode,
    updateAnimation,
    dispose,
  };
}
