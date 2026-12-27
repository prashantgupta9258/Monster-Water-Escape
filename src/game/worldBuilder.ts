import * as THREE from 'three';
import { LEVELS } from './levels';
import { mergeMeshesByMaterial } from './meshBatch';
import { GameParticleSystem } from './particles';
import { PlanarWaterReflector } from './planarReflection';
import {
  createLevelHdriEnvMap,
  createLevelSkyTexture,
  ProceduralTextureSet,
} from './textures';
import {
  CheckpointDef,
  LevelDefinition,
  LevelTheme,
  PlatformDef,
  PoolroomColumnDef,
  PortalDef,
  RotatingObstacleDef,
  RuntimeCheckpoint,
  RuntimeLadder,
  RuntimePlatform,
  RuntimePortal,
  RuntimeRotator,
  SolidCollider,
  WaterZoneConfig,
} from './types';

export interface WorldLightingRig {
  hemiLight: THREE.HemisphereLight;
  eveningSun: THREE.DirectionalLight;
  twilightRim: THREE.DirectionalLight;
  sunOffset: THREE.Vector3;
  fog: THREE.FogExp2;
  lastShadowSnapX: number;
  lastShadowSnapZ: number;
}

export function createWorldLightingRig(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  theme: LevelTheme,
  lowPowerGpu = isSoftwareGl,
): WorldLightingRig {
  const fog = new THREE.FogExp2(theme.fogColor, theme.fogDensity);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(
    theme.hemiSkyColor,
    theme.hemiGroundColor,
    theme.hemiIntensity,
  );
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const eveningSun = new THREE.DirectionalLight(theme.sunLightColor, theme.sunLightIntensity);
  const sunOffset = new THREE.Vector3(-42, 54, -56);
  eveningSun.position.copy(sunOffset);
  eveningSun.target.position.set(0, 10, 0);
  scene.add(eveningSun.target);
  if (!isSoftwareGl) {
    eveningSun.castShadow = true;
    const shadowRes = lowPowerGpu ? 1024 : 1536;
    eveningSun.shadow.mapSize.set(shadowRes, shadowRes);
    eveningSun.shadow.camera.near = 6;
    eveningSun.shadow.camera.far = 175;
    eveningSun.shadow.camera.left = -44;
    eveningSun.shadow.camera.right = 44;
    eveningSun.shadow.camera.top = 44;
    eveningSun.shadow.camera.bottom = -44;
    eveningSun.shadow.radius = 2.0;
    eveningSun.shadow.bias = -0.0004;
    eveningSun.shadow.normalBias = 0.025;
  }
  scene.add(eveningSun);

  const twilightRim = new THREE.DirectionalLight(theme.rimLightColor, theme.rimLightIntensity);
  twilightRim.position.set(48, 24, 52);
  scene.add(twilightRim);

  return {
    hemiLight,
    eveningSun,
    twilightRim,
    sunOffset,
    fog,
    lastShadowSnapX: Number.NaN,
    lastShadowSnapZ: Number.NaN,
  };
}

export function applyWorldAtmosphere(
  scene: THREE.Scene,
  lights: WorldLightingRig,
  theme: LevelTheme,
  skyTexture: THREE.CanvasTexture,
  envMap: THREE.Texture | null = null,
): void {
  scene.background = skyTexture;
  if (envMap) {
    scene.environment = envMap;
    scene.environmentIntensity = 1.05;
  }
  lights.fog.color.setHex(theme.fogColor);
  lights.fog.density = theme.fogDensity;
  if (scene.fog !== lights.fog) {
    scene.fog = lights.fog;
  }

  lights.hemiLight.color.setHex(theme.hemiSkyColor);
  lights.hemiLight.groundColor.setHex(theme.hemiGroundColor);
  lights.hemiLight.intensity = theme.hemiIntensity;

  lights.eveningSun.color.setHex(theme.sunLightColor);
  lights.eveningSun.intensity = theme.sunLightIntensity;

  lights.twilightRim.color.setHex(theme.rimLightColor);
  lights.twilightRim.intensity = theme.rimLightIntensity;

  lights.lastShadowSnapX = Number.NaN;
  lights.lastShadowSnapZ = Number.NaN;
}

export interface BuiltWorld {
  worldRoot: THREE.Group;
  skyTexture: THREE.CanvasTexture;
  envMap: THREE.Texture | null;
  platforms: RuntimePlatform[];
  rotators: RuntimeRotator[];
  checkpoints: RuntimeCheckpoint[];
  portal: RuntimePortal;
  ladders: RuntimeLadder[];
  solidColliders: SolidCollider[];
  waterUniforms: { uTime: { value: number } };
  particles: GameParticleSystem;
  reflector: PlanarWaterReflector;
  waterMesh: THREE.Mesh;
  renderReflection: (renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) => void;
  setReflectionEnabled: (enabled: boolean) => void;
  setVolumetricEnabled: (enabled: boolean) => void;
  updateShadowFocus: (x: number, z: number) => void;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Scales BoxGeometry UVs proportionally to world-space meters so every ancient temple
 * slab, pillar shaft, and narrow sky-bridge displays crisp, unstretched stonework.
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
 * Scales CylinderGeometry side UVs proportionally to circumference & height
 * so ancient fluted temple columns show crisp vertical fluting & stone drums.
 */
function createTempleCylinderGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments = 12,
): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const repeatU = Math.max(1, Math.round((2 * Math.PI * radiusBottom) / 7.5));
  const repeatV = Math.max(1, height / 9.5);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repeatU, uv.getY(i) * repeatV);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Animated deep-water ShaderMaterial integrated with Real-Time Planar Reflection,
 * wave-normal UV distortion, physically-based Schlick Fresnel mirror blending,
 * HDR sun specular glints, and exact exponential horizon fog.
 */
function createDeepGreenBlueWaterMaterial(
  waterUniforms: { uTime: { value: number } },
  theme: LevelTheme,
  reflector: PlanarWaterReflector,
  hasReflection: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: waterUniforms.uTime,
      uFogColor: { value: new THREE.Color(theme.fogColor) },
      uFogDensity: { value: theme.fogDensity },
      uSunDir: { value: new THREE.Vector3(-42, 54, -56).normalize() },
      uTroughColor: { value: new THREE.Vector3(...theme.waterTroughRgb) },
      uMidColor: { value: new THREE.Vector3(...theme.waterMidRgb) },
      uCrestColor: { value: new THREE.Vector3(...theme.waterCrestRgb) },
      uRippleColor: { value: new THREE.Vector3(...theme.waterRippleRgb) },
      uSpecColor: { value: new THREE.Vector3(...theme.waterSpecRgb) },
      uReflectionMap: { value: reflector.renderTarget.texture },
      uTextureMatrix: { value: reflector.textureMatrix },
      uHasReflection: { value: hasReflection ? 1.0 : 0.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform mat4 uTextureMatrix;

      varying vec3 vWorldPos;
      varying float vWaveHeight;
      varying float vFogDepth;
      varying vec4 vReflectCoord;

      void main() {
        vec4 wpInit = modelMatrix * vec4(position, 1.0);
        float t = uTime;
        float w1 = sin(wpInit.x * 0.22 + t * 1.1) * cos(wpInit.z * 0.2 + t * 0.9);
        float w2 = sin(wpInit.x * 0.48 - wpInit.z * 0.42 + t * 1.45);
        float waveH = w1 * 0.13 + w2 * 0.065;

        vec3 displaced = position;
        displaced.z += waveH;

        vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vWaveHeight = waveH;
        vFogDepth = -mvPosition.z;
        vReflectCoord = uTextureMatrix * worldPosition;

        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSunDir;
      uniform vec3 uTroughColor;
      uniform vec3 uMidColor;
      uniform vec3 uCrestColor;
      uniform vec3 uRippleColor;
      uniform vec3 uSpecColor;
      uniform sampler2D uReflectionMap;
      uniform float uHasReflection;

      varying vec3 vWorldPos;
      varying float vWaveHeight;
      varying float vFogDepth;
      varying vec4 vReflectCoord;

      void main() {
        float rA = sin(vWorldPos.x * 0.72 + vWorldPos.z * 0.58 + uTime * 1.3);
        float rB = cos(vWorldPos.x * 0.64 - vWorldPos.z * 0.88 - uTime * 1.0);
        float rC = sin(vWorldPos.x * 1.35 - vWorldPos.z * 1.12 + uTime * 1.85);
        float ripple = smoothstep(0.52, 0.95, rA * rB);

        float crestMix = clamp((vWaveHeight + 0.2) * 2.45, 0.0, 1.0);
        vec3 baseWater = mix(uTroughColor, uMidColor, smoothstep(0.0, 0.55, crestMix));
        baseWater = mix(baseWater, uCrestColor, smoothstep(0.52, 1.0, crestMix));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 approxNorm = normalize(vec3(rA * 0.12 + rC * 0.05, 1.0, rB * 0.12 - rC * 0.05));
        float ndotv = clamp(dot(approxNorm, viewDir), 0.0, 1.0);
        float fresnel = 0.06 + 0.82 * pow(1.0 - ndotv, 3.2);

        vec3 col = baseWater + uRippleColor * ripple;

        if (uHasReflection > 0.5 && vReflectCoord.w > 0.001) {
          vec2 reflUv = vReflectCoord.xy / vReflectCoord.w;
          reflUv += vec2(approxNorm.x, approxNorm.z) * 0.045;
          reflUv = clamp(reflUv, vec2(0.002), vec2(0.998));
          vec3 planarRefl = texture2D(uReflectionMap, reflUv).rgb;
          col = mix(col, planarRefl, fresnel * 0.74);
        } else {
          col = mix(col, uFogColor * 0.88, fresnel * 0.45);
        }

        vec3 halfVec = normalize(uSunDir + viewDir);
        float specTight = pow(max(dot(approxNorm, halfVec), 0.0), 64.0);
        float specBroad = pow(max(dot(approxNorm, halfVec), 0.0), 16.0);
        col += uSpecColor * (specTight * 1.45 + specBroad * 0.35);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
    depthWrite: true,
  });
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
 * Builds an ancient temple platform, stepping stone, narrow sky-beam, moving slab,
 * or elevated temple summit pillar with weathered light-beige / pale-brown / yellowish-gray stone.
 */
function buildFloatingPlatform(
  def: PlatformDef,
  pillarIndex: number,
  waterConfig: WaterZoneConfig,
  startYaw: number,
  shared: {
    stoneMat: THREE.Material;
    cobbleMat: THREE.Material;
    templePillarMats: THREE.Material[];
    templeTrimMat: THREE.Material;
    cragMat: THREE.Material;
    ironMat: THREE.Material;
    lanternGlowMat: THREE.Material;
    safeTrimMat: THREE.Material;
    postGeo: THREE.BoxGeometry;
    lanternCapGeo: THREE.BoxGeometry;
    lanternCoreGeo: THREE.OctahedronGeometry;
    slabGeoCache: Map<string, THREE.BoxGeometry>;
    rimGeoCache: Map<string, THREE.BoxGeometry>;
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
    def.kind === 'moving' ||
    def.tileTone === 'cream';
  const topMat = useLightStone ? shared.cobbleMat : shared.stoneMat;

  const slabHeight =
    def.safeFromMonster && def.position[1] <= 1.2
      ? Math.max(thickness, def.position[1] + 0.65)
      : thickness;

  if (def.shape === 'box') {
    const slabKey = `${sx.toFixed(2)}_${slabHeight.toFixed(2)}_${sz.toFixed(2)}`;
    let slabGeo = shared.slabGeoCache.get(slabKey);
    if (!slabGeo) {
      slabGeo = createWorldStoneBoxGeometry(sx, slabHeight, sz, 3.2);
      shared.slabGeoCache.set(slabKey, slabGeo);
      disposables.push(slabGeo);
    }
    const mainSlab = new THREE.Mesh(slabGeo, topMat);
    mainSlab.position.y = -slabHeight * 0.5;
    mainSlab.castShadow = !def.safeFromMonster;
    mainSlab.receiveShadow = true;
    group.add(mainSlab);

    // Carved ancient sandstone cornice rim around the top edge for crisp jump readability
    const rimKey = `${sx.toFixed(2)}_${sz.toFixed(2)}`;
    let rimGeo = shared.rimGeoCache.get(rimKey);
    if (!rimGeo) {
      rimGeo = new THREE.BoxGeometry(sx + 0.1, 0.16, sz + 0.1);
      shared.rimGeoCache.set(rimKey, rimGeo);
      disposables.push(rimGeo);
    }
    const rim = new THREE.Mesh(
      rimGeo,
      def.safeFromMonster && def.position[1] <= 1.2 ? shared.safeTrimMat : shared.templeTrimMat,
    );
    rim.position.y = -0.09;
    rim.receiveShadow = false;
    group.add(rim);

    // Old Temple Summit Pillar Shaft beneath elevated anchor platforms
    if (def.pillarBase) {
      const pillarMat = shared.templePillarMats[pillarIndex % shared.templePillarMats.length];
      const shaftTopY = -slabHeight;
      const shaftBottomY = waterConfig.floorY - def.position[1];
      const shaftH = Math.max(0.5, shaftTopY - shaftBottomY);
      const shaftW = sx * 0.78;
      const shaftD = sz * 0.78;

      const shaftGeo = createWorldStoneBoxGeometry(shaftW, shaftH, shaftD, 4.4);
      disposables.push(shaftGeo);
      const shaft = new THREE.Mesh(shaftGeo, pillarMat);
      shaft.position.y = shaftBottomY + shaftH * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      group.add(shaft);

      // Stepped classical temple capital collar directly under the summit platform
      const cap1Geo = new THREE.BoxGeometry(sx * 0.94, 0.42, sz * 0.94);
      const cap2Geo = new THREE.BoxGeometry(sx * 0.86, 0.34, sz * 0.86);
      disposables.push(cap1Geo, cap2Geo);
      const cap1 = new THREE.Mesh(cap1Geo, shared.templeTrimMat);
      cap1.position.y = shaftTopY - 0.21;
      group.add(cap1);
      const cap2 = new THREE.Mesh(cap2Geo, shared.cragMat);
      cap2.position.y = shaftTopY - 0.58;
      group.add(cap2);

      // Stepped temple base plinth emerging from the water
      const waterLocalY = waterConfig.surfaceY - def.position[1];
      const plinthH = 1.4 - waterConfig.floorY;
      const plinthGeo = new THREE.BoxGeometry(shaftW + 0.85, plinthH, shaftD + 0.85);
      const plinthTopGeo = new THREE.BoxGeometry(shaftW + 0.45, 0.45, shaftD + 0.45);
      disposables.push(plinthGeo, plinthTopGeo);
      const plinth = new THREE.Mesh(plinthGeo, shared.templeTrimMat);
      plinth.position.y = shaftBottomY + plinthH * 0.5;
      group.add(plinth);
      const plinthTop = new THREE.Mesh(plinthTopGeo, shared.cragMat);
      plinthTop.position.y = waterLocalY + 1.55;
      group.add(plinthTop);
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
  }

  // Moving platform signature: glowing warm/arcane edge trim & weathered bronze runners
  if (def.kind === 'moving') {
    const accent = def.accentColor ?? 0xf59e0b;
    const glowMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.75,
      roughness: 0.26,
      metalness: 0.3,
    });
    const stripGeo = new THREE.BoxGeometry(sx + 0.14, 0.11, sz + 0.14);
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

  // Starting platform directional guide chevrons oriented toward startYaw
  if (def.kind === 'start') {
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xd97706,
      emissiveIntensity: 1.75,
      roughness: 0.3,
      metalness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const wingGeo = new THREE.BoxGeometry(0.18, 0.03, 0.82);
    disposables.push(arrowMat, wingGeo);

    const arrowContainer = new THREE.Group();
    arrowContainer.rotation.y = startYaw;
    for (let i = 0; i < 3; i++) {
      const chevron = new THREE.Group();
      chevron.position.set(0, 0.02, -0.7 - i * 1.25);
      const wingL = new THREE.Mesh(wingGeo, arrowMat);
      wingL.position.set(-0.26, 0, 0.12);
      wingL.rotation.y = -Math.PI / 4;
      const wingR = new THREE.Mesh(wingGeo, arrowMat);
      wingR.position.set(0.26, 0, 0.12);
      wingR.rotation.y = Math.PI / 4;
      chevron.add(wingL, wingR);
      arrowContainer.add(chevron);
    }
    group.add(arrowContainer);
  }

  // Ancient evening temple stone brazier lanterns on key anchor sanctuaries
  if (def.hasLanterns && def.shape === 'box') {
    const lx = sx * 0.5 - 0.6;
    const lz = sz * 0.5 - 0.6;
    const forwardZ = Math.cos(startYaw) >= 0 ? -lz : lz;
    const corners: Array<[number, number]> =
      def.kind === 'start'
        ? [[-lx, forwardZ], [lx, forwardZ]]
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

  if (!def.moving) {
    group.updateMatrixWorld(true);
    group.traverse((obj) => {
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    });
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
 * Builds the 42 monumental OLD-TEMPLE style stone columns (light beige, pale brown,
 * and yellowish-gray weathered limestone) with stepped pedestals, fluted shafts,
 * carved stone collar bands, and classical temple capitals across the 8X basin.
 */
function buildOldTempleColumns(
  root: THREE.Group,
  columns: PoolroomColumnDef[],
  waterConfig: WaterZoneConfig,
  templePillarMats: THREE.Material[],
  templeTrimMat: THREE.Material,
  cragMat: THREE.Material,
  solidColliders: SolidCollider[],
  disposables: Array<{ dispose: () => void }>,
): void {
  const floorY = waterConfig.floorY;
  const columnsRoot = new THREE.Group();

  for (let idx = 0; idx < columns.length; idx++) {
    const col = columns[idx];
    const pillarMat = templePillarMats[idx % templePillarMats.length];
    const fullH = col.height - floorY;
    const centerY = floorY + fullH * 0.5;
    const colGroup = new THREE.Group();
    colGroup.position.set(col.x, 0, col.z);

    if (col.shape === 'box') {
      // Square carved old-temple stone pier
      const colGeo = createWorldStoneBoxGeometry(col.width, fullH, col.depth, 4.6);
      disposables.push(colGeo);
      const shaft = new THREE.Mesh(colGeo, pillarMat);
      shaft.position.y = centerY;
      shaft.castShadow = idx < 18;
      shaft.receiveShadow = true;
      colGroup.add(shaft);

      // Stepped classical ancient temple plinth base rising above the white water
      if (col.hasWaterPlinth) {
        const lowerPlinthH = 0.9 - floorY;
        const lowerPlinthGeo = createWorldStoneBoxGeometry(
          col.width + 1.3,
          lowerPlinthH,
          col.depth + 1.3,
          3.6,
        );
        const upperPlinthGeo = createWorldStoneBoxGeometry(
          col.width + 0.65,
          0.7,
          col.depth + 0.65,
          3.4,
        );
        disposables.push(lowerPlinthGeo, upperPlinthGeo);

        const lowerPlinth = new THREE.Mesh(lowerPlinthGeo, templeTrimMat);
        lowerPlinth.position.y = floorY + lowerPlinthH * 0.5;
        colGroup.add(lowerPlinth);

        const upperPlinth = new THREE.Mesh(upperPlinthGeo, cragMat);
        upperPlinth.position.y = 1.25;
        colGroup.add(upperPlinth);
      }

      // Carved horizontal temple collar bands & weathered upper temple capital abacus
      const bandGeo = new THREE.BoxGeometry(col.width + 0.42, 0.58, col.depth + 0.42);
      const capEchinusGeo = new THREE.BoxGeometry(col.width + 1.15, 0.95, col.depth + 1.15);
      const capAbacusGeo = new THREE.BoxGeometry(col.width + 1.85, 0.72, col.depth + 1.85);
      disposables.push(bandGeo, capEchinusGeo, capAbacusGeo);

      for (const bandY of [11.5, 23.0, 34.5]) {
        if (bandY < col.height - 4) {
          const band = new THREE.Mesh(bandGeo, templeTrimMat);
          band.position.y = bandY;
          colGroup.add(band);
        }
      }

      const echinus = new THREE.Mesh(capEchinusGeo, cragMat);
      echinus.position.y = col.height - 1.45;
      colGroup.add(echinus);

      const abacus = new THREE.Mesh(capAbacusGeo, templeTrimMat);
      abacus.position.y = col.height - 0.55;
      colGroup.add(abacus);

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
      // Round fluted classical old-temple column (slight entasis taper!)
      const colGeo = createTempleCylinderGeometry(col.width * 0.92, col.width, fullH, 12);
      disposables.push(colGeo);
      const shaft = new THREE.Mesh(colGeo, pillarMat);
      shaft.position.y = centerY;
      shaft.castShadow = idx < 18;
      shaft.receiveShadow = true;
      colGroup.add(shaft);

      // Stepped square pedestal + circular torus base molding rising from white water
      if (col.hasWaterPlinth) {
        const pedH = 0.85 - floorY;
        const pedW = col.width * 2.38;
        const pedGeo = createWorldStoneBoxGeometry(pedW, pedH, pedW, 3.6);
        const torusBaseGeo = new THREE.CylinderGeometry(
          col.width * 1.14,
          col.width * 1.24,
          0.68,
          12,
        );
        disposables.push(pedGeo, torusBaseGeo);

        const ped = new THREE.Mesh(pedGeo, templeTrimMat);
        ped.position.y = floorY + pedH * 0.5;
        colGroup.add(ped);

        const torusBase = new THREE.Mesh(torusBaseGeo, cragMat);
        torusBase.position.y = 1.18;
        colGroup.add(torusBase);
      }

      // Carved classical stone necking rings & flared Doric/temple capital with square abacus
      const ringGeo = new THREE.CylinderGeometry(
        col.width * 1.07,
        col.width * 1.07,
        0.52,
        12,
      );
      const echinusGeo = new THREE.CylinderGeometry(
        col.width * 1.32,
        col.width * 0.95,
        1.1,
        12,
      );
      const abacusGeo = new THREE.BoxGeometry(col.width * 2.75, 0.78, col.width * 2.75);
      disposables.push(ringGeo, echinusGeo, abacusGeo);

      for (const ringY of [13.0, 26.0]) {
        if (ringY < col.height - 5) {
          const ring = new THREE.Mesh(ringGeo, templeTrimMat);
          ring.position.y = ringY;
          colGroup.add(ring);
        }
      }

      const echinus = new THREE.Mesh(echinusGeo, cragMat);
      echinus.position.y = col.height - 1.5;
      colGroup.add(echinus);

      const abacus = new THREE.Mesh(abacusGeo, templeTrimMat);
      abacus.position.y = col.height - 0.58;
      colGroup.add(abacus);

      solidColliders.push({
        shape: 'cylinder',
        x: col.x,
        z: col.z,
        minY: floorY,
        maxY: col.height,
        radius: col.width,
      });
    }

    columnsRoot.add(colGroup);
  }

  // Merge all columns by material into ~6 static draw calls!
  mergeMeshesByMaterial(columnsRoot, disposables, { freezeMatrix: true });
  columnsRoot.matrixAutoUpdate = false;
  columnsRoot.updateMatrix();
  root.add(columnsRoot);
}

function buildRotatingObstacles(
  root: THREE.Group,
  rotatingObstacles: RotatingObstacleDef[],
  ironMat: THREE.Material,
  hazardMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>,
): RuntimeRotator[] {
  const result: RuntimeRotator[] = [];

  const tipGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xea580c,
    emissiveIntensity: 2.35,
    roughness: 0.25,
    metalness: 0.2,
  });
  const basePlinthGeo = new THREE.CylinderGeometry(0.54, 0.66, 0.32, 10);
  const crownGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 8);
  const beaconTopGeo = new THREE.OctahedronGeometry(0.2, 0);
  disposables.push(tipGlowMat, basePlinthGeo, crownGeo, beaconTopGeo);

  const staticBasesRoot = new THREE.Group();

  for (const def of rotatingObstacles) {
    const baseGroup = new THREE.Group();
    baseGroup.position.set(def.pivot[0], def.pivot[1], def.pivot[2]);

    const basePlinth = new THREE.Mesh(basePlinthGeo, ironMat);
    basePlinth.position.y = 0.16;
    basePlinth.castShadow = false;
    basePlinth.receiveShadow = true;
    baseGroup.add(basePlinth);

    const spindleGeo = new THREE.CylinderGeometry(0.28, 0.34, def.barHeightOffset + 0.42, 8);
    const beamGeo = new THREE.BoxGeometry(def.barLength, def.barRadius * 1.85, def.barRadius * 1.85);
    const capGeo = new THREE.CylinderGeometry(def.barRadius * 1.12, def.barRadius * 1.12, 0.24, 8);
    const tipGeo = new THREE.OctahedronGeometry(def.barRadius * 0.88, 0);
    disposables.push(spindleGeo, beamGeo, capGeo, tipGeo);

    const spindle = new THREE.Mesh(spindleGeo, ironMat);
    spindle.position.y = (def.barHeightOffset + 0.42) * 0.5;
    spindle.castShadow = false;
    baseGroup.add(spindle);
    staticBasesRoot.add(baseGroup);

    const spinner = new THREE.Group();
    spinner.position.set(def.pivot[0], def.pivot[1] + def.barHeightOffset, def.pivot[2]);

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

    // Collapse 10+ child meshes per rotator spinner into ~3 merged meshes!
    mergeMeshesByMaterial(spinner, disposables);
    spinner.rotation.y = def.initialAngle ?? 0;
    root.add(spinner);

    result.push({
      def,
      group: spinner,
      angle: def.initialAngle ?? 0,
    });
  }

  mergeMeshesByMaterial(staticBasesRoot, disposables, { freezeMatrix: true });
  staticBasesRoot.matrixAutoUpdate = false;
  staticBasesRoot.updateMatrix();
  root.add(staticBasesRoot);

  return result;
}

function buildCheckpoints(
  root: THREE.Group,
  checkpointsDef: CheckpointDef[],
  cobbleMat: THREE.Material,
  ironMat: THREE.Material,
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

  for (const def of checkpointsDef) {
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
      emissiveIntensity: 2.6,
      roughness: 0.12,
      metalness: 0.2,
    });
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    crystalMesh.position.set(obX, 3.2, obZ);
    group.add(crystalMesh);

    const ringMesh = new THREE.Mesh(ringGeo, crystalMat);
    ringMesh.position.set(obX, 3.2, obZ);
    group.add(ringMesh);

    const haloMat = new THREE.SpriteMaterial({
      map: glowSprite,
      color: def.glowColor,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(obX, 3.2, obZ);
    halo.scale.set(3.4, 3.4, 1);
    group.add(halo);

    const moteCount = 14;
    const positions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = (i / moteCount) * Math.PI * 2;
      const r = 0.6 + (i % 4) * 0.26;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.45 + (i / moteCount) * 3.3;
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

    disposables.push(padMat, crystalMat, haloMat, pGeo, pMat);
    root.add(group);

    result.push({
      def,
      group,
      ringMesh,
      crystalMesh,
      padMat,
      crystalMat,
      particles,
      activated: false,
      activationFlash: 0,
    });
  }

  return result;
}

function buildFinalPortal(
  root: THREE.Group,
  def: PortalDef,
  cobbleMat: THREE.Material,
  ironMat: THREE.Material,
  glowSprite: THREE.CanvasTexture,
  solidColliders: SolidCollider[],
  disposables: Array<{ dispose: () => void }>,
): RuntimePortal {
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

  const particleCount = 64;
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
    const angle = (i / particleCount) * Math.PI * 2;
    const radius = 1.55 + (i % 7) * 0.3;
    const depth = ((i % 5) - 2) * 0.3;
    particleAngles[i] = angle;
    particleRadii[i] = radius;
    particleSpeeds[i] = 0.7;
    particleDepths[i] = depth;

    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = Math.sin(angle) * radius;
    positions[i * 3 + 2] = depth;

    cTemp.copy(cBlue).lerp(cPurple, i / particleCount);
    colors[i * 3] = cTemp.r;
    colors[i * 3 + 1] = cTemp.g;
    colors[i * 3 + 2] = cTemp.b;
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.42,
    map: glowSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(pGeo, pMat);
  particles.position.y = archCenterY;
  group.add(particles);

  disposables.push(vortexMat, pGeo, pMat);

  const lightBlue = new THREE.PointLight(0x6366f1, 16.0, 42, 1.35);
  lightBlue.position.set(0, archCenterY, 1.2);
  group.add(lightBlue);

  root.add(group);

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
    entered: false,
  };
}

/**
 * Builds Volumetric Sun God-Ray Shafts & Low-Lying Volumetric Basin Height-Fog
 * using custom GLSL Fresnel-softened additive shaders and animated procedural mist.
 */
function buildVolumetricAtmosphere(
  root: THREE.Group,
  level: LevelDefinition,
  sunOffset: THREE.Vector3,
  isSoftwareGl: boolean,
  lowPowerGpu: boolean,
  disposables: Array<{ dispose: () => void }>,
): { volumetricTimeUniform: { value: number }; volumetricGroup: THREE.Group } {
  const volumetricTimeUniform = { value: 0 };
  const volumetricGroup = new THREE.Group();
  const theme = level.theme;
  const surfaceY = level.waterConfig.surfaceY;

  // 1. Volumetric Light Shafts descending from the sun direction through temple colonnade
  const shaftGeo = new THREE.CylinderGeometry(1.8, 11.5, 68, 12, 1, true);
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: volumetricTimeUniform,
      uColor: { value: new THREE.Color(theme.sunLightColor) },
      uIntensity: { value: level.id === 2 ? 0.16 : 0.22 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 V = normalize(vViewPos);
        vec3 N = normalize(vNormalView);
        float edgeFade = pow(abs(dot(N, V)), 1.75);
        float vertFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        float streak = 0.65 + 0.35 * sin(vUv.x * 18.8495 + uTime * 0.45) * cos(vUv.y * 8.0 - uTime * 0.3);
        float alpha = edgeFade * vertFade * streak * uIntensity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * (1.15 + streak * 0.3), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(shaftGeo, shaftMat);

  const sunDir = sunOffset.clone().normalize();
  const upVec = new THREE.Vector3(0, 1, 0);
  const beamQuat = new THREE.Quaternion().setFromUnitVectors(upVec, sunDir);

  const shaftCount = isSoftwareGl ? 5 : lowPowerGpu ? 6 : 8;
  for (let i = 0; i < shaftCount; i++) {
    const angle = (i / shaftCount) * Math.PI * 2 + 0.35;
    const dist = 24 + (i % 3) * 28;
    const mesh = new THREE.Mesh(shaftGeo, shaftMat);
    mesh.position.set(
      Math.cos(angle) * dist + (i % 2 === 0 ? 6 : -6),
      surfaceY + 28,
      Math.sin(angle) * dist + 14,
    );
    mesh.quaternion.copy(beamQuat);
    const s = 0.88 + (i % 4) * 0.22;
    mesh.scale.set(s, 1.0, s);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    volumetricGroup.add(mesh);
  }

  // 2. Single fast Low-Lying Volumetric Basin Height-Fog Layer hovering over the water
  const mistPlaneGeo = new THREE.PlaneGeometry(340, 340, 1, 1);
  mistPlaneGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: volumetricTimeUniform,
      uColor: { value: new THREE.Color(theme.mistColor) },
      uOpacity: { value: Math.min(0.36, theme.mistOpacity * 1.15) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying float vDist;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mvp = viewMatrix * wp;
        vWorldPos = wp.xyz;
        vDist = -mvp.z;
        gl_Position = projectionMatrix * mvp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vec2 p1 = vWorldPos.xz * 0.036 + vec2(uTime * 0.05, uTime * 0.03);
        vec2 p2 = vWorldPos.xz * 0.068 - vec2(uTime * 0.04, -uTime * 0.045);
        float w1 = sin(p1.x) * cos(p1.y) * 0.5 + 0.5;
        float w2 = sin(p2.x + p2.y * 0.7) * cos(p2.y - p2.x * 0.6) * 0.5 + 0.5;
        float wisps = smoothstep(0.28, 0.86, w1 * 0.6 + w2 * 0.4);
        float nearFade = smoothstep(5.0, 26.0, vDist);
        float farFade = 1.0 - smoothstep(105.0, 165.0, vDist);
        float alpha = wisps * nearFade * farFade * uOpacity;
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  disposables.push(mistPlaneGeo, mistMat);

  const mistLayer = new THREE.Mesh(mistPlaneGeo, mistMat);
  mistLayer.position.y = surfaceY + 0.85;
  mistLayer.matrixAutoUpdate = false;
  mistLayer.updateMatrix();
  volumetricGroup.add(mistLayer);

  root.add(volumetricGroup);
  return { volumetricTimeUniform, volumetricGroup };
}

/**
 * Step 8: Procedural Instancing — Scatters weathered fallen temple drum fragments,
 * carved ruins boulders, and level-themed crystalline/basalt perimeter spires via
 * THREE.InstancedMesh with per-instance color variation & computeBoundingSphere().
 */
function buildProceduralInstancedProps(
  root: THREE.Group,
  level: LevelDefinition,
  stoneMat: THREE.Material,
  cragMat: THREE.Material,
  lowPowerGpu: boolean,
  disposables: Array<{ dispose: () => void }>,
): void {
  const surfaceY = level.waterConfig.surfaceY;
  const bounds = level.waterConfig.monsterPatrolBounds;
  let seed = 7717 + level.id * 419;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Avoid placing props directly inside platforms or columns
  const isClearSpot = (x: number, z: number, minPad: number): boolean => {
    for (let i = 0; i < level.platforms.length; i++) {
      const p = level.platforms[i];
      if (p.position[1] > 4.5) continue;
      const hx = p.size[0] * 0.5 + minPad;
      const hz = p.size[2] * 0.5 + minPad;
      if (Math.abs(x - p.position[0]) < hx && Math.abs(z - p.position[2]) < hz) {
        return false;
      }
    }
    for (let i = 0; i < level.columns.length; i++) {
      const c = level.columns[i];
      const hw = c.width * 0.7 + minPad;
      if (Math.abs(x - c.x) < hw && Math.abs(z - c.z) < hw) {
        return false;
      }
    }
    return true;
  };

  // 1. Instanced Weathered Fallen Temple Drum Fragments & Sandstone Boulders
  const drumGeo = new THREE.CylinderGeometry(1.0, 1.15, 1.1, 8);
  const drumCount = 135;
  const drumInst = new THREE.InstancedMesh(drumGeo, stoneMat, drumCount);
  drumInst.castShadow = false;
  drumInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color(level.theme.stoneTint);
  const tintColor = new THREE.Color();

  let placedDrums = 0;
  for (let attempt = 0; attempt < 480 && placedDrums < drumCount; attempt++) {
    // Concentrate gracefully near column bases & outer temple basin rings
    const col = level.columns[attempt % level.columns.length];
    const nearCol = attempt % 3 !== 0 && col;
    const x = nearCol
      ? col.x + (rand() - 0.5) * 22
      : THREE.MathUtils.lerp(bounds.minX + 6, bounds.maxX - 6, rand());
    const z = nearCol
      ? col.z + (rand() - 0.5) * 22
      : THREE.MathUtils.lerp(bounds.minZ + 6, bounds.maxZ - 6, rand());

    if (!isClearSpot(x, z, 3.2)) continue;

    const sXZ = 0.75 + rand() * 1.45;
    const sY = 0.45 + rand() * 1.15;
    dummy.position.set(x, surfaceY - 0.12 + sY * 0.28, z);
    dummy.rotation.set((rand() - 0.5) * 0.42, rand() * Math.PI * 2, (rand() - 0.5) * 0.42);
    dummy.scale.set(sXZ, sY, sXZ);
    dummy.updateMatrix();
    drumInst.setMatrixAt(placedDrums, dummy.matrix);

    tintColor.copy(baseColor).offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.12);
    drumInst.setColorAt(placedDrums, tintColor);
    placedDrums++;
  }
  drumInst.count = placedDrums;
  drumInst.instanceMatrix.needsUpdate = true;
  if (drumInst.instanceColor) drumInst.instanceColor.needsUpdate = true;
  drumInst.computeBoundingSphere();
  drumInst.matrixAutoUpdate = false;
  drumInst.updateMatrix();
  root.add(drumInst);
  disposables.push(drumGeo, drumInst);

  // 2. Instanced Emergent Basalt / Crystal / Obelisk Spires around outer basin perimeter
  const spireGeo = new THREE.ConeGeometry(0.95, 4.2, level.id === 4 ? 6 : 5);
  const spireCount = 110;
  const spireMat =
    level.id === 4
      ? new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 1.35,
          roughness: 0.22,
          metalness: 0.35,
        })
      : level.id === 3
        ? new THREE.MeshStandardMaterial({
            color: 0x5c3a2e,
            emissive: 0x9a3412,
            emissiveIntensity: 0.65,
            roughness: 0.72,
            metalness: 0.2,
          })
        : cragMat;

  const spireInst = new THREE.InstancedMesh(spireGeo, spireMat, spireCount);
  spireInst.castShadow = false;
  spireInst.receiveShadow = !lowPowerGpu;

  let placedSpires = 0;
  for (let attempt = 0; attempt < 420 && placedSpires < spireCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const dist = 56 + rand() * 125;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (
      Math.abs(x) > bounds.maxX - 4 ||
      Math.abs(z) > bounds.maxZ - 4 ||
      !isClearSpot(x, z, 3.6)
    ) {
      continue;
    }

    const sW = 0.65 + rand() * 1.1;
    const sH = 0.6 + rand() * 1.55;
    dummy.position.set(x, surfaceY + sH * 1.15 - 0.8, z);
    dummy.rotation.set((rand() - 0.5) * 0.32, rand() * Math.PI * 2, (rand() - 0.5) * 0.32);
    dummy.scale.set(sW, sH, sW);
    dummy.updateMatrix();
    spireInst.setMatrixAt(placedSpires, dummy.matrix);

    const tone = 0.8 + rand() * 0.36;
    tintColor.setRGB(tone, tone, tone);
    spireInst.setColorAt(placedSpires, tintColor);
    placedSpires++;
  }
  spireInst.count = placedSpires;
  spireInst.instanceMatrix.needsUpdate = true;
  if (spireInst.instanceColor) spireInst.instanceColor.needsUpdate = true;
  spireInst.computeBoundingSphere();
  spireInst.matrixAutoUpdate = false;
  spireInst.updateMatrix();
  root.add(spireInst);
  disposables.push(spireGeo, spireInst);
  if (spireMat !== cragMat) {
    disposables.push(spireMat);
  }
}

export function buildHorrorObbyWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  level: LevelDefinition = LEVELS[0],
  sharedLights?: WorldLightingRig,
  renderer?: THREE.WebGLRenderer,
  lowPowerGpu = isSoftwareGl,
): BuiltWorld {
  const disposables: Array<{ dispose: () => void }> = [];
  const solidColliders: SolidCollider[] = [];
  const worldRoot = new THREE.Group();
  scene.add(worldRoot);

  const theme = level.theme;
  const waterConfig = level.waterConfig;

  // === 1. LEVEL-THEMED ATMOSPHERE SKY, HDRI IBL & FOG ===
  const levelSkyTex = createLevelSkyTexture(theme, isSoftwareGl);
  disposables.push(levelSkyTex);

  let levelEnvMap: THREE.Texture | null = null;
  if (renderer) {
    levelEnvMap = createLevelHdriEnvMap(renderer, theme, isSoftwareGl);
    disposables.push(levelEnvMap);
  }

  // === 2. LEVEL-THEMED LIGHTING RIG ===
  const activeLights = sharedLights ?? createWorldLightingRig(scene, isSoftwareGl, theme);
  applyWorldAtmosphere(scene, activeLights, theme, levelSkyTex, levelEnvMap);
  const eveningSun = activeLights.eveningSun;
  const sunOffset = activeLights.sunOffset;

  // === 3. FULL PBR LEVEL-THEMED MATERIALS (Albedo + Normal + Roughness + HDRI IBL) ===
  const stoneMat = new THREE.MeshStandardMaterial({
    color: theme.stoneTint,
    map: textures.stoneAlbedo,
    normalMap: textures.stoneNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.stoneRoughness,
    roughness: 0.9,
    metalness: 0.04,
    envMapIntensity: 0.85,
  });

  const cobbleMat = new THREE.MeshStandardMaterial({
    color: theme.cobbleTint,
    map: textures.cobbleAlbedo,
    normalMap: textures.cobbleNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: textures.cobbleRoughness,
    roughness: 0.84,
    metalness: 0.06,
    envMapIntensity: 0.92,
  });

  const templeBeigeMat = new THREE.MeshStandardMaterial({
    color: theme.pillarTints[0],
    map: textures.templePillarAlbedo,
    normalMap: textures.templePillarNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.templePillarRoughness,
    roughness: 0.85,
    metalness: 0.05,
    envMapIntensity: 0.9,
  });

  const templePaleBrownMat = new THREE.MeshStandardMaterial({
    color: theme.pillarTints[1],
    map: textures.templePillarAlbedo,
    normalMap: textures.templePillarNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.templePillarRoughness,
    roughness: 0.86,
    metalness: 0.05,
    envMapIntensity: 0.9,
  });

  const templeYellowGrayMat = new THREE.MeshStandardMaterial({
    color: theme.pillarTints[2],
    map: textures.templePillarAlbedo,
    normalMap: textures.templePillarNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.templePillarRoughness,
    roughness: 0.87,
    metalness: 0.05,
    envMapIntensity: 0.9,
  });

  const templePillarMats: THREE.Material[] = [
    templeBeigeMat,
    templePaleBrownMat,
    templeYellowGrayMat,
  ];

  const templeTrimMat = new THREE.MeshStandardMaterial({
    color: theme.trimTint,
    map: textures.cobbleAlbedo,
    normalMap: textures.cobbleNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.76,
    metalness: 0.08,
    envMapIntensity: 0.95,
  });

  const cragMat = new THREE.MeshStandardMaterial({
    color: theme.cragTint,
    map: textures.cragAlbedo,
    normalMap: textures.cragNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: textures.cragRoughness,
    roughness: 0.94,
    metalness: 0.03,
    envMapIntensity: 0.8,
  });

  const ironMat =
    isSoftwareGl || lowPowerGpu
      ? new THREE.MeshStandardMaterial({
          color: 0x4e4238,
          normalMap: textures.ironNormal,
          roughnessMap: textures.ironRoughness,
          roughness: 0.36,
          metalness: 0.82,
          envMapIntensity: 1.15,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x4e4238,
          normalMap: textures.ironNormal,
          roughnessMap: textures.ironRoughness,
          roughness: 0.34,
          metalness: 0.86,
          clearcoat: 0.25,
          clearcoatRoughness: 0.35,
          anisotropy: 0.45,
          envMapIntensity: 1.25,
        });

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    map: textures.hazardBeamAlbedo,
    normalMap: textures.hazardBeamNormal,
    roughnessMap: textures.hazardBeamRoughness,
    roughness: 0.36,
    metalness: 0.52,
    emissive: 0x3b1204,
    emissiveIntensity: 0.42,
    envMapIntensity: 1.15,
  });

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: theme.lanternColor,
    emissive: theme.lanternColor,
    emissiveIntensity: 3.1,
    roughness: 0.2,
    metalness: 0.1,
  });

  const safeTrimMat = new THREE.MeshStandardMaterial({
    color: theme.safeTrimColor,
    emissive: theme.safeTrimEmissive,
    emissiveIntensity: 0.62,
    roughness: 0.55,
    metalness: 0.18,
  });

  const postGeo = new THREE.BoxGeometry(0.32, 1.3, 0.32);
  const lanternCapGeo = new THREE.BoxGeometry(0.46, 0.14, 0.46);
  const lanternCoreGeo = new THREE.OctahedronGeometry(0.19, 0);

  disposables.push(
    stoneMat,
    cobbleMat,
    templeBeigeMat,
    templePaleBrownMat,
    templeYellowGrayMat,
    templeTrimMat,
    cragMat,
    ironMat,
    hazardMat,
    lanternGlowMat,
    safeTrimMat,
    postGeo,
    lanternCapGeo,
    lanternCoreGeo,
  );

  // === 4. REAL-TIME PLANAR REFLECTION + ANIMATED THEMED WATER ===
  const waterUniforms = { uTime: { value: 0 } };
  const reflectorRes = isSoftwareGl ? 128 : lowPowerGpu ? 256 : 384;
  const reflector = new PlanarWaterReflector(waterConfig.surfaceY, reflectorRes);
  reflector.enabled = !isSoftwareGl;
  disposables.push(reflector);

  const waterSegs = isSoftwareGl ? 16 : lowPowerGpu ? 22 : 30;
  const waterGeo = new THREE.PlaneGeometry(waterConfig.extent, waterConfig.extent, waterSegs, waterSegs);
  const waterMat = createDeepGreenBlueWaterMaterial(
    waterUniforms,
    theme,
    reflector,
    !isSoftwareGl,
  );
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = waterConfig.surfaceY;
  waterMesh.receiveShadow = false;
  waterMesh.matrixAutoUpdate = false;
  waterMesh.updateMatrix();
  worldRoot.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // === 5. MONUMENTAL LEVEL COLUMNS ===
  buildOldTempleColumns(
    worldRoot,
    level.columns,
    waterConfig,
    templePillarMats,
    templeTrimMat,
    cragMat,
    solidColliders,
    disposables,
  );

  // === 6. LEVEL PARKOUR PLATFORMS ===
  const platforms: RuntimePlatform[] = [];
  const sharedPlatformAssets = {
    stoneMat,
    cobbleMat,
    templePillarMats,
    templeTrimMat,
    cragMat,
    ironMat,
    lanternGlowMat,
    safeTrimMat,
    postGeo,
    lanternCapGeo,
    lanternCoreGeo,
    slabGeoCache: new Map<string, THREE.BoxGeometry>(),
    rimGeoCache: new Map<string, THREE.BoxGeometry>(),
  };

  let pillarIdx = 0;
  const instancedWarmDefs: PlatformDef[] = [];
  const instancedCreamDefs: PlatformDef[] = [];
  const instancedAllDefs: PlatformDef[] = [];
  const staticCourseRoot = new THREE.Group();

  for (const def of level.platforms) {
    const canInstance =
      def.safeFromMonster &&
      def.shape === 'box' &&
      def.position[1] <= 1.2 &&
      !def.pillarBase &&
      !def.moving &&
      !def.hasLanterns &&
      !def.rotationY &&
      !def.hasCragUnderside;

    if (canInstance) {
      const [sx, thickness, sz] = def.size;
      const slabHeight = Math.max(thickness, def.position[1] + 0.65);
      const placeholderGroup = new THREE.Group();
      placeholderGroup.position.set(def.position[0], def.position[1], def.position[2]);
      placeholderGroup.matrixAutoUpdate = false;
      placeholderGroup.updateMatrix();

      platforms.push({
        def,
        group: placeholderGroup,
        basePos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
        currentPos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
        deltaPos: new THREE.Vector3(),
        halfWidth: sx * 0.5,
        halfDepth: sz * 0.5,
        thickness: slabHeight,
        radius: sx,
      });

      instancedAllDefs.push(def);
      if (def.tileTone === 'cream') {
        instancedCreamDefs.push(def);
      } else {
        instancedWarmDefs.push(def);
      }
      continue;
    }

    const built = buildFloatingPlatform(
      def,
      pillarIdx++,
      waterConfig,
      level.startSpawn.yaw,
      sharedPlatformAssets,
      disposables,
    );
    if (!def.moving) {
      staticCourseRoot.add(built.group);
    } else {
      mergeMeshesByMaterial(built.group, disposables);
      worldRoot.add(built.group);
    }
    platforms.push(built);
    if (def.pillarBase && def.shape === 'box') {
      solidColliders.push({
        shape: 'box',
        x: def.position[0],
        z: def.position[2],
        minY: waterConfig.floorY,
        maxY: def.position[1] - def.size[1] - 0.05,
        halfWidth: def.size[0] * 0.43,
        halfDepth: def.size[2] * 0.43,
      });
    }
  }

  mergeMeshesByMaterial(staticCourseRoot, disposables, { freezeMatrix: true });
  staticCourseRoot.matrixAutoUpdate = false;
  staticCourseRoot.updateMatrix();
  worldRoot.add(staticCourseRoot);

  // Render all water refuge platforms in ONLY 3 GPU draw calls via InstancedMesh!
  if (instancedAllDefs.length > 0) {
    const unitSlabGeo = createWorldStoneBoxGeometry(1, 1, 1, 0.72);
    const unitRimGeo = new THREE.BoxGeometry(1, 1, 1);
    disposables.push(unitSlabGeo, unitRimGeo);

    const dummy = new THREE.Object3D();

    const buildSlabBatch = (defs: PlatformDef[], mat: THREE.Material) => {
      if (defs.length === 0) return;
      const inst = new THREE.InstancedMesh(unitSlabGeo, mat, defs.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      for (let i = 0; i < defs.length; i++) {
        const d = defs[i];
        const [sx, thickness, sz] = d.size;
        const slabHeight = Math.max(thickness, d.position[1] + 0.65);
        dummy.position.set(d.position[0], d.position[1] - slabHeight * 0.5, d.position[2]);
        dummy.scale.set(sx, slabHeight, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.matrixAutoUpdate = false;
      inst.updateMatrix();
      worldRoot.add(inst);
      disposables.push(inst);
    };

    buildSlabBatch(instancedWarmDefs, stoneMat);
    buildSlabBatch(instancedCreamDefs, cobbleMat);

    const rimInst = new THREE.InstancedMesh(unitRimGeo, safeTrimMat, instancedAllDefs.length);
    rimInst.castShadow = false;
    rimInst.receiveShadow = false;
    for (let i = 0; i < instancedAllDefs.length; i++) {
      const d = instancedAllDefs[i];
      const [sx, , sz] = d.size;
      dummy.position.set(d.position[0], d.position[1] - 0.09, d.position[2]);
      dummy.scale.set(sx + 0.1, 0.16, sz + 0.1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      rimInst.setMatrixAt(i, dummy.matrix);
    }
    rimInst.instanceMatrix.needsUpdate = true;
    rimInst.matrixAutoUpdate = false;
    rimInst.updateMatrix();
    worldRoot.add(rimInst);
    disposables.push(rimInst);
  }

  // === 7. ROTATING OBSTACLES ===
  const rotators = buildRotatingObstacles(
    worldRoot,
    level.rotatingObstacles,
    ironMat,
    hazardMat,
    disposables,
  );

  // === 8. GLOWING CHECKPOINTS ===
  const checkpoints = buildCheckpoints(
    worldRoot,
    level.checkpoints,
    cobbleMat,
    ironMat,
    textures.glowSprite,
    solidColliders,
    disposables,
  );

  // === 9. FINAL GLOWING ESCAPE PORTAL ===
  const portal = buildFinalPortal(
    worldRoot,
    level.portal,
    cobbleMat,
    ironMat,
    textures.glowSprite,
    solidColliders,
    disposables,
  );

  // === 10. PROCEDURAL INSTANCED ENVIRONMENTAL PROPS ===
  buildProceduralInstancedProps(worldRoot, level, stoneMat, cragMat, lowPowerGpu, disposables);

  // === 11. VOLUMETRIC FOG LAYER & GOD-RAY LIGHT SHAFTS ===
  const { volumetricTimeUniform, volumetricGroup } = buildVolumetricAtmosphere(
    worldRoot,
    level,
    sunOffset,
    isSoftwareGl,
    lowPowerGpu,
    disposables,
  );

  // === 12. DUAL-LAYER GPU & BURST PARTICLE SYSTEM ===
  const particles = new GameParticleSystem(
    textures.glowSprite,
    theme,
    level.id,
    isSoftwareGl || lowPowerGpu,
  );
  worldRoot.add(particles.group);
  disposables.push(particles);

  const reflectionSkipObjects: THREE.Object3D[] = [volumetricGroup, particles.group];
  const reflectionInterval = lowPowerGpu ? 4 : 3;

  // Pre-filter moving platforms so per-frame update iterates only ~16 slabs instead of ~796
  const movingPlatformsList: RuntimePlatform[] = [];
  for (let i = 0; i < platforms.length; i++) {
    if (platforms[i].def.moving) {
      movingPlatformsList.push(platforms[i]);
    }
  }

  // Keep directional shadow frustum centered near the player across the huge 8X arena
  const updateShadowFocus = (x: number, z: number) => {
    if (!eveningSun.castShadow) return;
    const snapX = Math.round(x / 4) * 4;
    const snapZ = Math.round(z / 4) * 4;
    if (snapX === activeLights.lastShadowSnapX && snapZ === activeLights.lastShadowSnapZ) return;
    activeLights.lastShadowSnapX = snapX;
    activeLights.lastShadowSnapZ = snapZ;
    eveningSun.target.position.set(snapX, 12, snapZ);
    eveningSun.position.set(snapX + sunOffset.x, sunOffset.y, snapZ + sunOffset.z);
  };

  const renderReflection = (
    activeRenderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
  ) => {
    reflector.render(
      activeRenderer,
      scene,
      camera,
      waterMesh,
      reflectionSkipObjects,
      reflectionInterval,
    );
  };

  const setReflectionEnabled = (enabled: boolean) => {
    const active = enabled && !isSoftwareGl;
    reflector.enabled = active;
    if (active) reflector.invalidate();
    waterMat.uniforms.uHasReflection.value = active ? 1.0 : 0.0;
  };

  const setVolumetricEnabled = (enabled: boolean) => {
    volumetricGroup.visible = enabled;
  };

  // Per-frame animation loop (zero per-frame GC allocations & zero GPU buffer re-uploads)
  const update = (elapsed: number, dt: number) => {
    waterUniforms.uTime.value = elapsed;
    volumetricTimeUniform.value = elapsed;

    // 1. Animate moving platforms & record frame deltas
    for (let i = 0; i < movingPlatformsList.length; i++) {
      const p = movingPlatformsList[i];
      const m = p.def.moving!;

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

    // 3. Animate glowing checkpoints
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

      cp.particles.rotation.y = elapsed * (cp.activated ? 1.4 : 0.65);
      cp.particles.position.y = Math.sin(elapsed * 1.9 + i) * 0.18;
    }

    // 4. Animate Final Glowing Portal
    portal.vortexMat.uniforms.uTime.value = elapsed;
    portal.vortexMat.uniforms.uPulse.value = 1.06 + Math.sin(elapsed * 2.6) * 0.12;
    portal.outerRing.rotation.z = elapsed * 0.85;
    portal.outerRing.rotation.x = Math.sin(elapsed * 0.7) * 0.22;
    portal.innerRing.rotation.z = -elapsed * 1.55;
    portal.innerRing.rotation.y = Math.cos(elapsed * 0.9) * 0.18;
    portal.lightBlue.intensity = 15.0 + Math.sin(elapsed * 2.8) * 2.2;
    portal.particles.rotation.z = elapsed * 0.72;
    portal.particles.rotation.y = Math.sin(elapsed * 0.85) * 0.22;

    // 5. Update Dual-Layer Particle System (GPU ambient + pooled dynamic bursts)
    particles.update(elapsed, dt);
  };

  const dispose = () => {
    worldRoot.removeFromParent();
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    worldRoot,
    skyTexture: levelSkyTex,
    envMap: levelEnvMap,
    platforms,
    rotators,
    checkpoints,
    portal,
    ladders: [],
    solidColliders,
    waterUniforms,
    particles,
    reflector,
    waterMesh,
    renderReflection,
    setReflectionEnabled,
    setVolumetricEnabled,
    updateShadowFocus,
    update,
    dispose,
  };
}
