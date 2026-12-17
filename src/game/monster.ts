import * as THREE from 'three';
import { WATER_CONFIG } from './mapData';
import { mergeMeshesByMaterial } from './meshBatch';
import {
  MonsterState,
  RuntimePlatform,
  SolidCollider,
  WaterZoneConfig,
} from './types';

interface WaterObstacle {
  shape: 'box' | 'cylinder';
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  radius: number;
  lastStamp: number;
}

const OBSTACLE_CELL_SIZE = 16;

function obstacleCellKey(cx: number, cz: number): number {
  return ((cx + 512) << 12) | (cz + 512);
}

export interface MonsterUpdateContext {
  dt: number;
  elapsed: number;
  /** True only while screen === 'playing' */
  activeGameplay: boolean;
  playerPos: THREE.Vector3;
  playerInWater: boolean;
  playerInSafeZone: boolean;
}

export interface MonsterCallbacks {
  onChaseStarted?: () => void;
  onSafeCooldownStarted?: () => void;
  onCooldownFinished?: () => void;
  onPlayerCaught?: () => void;
  onAttackComplete?: () => void;
  onMonsterStep?: (proximity: number, isChasing: boolean) => void;
}

export interface MonsterSpawnOptions {
  preferredSpawn?: [number, number];
  speedScale?: number;
  lowPowerGpu?: boolean;
  waterConfig?: WaterZoneConfig;
}

// Reusable scratch vectors & static avoidance offsets (zero per-frame GC allocations)
const _toTarget = new THREE.Vector3();
const _steerDir = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const AVOID_OFFSETS_POS = [0.45, -0.45, 0.92, -0.92, 1.42, -1.42, 1.95, -1.95, Math.PI] as const;
const AVOID_OFFSETS_NEG = [-0.45, 0.45, -0.92, 0.92, -1.42, 1.42, -1.95, 1.95, Math.PI] as const;
const MONSTER_FOG_CULL_DIST_SQ = 138 * 138;

const MONSTER_RADIUS = 1.25;
const MONSTER_SPEED_MULTIPLIER = 4.0;
const WANDER_SPEED = 4.6 * MONSTER_SPEED_MULTIPLIER; // 18.4 u/s
const CHASE_SPEED = 11.6 * MONSTER_SPEED_MULTIPLIER; // 46.4 u/s
const COOLDOWN_PROWL_SPEED = 1.15 * MONSTER_SPEED_MULTIPLIER; // 4.6 u/s
const CATCH_RADIUS = 2.85;
const SAFE_COOLDOWN_SECONDS = 5.0;
const ATTACK_DURATION_SECONDS = 1.75;
const RESET_TRANSITION_SECONDS = 0.65;

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Rough, pale bruised corpse-grey horror skin texture with dark muscle striations,
 * joint creases, and subtle dried-crimson horror scarring (matches Details closeup).
 */
function createMonsterSkinTextures(): {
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

  const rand = seededRand(9031);

  // Pale corpse-grey horror skin base
  ctxA.fillStyle = '#9fa4aa';
  ctxA.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  // Mottled bruised muscle tone & rough damaged skin blotches
  for (let i = 0; i < 460; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 20;
    const shade = Math.round(108 + rand() * 68);
    ctxA.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, ${0.09 + rand() * 0.14})`;
    ctxA.beginPath();
    ctxA.arc(x, y, r, 0, Math.PI * 2);
    ctxA.fill();

    const bv = Math.round(70 + rand() * 115);
    ctxB.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.24)`;
    ctxB.beginPath();
    ctxB.arc(x, y, r * 0.85, 0, Math.PI * 2);
    ctxB.fill();
  }

  // Subtle dark bruised crimson-brown horror scars around muscle ridges
  for (let i = 0; i < 24; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 14;
    ctxA.fillStyle = `rgba(74, 28, 30, ${0.12 + rand() * 0.14})`;
    ctxA.beginPath();
    ctxA.arc(x, y, r, 0, Math.PI * 2);
    ctxA.fill();
  }

  // Dark fibrous muscle striations & scarred horror veins
  for (let i = 0; i < 44; i++) {
    let x = rand() * size;
    let y = rand() * size;
    ctxA.strokeStyle =
      i % 4 === 0
        ? `rgba(68, 22, 24, ${0.26 + rand() * 0.22})`
        : `rgba(34, 38, 44, ${0.26 + rand() * 0.26})`;
    ctxA.lineWidth = 1.1 + rand() * 1.6;
    ctxB.strokeStyle = '#303030';
    ctxB.lineWidth = 2.2;
    ctxA.beginPath();
    ctxB.beginPath();
    ctxA.moveTo(x, y);
    ctxB.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rand() - 0.5) * 34;
      y += (rand() - 0.5) * 34;
      ctxA.lineTo(x, y);
      ctxB.lineTo(x, y);
    }
    ctxA.stroke();
    ctxB.stroke();
  }

  const albedo = new THREE.CanvasTexture(cA);
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.needsUpdate = true;

  const bump = new THREE.CanvasTexture(cB);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.colorSpace = THREE.NoColorSpace;
  bump.needsUpdate = true;

  return { albedo, bump };
}

/**
 * Dark exposed sinewy muscle-tendon texture for the frightening neck stalk & joint creases.
 */
function createSinewTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(4417);

  ctx.fillStyle = '#241416';
  ctx.fillRect(0, 0, size, size);

  // Vertical dark-crimson & charcoal fibrous tendon cords
  for (let i = 0; i < 55; i++) {
    const x = rand() * size;
    const w = 1.5 + rand() * 4;
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(112, 26, 28, ${0.35 + rand() * 0.35})`
        : `rgba(18, 16, 20, ${0.45 + rand() * 0.4})`;
    ctx.fillRect(x, 0, w, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Weathered rusted dark-iron speaker metal texture for the twin megaphone horn shells.
 */
function createRustedSpeakerTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(8812);

  ctx.fillStyle = '#25272b';
  ctx.fillRect(0, 0, size, size);

  // Gritty metal wear & oxidized rust patches
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * 10;
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(110, 32, 24, ${0.18 + rand() * 0.25})`
        : `rgba(60, 65, 72, ${0.12 + rand() * 0.2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crimson-stained scorched rim near the wide opening (top edge of cylinder UV)
  const rimGrad = ctx.createLinearGradient(0, 0, 0, 26);
  rimGrad.addColorStop(0, 'rgba(138, 22, 22, 0.72)');
  rimGrad.addColorStop(1, 'rgba(138, 22, 22, 0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, size, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deep rusted blood-red metallic speaker interior texture (matches Head Closeup).
 */
function createSpeakerInteriorTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(3301);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#6e1616');
  grad.addColorStop(0.5, '#3b0b0c');
  grad.addColorStop(1, '#120405');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Weathered dark metal streaks & acoustic baffle rings
  for (let y = 14; y < size; y += 18) {
    ctx.strokeStyle = 'rgba(12, 6, 8, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = `rgba(148, 28, 24, ${0.12 + rand() * 0.18})`;
    ctx.fillRect(x, y, 4 + rand() * 8, 2 + rand() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface QuadrupedRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  chestGroup: THREE.Group;
  headPivot: THREE.Group;
  leftHorn: THREE.Group;
  rightHorn: THREE.Group;
  tailPivot: THREE.Group;
  frontLeftShoulder: THREE.Group;
  frontLeftElbow: THREE.Group;
  frontRightShoulder: THREE.Group;
  frontRightElbow: THREE.Group;
  rearLeftHip: THREE.Group;
  rearLeftKnee: THREE.Group;
  rearRightHip: THREE.Group;
  rearRightKnee: THREE.Group;
  wakeRing: THREE.Mesh;
  speakerCoreMat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  dispose: () => void;
}

interface SharedMonsterAssets {
  skinMat: THREE.Material;
  darkSkinMat: THREE.Material;
  sinewMat: THREE.Material;
  speakerMetalMat: THREE.Material;
  speakerInnerMat: THREE.Material;
  clawMat: THREE.Material;
  wakeMat: THREE.MeshBasicMaterial;
  refCount: number;
  disposeAll: () => void;
}

const sharedMonsterAssetCache = new Map<boolean, SharedMonsterAssets>();

function acquireSharedMonsterAssets(lowPowerGpu: boolean): {
  assets: SharedMonsterAssets;
  release: () => void;
} {
  let cached = sharedMonsterAssetCache.get(lowPowerGpu);
  if (!cached) {
    const disposables: Array<{ dispose: () => void }> = [];
    const skin = createMonsterSkinTextures();
    const sinewTex = createSinewTexture();
    const speakerShellTex = createRustedSpeakerTexture();
    const speakerInnerTex = createSpeakerInteriorTexture();
    disposables.push(skin.albedo, skin.bump, sinewTex, speakerShellTex, speakerInnerTex);

    const skinMat = lowPowerGpu
      ? new THREE.MeshLambertMaterial({
          color: 0xb6bbc0,
          map: skin.albedo,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xb6bbc0,
          map: skin.albedo,
          bumpMap: skin.bump,
          bumpScale: 0.1,
          roughness: 0.72,
          metalness: 0.06,
        });

    const darkSkinMat = lowPowerGpu
      ? new THREE.MeshLambertMaterial({
          color: 0x676c72,
          map: skin.albedo,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x676c72,
          map: skin.albedo,
          bumpMap: skin.bump,
          bumpScale: 0.11,
          roughness: 0.82,
          metalness: 0.08,
        });

    const sinewMat = lowPowerGpu
      ? new THREE.MeshLambertMaterial({
          color: 0x7c3335,
          map: sinewTex,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x7c3335,
          map: sinewTex,
          bumpMap: skin.bump,
          bumpScale: 0.09,
          roughness: 0.64,
          metalness: 0.12,
        });

    const speakerMetalMat = lowPowerGpu
      ? new THREE.MeshLambertMaterial({
          color: 0x45484f,
          map: speakerShellTex,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x3b3d42,
          map: speakerShellTex,
          roughness: 0.48,
          metalness: 0.72,
        });

    const speakerInnerMat = lowPowerGpu
      ? new THREE.MeshLambertMaterial({
          color: 0xa62626,
          map: speakerInnerTex,
          emissive: 0x5c0c0c,
          emissiveIntensity: 0.5,
          side: THREE.BackSide,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xa62626,
          map: speakerInnerTex,
          emissive: 0x5c0c0c,
          emissiveIntensity: 0.45,
          roughness: 0.45,
          metalness: 0.55,
          side: THREE.BackSide,
        });

    const clawMat = lowPowerGpu
      ? new THREE.MeshLambertMaterial({
          color: 0x1e2126,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x16181b,
          roughness: 0.3,
          metalness: 0.42,
        });

    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3d8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    disposables.push(
      skinMat,
      darkSkinMat,
      sinewMat,
      speakerMetalMat,
      speakerInnerMat,
      clawMat,
      wakeMat,
    );

    cached = {
      skinMat,
      darkSkinMat,
      sinewMat,
      speakerMetalMat,
      speakerInnerMat,
      clawMat,
      wakeMat,
      refCount: 0,
      disposeAll: () => {
        for (const d of disposables) d.dispose();
      },
    };
    sharedMonsterAssetCache.set(lowPowerGpu, cached);
  }

  cached.refCount += 1;
  let released = false;
  const entry = cached;
  return {
    assets: entry,
    release: () => {
      if (released) return;
      released = true;
      entry.refCount -= 1;
      if (entry.refCount <= 0) {
        entry.disposeAll();
        sharedMonsterAssetCache.delete(lowPowerGpu);
      }
    },
  };
}

/**
 * Constructs the Roblox-inspired blocky muscular quadrupedal horror monster
 * matching the uploaded reference sheet (`image_c6f42bea.png`):
 * - Extremely broad, thick muscular pale-grey chest, hunched back & bulging deltoid shoulders
 * - Exposed dark-crimson sinewy neck stalk with dangling speaker cables
 * - Twin ENORMOUS rusted dark-metal megaphone speaker horns pointing OUTWARD in opposite directions (-X / +X)
 *   with eerie blood-red metallic interiors & black central speaker drivers (no human/animal face)
 * - Massive quadrupedal front & rear limbs with wide splayed hands/feet & long sharp dark claws
 * - Tapered muscular waist, hindquarters & short pointed tail stub
 *
 * Local +Z faces forward.
 */
function buildMonsterRig(lowPowerGpu: boolean): QuadrupedRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };

  const { assets, release: releaseSharedAssets } = acquireSharedMonsterAssets(lowPowerGpu);
  const {
    skinMat,
    darkSkinMat,
    sinewMat,
    speakerMetalMat,
    speakerInnerMat,
    clawMat,
    wakeMat,
  } = assets;

  // Per-monster pulsing crimson acoustic core material so each monster animates independently
  const speakerCoreMat = lowPowerGpu
    ? new THREE.MeshLambertMaterial({
        color: 0x8f1d1d,
        emissive: 0xdc2626,
        emissiveIntensity: 0.42,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x8f1d1d,
        emissive: 0xdc2626,
        emissiveIntensity: 0.42,
        roughness: 0.3,
        metalness: 0.28,
      });

  disposables.push(speakerCoreMat);

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 1.56, 0);
  root.add(bodyPivot);

  const chestGroup = new THREE.Group();
  bodyPivot.add(chestGroup);

  // =========================================================================
  // 1. MASSIVE HUNCHED MUSCULAR CHEST, SHOULDERS, TAPERED WAIST & TAIL STUB
  // =========================================================================
  const chestGeo = trackGeo(new THREE.BoxGeometry(2.26, 1.44, 1.72));
  const chest = new THREE.Mesh(chestGeo, skinMat);
  chest.position.set(0, 0.26, 0.52);
  chest.rotation.x = 0.18;
  chest.castShadow = true;
  chest.receiveShadow = true;
  chestGroup.add(chest);

  // Broad hunched muscular trapezius & upper-back plate
  const trapGeo = trackGeo(new THREE.BoxGeometry(2.44, 0.68, 1.24));
  const traps = new THREE.Mesh(trapGeo, skinMat);
  traps.position.set(0, 0.9, 0.6);
  traps.rotation.x = 0.24;
  traps.castShadow = true;
  chestGroup.add(traps);

  // Thick split muscular pectoral plates on front chest
  const pecGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.72, 0.36));
  for (const side of [-1, 1] as const) {
    const pec = new THREE.Mesh(pecGeo, skinMat);
    pec.position.set(side * 0.56, 0.22, 1.38);
    pec.rotation.y = side * 0.1;
    pec.castShadow = true;
    chestGroup.add(pec);
  }

  // Dark exposed sinew sternum cavity right under the neck
  const sternumGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.62, 0.32));
  const sternum = new THREE.Mesh(sternumGeo, sinewMat);
  sternum.position.set(0, 0.58, 1.24);
  chestGroup.add(sternum);

  // Enormous muscular deltoid shoulder blocks (iconic broad beast silhouette!)
  const deltoidGeo = trackGeo(new THREE.BoxGeometry(1.06, 1.08, 1.12));
  const deltoidCapGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.42, 0.86));
  for (const side of [-1, 1] as const) {
    const deltoid = new THREE.Mesh(deltoidGeo, skinMat);
    deltoid.position.set(side * 1.36, 0.44, 0.72);
    deltoid.castShadow = true;
    deltoid.receiveShadow = true;
    chestGroup.add(deltoid);

    const cap = new THREE.Mesh(deltoidCapGeo, darkSkinMat);
    cap.position.set(side * 1.32, 0.98, 0.7);
    cap.rotation.z = -side * 0.18;
    chestGroup.add(cap);
  }

  // Leaner sinewy ribbed abdomen & muscular hindquarters behind the massive chest
  const waistGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.96, 1.32));
  const waist = new THREE.Mesh(waistGeo, darkSkinMat);
  waist.position.set(0, -0.02, -0.76);
  waist.rotation.x = -0.08;
  waist.castShadow = true;
  waist.receiveShadow = true;
  bodyPivot.add(waist);

  const pelvisGeo = trackGeo(new THREE.BoxGeometry(1.42, 0.92, 0.96));
  const pelvis = new THREE.Mesh(pelvisGeo, skinMat);
  pelvis.position.set(0, -0.08, -1.32);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  // Dark jagged sinewy vertebrae spine ridges along the hunched back
  const spineGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.36, 0.34));
  for (let i = 0; i < 6; i++) {
    const ridge = new THREE.Mesh(spineGeo, i % 2 === 0 ? sinewMat : darkSkinMat);
    ridge.position.set(0, 1.0 - i * 0.13, 0.85 - i * 0.46);
    ridge.rotation.x = -0.22;
    ridge.castShadow = true;
    bodyPivot.add(ridge);
  }

  // Short pointed bony horror tail stub (clearly visible in Side & Back Views!)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.08, -1.78);
  bodyPivot.add(tailPivot);

  const tailGeo = trackGeo(new THREE.ConeGeometry(0.18, 0.72, 6));
  tailGeo.rotateX(-Math.PI / 2 - 0.35);
  const tailMesh = new THREE.Mesh(tailGeo, darkSkinMat);
  tailMesh.position.set(0, -0.08, -0.32);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);

  // =========================================================================
  // 2. POWERFUL MUSCULAR FRONT LIMBS WITH HUGE SPLAYED CLAWED HANDS
  // =========================================================================
  const upperArmGeo = trackGeo(new THREE.BoxGeometry(0.84, 1.24, 0.86));
  const jointGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.34, 0.7));
  const forearmGeo = trackGeo(new THREE.BoxGeometry(0.72, 1.24, 0.76));
  const handGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.36, 0.96));
  const fingerGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.16, 0.42));
  const clawGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.44, 5));
  clawGeo.rotateX(Math.PI / 2 + 0.18);

  const createFrontLimb = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 1.4, 0.18, 0.74);

    const upper = new THREE.Mesh(upperArmGeo, skinMat);
    upper.position.y = -0.54;
    upper.castShadow = true;
    upper.receiveShadow = true;
    shoulder.add(upper);

    // Dark sinew elbow crease
    const elbowJoint = new THREE.Mesh(jointGeo, sinewMat);
    elbowJoint.position.set(0, -1.06, 0.02);
    shoulder.add(elbowJoint);

    const elbow = new THREE.Group();
    elbow.position.set(0, -1.1, 0.04);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(forearmGeo, darkSkinMat);
    forearm.position.set(0, -0.52, 0.08);
    forearm.rotation.x = -0.1;
    forearm.castShadow = true;
    forearm.receiveShadow = true;
    elbow.add(forearm);

    // Huge wide splayed quadrupedal beast hand planted firmly forward
    const hand = new THREE.Mesh(handGeo, darkSkinMat);
    hand.position.set(0, -1.14, 0.24);
    hand.castShadow = true;
    elbow.add(hand);

    // 4 long menacing splayed fingers + sharp curved black claws
    const fingerOffsets = [-0.32, -0.11, 0.11, 0.32];
    const fingerAngles = [0.22, 0.07, -0.07, -0.22];
    for (let f = 0; f < fingerOffsets.length; f++) {
      const fx = fingerOffsets[f];
      const fa = fingerAngles[f];
      const finger = new THREE.Mesh(fingerGeo, darkSkinMat);
      finger.position.set(fx, -1.2, 0.72);
      finger.rotation.y = fa;
      elbow.add(finger);

      const claw = new THREE.Mesh(clawGeo, clawMat);
      claw.position.set(fx + Math.sin(fa) * 0.22, -1.24, 1.04);
      claw.rotation.y = fa;
      claw.castShadow = true;
      elbow.add(claw);
    }

    bodyPivot.add(shoulder);
    return { shoulder, elbow };
  };

  const fl = createFrontLimb(-1);
  const fr = createFrontLimb(1);

  // =========================================================================
  // 3. STRONG MUSCULAR REAR LIMBS WITH CLAWED HIND FEET
  // =========================================================================
  const thighGeo = trackGeo(new THREE.BoxGeometry(0.78, 1.08, 0.88));
  const shinGeo = trackGeo(new THREE.BoxGeometry(0.6, 1.04, 0.68));
  const footGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.34, 0.94));

  const createRearLimb = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 1.0, -0.08, -1.22);

    const thigh = new THREE.Mesh(thighGeo, skinMat);
    thigh.position.y = -0.44;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const kneeJoint = new THREE.Mesh(jointGeo, sinewMat);
    kneeJoint.scale.set(0.85, 0.85, 0.85);
    kneeJoint.position.set(0, -0.88, -0.06);
    hip.add(kneeJoint);

    const knee = new THREE.Group();
    knee.position.set(0, -0.92, -0.08);
    hip.add(knee);

    const shin = new THREE.Mesh(shinGeo, darkSkinMat);
    shin.position.set(0, -0.44, 0.02);
    shin.castShadow = true;
    knee.add(shin);

    const foot = new THREE.Mesh(footGeo, darkSkinMat);
    foot.position.set(0, -0.98, 0.18);
    foot.castShadow = true;
    knee.add(foot);

    // 3 sharp claws on each hind foot
    for (const cx of [-0.22, 0, 0.22]) {
      const claw = new THREE.Mesh(clawGeo, clawMat);
      claw.scale.setScalar(0.82);
      claw.position.set(cx, -1.06, 0.72);
      knee.add(claw);
    }

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const rl = createRearLimb(-1);
  const rr = createRearLimb(1);

  // =========================================================================
  // 4. SINEWY NECK STALK & TWIN OUTWARD-POINTING MEGAPHONE SPEAKER HORNS
  //    (Strict Match to Reference: Two huge horns flaring outward -X & +X!)
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.88, 1.08);
  chestGroup.add(headPivot);

  // Torn dark-sinew neck socket collar where the neck erupts from the shoulders
  const collarSocketGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.62, 0.34, 10));
  const collarSocket = new THREE.Mesh(collarSocketGeo, sinewMat);
  collarSocket.position.set(0, 0.12, 0.04);
  headPivot.add(collarSocket);

  // Exposed dark-sinew central neck column (NO human face, NO animal head!)
  const neckCoreGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 1.24, 8));
  const neckCore = new THREE.Mesh(neckCoreGeo, sinewMat);
  neckCore.position.set(0, 0.72, 0.12);
  neckCore.rotation.x = 0.14;
  neckCore.castShadow = true;
  headPivot.add(neckCore);

  // 4 tense exposed vertical neck muscle tendons climbing up to the speaker hub
  const tendonGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.095, 1.12, 6));
  const tendonPositions: Array<[number, number, number]> = [
    [-0.22, 0.66, 0.2],
    [0.22, 0.66, 0.2],
    [-0.18, 0.66, -0.02],
    [0.18, 0.66, -0.02],
  ];
  for (const [tx, ty, tz] of tendonPositions) {
    const tendon = new THREE.Mesh(tendonGeo, sinewMat);
    tendon.position.set(tx, ty, tz);
    tendon.rotation.x = 0.14;
    tendon.rotation.z = tx * 0.45;
    headPivot.add(tendon);
  }

  // Dark metallic central speaker hub atop the sinewy neck
  const hubGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.52, 0.48));
  const hub = new THREE.Mesh(hubGeo, speakerMetalMat);
  hub.position.set(0, 1.38, 0.2);
  hub.castShadow = true;
  headPivot.add(hub);

  const hubCapGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 10));
  const hubCap = new THREE.Mesh(hubCapGeo, clawMat);
  hubCap.position.set(0, 1.66, 0.2);
  headPivot.add(hubCap);

  // Shared geometries for the Twin Enormous Outward-Pointing Megaphone Speaker Horns
  // CylinderGeometry wide top (+Y) is rotated to point OUTWARD along -X (left) and +X (right)!
  const outerBellGeo = trackGeo(new THREE.CylinderGeometry(0.7, 0.21, 1.24, 12, 1, true));
  const innerBellGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.18, 1.18, 12, 1, true));
  const rimTorusGeo = trackGeo(new THREE.TorusGeometry(0.68, 0.068, 6, 12));
  const driverConeGeo = trackGeo(new THREE.ConeGeometry(0.26, 0.46, 8));
  const coreSphereGeo = trackGeo(new THREE.SphereGeometry(0.16, 8, 8));
  const cableSegGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.42, 5));

  const createOutwardSpeakerHorn = (side: -1 | 1) => {
    const hornGroup = new THREE.Group();
    hornGroup.position.set(side * 0.26, 1.4, 0.2);
    // Angle each horn outward in opposite directions (-X and +X), slightly forward (+Z) & subtly upward
    hornGroup.rotation.y = -side * 0.22;
    hornGroup.rotation.z = side * 0.07;

    // Outer dark rusted-iron flared megaphone bell
    const outerBell = new THREE.Mesh(outerBellGeo, speakerMetalMat);
    outerBell.rotation.z = -side * (Math.PI / 2);
    outerBell.position.x = side * 0.62;
    outerBell.castShadow = true;
    outerBell.receiveShadow = true;
    hornGroup.add(outerBell);

    // Deep blood-red weathered metallic interior cone (BackSide visible looking into the mouth!)
    const innerBell = new THREE.Mesh(innerBellGeo, speakerInnerMat);
    innerBell.rotation.z = -side * (Math.PI / 2);
    innerBell.position.x = side * 0.62;
    hornGroup.add(innerBell);

    // Thick weathered dark metallic outer lip rim
    const rim = new THREE.Mesh(rimTorusGeo, clawMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = side * 1.22;
    hornGroup.add(rim);

    // Central dark speaker driver horn cone jutting slightly outward inside the megaphone
    const driver = new THREE.Mesh(driverConeGeo, clawMat);
    driver.rotation.z = -side * (Math.PI / 2);
    driver.position.x = side * 0.56;
    hornGroup.add(driver);

    // Subtle sinister pulsing crimson acoustic core deep inside each horn
    const core = new THREE.Mesh(coreSphereGeo, speakerCoreMat);
    core.position.x = side * 0.78;
    hornGroup.add(core);

    // Dangling dark speaker cables looping from underneath the horn back toward the neck
    const cableA = new THREE.Mesh(cableSegGeo, clawMat);
    cableA.position.set(side * 0.36, -0.34, 0.06);
    cableA.rotation.z = side * 0.48;
    hornGroup.add(cableA);

    const cableB = new THREE.Mesh(cableSegGeo, clawMat);
    cableB.position.set(side * 0.14, -0.5, 0.04);
    cableB.rotation.z = -side * 0.42;
    hornGroup.add(cableB);

    headPivot.add(hornGroup);
    return hornGroup;
  };

  // Left horn points outward (-X), Right horn points outward (+X) — exact match to reference!
  const leftHorn = createOutwardSpeakerHorn(-1);
  const rightHorn = createOutwardSpeakerHorn(1);

  // Subtle churning water wake ring surrounding the beast at water level
  const wakeGeo = trackGeo(new THREE.RingGeometry(1.35, 2.3, lowPowerGpu ? 16 : 24));
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeRing = new THREE.Mesh(wakeGeo, wakeMat);
  wakeRing.position.y = WATER_CONFIG.surfaceY + 0.06;
  root.add(wakeRing);

  // Normalize shadow flags before merging so same-material sub-parts collapse into minimal draw calls
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (lowPowerGpu) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      } else if (mesh !== wakeRing) {
        mesh.receiveShadow = mesh.castShadow;
      }
    }
  });

  // Batch rigid sub-meshes per articulated bone group (~74 draw calls -> ~24 draw calls per monster)
  const boneGroups = [
    chestGroup,
    bodyPivot,
    fl.elbow,
    fr.elbow,
    rl.knee,
    rr.knee,
    headPivot,
    leftHorn,
    rightHorn,
  ];
  for (let i = 0; i < boneGroups.length; i++) {
    mergeMeshesByMaterial(boneGroups[i], disposables, { directChildrenOnly: true });
  }

  return {
    root,
    bodyPivot,
    chestGroup,
    headPivot,
    leftHorn,
    rightHorn,
    tailPivot,
    frontLeftShoulder: fl.shoulder,
    frontLeftElbow: fl.elbow,
    frontRightShoulder: fr.shoulder,
    frontRightElbow: fr.elbow,
    rearLeftHip: rl.hip,
    rearLeftKnee: rl.knee,
    rearRightHip: rr.hip,
    rearRightKnee: rr.knee,
    wakeRing,
    speakerCoreMat,
    dispose: () => {
      for (const d of disposables) d.dispose();
      releaseSharedAssets();
    },
  };
}

/**
 * Sound-driven Water Horror Monster AI & Animator.
 *
 * Strictly preserves all Part 2–3 AI rules:
 * - Lives and moves ONLY in the water within WATER_CONFIG.monsterPatrolBounds
 * - NEVER climbs or walks onto stone/tiled platforms or clips through solid pillars
 * - Detects player ONLY via water splashes (onWaterSplash), with NO distance limit and NO sight/platform detection
 * - Chases the last known splash position (never live-tracks a silent player)
 * - Enters exact 5.0-second SAFE_COOLDOWN when player climbs onto a safe platform, then resumes WANDER
 * - Catches player on contact in water only (ATTACK -> checkpoint respawn -> RESET -> WANDER)
 */
export class WaterMonster {
  public readonly rig: QuadrupedRig;
  public readonly position = new THREE.Vector3();

  private state: MonsterState = MonsterState.WANDER;
  private yaw = 0;
  private wanderTarget = new THREE.Vector3();
  private lastSplashTarget = new THREE.Vector3();
  private safeCooldownTimer = 0;
  private attackTimer = 0;
  private resetTimer = 0;
  private walkPhase = 0;
  private runBlend = 0;
  private stepAccum = 0;
  private stuckTimer = 0;
  private currentSpeed = 0;
  private arrivedAtSplash = false;
  private avoidSign: 1 | -1 = 1;
  private attackCompleteFired = false;

  private readonly waterObstacles: WaterObstacle[] = [];
  private readonly obstacleGrid = new Map<number, WaterObstacle[]>();
  private obstacleQueryStamp = 0;
  private readonly callbacks: MonsterCallbacks;
  private preferredSpawn: [number, number];
  private speedScale: number;
  private waterConfig: WaterZoneConfig;

  constructor(
    platforms: RuntimePlatform[],
    solidColliders: SolidCollider[],
    callbacks: MonsterCallbacks = {},
    options: MonsterSpawnOptions = {},
  ) {
    this.callbacks = callbacks;
    this.preferredSpawn = options.preferredSpawn ?? [-32, 86];
    this.speedScale = options.speedScale ?? 1.0;
    this.waterConfig = options.waterConfig ?? WATER_CONFIG;
    this.rig = buildMonsterRig(options.lowPowerGpu ?? false);
    this.buildWaterObstacles(platforms, solidColliders);

    // Spawn cleanly in the assigned open-water zone across the 8X temple basin
    const startPos = this.findOpenWaterPoint(
      this.preferredSpawn[0],
      this.preferredSpawn[1],
      0,
      130,
      28,
    );
    this.position.copy(startPos);
    this.rig.root.position.copy(this.position);
    this.pickNewWanderTarget();
  }

  /**
   * Rebinds an existing monster rig to a newly selected level without rebuilding
   * meshes, geometries, materials, or textures (eliminates level-switch lag).
   */
  public rebindCourse(
    platforms: RuntimePlatform[],
    solidColliders: SolidCollider[],
    preferredSpawn: [number, number],
    speedScale: number,
    waterConfig: WaterZoneConfig,
  ): void {
    this.preferredSpawn = preferredSpawn;
    this.speedScale = speedScale;
    this.waterConfig = waterConfig;
    this.waterObstacles.length = 0;
    this.obstacleGrid.clear();
    this.obstacleQueryStamp = 0;
    this.buildWaterObstacles(platforms, solidColliders);

    this.state = MonsterState.WANDER;
    this.safeCooldownTimer = 0;
    this.attackTimer = 0;
    this.resetTimer = 0;
    this.attackCompleteFired = false;
    this.arrivedAtSplash = false;
    this.currentSpeed = 0;
    this.runBlend = 0;
    this.stuckTimer = 0;
    this.yaw = 0;

    const startPos = this.findOpenWaterPoint(
      this.preferredSpawn[0],
      this.preferredSpawn[1],
      0,
      130,
      28,
    );
    this.position.copy(startPos);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = 0;
    this.rig.root.visible = true;
    this.pickNewWanderTarget();
  }

  public getState(): MonsterState {
    return this.state;
  }

  public getSafeCooldownRemaining(): number {
    return this.state === MonsterState.SAFE_COOLDOWN
      ? Math.max(0, this.safeCooldownTimer)
      : 0;
  }

  /**
   * Connected directly to engine's `FutureIntegrationHooks.onWaterSplash`.
   * Hears splashes anywhere across the entire water area (no distance limit).
   */
  public onWaterSplash(splashPos: THREE.Vector3): void {
    this.onWaterMovement(splashPos, null, 'splash');
  }

  /**
   * Reads EVERY player movement in or leaping from the water — wading, running, jumping,
   * and splash landings — across the entire 8X water basin with predictive intercept lead.
   */
  public onWaterMovement(
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3 | null,
    kind: 'splash' | 'move' | 'run' | 'jump',
  ): void {
    // Never interrupt an active catch sequence or reset transition
    if (this.state === MonsterState.ATTACK || this.state === MonsterState.RESET) {
      return;
    }

    const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    let leadTime =
      kind === 'jump'
        ? 0.42
        : kind === 'run'
          ? 0.3
          : kind === 'move'
            ? 0.16
            : 0;
    // Smoothly taper prediction when closing in so the monster drives straight onto the player
    if (dist < 9.0) {
      leadTime *= dist / 9.0;
    }

    const rawX = playerPos.x + (playerVel ? playerVel.x * leadTime : 0);
    const rawZ = playerPos.z + (playerVel ? playerVel.z * leadTime : 0);

    const bounds = this.waterConfig.monsterPatrolBounds;
    const tx = THREE.MathUtils.clamp(rawX, bounds.minX + 2.2, bounds.maxX - 2.2);
    const tz = THREE.MathUtils.clamp(rawZ, bounds.minZ + 2.2, bounds.maxZ - 2.2);
    this.lastSplashTarget.set(tx, this.waterConfig.surfaceY, tz);
    this.arrivedAtSplash = false;

    const wasChasing = this.state === MonsterState.CHASE;
    this.state = MonsterState.CHASE;
    this.safeCooldownTimer = 0;

    if (!wasChasing) {
      this.callbacks.onChaseStarted?.();
    }
  }

  /**
   * Relocates the monster to a clean water patrol point well away from the player's respawn
   * checkpoint and smoothly transitions through RESET into WANDER.
   */
  public triggerReset(avoidPos: THREE.Vector3, immediate = false): void {
    this.state = MonsterState.RESET;
    this.safeCooldownTimer = 0;
    this.attackTimer = 0;
    this.resetTimer = 0;
    this.attackCompleteFired = false;
    this.arrivedAtSplash = false;
    this.currentSpeed = 0;
    this.runBlend = 0;
    this.stuckTimer = 0;

    const spawn = this.findOpenWaterPoint(
      this.preferredSpawn[0] - avoidPos.x * 0.2,
      this.preferredSpawn[1] - avoidPos.z * 0.2,
      avoidPos.x,
      avoidPos.z,
      44,
    );
    this.position.copy(spawn);
    this.rig.root.position.copy(this.position);
    this.pickNewWanderTarget();

    if (immediate) {
      this.state = MonsterState.WANDER;
    }
  }

  /**
   * Keeps multiple monsters separated so the pack spreads out naturally instead of overlapping.
   */
  public separateFromPeers(peers: WaterMonster[]): void {
    if (this.state === MonsterState.ATTACK || this.state === MonsterState.RESET) return;
    const minDist = 4.6;
    const minDistSq = minDist * minDist;
    let pushed = false;

    for (let i = 0; i < peers.length; i++) {
      const other = peers[i];
      if (other === this) continue;
      const dx = this.position.x - other.position.x;
      const dz = this.position.z - other.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const push = (minDist - d) * 0.5;
        this.position.x += (dx / d) * push;
        this.position.z += (dz / d) * push;
        pushed = true;
      }
    }

    if (pushed) {
      this.resolveWaterObstacles();
      this.rig.root.position.set(this.position.x, this.waterConfig.surfaceY, this.position.z);
    }
  }

  /**
   * Immediately halts chasing and attacking when the player escapes through the Final Portal
   * or when another monster catches the player.
   */
  public calmForVictory(): void {
    this.state = MonsterState.WANDER;
    this.safeCooldownTimer = 0;
    this.attackTimer = 0;
    this.resetTimer = 0;
    this.attackCompleteFired = false;
    this.arrivedAtSplash = false;
    this.stuckTimer = 0;
    this.pickNewWanderTarget();
  }

  public update(ctx: MonsterUpdateContext): void {
    const { dt, elapsed, activeGameplay, playerPos, playerInWater, playerInSafeZone } = ctx;

    // On Title / Victory screens: gently wander in the distant water, never chase or attack
    if (!activeGameplay) {
      if (this.state !== MonsterState.WANDER) {
        this.state = MonsterState.WANDER;
        this.safeCooldownTimer = 0;
        this.attackTimer = 0;
        this.resetTimer = 0;
      }
      this.stepWander(dt);
      this.rig.root.position.set(this.position.x, this.waterConfig.surfaceY, this.position.z);
      this.rig.root.rotation.y = this.yaw;
      this.animateRig(dt, elapsed);
      return;
    }

    switch (this.state) {
      case MonsterState.WANDER: {
        this.stepWander(dt);
        break;
      }

      case MonsterState.CHASE: {
        // Rule 6: If the player leaves the water and reaches a safe stone/tiled platform,
        // stop pursuing immediately and start the exact 5-second cooldown!
        if (playerInSafeZone) {
          this.state = MonsterState.SAFE_COOLDOWN;
          this.safeCooldownTimer = SAFE_COOLDOWN_SECONDS;
          this.arrivedAtSplash = false;
          this.callbacks.onSafeCooldownStarted?.();
          break;
        }

        // Rule 7: Catch player ONLY if contact occurs while player is in the water and NOT on a safe platform
        if (playerInWater && !playerInSafeZone) {
          const dPlayerSq =
            (playerPos.x - this.position.x) * (playerPos.x - this.position.x) +
            (playerPos.z - this.position.z) * (playerPos.z - this.position.z);
          if (dPlayerSq <= CATCH_RADIUS * CATCH_RADIUS) {
            this.enterAttackState(playerPos);
            break;
          }
        }

        // Rule 5: Move strictly toward the LAST SPLASH POSITION (never live-track player!)
        this.stepChaseTarget(dt);
        break;
      }

      case MonsterState.SAFE_COOLDOWN: {
        // Wait out the exact 5.0-second cooldown near the last target without chasing the safe player
        this.safeCooldownTimer = Math.max(0, this.safeCooldownTimer - dt);
        this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, COOLDOWN_PROWL_SPEED, 5, dt);

        // Slow menacing idle sway/prowl staying clear of platforms
        this.yaw += Math.sin(elapsed * 1.15) * 0.45 * dt;
        this.position.x += Math.sin(this.yaw) * this.currentSpeed * 0.35 * dt;
        this.position.z += Math.cos(this.yaw) * this.currentSpeed * 0.35 * dt;
        this.resolveWaterObstacles();

        if (this.safeCooldownTimer <= 0) {
          this.state = MonsterState.WANDER;
          this.pickNewWanderTarget();
          this.callbacks.onCooldownFinished?.();
        }
        break;
      }

      case MonsterState.ATTACK: {
        this.attackTimer += dt;
        this.currentSpeed = 0;

        // Keep facing the caught player during the frightening lunge animation
        const dx = playerPos.x - this.position.x;
        const dz = playerPos.z - this.position.z;
        if (dx * dx + dz * dz > 0.01) {
          const targetYaw = Math.atan2(dx, dz);
          this.yaw = this.dampAngle(this.yaw, targetYaw, 14, dt);
        }

        if (this.attackTimer >= ATTACK_DURATION_SECONDS && !this.attackCompleteFired) {
          this.attackCompleteFired = true;
          this.callbacks.onAttackComplete?.();
        }
        break;
      }

      case MonsterState.RESET: {
        // Smooth Death/Reset emergence transition out of the water before resuming normal WANDER
        this.resetTimer += dt;
        this.currentSpeed = 0;
        if (this.resetTimer >= RESET_TRANSITION_SECONDS) {
          this.state = MonsterState.WANDER;
          this.resetTimer = 0;
          this.pickNewWanderTarget();
        }
        break;
      }
    }

    // Play heavy spatial water-running slams & churning splashes synced to quadrupedal stride
    if (this.currentSpeed > 1.2 && this.state !== MonsterState.ATTACK && this.state !== MonsterState.RESET) {
      const isChasing = this.state === MonsterState.CHASE;
      const stepRate = isChasing ? 5.4 : 2.9;
      this.stepAccum += dt * stepRate;
      if (this.stepAccum >= 1.0) {
        this.stepAccum = 0;
        const dist = Math.hypot(
          playerPos.x - this.position.x,
          playerPos.z - this.position.z,
        );
        const hearDist = isChasing ? 72 : 52;
        const proximity = THREE.MathUtils.clamp(1 - dist / hearDist, 0, 1);
        this.callbacks.onMonsterStep?.(proximity, isChasing);
      }
    }

    this.rig.root.position.set(this.position.x, this.waterConfig.surfaceY, this.position.z);
    this.rig.root.rotation.y = this.yaw;

    // Thick evening fog reaches >97% opacity past 138m; hide far monsters to save ~24 draw calls each
    const dFogX = playerPos.x - this.position.x;
    const dFogZ = playerPos.z - this.position.z;
    const isVisibleInFog =
      !activeGameplay ||
      this.state === MonsterState.ATTACK ||
      dFogX * dFogX + dFogZ * dFogZ <= MONSTER_FOG_CULL_DIST_SQ;
    this.rig.root.visible = isVisibleInFog;
    if (isVisibleInFog) {
      this.animateRig(dt, elapsed);
    }
  }

  private enterAttackState(playerPos: THREE.Vector3): void {
    // Guard against duplicate catch triggers
    if (this.state === MonsterState.ATTACK || this.state === MonsterState.RESET) {
      return;
    }
    this.state = MonsterState.ATTACK;
    this.attackTimer = 0;
    this.attackCompleteFired = false;
    this.safeCooldownTimer = 0;
    this.currentSpeed = 0;

    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    if (dx * dx + dz * dz > 0.01) {
      this.yaw = Math.atan2(dx, dz);
    }

    this.callbacks.onPlayerCaught?.();
  }

  private stepWander(dt: number): void {
    const dx = this.wanderTarget.x - this.position.x;
    const dz = this.wanderTarget.z - this.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 3.2) {
      this.pickNewWanderTarget();
      return;
    }

    this.moveTowardPoint(
      this.wanderTarget.x,
      this.wanderTarget.z,
      WANDER_SPEED * this.speedScale,
      9.5,
      dt,
    );

    // If blocked against a cluster of blocks, pick a fresh open-water destination cleanly
    const moved = _prevPos.distanceTo(this.position);
    if (moved < WANDER_SPEED * this.speedScale * dt * 0.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.6) {
        this.stuckTimer = 0;
        this.pickNewWanderTarget();
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt);
    }
  }

  private stepChaseTarget(dt: number): void {
    const dx = this.lastSplashTarget.x - this.position.x;
    const dz = this.lastSplashTarget.z - this.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 2.6) {
      this.arrivedAtSplash = true;
    }

    if (this.arrivedAtSplash) {
      // Arrived at the last splash position — prowl tightly right around the splash spot
      // without ever tracking the player's live position!
      this.currentSpeed = THREE.MathUtils.damp(
        this.currentSpeed,
        1.8 * MONSTER_SPEED_MULTIPLIER * this.speedScale,
        8,
        dt,
      );
      this.yaw += 1.65 * dt;
      this.position.x += Math.sin(this.yaw) * this.currentSpeed * dt;
      this.position.z += Math.cos(this.yaw) * this.currentSpeed * dt;
      this.resolveWaterObstacles();
      return;
    }

    this.moveTowardPoint(
      this.lastSplashTarget.x,
      this.lastSplashTarget.z,
      CHASE_SPEED * this.speedScale,
      16.0,
      dt,
    );

    // If blocked head-on by a wide platform while chasing, flip avoidance turn cleanly
    const moved = _prevPos.distanceTo(this.position);
    if (moved < CHASE_SPEED * this.speedScale * dt * 0.14) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.35) {
        this.stuckTimer = 0;
        this.avoidSign = this.avoidSign === 1 ? -1 : 1;
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt);
    }
  }

  private isCorridorBlocked(angle: number, maxDist: number, radius: number): boolean {
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const steps = maxDist > 4.2 ? 3 : 2;
    for (let i = 1; i <= steps; i++) {
      const d = (maxDist * i) / steps;
      if (this.isPointBlocked(this.position.x + sinA * d, this.position.z + cosA * d, radius)) {
        return true;
      }
    }
    return false;
  }

  private moveTowardPoint(
    tx: number,
    tz: number,
    targetSpeed: number,
    turnLambda: number,
    dt: number,
  ): void {
    _prevPos.copy(this.position);
    _toTarget.set(tx - this.position.x, 0, tz - this.position.z);
    const len = _toTarget.length();
    if (len < 0.001) return;
    _toTarget.divideScalar(len);

    // Multi-probe obstacle feeler with turn-side commitment for smooth gliding between & behind water platforms
    const baseAngle = Math.atan2(_toTarget.x, _toTarget.z);
    let chosenAngle = baseAngle;
    const probeDist = Math.min(Math.max(3.6, this.currentSpeed * 0.2), len);
    const probeRadius = MONSTER_RADIUS * 0.94;

    if (this.isCorridorBlocked(baseAngle, probeDist, probeRadius)) {
      const offsets = this.avoidSign === 1 ? AVOID_OFFSETS_POS : AVOID_OFFSETS_NEG;
      for (let i = 0; i < offsets.length; i++) {
        const cand = baseAngle + offsets[i];
        if (!this.isCorridorBlocked(cand, probeDist, probeRadius)) {
          chosenAngle = cand;
          if (offsets[i] !== Math.PI) {
            this.avoidSign = offsets[i] >= 0 ? 1 : -1;
          }
          break;
        }
      }
    }

    this.yaw = this.dampAngle(this.yaw, chosenAngle, turnLambda, dt);
    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 11.0, dt);

    _steerDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const totalMove = this.currentSpeed * dt;
    // Substep high-speed motion so the monster never tunnels through blocks or megacolumns
    const subSteps = Math.max(1, Math.ceil(totalMove / 0.6));
    const stepMove = totalMove / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.position.x += _steerDir.x * stepMove;
      this.position.z += _steerDir.z * stepMove;
      this.resolveWaterObstacles();
    }
  }

  private insertObstacleIntoGrid(ob: WaterObstacle): void {
    const extX = ob.shape === 'box' ? ob.halfWidth : ob.radius;
    const extZ = ob.shape === 'box' ? ob.halfDepth : ob.radius;
    const minCx = Math.floor((ob.x - extX) / OBSTACLE_CELL_SIZE);
    const maxCx = Math.floor((ob.x + extX) / OBSTACLE_CELL_SIZE);
    const minCz = Math.floor((ob.z - extZ) / OBSTACLE_CELL_SIZE);
    const maxCz = Math.floor((ob.z + extZ) / OBSTACLE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = obstacleCellKey(cx, cz);
        let cell = this.obstacleGrid.get(key);
        if (!cell) {
          cell = [];
          this.obstacleGrid.set(key, cell);
        }
        cell.push(ob);
      }
    }
  }

  private buildWaterObstacles(
    platforms: RuntimePlatform[],
    solidColliders: SolidCollider[],
  ): void {
    // 1. Every static platform whose solid body sits in/near the water plane (monster must NEVER walk onto stone!)
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.def.moving) continue;
      const topY = p.def.position[1];
      const bottomY = topY - p.thickness;
      if (bottomY <= 1.25 && topY >= -0.4) {
        const ob: WaterObstacle = {
          shape: p.def.shape === 'box' ? 'box' : 'cylinder',
          x: p.def.position[0],
          z: p.def.position[2],
          halfWidth: p.halfWidth + 0.05,
          halfDepth: p.halfDepth + 0.05,
          radius: p.radius + 0.05,
          lastStamp: 0,
        };
        this.waterObstacles.push(ob);
        this.insertObstacleIntoGrid(ob);
      }
    }

    // 2. Every solid collider intersecting the water level (megacolumns, pillar bases, perimeter walls)
    for (let i = 0; i < solidColliders.length; i++) {
      const c = solidColliders[i];
      if (c.minY <= 1.4 && c.maxY >= -0.4) {
        const ob: WaterObstacle = {
          shape: c.shape,
          x: c.x,
          z: c.z,
          halfWidth: (c.halfWidth ?? 0.5) + 0.05,
          halfDepth: (c.halfDepth ?? 0.5) + 0.05,
          radius: (c.radius ?? 0.5) + 0.05,
          lastStamp: 0,
        };
        this.waterObstacles.push(ob);
        this.insertObstacleIntoGrid(ob);
      }
    }
  }

  private isPointBlocked(x: number, z: number, radius: number): boolean {
    const b = this.waterConfig.monsterPatrolBounds;
    if (x < b.minX + radius || x > b.maxX - radius || z < b.minZ + radius || z > b.maxZ - radius) {
      return true;
    }
    const rSq = radius * radius;
    const stamp = ++this.obstacleQueryStamp;
    const minCx = Math.floor((x - radius) / OBSTACLE_CELL_SIZE);
    const maxCx = Math.floor((x + radius) / OBSTACLE_CELL_SIZE);
    const minCz = Math.floor((z - radius) / OBSTACLE_CELL_SIZE);
    const maxCz = Math.floor((z + radius) / OBSTACLE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const cell = this.obstacleGrid.get(obstacleCellKey(cx, cz));
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const ob = cell[i];
          if (ob.lastStamp === stamp) continue;
          ob.lastStamp = stamp;

          const dx = x - ob.x;
          const dz = z - ob.z;
          if (ob.shape === 'box') {
            if (Math.abs(dx) > ob.halfWidth + radius || Math.abs(dz) > ob.halfDepth + radius) continue;
            const cxClamp = THREE.MathUtils.clamp(dx, -ob.halfWidth, ob.halfWidth);
            const czClamp = THREE.MathUtils.clamp(dz, -ob.halfDepth, ob.halfDepth);
            const ox = dx - cxClamp;
            const oz = dz - czClamp;
            if (ox * ox + oz * oz < rSq) return true;
          } else {
            const minR = ob.radius + radius;
            if (Math.abs(dx) > minR || Math.abs(dz) > minR) continue;
            if (dx * dx + dz * dz < minR * minR) return true;
          }
        }
      }
    }
    return false;
  }

  private resolveWaterObstacles(): void {
    const r = MONSTER_RADIUS;
    const rSq = r * r;

    for (let pass = 0; pass < 3; pass++) {
      const stamp = ++this.obstacleQueryStamp;
      const minCx = Math.floor((this.position.x - r) / OBSTACLE_CELL_SIZE);
      const maxCx = Math.floor((this.position.x + r) / OBSTACLE_CELL_SIZE);
      const minCz = Math.floor((this.position.z - r) / OBSTACLE_CELL_SIZE);
      const maxCz = Math.floor((this.position.z + r) / OBSTACLE_CELL_SIZE);

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const cell = this.obstacleGrid.get(obstacleCellKey(cx, cz));
          if (!cell) continue;
          for (let i = 0; i < cell.length; i++) {
            const ob = cell[i];
            if (ob.lastStamp === stamp) continue;
            ob.lastStamp = stamp;

            const dx = this.position.x - ob.x;
            const dz = this.position.z - ob.z;

            if (ob.shape === 'box') {
              if (Math.abs(dx) > ob.halfWidth + r || Math.abs(dz) > ob.halfDepth + r) continue;
              const cxClamp = THREE.MathUtils.clamp(dx, -ob.halfWidth, ob.halfWidth);
              const czClamp = THREE.MathUtils.clamp(dz, -ob.halfDepth, ob.halfDepth);
              const ox = dx - cxClamp;
              const oz = dz - czClamp;
              const distSq = ox * ox + oz * oz;

              if (distSq < rSq) {
                if (distSq > 0.00001) {
                  const d = Math.sqrt(distSq);
                  const push = r - d;
                  this.position.x += (ox / d) * push;
                  this.position.z += (oz / d) * push;
                } else {
                  const penX = ob.halfWidth - Math.abs(dx);
                  const penZ = ob.halfDepth - Math.abs(dz);
                  if (penX < penZ) {
                    this.position.x += (dx >= 0 ? 1 : -1) * (penX + r);
                  } else {
                    this.position.z += (dz >= 0 ? 1 : -1) * (penZ + r);
                  }
                }
              }
            } else {
              const minR = ob.radius + r;
              const distSq = dx * dx + dz * dz;
              if (distSq < minR * minR) {
                const d = distSq > 0.00001 ? Math.sqrt(distSq) : 0.001;
                const nx = distSq > 0.00001 ? dx / d : 1;
                const nz = distSq > 0.00001 ? dz / d : 0;
                const push = minR - d;
                this.position.x += nx * push;
                this.position.z += nz * push;
              }
            }
          }
        }
      }
    }

    // Clamp strictly inside level's monsterPatrolBounds
    const b = this.waterConfig.monsterPatrolBounds;
    this.position.x = THREE.MathUtils.clamp(this.position.x, b.minX + 1.8, b.maxX - 1.8);
    this.position.z = THREE.MathUtils.clamp(this.position.z, b.minZ + 1.8, b.maxZ - 1.8);
    this.position.y = this.waterConfig.surfaceY;
  }

  private pickNewWanderTarget(): void {
    const b = this.waterConfig.monsterPatrolBounds;
    for (let attempt = 0; attempt < 40; attempt++) {
      const rx = THREE.MathUtils.lerp(b.minX + 5, b.maxX - 5, Math.random());
      const rz = THREE.MathUtils.lerp(b.minZ + 5, b.maxZ - 5, Math.random());
      const distSq =
        (rx - this.position.x) * (rx - this.position.x) +
        (rz - this.position.z) * (rz - this.position.z);
      if (distSq < 16 * 16) continue;
      if (!this.isPointBlocked(rx, rz, MONSTER_RADIUS + 0.6)) {
        this.wanderTarget.set(rx, this.waterConfig.surfaceY, rz);
        return;
      }
    }
    this.wanderTarget.set(0, this.waterConfig.surfaceY, 20);
  }

  private findOpenWaterPoint(
    prefX: number,
    prefZ: number,
    avoidX: number,
    avoidZ: number,
    minAvoidDist: number,
  ): THREE.Vector3 {
    const b = this.waterConfig.monsterPatrolBounds;
    const minAvoidSq = minAvoidDist * minAvoidDist;

    if (
      !this.isPointBlocked(prefX, prefZ, MONSTER_RADIUS + 0.6) &&
      (prefX - avoidX) * (prefX - avoidX) + (prefZ - avoidZ) * (prefZ - avoidZ) >= minAvoidSq
    ) {
      return new THREE.Vector3(prefX, this.waterConfig.surfaceY, prefZ);
    }

    for (let attempt = 0; attempt < 60; attempt++) {
      const rx = THREE.MathUtils.lerp(b.minX + 6, b.maxX - 6, Math.random());
      const rz = THREE.MathUtils.lerp(b.minZ + 6, b.maxZ - 6, Math.random());
      const dAvoidSq = (rx - avoidX) * (rx - avoidX) + (rz - avoidZ) * (rz - avoidZ);
      if (dAvoidSq < minAvoidSq) continue;
      if (!this.isPointBlocked(rx, rz, MONSTER_RADIUS + 0.6)) {
        return new THREE.Vector3(rx, this.waterConfig.surfaceY, rz);
      }
    }
    return new THREE.Vector3(-22, this.waterConfig.surfaceY, 26);
  }

  /**
   * Procedural quadrupedal animator supporting IDLE, WALK, RUN/CHASE, ATTACK lunge, and DEATH/RESET.
   * Zero per-frame GC allocations.
   */
  private animateRig(dt: number, elapsed: number): void {
    const r = this.rig;

    // 1. DEATH / RESET TRANSITION (low collapsed water-submerge -> smooth rise back to patrolling)
    if (this.state === MonsterState.RESET) {
      const rise = THREE.MathUtils.clamp(this.resetTimer / RESET_TRANSITION_SECONDS, 0, 1);
      const ease = rise * rise * (3 - 2 * rise);
      const collapse = 1 - ease;

      r.bodyPivot.position.set(0, 1.56 - collapse * 0.92, 0);
      r.bodyPivot.rotation.set(collapse * 0.42, 0, collapse * 0.14);
      r.chestGroup.scale.set(1, 1, 1);

      r.frontLeftShoulder.rotation.set(-collapse * 0.65, 0, 0.25 * collapse);
      r.frontRightShoulder.rotation.set(-collapse * 0.65, 0, -0.25 * collapse);
      r.frontLeftElbow.rotation.x = -0.35 - collapse * 0.6;
      r.frontRightElbow.rotation.x = -0.35 - collapse * 0.6;

      r.rearLeftHip.rotation.x = collapse * 0.55;
      r.rearRightHip.rotation.x = collapse * 0.55;
      r.rearLeftKnee.rotation.x = 0.25 + collapse * 0.5;
      r.rearRightKnee.rotation.x = 0.25 + collapse * 0.5;

      r.headPivot.rotation.set(collapse * 0.65, 0, collapse * 0.18);
      r.leftHorn.rotation.z = -0.07;
      r.rightHorn.rotation.z = 0.07;
      r.speakerCoreMat.emissiveIntensity = 0.15 + ease * 0.25;
      r.wakeRing.scale.setScalar(1.15 + collapse * 0.45);
      return;
    }

    // 2. ATTACK (FRIGHTENING FORWARD LUNGE & DOUBLE-CLAW SLASH)
    if (this.state === MonsterState.ATTACK) {
      const t = Math.min(1, this.attackTimer / ATTACK_DURATION_SECONDS);
      // Coil back (0..0.28) -> Explosive forward pounce lunge (0.28..0.72) -> Heavy slam settle
      const coil = t < 0.3 ? Math.sin((t / 0.3) * Math.PI) : 0;
      const lunge = t >= 0.24 ? Math.sin(Math.min(1, (t - 0.24) / 0.58) * Math.PI) : 0;

      r.bodyPivot.position.set(
        0,
        1.56 + coil * 0.55 + lunge * 0.22 - (t > 0.72 ? 0.24 : 0),
        -coil * 0.38 + lunge * 0.92,
      );
      r.bodyPivot.rotation.set(
        -coil * 0.46 + lunge * 0.34,
        0,
        Math.sin(elapsed * 28) * 0.09,
      );
      r.chestGroup.scale.set(1.04, 1.04, 1.04);

      // Massive muscular front limbs wind up wide then slash forward & down!
      r.frontLeftShoulder.rotation.set(-coil * 1.45 - lunge * 1.15, 0, 0.36 * (coil + lunge * 0.6));
      r.frontRightShoulder.rotation.set(-coil * 1.45 - lunge * 1.15, 0, -0.36 * (coil + lunge * 0.6));
      r.frontLeftElbow.rotation.x = -0.65 - coil * 0.35 + lunge * 0.25;
      r.frontRightElbow.rotation.x = -0.65 - coil * 0.35 + lunge * 0.25;

      // Rear legs drive powerfully into the forward lunge
      r.rearLeftHip.rotation.x = 0.38 + lunge * 0.42;
      r.rearRightHip.rotation.x = 0.38 + lunge * 0.42;
      r.rearLeftKnee.rotation.x = 0.42;
      r.rearRightKnee.rotation.x = 0.42;

      // Outward twin speaker horns shudder violently & glow blazing red!
      r.headPivot.rotation.set(0.2 + Math.cos(elapsed * 26) * 0.14, Math.sin(elapsed * 32) * 0.22, 0);
      r.leftHorn.rotation.z = -0.07 + Math.sin(elapsed * 42) * 0.14;
      r.rightHorn.rotation.z = 0.07 - Math.sin(elapsed * 42) * 0.14;
      r.tailPivot.rotation.y = Math.sin(elapsed * 22) * 0.25;
      r.speakerCoreMat.emissiveIntensity = 4.8;
      r.wakeRing.scale.setScalar(1.5 + Math.sin(elapsed * 18) * 0.2);
      return;
    }

    // 3. IDLE, WALK & RUN/CHASE (Smooth continuous transitions!)
    const isChasing = this.state === MonsterState.CHASE;
    const isCooldown = this.state === MonsterState.SAFE_COOLDOWN;
    const targetRun = isChasing && !this.arrivedAtSplash ? 1 : 0;
    this.runBlend = THREE.MathUtils.damp(this.runBlend, targetRun, 6.5, dt);

    const speedFactor = THREE.MathUtils.clamp(this.currentSpeed / CHASE_SPEED, 0, 1);
    const moveBlend = THREE.MathUtils.clamp(this.currentSpeed / 3.5, 0, 1);

    // Quadrupedal stride rate scales smoothly from Idle -> Walk -> Run/Chase
    const phaseRate = THREE.MathUtils.lerp(isCooldown ? 4.2 : 9.0, 18.0, this.runBlend);
    this.walkPhase += dt * phaseRate * Math.max(0.22, speedFactor * 1.35);

    const strideAmp = THREE.MathUtils.lerp(isCooldown ? 0.16 : 0.48, 0.86, this.runBlend) * moveBlend;
    const sA = Math.sin(this.walkPhase);
    const sB = Math.sin(this.walkPhase + Math.PI);
    const cA = Math.cos(this.walkPhase);
    const cB = Math.cos(this.walkPhase + Math.PI);

    // Subtle heavy breathing during IDLE / COOLDOWN
    const breathe = Math.sin(elapsed * 2.1);
    const idleWeight = 1 - moveBlend * 0.7;

    // Four-limb diagonal quadrupedal gait (FL+RR paired, FR+RL paired)
    r.frontLeftShoulder.rotation.set(
      sA * strideAmp + breathe * 0.03 * idleWeight,
      0,
      0.08 + Math.max(0, cA) * (0.06 + this.runBlend * 0.06),
    );
    r.frontRightShoulder.rotation.set(
      sB * strideAmp + breathe * 0.03 * idleWeight,
      0,
      -0.08 - Math.max(0, cB) * (0.06 + this.runBlend * 0.06),
    );

    const elbowLift = THREE.MathUtils.lerp(0.36, 0.7, this.runBlend) * moveBlend;
    r.frontLeftElbow.rotation.x = -0.22 - Math.max(0, cA) * elbowLift;
    r.frontRightElbow.rotation.x = -0.22 - Math.max(0, cB) * elbowLift;

    r.rearLeftHip.rotation.x = sB * strideAmp * 0.94;
    r.rearRightHip.rotation.x = sA * strideAmp * 0.94;
    const kneeLift = THREE.MathUtils.lerp(0.34, 0.66, this.runBlend) * moveBlend;
    r.rearLeftKnee.rotation.x = 0.22 + Math.max(0, cB) * kneeLift;
    r.rearRightKnee.rotation.x = 0.22 + Math.max(0, cA) * kneeLift;

    // Low, heavy quadrupedal body heave, forward chase lean & breathing chest swell
    const heave = Math.abs(Math.sin(this.walkPhase)) * THREE.MathUtils.lerp(0.11, 0.26, this.runBlend) * moveBlend;
    const breathHeave = breathe * 0.055 * idleWeight;
    r.bodyPivot.position.set(0, 1.56 + heave + breathHeave, 0);
    r.bodyPivot.rotation.set(
      THREE.MathUtils.lerp(0.05, 0.2, this.runBlend) + Math.cos(this.walkPhase * 2) * THREE.MathUtils.lerp(0.03, 0.09, this.runBlend) * moveBlend,
      0,
      Math.sin(this.walkPhase) * THREE.MathUtils.lerp(0.045, 0.1, this.runBlend) * moveBlend,
    );

    const chestBreath = 1 + breathe * 0.024 * idleWeight;
    r.chestGroup.scale.set(chestBreath, 1 + breathe * 0.018 * idleWeight, 1);
    r.tailPivot.rotation.y = Math.sin(this.walkPhase) * 0.18 * moveBlend + Math.sin(elapsed * 1.4) * 0.08;

    // Twin outward-pointing speaker head scanning, tremor & crimson interior pulse
    if (isChasing) {
      r.headPivot.rotation.set(
        0.16 + Math.sin(elapsed * 14) * 0.06,
        Math.sin(elapsed * 9.5) * 0.14,
        Math.sin(elapsed * 12) * 0.04,
      );
      r.leftHorn.rotation.z = -0.07 + Math.sin(elapsed * 24) * 0.055;
      r.rightHorn.rotation.z = 0.07 - Math.sin(elapsed * 24) * 0.055;
      r.speakerCoreMat.emissiveIntensity = 2.6 + Math.sin(elapsed * 12) * 0.75;
    } else if (isCooldown) {
      // Menacing slow scanning sweep while idling/prowling during 5s safe cooldown
      r.headPivot.rotation.set(
        -0.05 + Math.cos(elapsed * 1.6) * 0.08,
        Math.sin(elapsed * 2.1) * 0.44,
        Math.sin(elapsed * 1.3) * 0.06,
      );
      r.leftHorn.rotation.z = -0.07;
      r.rightHorn.rotation.z = 0.07;
      r.speakerCoreMat.emissiveIntensity = 1.2 + Math.sin(elapsed * 4) * 0.35;
    } else {
      r.headPivot.rotation.set(
        Math.sin(elapsed * 0.7) * 0.06,
        Math.sin(elapsed * 0.95) * 0.28,
        Math.sin(elapsed * 0.85) * 0.04,
      );
      r.leftHorn.rotation.z = -0.07;
      r.rightHorn.rotation.z = 0.07;
      r.speakerCoreMat.emissiveIntensity = 0.38;
    }

    // Churning water wake ring scales smoothly with monster speed
    const wakeScale = 0.96 + speedFactor * 0.5 + Math.sin(elapsed * (isChasing ? 10 : 3.5)) * 0.08;
    r.wakeRing.scale.setScalar(wakeScale);
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  public dispose(): void {
    this.rig.dispose();
  }
}
