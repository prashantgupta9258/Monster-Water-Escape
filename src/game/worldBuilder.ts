import * as THREE from 'three';
import {
  CHECKPOINTS,
  FINAL_PORTAL,
  PLATFORMS,
  POOLROOM_COLUMNS,
  ROTATING_OBSTACLES,
  WATER_CONFIG,
} from './mapData';
import { ProceduralTextureSet } from './textures';
import {
  PlatformDef,
  RuntimeCheckpoint,
  RuntimeLadder,
  RuntimePlatform,
  RuntimePortal,
  RuntimeRotator,
  SolidCollider,
} from './types';

export interface BuiltWorld {
  platforms: RuntimePlatform[];
  rotators: RuntimeRotator[];
  checkpoints: RuntimeCheckpoint[];
  portal: RuntimePortal;
  ladders: RuntimeLadder[];
  solidColliders: SolidCollider[];
  waterUniforms: { uTime: { value: number } };
  mistParticles: THREE.Points;
  mistBaseY: Float32Array;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Scales BoxGeometry UVs proportionally to world-space meters so every stone slab
 * and narrow bridge displays crisp, unstretched stonework on top and vertical sides.
 */
function createWorldStoneBoxGeometry(
  sx: number,
  sy: number,
  sz: number,
  metersPerTextureRepeat = 3.2,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  const faceScales: Array<[number, number]> = [
    [sz / metersPerTextureRepeat, sy / metersPerTextureRepeat],
    [sz / metersPerTextureRepeat, sy / metersPerTextureRepeat],
    [sx / metersPerTextureRepeat, sz / metersPerTextureRepeat],
    [sx / metersPerTextureRepeat, sz / metersPerTextureRepeat],
    [sx / metersPerTextureRepeat, sy / metersPerTextureRepeat],
    [sx / metersPerTextureRepeat, sy / metersPerTextureRepeat],
  ];

  for (let face = 0; face < 6; face++) {
    const [su, sv] = faceScales[face];
    const baseIdx = face * 4;
    for (let v = 0; v < 4; v++) {
      const idx = baseIdx + v;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Dark-blue moonlit horror water surface using MeshPhysicalMaterial + onBeforeCompile
 * for animated multi-wave normals, dark-blue abyssal depth, and subtle moonlight reflections.
 */
function createHorrorWaterMaterial(
  waterUniforms: { uTime: { value: number } },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x0b2548),
    emissive: new THREE.Color(0x030c1c),
    emissiveIntensity: 0.35,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    reflectivity: 0.95,
    transparent: true,
    opacity: 0.93,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;

    shader.vertexShader =
      `uniform float uTime;\nvarying vec3 vWorldPos;\nvarying float vWaveHeight;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `
      #include <beginnormal_vertex>
      vec4 wpInit = modelMatrix * vec4(position, 1.0);
      float t = uTime;
      float w1 = sin(wpInit.x * 0.32 + t * 1.15) * cos(wpInit.z * 0.28 + t * 0.92);
      float w2 = sin(wpInit.x * 0.72 - wpInit.z * 0.58 + t * 1.65);
      float w3 = cos(wpInit.x * 0.21 + wpInit.z * 0.25 - t * 0.74);

      float dHx = 0.32 * cos(wpInit.x * 0.32 + t * 1.15) * cos(wpInit.z * 0.28 + t * 0.92) * 0.11
                + 0.72 * cos(wpInit.x * 0.72 - wpInit.z * 0.58 + t * 1.65) * 0.05
                - 0.21 * sin(wpInit.x * 0.21 + wpInit.z * 0.25 - t * 0.74) * 0.09;
      float dHz = -0.28 * sin(wpInit.x * 0.32 + t * 1.15) * sin(wpInit.z * 0.28 + t * 0.92) * 0.11
                - 0.58 * cos(wpInit.x * 0.72 - wpInit.z * 0.58 + t * 1.65) * 0.05
                - 0.25 * sin(wpInit.x * 0.21 + wpInit.z * 0.25 - t * 0.74) * 0.09;

      objectNormal = normalize(vec3(-dHx * 2.4, dHz * 2.4, 1.0));
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float waveH = w1 * 0.11 + w2 * 0.05 + w3 * 0.09;
      transformed.z += waveH;
      vWaveHeight = waveH;
      vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `,
    );

    shader.fragmentShader =
      `uniform float uTime;\nvarying vec3 vWorldPos;\nvarying float vWaveHeight;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float rA = sin(vWorldPos.x * 0.95 + vWorldPos.z * 0.75 + uTime * 1.45);
      float rB = cos(vWorldPos.x * 0.82 - vWorldPos.z * 1.12 - uTime * 1.15);
      float rC = sin(vWorldPos.x * 1.85 - vWorldPos.z * 1.45 + uTime * 1.9);
      float glintMask = smoothstep(0.72, 0.98, rA * rB * 0.7 + rC * 0.35);

      vec3 deepAbyss = vec3(0.02, 0.07, 0.17);
      vec3 midDarkBlue = vec3(0.05, 0.15, 0.32);
      vec3 moonCrest = vec3(0.11, 0.26, 0.48);
      float crestMix = clamp((vWaveHeight + 0.22) * 2.3, 0.0, 1.0);
      vec3 baseCol = mix(deepAbyss, midDarkBlue, smoothstep(0.0, 0.62, crestMix));
      baseCol = mix(baseCol, moonCrest, smoothstep(0.58, 1.0, crestMix));

      // Subtle silver-blue moonlight shimmer on wave crests
      baseCol += vec3(0.56, 0.74, 0.96) * glintMask * 0.32;
      diffuseColor.rgb = baseCol;
      `,
    );
  };

  return mat;
}

function createPortalVortexMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalDir = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulse;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float dist = length(centered);
        if (dist > 1.0) discard;

        float angle = atan(centered.y, centered.x);
        float swirl = angle + (1.0 - dist) * 5.2 - uTime * 2.2;
        float spiralArms = sin(swirl * 3.0) * 0.5 + 0.5;
        float n1 = noise(vec2(cos(swirl) * 2.5 + uTime * 0.4, sin(swirl) * 2.5 - uTime * 0.3) + dist * 3.0);
        float n2 = noise(centered * 5.0 - uTime * 0.9);

        float energy = spiralArms * 0.55 + n1 * 0.35 + n2 * 0.25;
        vec3 deepIndigo = vec3(0.08, 0.05, 0.36);
        vec3 electricBlue = vec3(0.18, 0.56, 1.0);
        vec3 arcanePurple = vec3(0.66, 0.26, 0.98);
        vec3 coreWhite = vec3(0.88, 0.95, 1.0);

        vec3 col = mix(deepIndigo, arcanePurple, smoothstep(0.14, 0.82, energy));
        col = mix(col, electricBlue, smoothstep(0.32, 0.92, sin(dist * 10.0 - uTime * 3.2) * 0.5 + 0.5) * 0.72);
        col = mix(col, coreWhite, smoothstep(0.28, 0.0, dist) * 0.86);

        float edgeGlow = smoothstep(0.7, 0.98, dist);
        col += mix(electricBlue, arcanePurple, 0.5) * edgeGlow * 1.35;

        float alpha = smoothstep(1.0, 0.86, dist) * (0.9 + 0.1 * sin(uTime * 3.0));
        gl_FragColor = vec4(col * uPulse, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Builds a floating stone island, jumping stone, narrow stone bridge, or moving slab
 * with carved top bevel, weathered rocky underside crag, and clear visual cues.
 */
function buildFloatingPlatform(
  def: PlatformDef,
  shared: {
    stoneMat: THREE.MeshStandardMaterial;
    cobbleMat: THREE.MeshStandardMaterial;
    cragMat: THREE.MeshStandardMaterial;
    ironMat: THREE.MeshStandardMaterial;
    lanternGlowMat: THREE.MeshStandardMaterial;
    safeTrimMat: THREE.MeshStandardMaterial;
    postGeo: THREE.BoxGeometry;
    lanternCapGeo: THREE.BoxGeometry;
    lanternCoreGeo: THREE.OctahedronGeometry;
  },
  disposables: Array<{ dispose: () => void }>,
): RuntimePlatform {
  const group = new THREE.Group();
  group.position.set(def.position[0], def.position[1], def.position[2]);
  if (def.rotationY) group.rotation.y = def.rotationY;

  const [sx, thickness, sz] = def.size;
  const useLightStone =
    def.kind === 'start' ||
    def.kind === 'bridge' ||
    def.kind === 'checkpoint' ||
    def.kind === 'portal' ||
    def.kind === 'moving';
  const topMat = useLightStone ? shared.cobbleMat : shared.stoneMat;

  // Low water-level refuge stones extend slightly into the water; floating islands stay suspended
  const slabHeight = def.safeFromMonster && def.position[1] <= 1.2
    ? Math.max(thickness, def.position[1] + 0.65)
    : thickness;

  if (def.shape === 'box') {
    const slabGeo = createWorldStoneBoxGeometry(sx, slabHeight, sz, 3.2);
    disposables.push(slabGeo);
    const mainSlab = new THREE.Mesh(slabGeo, topMat);
    mainSlab.position.y = -slabHeight * 0.5;
    mainSlab.castShadow = true;
    mainSlab.receiveShadow = true;
    group.add(mainSlab);

    // Subtle moonlit stone rim trim around the top edge for crisp jump readability in the dark
    const rimGeo = new THREE.BoxGeometry(sx + 0.08, 0.14, sz + 0.08);
    disposables.push(rimGeo);
    const rim = new THREE.Mesh(rimGeo, def.safeFromMonster && def.position[1] <= 1.2 ? shared.safeTrimMat : shared.cobbleMat);
    rim.position.y = -0.08;
    rim.receiveShadow = true;
    group.add(rim);

    if (def.pillarBase) {
      const shaftTopY = -slabHeight;
      const shaftBottomY = WATER_CONFIG.floorY - def.position[1];
      const shaftH = Math.max(0.5, shaftTopY - shaftBottomY);
      const shaftGeo = createWorldStoneBoxGeometry(sx * 0.86, shaftH, sz * 0.86, 3.6);
      disposables.push(shaftGeo);
      const shaft = new THREE.Mesh(shaftGeo, shared.cragMat);
      shaft.position.y = shaftBottomY + shaftH * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      group.add(shaft);
    } else if (def.hasCragUnderside) {
      const cragRadius = Math.min(sx, sz) * 0.48;
      const cragHeight = Math.min(2.6, Math.max(1.1, def.position[1] - slabHeight * 0.7));
      const cragGeo = new THREE.ConeGeometry(cragRadius, cragHeight, 7);
      cragGeo.rotateX(Math.PI);
      disposables.push(cragGeo);
      const crag = new THREE.Mesh(cragGeo, shared.cragMat);
      crag.position.y = -slabHeight - cragHeight * 0.42;
      crag.scale.set(sx / (cragRadius * 2.15), 1, sz / (cragRadius * 2.15));
      crag.castShadow = true;
      group.add(crag);
    }
  } else {
    const radialSegs = def.shape === 'octagon' ? 8 : 16;
    const cylGeo = new THREE.CylinderGeometry(sx, sx * 0.94, slabHeight, radialSegs);
    disposables.push(cylGeo);
    const mainCyl = new THREE.Mesh(cylGeo, topMat);
    mainCyl.position.y = -slabHeight * 0.5;
    mainCyl.castShadow = true;
    mainCyl.receiveShadow = true;
    group.add(mainCyl);

    if (def.hasCragUnderside) {
      const cragHeight = Math.min(2.2, Math.max(0.95, def.position[1] - slabHeight * 0.65));
      const cragGeo = new THREE.ConeGeometry(sx * 0.88, cragHeight, radialSegs);
      cragGeo.rotateX(Math.PI);
      disposables.push(cragGeo);
      const crag = new THREE.Mesh(cragGeo, shared.cragMat);
      crag.position.y = -slabHeight - cragHeight * 0.44;
      crag.castShadow = true;
      group.add(crag);
    }
  }

  // Narrow stone bridges: low weathered stone kerb rails along edges (visually clear, zero jump obstruction)
  if (def.hasBalustrade && def.shape === 'box') {
    const alongX = sx >= sz;
    const kerbGeo = alongX
      ? new THREE.BoxGeometry(sx * 0.96, 0.16, 0.16)
      : new THREE.BoxGeometry(0.16, 0.16, sz * 0.96);
    disposables.push(kerbGeo);

    for (const side of [-1, 1]) {
      const kerb = new THREE.Mesh(kerbGeo, shared.cragMat);
      if (alongX) {
        kerb.position.set(0, 0.08, side * (sz * 0.5 - 0.1));
      } else {
        kerb.position.set(side * (sx * 0.5 - 0.1), 0.08, 0);
      }
      kerb.receiveShadow = true;
      group.add(kerb);
    }
  }

  // Moving platform signature: glowing arcane blue/indigo edge ring & underside iron runners
  if (def.kind === 'moving') {
    const accent = def.accentColor ?? 0x38bdf8;
    const glowMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.9,
      roughness: 0.22,
      metalness: 0.35,
    });
    const stripGeo = new THREE.BoxGeometry(sx + 0.14, 0.1, sz + 0.14);
    const runnerGeo = new THREE.BoxGeometry(sx * 0.84, 0.18, 0.22);
    disposables.push(glowMat, stripGeo, runnerGeo);

    const strip = new THREE.Mesh(stripGeo, glowMat);
    strip.position.y = -thickness * 0.52;
    group.add(strip);

    for (const side of [-1, 1]) {
      const runner = new THREE.Mesh(runnerGeo, shared.ironMat);
      runner.position.set(0, -thickness - 0.09, side * (sz * 0.32));
      group.add(runner);
    }
  }

  // Starting platform directional guide chevrons leading toward the first jumping stone
  if (def.kind === 'start') {
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const wingGeo = new THREE.BoxGeometry(0.18, 0.03, 0.82);
    disposables.push(arrowMat, wingGeo);

    for (let i = 0; i < 3; i++) {
      const chevron = new THREE.Group();
      chevron.position.set(0, 0.02, -0.7 - i * 1.25);
      const wingL = new THREE.Mesh(wingGeo, arrowMat);
      wingL.position.set(-0.26, 0, 0.12);
      wingL.rotation.y = Math.PI / 4;
      const wingR = new THREE.Mesh(wingGeo, arrowMat);
      wingR.position.set(0.26, 0, 0.12);
      wingR.rotation.y = -Math.PI / 4;
      chevron.add(wingL, wingR);
      group.add(chevron);
    }
  }

  // Corner moonlit stone lanterns on key anchor islands (Start, Checkpoints, Portal)
  if (def.hasLanterns && def.shape === 'box') {
    const lx = sx * 0.5 - 0.55;
    const lz = sz * 0.5 - 0.55;
    const corners: Array<[number, number]> =
      def.kind === 'start'
        ? [[-lx, -lz], [lx, -lz]]
        : def.kind === 'portal'
          ? [[-lx, lz], [lx, lz]]
          : [[-lx, lz], [lx, lz]];

    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(shared.postGeo, shared.cragMat);
      post.position.set(cx, 0.65, cz);
      post.castShadow = true;
      group.add(post);

      const core = new THREE.Mesh(shared.lanternCoreGeo, shared.lanternGlowMat);
      core.position.set(cx, 1.48, cz);
      group.add(core);

      const cap = new THREE.Mesh(shared.lanternCapGeo, shared.ironMat);
      cap.position.set(cx, 1.72, cz);
      group.add(cap);
    }
  }

  return {
    def,
    group,
    basePos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
    currentPos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
    deltaPos: new THREE.Vector3(),
    halfWidth: sx * 0.5,
    halfDepth: sz * 0.5,
    thickness: slabHeight,
    radius: sx,
  };
}

/**
 * Builds the 21 colossal Poolrooms megacolumns defined in mapData.ts (including the 3
 * spiral-climbable parkour towers) with matching solidColliders for player & monster navigation.
 */
function buildPoolroomColumns(
  scene: THREE.Scene,
  columnMat: THREE.MeshStandardMaterial,
  plinthMat: THREE.MeshStandardMaterial,
  solidColliders: SolidCollider[],
  disposables: Array<{ dispose: () => void }>,
): void {
  const floorY = WATER_CONFIG.floorY;

  for (const col of POOLROOM_COLUMNS) {
    const fullH = col.height - floorY;
    const centerY = floorY + fullH * 0.5;

    if (col.shape === 'box') {
      const colGeo = createWorldStoneBoxGeometry(col.width, fullH, col.depth, 3.8);
      disposables.push(colGeo);
      const mesh = new THREE.Mesh(colGeo, columnMat);
      mesh.position.set(col.x, centerY, col.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);

      if (col.hasWaterPlinth) {
        const plinthH = 0.75 - floorY;
        const plinthGeo = createWorldStoneBoxGeometry(col.width + 0.55, plinthH, col.depth + 0.55, 3.2);
        disposables.push(plinthGeo);
        const plinth = new THREE.Mesh(plinthGeo, plinthMat);
        plinth.position.set(col.x, floorY + plinthH * 0.5, col.z);
        plinth.receiveShadow = true;
        scene.add(plinth);
      }

      solidColliders.push({
        shape: 'box',
        x: col.x,
        z: col.z,
        minY: floorY,
        maxY: col.height,
        halfWidth: col.width * 0.5,
        halfDepth: col.depth * 0.5,
      });
    } else {
      const colGeo = new THREE.CylinderGeometry(col.width, col.width, fullH, 16);
      disposables.push(colGeo);
      const mesh = new THREE.Mesh(colGeo, columnMat);
      mesh.position.set(col.x, centerY, col.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);

      if (col.hasWaterPlinth) {
        const plinthH = 0.75 - floorY;
        const plinthGeo = new THREE.CylinderGeometry(col.width + 0.35, col.width + 0.4, plinthH, 16);
        disposables.push(plinthGeo);
        const plinth = new THREE.Mesh(plinthGeo, plinthMat);
        plinth.position.set(col.x, floorY + plinthH * 0.5, col.z);
        plinth.receiveShadow = true;
        scene.add(plinth);
      }

      solidColliders.push({
        shape: 'cylinder',
        x: col.x,
        z: col.z,
        minY: floorY,
        maxY: col.height,
        radius: col.width,
      });
    }
  }
}

function buildRotatingObstacles(
  scene: THREE.Scene,
  ironMat: THREE.MeshStandardMaterial,
  hazardMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>,
): RuntimeRotator[] {
  const result: RuntimeRotator[] = [];

  const tipGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.9,
    roughness: 0.25,
    metalness: 0.4,
  });
  const basePlinthGeo = new THREE.CylinderGeometry(0.54, 0.66, 0.32, 12);
  const crownGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10);
  const beaconTopGeo = new THREE.OctahedronGeometry(0.2, 0);
  disposables.push(tipGlowMat, basePlinthGeo, crownGeo, beaconTopGeo);

  for (const def of ROTATING_OBSTACLES) {
    const root = new THREE.Group();
    root.position.set(def.pivot[0], def.pivot[1], def.pivot[2]);

    const basePlinth = new THREE.Mesh(basePlinthGeo, ironMat);
    basePlinth.position.y = 0.16;
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    root.add(basePlinth);

    const spindleGeo = new THREE.CylinderGeometry(0.28, 0.34, def.barHeightOffset + 0.42, 10);
    const beamGeo = new THREE.BoxGeometry(def.barLength, def.barRadius * 1.85, def.barRadius * 1.85);
    const capGeo = new THREE.CylinderGeometry(def.barRadius * 1.12, def.barRadius * 1.12, 0.24, 10);
    const tipGeo = new THREE.OctahedronGeometry(def.barRadius * 0.88, 0);
    disposables.push(spindleGeo, beamGeo, capGeo, tipGeo);

    const spindle = new THREE.Mesh(spindleGeo, ironMat);
    spindle.position.y = (def.barHeightOffset + 0.42) * 0.5;
    spindle.castShadow = true;
    root.add(spindle);

    const spinner = new THREE.Group();
    spinner.position.y = def.barHeightOffset;

    const armCount = def.arms === 4 ? 2 : 1;
    for (let i = 0; i < armCount; i++) {
      const beamGroup = new THREE.Group();
      beamGroup.rotation.y = i * (Math.PI / 2);

      const beam = new THREE.Mesh(beamGeo, hazardMat);
      beam.castShadow = true;
      beam.receiveShadow = true;
      beamGroup.add(beam);

      for (const side of [-1, 1]) {
        const cap = new THREE.Mesh(capGeo, ironMat);
        cap.rotation.z = Math.PI / 2;
        cap.position.x = side * (def.barLength * 0.5 - 0.12);
        beamGroup.add(cap);

        const tip = new THREE.Mesh(tipGeo, tipGlowMat);
        tip.position.x = side * (def.barLength * 0.5 + 0.08);
        beamGroup.add(tip);
      }

      spinner.add(beamGroup);
    }

    const crown = new THREE.Mesh(crownGeo, ironMat);
    crown.position.y = 0.24;
    spinner.add(crown);

    const beaconTop = new THREE.Mesh(beaconTopGeo, tipGlowMat);
    beaconTop.position.y = 0.52;
    spinner.add(beaconTop);

    spinner.rotation.y = def.initialAngle ?? 0;
    root.add(spinner);
    scene.add(root);

    result.push({
      def,
      group: spinner,
      angle: def.initialAngle ?? 0,
    });
  }

  return result;
}

function buildCheckpoints(
  scene: THREE.Scene,
  cobbleMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  glowSprite: THREE.CanvasTexture,
  solidColliders: SolidCollider[],
  disposables: Array<{ dispose: () => void }>,
): RuntimeCheckpoint[] {
  const result: RuntimeCheckpoint[] = [];

  const baseGeo = new THREE.BoxGeometry(3.2, 0.18, 3.2);
  const padGeo = new THREE.BoxGeometry(2.55, 0.06, 2.55);
  const obeliskGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.55, 8);
  const crystalGeo = new THREE.OctahedronGeometry(0.46, 0);
  const ringGeo = new THREE.TorusGeometry(0.84, 0.06, 10, 28);
  disposables.push(baseGeo, padGeo, obeliskGeo, crystalGeo, ringGeo);

  for (const def of CHECKPOINTS) {
    const group = new THREE.Group();
    group.position.set(def.position[0], def.position[1], def.position[2]);

    const base = new THREE.Mesh(baseGeo, cobbleMat);
    base.position.y = 0.09;
    base.receiveShadow = true;
    base.castShadow = true;
    group.add(base);

    const padMat = new THREE.MeshStandardMaterial({
      color: def.glowColor,
      emissive: def.glowColor,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.15,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.y = 0.2;
    group.add(pad);

    // Beacon obelisk positioned cleanly to the back-right corner so player jump lines stay 100% open
    const obX = 1.9;
    const obZ = -1.75;
    const obelisk = new THREE.Mesh(obeliskGeo, ironMat);
    obelisk.position.set(obX, 1.35, obZ);
    obelisk.castShadow = true;
    group.add(obelisk);

    solidColliders.push({
      shape: 'cylinder',
      x: def.position[0] + obX,
      z: def.position[2] + obZ,
      minY: def.position[1],
      maxY: def.position[1] + 2.8,
      radius: 0.4,
    });

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: def.glowColor,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.2,
    });
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    crystalMesh.position.set(obX, 3.2, obZ);
    group.add(crystalMesh);

    const ringMesh = new THREE.Mesh(ringGeo, crystalMat);
    ringMesh.position.set(obX, 3.2, obZ);
    group.add(ringMesh);

    const light = new THREE.PointLight(def.glowColor, 6.8, 22, 1.45);
    light.position.set(0, 2.9, 0);
    group.add(light);

    const moteCount = 26;
    const positions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = (i / moteCount) * Math.PI * 2;
      const r = 0.55 + (i % 5) * 0.24;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.35 + (i / moteCount) * 3.5;
      positions[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: def.glowColor,
      map: glowSprite,
      size: 0.38,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(pGeo, pMat);
    group.add(particles);

    disposables.push(padMat, crystalMat, pGeo, pMat);
    scene.add(group);

    result.push({
      def,
      group,
      ringMesh,
      crystalMesh,
      padMat,
      crystalMat,
      light,
      particles,
      activated: false,
      activationFlash: 0,
    });
  }

  return result;
}

function buildFinalPortal(
  scene: THREE.Scene,
  cobbleMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  glowSprite: THREE.CanvasTexture,
  solidColliders: SolidCollider[],
  disposables: Array<{ dispose: () => void }>,
): RuntimePortal {
  const def = FINAL_PORTAL;
  const group = new THREE.Group();
  group.position.set(def.position[0], def.position[1], def.position[2]);
  group.rotation.y = def.rotationY;

  const dais1Geo = new THREE.BoxGeometry(6.6, 0.26, 3.6);
  const dais2Geo = new THREE.BoxGeometry(5.3, 0.18, 2.7);
  const pillarGeo = new THREE.BoxGeometry(1.0, 4.3, 1.15);
  const bandGeo = new THREE.BoxGeometry(1.12, 0.18, 1.24);
  const archCenterY = 3.35;
  const archRadius = 2.4;
  const archFrameGeo = new THREE.TorusGeometry(archRadius, 0.42, 12, 32);
  const crestGeo = new THREE.OctahedronGeometry(0.62, 0);
  const crestMat = new THREE.MeshStandardMaterial({
    color: 0xc4b5fd,
    emissive: 0x8b5cf6,
    emissiveIntensity: 2.8,
    roughness: 0.15,
    metalness: 0.35,
  });
  const vortexDiskGeo = new THREE.CircleGeometry(archRadius - 0.16, 40);
  const outerRingGeo = new THREE.TorusGeometry(archRadius + 0.68, 0.085, 10, 48);
  const outerRingMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x3b82f6,
    emissiveIntensity: 3.0,
    roughness: 0.2,
    metalness: 0.3,
  });
  const innerRingGeo = new THREE.TorusGeometry(archRadius - 0.38, 0.055, 8, 40);
  const innerRingMat = new THREE.MeshStandardMaterial({
    color: 0xd8b4fe,
    emissive: 0xa855f7,
    emissiveIntensity: 3.1,
    roughness: 0.2,
    metalness: 0.3,
  });

  disposables.push(
    dais1Geo,
    dais2Geo,
    pillarGeo,
    bandGeo,
    archFrameGeo,
    crestGeo,
    crestMat,
    vortexDiskGeo,
    outerRingGeo,
    outerRingMat,
    innerRingGeo,
    innerRingMat,
  );

  const dais1 = new THREE.Mesh(dais1Geo, cobbleMat);
  dais1.position.y = 0.13;
  dais1.receiveShadow = true;
  dais1.castShadow = true;
  group.add(dais1);

  const dais2 = new THREE.Mesh(dais2Geo, ironMat);
  dais2.position.y = 0.34;
  dais2.receiveShadow = true;
  group.add(dais2);

  const cosR = Math.cos(def.rotationY);
  const sinR = Math.sin(def.rotationY);

  for (const side of [-1, 1]) {
    const lx = side * 2.55;
    const pillar = new THREE.Mesh(pillarGeo, cobbleMat);
    pillar.position.set(lx, 2.22, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);

    for (const bandY of [1.1, 2.4, 3.68]) {
      const band = new THREE.Mesh(bandGeo, ironMat);
      band.position.set(lx, bandY, 0);
      group.add(band);
    }

    const wx = def.position[0] + lx * cosR;
    const wz = def.position[2] - lx * sinR;
    solidColliders.push({
      shape: 'cylinder',
      x: wx,
      z: wz,
      minY: def.position[1],
      maxY: def.position[1] + 4.5,
      radius: 0.66,
    });
  }

  const archFrame = new THREE.Mesh(archFrameGeo, cobbleMat);
  archFrame.position.y = archCenterY;
  archFrame.castShadow = true;
  archFrame.receiveShadow = true;
  group.add(archFrame);

  const crest = new THREE.Mesh(crestGeo, crestMat);
  crest.position.set(0, archCenterY + archRadius + 0.56, 0);
  group.add(crest);

  const vortexMat = createPortalVortexMaterial();
  const vortexDisk = new THREE.Mesh(vortexDiskGeo, vortexMat);
  vortexDisk.position.y = archCenterY;
  group.add(vortexDisk);

  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRing.position.y = archCenterY;
  group.add(outerRing);

  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.position.y = archCenterY;
  group.add(innerRing);

  // 140 orbiting blue & purple magical particles
  const particleCount = 140;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const particleAngles = new Float32Array(particleCount);
  const particleRadii = new Float32Array(particleCount);
  const particleSpeeds = new Float32Array(particleCount);
  const particleDepths = new Float32Array(particleCount);

  const cBlue = new THREE.Color(0x38bdf8);
  const cPurple = new THREE.Color(0xa855f7);
  const cTemp = new THREE.Color();

  for (let i = 0; i < particleCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 1.45 + Math.random() * 2.2;
    const depth = (Math.random() - 0.5) * 1.4;
    particleAngles[i] = angle;
    particleRadii[i] = radius;
    particleSpeeds[i] = (0.55 + Math.random() * 1.1) * (i % 2 === 0 ? 1 : -1);
    particleDepths[i] = depth;

    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = archCenterY + Math.sin(angle) * radius;
    positions[i * 3 + 2] = depth;

    cTemp.copy(cBlue).lerp(cPurple, Math.random());
    colors[i * 3] = cTemp.r;
    colors[i * 3 + 1] = cTemp.g;
    colors[i * 3 + 2] = cTemp.b;
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.36,
    map: glowSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);

  disposables.push(vortexMat, pGeo, pMat);

  const lightBlue = new THREE.PointLight(0x3b82f6, 12.5, 36, 1.4);
  lightBlue.position.set(0, archCenterY, 2.0);
  group.add(lightBlue);

  const lightPurple = new THREE.PointLight(0x9333ea, 11.0, 34, 1.4);
  lightPurple.position.set(0, archCenterY + 0.6, -2.0);
  group.add(lightPurple);

  scene.add(group);

  return {
    def,
    group,
    vortexMat,
    outerRing,
    innerRing,
    particles,
    particleAngles,
    particleRadii,
    particleSpeeds,
    particleDepths,
    lightBlue,
    lightPurple,
    entered: false,
  };
}

export function buildHorrorObbyWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): BuiltWorld {
  const disposables: Array<{ dispose: () => void }> = [];
  const solidColliders: SolidCollider[] = [];

  // === 1. DARK MOONLIT HORROR ATMOSPHERE & SUBTLE FOG ===
  scene.background = textures.skyTexture;
  scene.fog = new THREE.FogExp2(0x091426, 0.0112);

  // === 2. MOONLIGHT LIGHTING RIG (Suspenseful yet clearly legible platforms & gaps) ===
  const hemiLight = new THREE.HemisphereLight(0x7ca6de, 0x0b1f3b, 0.95);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);

  // Primary silver-blue moonlight casting soft shadows across floating stone platforms
  const moonLight = new THREE.DirectionalLight(0xd4e5ff, 1.85);
  moonLight.position.set(-22, 54, -26);
  moonLight.target.position.set(0, 2, -6);
  scene.add(moonLight.target);
  if (!isSoftwareGl) {
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(2048, 2048);
    moonLight.shadow.camera.near = 6;
    moonLight.shadow.camera.far = 145;
    moonLight.shadow.camera.left = -56;
    moonLight.shadow.camera.right = 56;
    moonLight.shadow.camera.top = 60;
    moonLight.shadow.camera.bottom = -60;
    moonLight.shadow.bias = -0.0004;
    moonLight.shadow.normalBias = 0.02;
  }
  scene.add(moonLight);

  // Subtle opposite cool-indigo rim light to separate stone edges from dark water
  const rimLight = new THREE.DirectionalLight(0x6e8ee0, 0.52);
  rimLight.position.set(34, 24, 38);
  scene.add(rimLight);

  // Gentle warm beacon light over the starting platform so the first jumps read immediately
  const startBeaconLight = new THREE.PointLight(0x7dd3fc, 5.5, 22, 1.5);
  startBeaconLight.position.set(0, 4.8, 31.5);
  scene.add(startBeaconLight);

  // === 3. SHARED PBR MATERIALS ===
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6f6,
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.06,
    roughnessMap: textures.stoneRoughness,
    roughness: 0.78,
    metalness: 0.06,
  });

  const cobbleMat = new THREE.MeshStandardMaterial({
    color: 0xe6eefc,
    map: textures.cobbleAlbedo,
    bumpMap: textures.cobbleBump,
    bumpScale: 0.055,
    roughness: 0.72,
    metalness: 0.08,
  });

  const cragMat = new THREE.MeshStandardMaterial({
    color: 0xb7c6dc,
    map: textures.cragAlbedo,
    bumpMap: textures.cragBump,
    bumpScale: 0.09,
    roughness: 0.9,
    metalness: 0.05,
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x3f4c61,
    roughness: 0.36,
    metalness: 0.82,
  });

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    map: textures.hazardBeamAlbedo,
    roughness: 0.38,
    metalness: 0.52,
  });

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.4,
    roughness: 0.18,
    metalness: 0.1,
  });

  const safeTrimMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.55,
    roughness: 0.55,
    metalness: 0.12,
  });

  const postGeo = new THREE.BoxGeometry(0.28, 1.3, 0.28);
  const lanternCapGeo = new THREE.BoxGeometry(0.42, 0.14, 0.42);
  const lanternCoreGeo = new THREE.OctahedronGeometry(0.18, 0);

  disposables.push(
    stoneMat,
    cobbleMat,
    cragMat,
    ironMat,
    hazardMat,
    lanternGlowMat,
    safeTrimMat,
    postGeo,
    lanternCapGeo,
    lanternCoreGeo,
  );

  // === 4. ANIMATED DARK-BLUE HORROR WATER & DEEP FLOOR ===
  const waterUniforms = { uTime: { value: 0 } };
  const waterGeo = new THREE.PlaneGeometry(WATER_CONFIG.extent, WATER_CONFIG.extent, 104, 104);
  const waterMat = createHorrorWaterMaterial(waterUniforms);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = WATER_CONFIG.surfaceY;
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  const seaFloorGeo = new THREE.PlaneGeometry(WATER_CONFIG.extent, WATER_CONFIG.extent);
  const seaFloorMat = new THREE.MeshStandardMaterial({
    color: 0x030c1c,
    roughness: 0.92,
    metalness: 0.05,
  });
  const seaFloor = new THREE.Mesh(seaFloorGeo, seaFloorMat);
  seaFloor.rotation.x = -Math.PI / 2;
  seaFloor.position.y = WATER_CONFIG.floorY;
  scene.add(seaFloor);
  disposables.push(seaFloorGeo, seaFloorMat);

  // === 5. COLOSSAL POOLROOMS MEGACOLUMNS ===
  buildPoolroomColumns(scene, cragMat, cobbleMat, solidColliders, disposables);

  // === 6. FLOATING STONE PLATFORMS, BRIDGES, MOVING SLABS & SAFE STONES ===
  const platforms: RuntimePlatform[] = [];
  const sharedPlatformAssets = {
    stoneMat,
    cobbleMat,
    cragMat,
    ironMat,
    lanternGlowMat,
    safeTrimMat,
    postGeo,
    lanternCapGeo,
    lanternCoreGeo,
  };

  for (const def of PLATFORMS) {
    const built = buildFloatingPlatform(def, sharedPlatformAssets, disposables);
    scene.add(built.group);
    platforms.push(built);
    if (def.pillarBase && def.shape === 'box') {
      solidColliders.push({
        shape: 'box',
        x: def.position[0],
        z: def.position[2],
        minY: WATER_CONFIG.floorY,
        maxY: def.position[1] - def.size[1] - 0.05,
        halfWidth: def.size[0] * 0.43,
        halfDepth: def.size[2] * 0.43,
      });
    }
  }

  // === 7. ROTATING OBSTACLES ===
  const rotators = buildRotatingObstacles(scene, ironMat, hazardMat, disposables);

  // === 8. GLOWING CHECKPOINTS 1 & 2 ===
  const checkpoints = buildCheckpoints(
    scene,
    cobbleMat,
    ironMat,
    textures.glowSprite,
    solidColliders,
    disposables,
  );

  // === 9. FINAL GLOWING BLUE & PURPLE ESCAPE PORTAL ===
  const portal = buildFinalPortal(
    scene,
    cobbleMat,
    ironMat,
    textures.glowSprite,
    solidColliders,
    disposables,
  );

  // === 10. SUBTLE MOONLIT MIST MOTES OVER THE DARK WATER ===
  const mistCount = 120;
  const mistPos = new Float32Array(mistCount * 3);
  const mistBaseY = new Float32Array(mistCount);
  for (let i = 0; i < mistCount; i++) {
    mistPos[i * 3] = (Math.random() - 0.5) * 76;
    const by = 0.65 + Math.random() * 7.5;
    mistPos[i * 3 + 1] = by;
    mistBaseY[i] = by;
    mistPos[i * 3 + 2] = -50 + Math.random() * 94;
  }
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
  const mistMat = new THREE.PointsMaterial({
    color: 0x93c5fd,
    map: textures.glowSprite,
    size: 0.36,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mistParticles = new THREE.Points(mistGeo, mistMat);
  scene.add(mistParticles);
  disposables.push(mistGeo, mistMat);

  // Per-frame animation loop (zero per-frame GC allocations)
  const update = (elapsed: number, dt: number) => {
    waterUniforms.uTime.value = elapsed;

    // 1. Animate moving platforms & record frame deltas
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      const m = p.def.moving;
      if (!m) continue;

      const prevX = p.currentPos.x;
      const prevY = p.currentPos.y;
      const prevZ = p.currentPos.z;

      const offset = Math.sin(elapsed * m.speed + m.phase) * m.amplitude;
      p.currentPos.copy(p.basePos);
      if (m.axis === 'x') p.currentPos.x += offset;
      else if (m.axis === 'y') p.currentPos.y += offset;
      else p.currentPos.z += offset;

      p.deltaPos.set(
        p.currentPos.x - prevX,
        p.currentPos.y - prevY,
        p.currentPos.z - prevZ,
      );
      p.group.position.copy(p.currentPos);
    }

    // 2. Animate rotating obstacles
    for (let i = 0; i < rotators.length; i++) {
      const r = rotators[i];
      r.angle += r.def.angularSpeed * dt;
      r.group.rotation.y = r.angle;
    }

    // 3. Animate glowing checkpoints (with distinct activation flare & burst scale)
    for (let i = 0; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      if (cp.activationFlash > 0) {
        cp.activationFlash = Math.max(0, cp.activationFlash - dt * 1.4);
      }

      const bob = Math.sin(elapsed * 2.4 + i * 1.5) * 0.16;
      cp.crystalMesh.position.y = 3.2 + bob;
      cp.crystalMesh.rotation.y = elapsed * (cp.activated ? 2.6 : 1.1);
      const flashScale = 1 + cp.activationFlash * 0.48;
      cp.crystalMesh.scale.setScalar(flashScale);

      cp.ringMesh.position.y = 3.2 + bob;
      cp.ringMesh.rotation.x = elapsed * 1.3 + i;
      cp.ringMesh.rotation.y = -elapsed * (cp.activated ? 2.5 : 1.5);
      cp.ringMesh.scale.setScalar(1 + cp.activationFlash * 0.65);

      const pulse = 0.88 + Math.sin(elapsed * 3.0 + i) * 0.18;
      cp.light.intensity = (cp.activated ? 10.5 : 6.2) * pulse + cp.activationFlash * 10.0;

      const posAttr = cp.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let j = 0; j < posAttr.count; j++) {
        let py = posAttr.getY(j) + dt * (cp.activated ? 1.65 : 0.78);
        if (py > 4.2) py = 0.35;
        posAttr.setY(j, py);
      }
      posAttr.needsUpdate = true;
    }

    // 4. Animate Final Glowing Portal (swirling vortex, counter-rotating rings, orbiting particles)
    portal.vortexMat.uniforms.uTime.value = elapsed;
    portal.vortexMat.uniforms.uPulse.value = 1.06 + Math.sin(elapsed * 2.6) * 0.12;
    portal.outerRing.rotation.z = elapsed * 0.85;
    portal.outerRing.rotation.x = Math.sin(elapsed * 0.7) * 0.22;
    portal.innerRing.rotation.z = -elapsed * 1.55;
    portal.innerRing.rotation.y = Math.cos(elapsed * 0.9) * 0.18;

    portal.lightBlue.intensity = 12.0 + Math.sin(elapsed * 2.8) * 1.8;
    portal.lightPurple.intensity = 10.5 + Math.cos(elapsed * 2.3) * 1.6;

    const pAttr = portal.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
    const archCenterY = 3.35;
    for (let i = 0; i < pAttr.count; i++) {
      portal.particleAngles[i] += portal.particleSpeeds[i] * dt;
      const a = portal.particleAngles[i];
      const r = portal.particleRadii[i] + Math.sin(elapsed * 1.8 + i) * 0.18;
      pAttr.setXYZ(
        i,
        Math.cos(a) * r,
        archCenterY + Math.sin(a) * r,
        portal.particleDepths[i] + Math.cos(elapsed * 1.2 + i) * 0.16,
      );
    }
    pAttr.needsUpdate = true;

    // 5. Drifting moonlit mist motes
    const mAttr = mistParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < mAttr.count; i++) {
      mAttr.setY(i, mistBaseY[i] + Math.sin(elapsed * 0.85 + i * 0.6) * 0.35);
    }
    mAttr.needsUpdate = true;
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    platforms,
    rotators,
    checkpoints,
    portal,
    ladders: [],
    solidColliders,
    waterUniforms,
    mistParticles,
    mistBaseY,
    update,
    dispose,
  };
}
