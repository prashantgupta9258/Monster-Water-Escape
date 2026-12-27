import * as THREE from 'three';
import { GameAudio } from './audio';
import { LEVELS } from './levels';
import { MonsterUpdateContext, WaterMonster } from './monster';
import { createPlayerRig, PlayerRig } from './playerModel';
import { WorldPostProcessing } from './postprocessing';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  CameraMode,
  FutureIntegrationHooks,
  GameOverReason,
  GameOverSummary,
  GameScreen,
  HudSnapshot,
  LevelDefinition,
  MonsterState,
  RuntimeLadder,
  RuntimePlatform,
  VictorySummary,
} from './types';
import {
  applyWorldAtmosphere,
  buildHorrorObbyWorld,
  BuiltWorld,
  createWorldLightingRig,
  WorldLightingRig,
} from './worldBuilder';

interface CachedLevelWorld {
  world: BuiltWorld;
  staticPlatforms: RuntimePlatform[];
  movingPlatforms: RuntimePlatform[];
  staticPlatformGrid: Map<number, number[]>;
  staticPlatformStamps: Uint32Array;
}

const PLAYER_RADIUS = 0.44;
const PLAYER_HEIGHT = 1.85;
const MOVE_SPEED = 8.8;
const WATER_MOVE_SPEED = 5.0;
const JUMP_VELOCITY = 11.6;
const DOUBLE_JUMP_VELOCITY = JUMP_VELOCITY * 0.96;
const MAX_AIR_JUMPS = 1;
const GRAVITY = 28.5;
const COYOTE_TIME = 0.13;
const JUMP_BUFFER_TIME = 0.13;
const FLY_SPEED = 14.5;
const FLY_VERTICAL_SPEED = 11.0;
export const MAX_PLAYER_LIVES = 5;
export const GAME_TIME_LIMIT_SECONDS = 600; // 10 minutes

// Pre-allocated math scratch objects (zero per-frame GC allocations)
const _moveDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _splashPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function pointOnPlatformXZ(
  px: number,
  pz: number,
  platform: RuntimePlatform,
  margin: number,
): boolean {
  const dx = px - platform.currentPos.x;
  const dz = pz - platform.currentPos.z;

  if (platform.def.shape === 'box') {
    return (
      Math.abs(dx) <= platform.halfWidth + margin &&
      Math.abs(dz) <= platform.halfDepth + margin
    );
  }
  const r = platform.radius + margin;
  return dx * dx + dz * dz <= r * r;
}

export interface EngineOptions {
  container: HTMLElement;
  initialLevelIndex?: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onCameraModeChange: (mode: CameraMode) => void;
  onPauseRequest: () => void;
  onVictory?: (summary: VictorySummary) => void;
  onGameOver?: (summary: GameOverSummary) => void;
  hooks?: FutureIntegrationHooks;
}

export class MonsterWaterEscapeEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private levelIndex: number;
  private currentLevel: LevelDefinition;
  private worldLights: WorldLightingRig;
  private readonly worldCache = new Map<number, CachedLevelWorld>();
  private world: BuiltWorld;
  private postProcessing: WorldPostProcessing | null = null;
  private playerRig: PlayerRig;
  private monsters: WaterMonster[] = [];
  private readonly monsterPool: WaterMonster[] = [];
  private catchingMonster: WaterMonster | null = null;
  private lastChaseBannerTime = -10;
  private lastCooldownBannerTime = -10;
  private audio: GameAudio;
  private isSoftwareGl: boolean;
  private isTouchMobile: boolean;
  private lowPowerGpu: boolean;
  private currentPixelRatio = 1;
  private fpsFrameCount = 0;
  private fpsSampleAccum = 0;
  private lowFpsStreak = 0;
  private perfTier = 0;
  private frameCounter = 0;

  // Spatial hash grid for O(1) static platform lookup (~4-8 tests vs 796/frame)
  private staticPlatforms: RuntimePlatform[] = [];
  private movingPlatforms: RuntimePlatform[] = [];
  private staticPlatformGrid = new Map<number, number[]>();
  private staticPlatformStamps: Uint32Array<ArrayBufferLike> = new Uint32Array(0);
  private platformQueryStamp = 0;

  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onCameraModeChange: (mode: CameraMode) => void;
  private onPauseRequest: () => void;
  private onVictory?: (summary: VictorySummary) => void;
  private onGameOver?: (summary: GameOverSummary) => void;
  private hooks: FutureIntegrationHooks;

  // Game & camera state (First-Person mode)
  private screen: GameScreen = 'title';
  private orientationBlocked = false;
  private cameraMode: CameraMode = 'firstperson';
  private cameraYaw = 0; // 0 looks toward -Z
  private fpPitch = -0.08;
  private topDownOrbitAngle = 0;
  private shakeIntensity = 0;
  private walkBobPhase = 0;

  // Player physics state
  private playerPos = new THREE.Vector3();
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private grounded = true;
  private groundedPlatform: RuntimePlatform | null = null;
  private inWater = false;
  private playerCaught = false;
  private activeLadder: RuntimeLadder | null = null;
  private ladderCooldown = 0;
  private virtualJumpHeld = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private airJumpsRemaining = MAX_AIR_JUMPS;
  private squashY = 1.0;
  private footstepAccum = 0;

  // Checkpoints, Portal & Run Stats state
  private activeCheckpointIndex = 0;
  private activeSpawnPos = new THREE.Vector3();
  private activeSpawnYaw = 0;
  private activeSpawnPlatformId = 'start_platform';
  private checkpointsReached = new Set<number>();
  private sortedCheckpoints: number[] = [];
  private portalReached = false;
  private runTimeSeconds = 0;
  private timeRemainingSeconds = GAME_TIME_LIMIT_SECONDS;
  private lives = MAX_PLAYER_LIVES;
  private catchesCount = 0;
  private flying = false;
  private bannerMessage: string | null = null;
  private bannerTone: HudSnapshot['bannerTone'] = 'info';
  private bannerTimer = 0;

  // Water splash visual burst ring & continuous movement/jump tracking
  private splashRing: THREE.Mesh;
  private splashAge = 99;
  private jumpedFromWater = false;
  private wasInWaterRecently = false;
  private waterMoveRippleTimer = 0;
  private waterStepAccum = 0;

  // Input state (separate held keys vs edge-triggered actions + joystick vector)
  private heldKeys = new Set<string>();
  private joystickVec = new THREE.Vector2(0, 0);
  private isPointerDragging = false;
  private lookPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerLocked = false;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private lastHudKey = '';

  // Pre-allocated per-frame scratch objects (zero GC allocations during gameplay!)
  private readonly monsterUpdateCtx: MonsterUpdateContext = {
    dt: 0,
    elapsed: 0,
    activeGameplay: false,
    playerPos: this.playerPos,
    playerInWater: false,
    playerInSafeZone: true,
  };
  private readonly playerAnimOpts = {
    verticalVel: 0,
    justLanded: false,
    caught: false,
  };
  private frameLandedPlatform: RuntimePlatform | null = null;
  private frameBestLandY = -Infinity;

  // Bound event listeners for clean teardown
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId = 0;
  private lastViewportWidth = 0;
  private lastViewportHeight = 0;
  private lastDevicePixelRatio = 0;
  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisibilityChange: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundPointerLockChange: () => void;
  private boundContextLost: (e: Event) => void;

  constructor(options: EngineOptions) {
    this.container = options.container;
    this.onHudUpdate = options.onHudUpdate;
    this.onCameraModeChange = options.onCameraModeChange;
    this.onPauseRequest = options.onPauseRequest;
    this.onVictory = options.onVictory;
    this.onGameOver = options.onGameOver;
    const externalOnWaterSplash = options.hooks?.onWaterSplash;
    this.hooks = {
      ...options.hooks,
      onWaterSplash: (position, intensity) => {
        if (this.screen === 'playing' && !this.playerCaught) {
          for (let i = 0; i < this.monsters.length; i++) {
            this.monsters[i].onWaterSplash(position);
          }
        }
        externalOnWaterSplash?.(position, intensity);
      },
    };

    this.isSoftwareGl = detectSoftwareGl();
    const isIPadOS =
      typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1;
    this.isTouchMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        isIPadOS ||
        /Android|iPhone|iPad|iPod|Tablet|Silk|Kindle/i.test(navigator.userAgent));
    const lowPowerGpu = this.isSoftwareGl || this.isTouchMobile;
    this.lowPowerGpu = lowPowerGpu;
    this.audio = new GameAudio();

    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || this.container.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.round(rect.height || this.container.clientHeight || window.innerHeight));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !lowPowerGpu,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    const maxDpr = this.isTouchMobile ? 1.0 : width > 1920 ? 1.25 : 1.5;
    this.currentPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.setViewport(0, 0, width, height);
    this.lastViewportWidth = width;
    this.lastViewportHeight = height;
    this.lastDevicePixelRatio = window.devicePixelRatio || 1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.isSoftwareGl ? 1.08 : 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.renderer.shadowMap.enabled) {
      // Refresh shadow map smoothly while main viewport renders at full display rate
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.top = '0';
    this.renderer.domElement.style.left = '0';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Exponential fog (0.0138) hits >99.5% opacity by 165m; clipping far plane boosts frustum culling
    const initialAspect = width / height;
    this.camera = new THREE.PerspectiveCamera(
      this.computeResponsiveFov(initialAspect),
      initialAspect,
      0.18,
      lowPowerGpu ? 165 : 225,
    );

    this.levelIndex = THREE.MathUtils.clamp(options.initialLevelIndex ?? 0, 0, LEVELS.length - 1);
    this.currentLevel = LEVELS[this.levelIndex];
    this.activeSpawnPos.set(...this.currentLevel.startSpawn.position);
    this.activeSpawnYaw = this.currentLevel.startSpawn.yaw;
    this.activeSpawnPlatformId = this.getStartPlatformId();
    this.playerPos.copy(this.activeSpawnPos);
    this.playerYaw = this.activeSpawnYaw;
    this.cameraYaw = this.activeSpawnYaw;
    this.topDownOrbitAngle = this.activeSpawnYaw;
    this.timeRemainingSeconds = this.currentLevel.timeLimitSeconds;

    this.textures = createProceduralTextures(
      lowPowerGpu ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.worldLights = createWorldLightingRig(
      this.scene,
      this.isSoftwareGl,
      this.currentLevel.theme,
    );
    const initialCached = this.acquireLevelWorld(this.levelIndex, this.currentLevel);
    this.world = initialCached.world;
    this.world.particles.setPixelRatio(this.currentPixelRatio);
    this.staticPlatforms = initialCached.staticPlatforms;
    this.movingPlatforms = initialCached.movingPlatforms;
    this.staticPlatformGrid = initialCached.staticPlatformGrid;
    this.staticPlatformStamps = initialCached.staticPlatformStamps;

    this.playerRig = createPlayerRig();
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.setFirstPersonMode(false);
    this.scene.add(this.playerRig.root);
    this.groundedPlatform = this.findPlatformById(this.activeSpawnPlatformId);

    this.syncMonstersForCurrentLevel();

    // Expanding deep-water splash ring effect
    this.splashRing = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.62, 28),
      new THREE.MeshBasicMaterial({
        color: 0xa5f3fc,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.splashRing.rotation.x = -Math.PI / 2;
    this.splashRing.position.y = this.currentLevel.waterConfig.surfaceY + 0.08;
    this.scene.add(this.splashRing);

    if (!this.isSoftwareGl) {
      this.postProcessing = new WorldPostProcessing(
        this.renderer,
        this.scene,
        this.camera,
        width,
        height,
        this.currentPixelRatio,
        lowPowerGpu,
      );
      this.postProcessing.setLevelTheme(this.currentLevel.id, this.currentLevel.theme);
      this.renderer.compile(this.scene, this.camera);
    }

    // Initial camera placement for Title Screen live orbit
    this.updateTitleCamera(0, 1);

    // Bind events
    this.boundResize = this.handleResize.bind(this);
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.handleWindowBlur.bind(this);
    this.boundVisibilityChange = this.handleVisibilityChange.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
    this.boundContextLost = (e: Event) => e.preventDefault();

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('orientationchange', this.boundResize);
    window.visualViewport?.addEventListener('resize', this.boundResize);
    window.visualViewport?.addEventListener('scroll', this.boundResize);
    document.addEventListener('fullscreenchange', this.boundResize);
    window.screen?.orientation?.addEventListener?.('change', this.boundResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    dom.addEventListener('webglcontextlost', this.boundContextLost);

    this.emitHud();
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private getStartPlatformId(): string {
    const startPlat = this.currentLevel.platforms.find((p) => p.kind === 'start');
    return startPlat?.id ?? 'start_platform';
  }

  private createMonsterInstance(zone: { preferredPos: [number, number]; speedScale: number }): WaterMonster {
    const monsterInstance = new WaterMonster(
      this.world.platforms,
      this.world.solidColliders,
      {
        onChaseStarted: () => {
          if (this.screen !== 'playing') return;
          if (this.elapsed - this.lastChaseBannerTime > 2.0) {
            this.lastChaseBannerTime = this.elapsed;
            this.audio.playMonsterChaseWarning();
          }
        },
        onSafeCooldownStarted: () => {
          if (this.screen !== 'playing') return;
          if (this.elapsed - this.lastCooldownBannerTime > 2.0) {
            this.lastCooldownBannerTime = this.elapsed;
            this.emitHud(true);
          }
        },
        onCooldownFinished: () => {
          if (this.screen !== 'playing') return;
          this.emitHud(true);
        },
        onPlayerCaught: () => {
          if (this.playerCaught || this.screen !== 'playing') return;
          this.playerCaught = true;
          this.flying = false;
          this.catchingMonster = monsterInstance;
          this.catchesCount += 1;
          this.lives = Math.max(0, this.lives - 1);
          this.playerVel.set(0, 0, 0);
          this.heldKeys.clear();
          this.joystickVec.set(0, 0);
          this.virtualJumpHeld = false;
          this.shakeIntensity = 0.65;
          this.audio.playMonsterAttack();
          this.bannerMessage = null;
          this.bannerTimer = 0;
          for (let j = 0; j < this.monsters.length; j++) {
            if (this.monsters[j] !== monsterInstance) {
              this.monsters[j].calmForVictory();
            }
          }
          this.emitHud();
        },
        onAttackComplete: () => {
          if (this.screen !== 'playing') return;
          this.playerCaught = false;
          this.catchingMonster = null;
          if (this.lives <= 0) {
            this.triggerGameOver('lives');
            return;
          }
          this.respawnAtActiveCheckpoint(true);
          for (let j = 0; j < this.monsters.length; j++) {
            this.monsters[j].triggerReset(this.activeSpawnPos);
          }
          this.emitHud();
        },
        onMonsterStep: (proximity, isChasing) => {
          if (this.screen === 'playing' && proximity > 0.05) {
            this.audio.playMonsterStep(proximity, isChasing);
          }
        },
      },
      {
        preferredSpawn: zone.preferredPos,
        speedScale: zone.speedScale,
        lowPowerGpu: this.lowPowerGpu,
        waterConfig: this.currentLevel.waterConfig,
      },
    );
    return monsterInstance;
  }

  private syncMonstersForCurrentLevel(): void {
    const spawns = this.currentLevel.monsterSpawns;
    const platforms = this.world.platforms;
    const colliders = this.world.solidColliders;
    const waterCfg = this.currentLevel.waterConfig;

    // Pool excess monsters if switching from a 5-monster map to a 4-monster map
    while (this.monsters.length > spawns.length) {
      const extra = this.monsters.pop()!;
      this.scene.remove(extra.rig.root);
      this.monsterPool.push(extra);
    }

    for (let i = 0; i < spawns.length; i++) {
      const zone = spawns[i];
      if (i < this.monsters.length) {
        this.monsters[i].rebindCourse(
          platforms,
          colliders,
          zone.preferredPos,
          zone.speedScale,
          waterCfg,
        );
      } else if (this.monsterPool.length > 0) {
        const pooled = this.monsterPool.pop()!;
        pooled.rebindCourse(
          platforms,
          colliders,
          zone.preferredPos,
          zone.speedScale,
          waterCfg,
        );
        this.monsters.push(pooled);
        this.scene.add(pooled.rig.root);
      } else {
        const created = this.createMonsterInstance(zone);
        this.monsters.push(created);
        this.scene.add(created.rig.root);
      }
    }
    this.catchingMonster = null;
  }

  private acquireLevelWorld(levelIdx: number, level: LevelDefinition): CachedLevelWorld {
    const existing = this.worldCache.get(levelIdx);
    if (existing) {
      if (existing.world.worldRoot.parent !== this.scene) {
        this.scene.add(existing.world.worldRoot);
      }
      applyWorldAtmosphere(
        this.scene,
        this.worldLights,
        level.theme,
        existing.world.skyTexture,
        existing.world.envMap,
      );
      return existing;
    }

    const built = buildHorrorObbyWorld(
      this.scene,
      this.textures,
      this.isSoftwareGl,
      level,
      this.worldLights,
      this.renderer,
    );
    const { staticPlatforms, movingPlatforms, staticPlatformGrid, staticPlatformStamps } =
      this.buildPlatformSpatialGrid(built.platforms);

    const entry: CachedLevelWorld = {
      world: built,
      staticPlatforms,
      movingPlatforms,
      staticPlatformGrid,
      staticPlatformStamps,
    };
    this.worldCache.set(levelIdx, entry);
    return entry;
  }

  public getLevelIndex(): number {
    return this.levelIndex;
  }

  public setLevel(nextIndex: number, force = false): void {
    const clamped = THREE.MathUtils.clamp(nextIndex, 0, LEVELS.length - 1);
    if (!force && clamped === this.levelIndex) return;

    const prevWorld = this.world;
    if (prevWorld && prevWorld.worldRoot.parent === this.scene) {
      this.scene.remove(prevWorld.worldRoot);
    }

    this.levelIndex = clamped;
    this.currentLevel = LEVELS[clamped];

    const cached = this.acquireLevelWorld(clamped, this.currentLevel);
    this.world = cached.world;
    this.world.particles.setPixelRatio(this.currentPixelRatio);
    this.world.setReflectionEnabled(this.perfTier === 0);
    this.postProcessing?.setLevelTheme(this.currentLevel.id, this.currentLevel.theme);
    this.staticPlatforms = cached.staticPlatforms;
    this.movingPlatforms = cached.movingPlatforms;
    this.staticPlatformGrid = cached.staticPlatformGrid;
    this.staticPlatformStamps = cached.staticPlatformStamps;
    this.platformQueryStamp = 0;
    this.groundedPlatform = null;

    this.syncMonstersForCurrentLevel();

    this.splashRing.position.y = this.currentLevel.waterConfig.surfaceY + 0.08;
    (this.splashRing.material as THREE.MeshBasicMaterial).color.setHex(
      this.currentLevel.theme.wakeColor,
    );
    this.splashAge = 99;

    this.resetCourse();

    if (this.screen === 'title' || this.screen === 'gameover') {
      this.updateTitleCamera(this.elapsed, 1);
      this.world.updateShadowFocus(
        this.currentLevel.startSpawn.position[0],
        this.currentLevel.startSpawn.position[2],
      );
    }
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.emitHud(true);
  }

  private buildPlatformSpatialGrid(platforms: RuntimePlatform[]): {
    staticPlatforms: RuntimePlatform[];
    movingPlatforms: RuntimePlatform[];
    staticPlatformGrid: Map<number, number[]>;
    staticPlatformStamps: Uint32Array;
  } {
    const CELL = 16;
    const staticPlatforms: RuntimePlatform[] = [];
    const movingPlatforms: RuntimePlatform[] = [];
    const staticPlatformGrid = new Map<number, number[]>();

    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.def.moving) {
        movingPlatforms.push(p);
        continue;
      }
      const idx = staticPlatforms.length;
      staticPlatforms.push(p);

      const extX = p.def.shape === 'box' ? p.halfWidth : p.radius;
      const extZ = p.def.shape === 'box' ? p.halfDepth : p.radius;
      const minCx = Math.floor((p.currentPos.x - extX) / CELL);
      const maxCx = Math.floor((p.currentPos.x + extX) / CELL);
      const minCz = Math.floor((p.currentPos.z - extZ) / CELL);
      const maxCz = Math.floor((p.currentPos.z + extZ) / CELL);

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = ((cx + 512) << 12) | (cz + 512);
          let bucket = staticPlatformGrid.get(key);
          if (!bucket) {
            bucket = [];
            staticPlatformGrid.set(key, bucket);
          }
          bucket.push(idx);
        }
      }
    }
    return {
      staticPlatforms,
      movingPlatforms,
      staticPlatformGrid,
      staticPlatformStamps: new Uint32Array(staticPlatforms.length),
    };
  }

  private findPlatformById(id: string): RuntimePlatform | null {
    for (let i = 0; i < this.world.platforms.length; i++) {
      if (this.world.platforms[i].def.id === id) {
        return this.world.platforms[i];
      }
    }
    return null;
  }

  private snapTopDownCamera(): void {
    this.camera.position.set(
      this.playerPos.x + Math.sin(this.topDownOrbitAngle) * 12.2,
      this.playerPos.y + 16.0,
      this.playerPos.z + Math.cos(this.topDownOrbitAngle) * 12.2,
    );
    _camTarget.set(
      this.playerPos.x - Math.sin(this.topDownOrbitAngle) * 2.1,
      this.playerPos.y + 0.85,
      this.playerPos.z - Math.cos(this.topDownOrbitAngle) * 2.1,
    );
    this.camera.lookAt(_camTarget);
  }

  public setScreen(screen: GameScreen): void {
    const prevScreen = this.screen;
    this.screen = screen;

    if (screen === 'playing') {
      this.audio.unlock();
      this.audio.setPaused(false);
      this.audio.setAmbientLevel(0.15);
      this.playerRig.setFirstPersonMode(this.cameraMode === 'firstperson');
      // Snap camera smoothly behind player when entering from Title or Victory
      if (prevScreen !== 'paused') {
        if (this.cameraMode === 'topdown') {
          this.snapTopDownCamera();
        } else {
          this.cameraYaw = this.playerYaw;
          this.fpPitch = -0.08;
        }
      }
    } else {
      this.heldKeys.clear();
      this.joystickVec.set(0, 0);
      this.virtualJumpHeld = false;
      this.isPointerDragging = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      if (screen === 'paused') {
        this.audio.setPaused(true);
      } else if (screen === 'title') {
        this.playerRig.setFirstPersonMode(false);
        this.audio.setPaused(false);
        this.audio.setAmbientLevel(0.08);
      } else if (screen === 'victory' || screen === 'gameover') {
        this.playerRig.setFirstPersonMode(false);
        this.playerVel.set(0, 0, 0);
        this.audio.setPaused(false);
        this.audio.setAmbientLevel(0.06);
        for (let i = 0; i < this.monsters.length; i++) {
          this.monsters[i].calmForVictory();
        }
      }
    }
    this.emitHud();
  }

  public setCameraMode(_mode: CameraMode): void {
    this.cameraMode = 'firstperson';
    this.cameraYaw = this.playerYaw;
    this.fpPitch = -0.08;
    this.playerRig.setFirstPersonMode(
      this.screen !== 'title' && this.screen !== 'victory' && this.screen !== 'gameover',
    );
    this.onCameraModeChange('firstperson');
    this.emitHud();
  }

  public toggleCameraMode(): void {
    // Top-down view removed — keep First-Person camera mode active
    this.setCameraMode('firstperson');
  }

  public setOrientationBlocked(blocked: boolean): void {
    this.orientationBlocked = blocked;
    if (blocked) {
      this.heldKeys.clear();
      this.joystickVec.set(0, 0);
      this.virtualJumpHeld = false;
      this.isPointerDragging = false;
      this.lookPointerId = null;
      this.audio.setPaused(true);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    } else {
      if (this.screen !== 'paused') {
        this.audio.setPaused(false);
      }
      // Re-sync canvas & camera cleanly once tablet/mobile finishes rotating into landscape
      this.handleResize();
    }
  }

  public setJoystickInput(x: number, y: number): void {
    if (this.orientationBlocked || this.screen !== 'playing' || this.playerCaught) {
      this.joystickVec.set(0, 0);
      return;
    }
    // x: -1 (left) to +1 (right), y: -1 (up/forward) to +1 (down/back)
    this.joystickVec.set(
      THREE.MathUtils.clamp(x, -1, 1),
      THREE.MathUtils.clamp(y, -1, 1),
    );
  }

  public triggerJump(): void {
    if (this.orientationBlocked || this.screen !== 'playing' || this.playerCaught) return;
    this.audio.unlock();
    this.jumpBufferTimer = JUMP_BUFFER_TIME;
  }

  public setVirtualJumpHeld(held: boolean): void {
    if (this.orientationBlocked || this.screen !== 'playing' || this.playerCaught) {
      this.virtualJumpHeld = false;
      return;
    }
    this.virtualJumpHeld = held;
    if (held) {
      this.triggerJump();
    }
  }

  public respawnAtActiveCheckpoint(silent = false): void {
    if (this.playerCaught) return;
    if (!silent) {
      this.audio.unlock();
    }

    const spawnPlatform = this.findPlatformById(this.activeSpawnPlatformId);
    this.playerPos.copy(this.activeSpawnPos);
    if (spawnPlatform) {
      this.playerPos.y = spawnPlatform.currentPos.y;
    }
    this.playerVel.set(0, 0, 0);
    this.heldKeys.clear();
    this.joystickVec.set(0, 0);
    this.virtualJumpHeld = false;
    this.playerYaw = this.activeSpawnYaw;
    this.cameraYaw = this.activeSpawnYaw;
    this.topDownOrbitAngle = this.activeSpawnYaw;
    this.fpPitch = -0.08;
    this.inWater = false;
    this.jumpedFromWater = false;
    this.wasInWaterRecently = false;
    this.waterMoveRippleTimer = 0;
    this.waterStepAccum = 0;
    this.activeLadder = null;
    this.ladderCooldown = 0;
    this.grounded = spawnPlatform !== null;
    this.groundedPlatform = spawnPlatform;
    this.coyoteTimer = COYOTE_TIME;
    this.jumpBufferTimer = 0;
    this.airJumpsRemaining = MAX_AIR_JUMPS;
    this.flying = false;
    this.squashY = 1.0;

    this.resolveSolidColliders();
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    if (this.cameraMode === 'topdown' && this.screen === 'playing') {
      this.snapTopDownCamera();
    }

    if (!silent) {
      this.showBanner(
        this.activeCheckpointIndex === 0
          ? 'Returned to Starting Platform'
          : `Returned to Checkpoint ${this.activeCheckpointIndex}`,
        'info',
        2.1,
      );
    } else {
      this.emitHud();
    }
  }

  public resetCourse(): void {
    this.playerCaught = false;
    this.catchingMonster = null;
    this.activeCheckpointIndex = 0;
    this.activeSpawnPos.set(...this.currentLevel.startSpawn.position);
    this.activeSpawnYaw = this.currentLevel.startSpawn.yaw;
    this.activeSpawnPlatformId = this.getStartPlatformId();
    this.checkpointsReached.clear();
    this.sortedCheckpoints = [];
    this.portalReached = false;
    this.runTimeSeconds = 0;
    this.timeRemainingSeconds = this.currentLevel.timeLimitSeconds;
    this.lives = MAX_PLAYER_LIVES;
    this.catchesCount = 0;
    this.flying = false;
    this.bannerMessage = null;
    this.bannerTimer = 0;
    this.shakeIntensity = 0;

    for (const cp of this.world.checkpoints) {
      cp.activated = false;
      cp.activationFlash = 0;
      cp.padMat.emissiveIntensity = 0.9;
      cp.crystalMat.emissiveIntensity = 2.2;
    }
    this.world.portal.entered = false;
    this.respawnAtActiveCheckpoint(true);
    for (let i = 0; i < this.monsters.length; i++) {
      this.monsters[i].triggerReset(this.activeSpawnPos, true);
    }
    this.emitHud(true);
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  private showBanner(
    message: string,
    tone: HudSnapshot['bannerTone'],
    duration = 3.2,
  ): void {
    this.bannerMessage = message;
    this.bannerTone = tone;
    this.bannerTimer = duration;
    this.emitHud();
  }

  private computeResponsiveFov(aspect: number): number {
    // Preserve full ~94° widescreen horizontal FOV on 4:3 and 3:2 tablets so sides are never cropped
    if (aspect < 1.75) {
      const targetHalfHorizTan = Math.tan(THREE.MathUtils.degToRad(47));
      const vFov = THREE.MathUtils.radToDeg(2 * Math.atan(targetHalfHorizTan / Math.max(0.85, aspect)));
      return THREE.MathUtils.clamp(vFov, 62, 82);
    }
    return 62;
  }

  private applyViewportSize(force = false): void {
    if (this.disposed) return;
    const width = Math.max(
      1,
      Math.round(
        this.container.clientWidth ||
          this.container.getBoundingClientRect().width ||
          window.visualViewport?.width ||
          window.innerWidth,
      ),
    );
    const height = Math.max(
      1,
      Math.round(
        this.container.clientHeight ||
          this.container.getBoundingClientRect().height ||
          window.visualViewport?.height ||
          window.innerHeight,
      ),
    );
    const dpr = window.devicePixelRatio || 1;
    if (
      !force &&
      width === this.lastViewportWidth &&
      height === this.lastViewportHeight &&
      dpr === this.lastDevicePixelRatio
    ) {
      return;
    }

    this.lastViewportWidth = width;
    this.lastViewportHeight = height;
    this.lastDevicePixelRatio = dpr;

    if (!this.isSoftwareGl && this.perfTier === 0) {
      const maxDpr = this.isTouchMobile ? 1.0 : width > 1920 ? 1.25 : 1.5;
      this.currentPixelRatio = Math.min(dpr, maxDpr);
    }
    this.renderer.setPixelRatio(this.currentPixelRatio);

    const aspect = width / height;
    this.camera.fov = this.computeResponsiveFov(aspect);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.setViewport(0, 0, width, height);
    this.renderer.setScissorTest(false);
    this.postProcessing?.setSize(width, height, this.currentPixelRatio);
    this.world?.particles?.setPixelRatio(this.currentPixelRatio);
  }

  private handleResize(): void {
    this.applyViewportSize(true);
    // Re-check on next animation frame in case tablet orientation/fullscreen layout settles slightly later
    cancelAnimationFrame(this.resizeRafId);
    this.resizeRafId = requestAnimationFrame(() => {
      this.applyViewportSize(true);
    });
  }

  private toggleFlyMode(): void {
    this.flying = !this.flying;
    if (this.flying) {
      this.grounded = false;
      this.groundedPlatform = null;
      this.activeLadder = null;
      if (this.inWater) {
        this.inWater = false;
        this.playerPos.y = Math.max(
          this.playerPos.y,
          this.currentLevel.waterConfig.surfaceY + 1.0,
        );
      }
      this.playerVel.y = Math.max(0, this.playerVel.y);
      this.showBanner('Fly Mode ON — Space Up · Shift/C Down · Ctrl+F Off', 'info', 2.6);
    } else {
      this.airJumpsRemaining = MAX_AIR_JUMPS;
      this.showBanner('Fly Mode OFF', 'info', 1.8);
    }
    this.emitHud(true);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.orientationBlocked) return;

    const isFlyShortcut =
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      (e.code === 'KeyF' || e.key.toLowerCase() === 'f');
    if (isFlyShortcut) {
      if (this.screen === 'playing') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && !this.playerCaught) {
          this.toggleFlyMode();
        }
      }
      return;
    }

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Escape' && !e.repeat) {
      if (this.screen === 'playing' || this.screen === 'paused') {
        this.onPauseRequest();
      }
      return;
    }

    if (this.screen !== 'playing' || this.playerCaught) return;

    this.audio.unlock();
    this.heldKeys.add(e.code);

    if (!e.repeat) {
      if (e.code === 'Space') {
        this.jumpBufferTimer = JUMP_BUFFER_TIME;
      } else if (e.code === 'KeyR') {
        this.respawnAtActiveCheckpoint();
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  private handleWindowBlur(): void {
    this.heldKeys.clear();
    this.joystickVec.set(0, 0);
    this.virtualJumpHeld = false;
    this.isPointerDragging = false;
    this.lookPointerId = null;
  }

  private handleVisibilityChange(): void {
    if (document.hidden) {
      this.handleWindowBlur();
      if (this.screen === 'playing') {
        this.onPauseRequest();
      }
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.orientationBlocked || this.screen !== 'playing') return;
    this.audio.unlock();

    // Ignore secondary touches while another finger is already steering camera look
    if (this.lookPointerId !== null && e.pointerId !== this.lookPointerId) {
      return;
    }

    this.isPointerDragging = true;
    this.lookPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    // Request pointer lock on desktop mouse only (mobile/Android touch uses smooth dual-thumb drag-look)
    if (
      this.cameraMode === 'firstperson' &&
      e.pointerType === 'mouse' &&
      document.pointerLockElement !== this.renderer.domElement
    ) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag-look works seamlessly when pointer lock isn't available
      }
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.screen !== 'playing') return;

    let dx = 0;
    let dy = 0;
    const isTouch = e.pointerType !== 'mouse';

    if (this.pointerLocked && this.cameraMode === 'firstperson') {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.isPointerDragging && e.pointerId === this.lookPointerId) {
      dx = e.clientX - this.lastPointerX;
      dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }

    if (this.cameraMode === 'firstperson') {
      const yawSens = isTouch ? 0.0056 : 0.0042;
      const pitchSens = isTouch ? 0.0048 : 0.0036;
      this.cameraYaw -= dx * yawSens;
      this.fpPitch = THREE.MathUtils.clamp(
        this.fpPitch - dy * pitchSens,
        -1.22,
        1.15,
      );
      this.playerYaw = this.cameraYaw;
    } else {
      this.topDownOrbitAngle -= dx * 0.0055;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.lookPointerId !== null && e.pointerId !== this.lookPointerId) {
      return;
    }
    this.isPointerDragging = false;
    this.lookPointerId = null;
  }

  private handlePointerLockChange(): void {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        const poll = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.TIMEOUT_EXPIRED) {
            this.frameId = window.setTimeout(poll, 4);
            return;
          }
          gl.deleteSync(sync);
          this.frameId = requestAnimationFrame((now) => this.tick(now));
        };
        this.frameId = window.setTimeout(poll, 4);
        return;
      }
    }
    this.frameId = requestAnimationFrame((now) => this.tick(now));
  }

  private monitorAndAdaptPerformance(rawDt: number): void {
    if (this.isSoftwareGl || this.screen === 'paused' || rawDt > 0.25) return;
    this.fpsFrameCount += 1;
    this.fpsSampleAccum += rawDt;

    if (this.fpsSampleAccum >= 1.5) {
      const avgFps = this.fpsFrameCount / this.fpsSampleAccum;
      this.fpsFrameCount = 0;
      this.fpsSampleAccum = 0;

      if (this.lowPowerGpu) {
        // Require 2 consecutive low windows so a brief OS hiccup never stalls WebGL with a framebuffer resize
        if (avgFps < 52 && (this.perfTier === 0 || this.currentPixelRatio > 0.72)) {
          this.lowFpsStreak += 1;
          if (this.lowFpsStreak >= 2) {
            this.lowFpsStreak = 0;
            if (this.perfTier === 0) {
              this.perfTier = 1;
              this.world?.setReflectionEnabled(false);
            } else {
              this.perfTier = 2;
              this.currentPixelRatio = Math.max(
                0.72,
                Math.round((this.currentPixelRatio - 0.1) * 100) / 100,
              );
              this.renderer.setPixelRatio(this.currentPixelRatio);
              this.postProcessing?.setSize(
                this.lastViewportWidth,
                this.lastViewportHeight,
                this.currentPixelRatio,
              );
              this.world?.particles?.setPixelRatio(this.currentPixelRatio);
            }
          }
        } else {
          this.lowFpsStreak = 0;
        }
      } else if (avgFps < 82) {
        this.lowFpsStreak += 1;
        if (this.lowFpsStreak >= 2) {
          this.lowFpsStreak = 0;
          if (this.perfTier === 0) {
            this.perfTier = 1;
            this.world?.setReflectionEnabled(false);
          } else if (this.renderer.shadowMap.enabled && this.perfTier < 2 && avgFps < 72) {
            this.perfTier = 2;
            this.renderer.shadowMap.enabled = false;
            this.renderer.shadowMap.needsUpdate = true;
          } else if (this.currentPixelRatio > 1.0) {
            this.perfTier = 3;
            this.currentPixelRatio = Math.max(
              1.0,
              Math.round((this.currentPixelRatio - 0.15) * 100) / 100,
            );
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.postProcessing?.setSize(
              this.lastViewportWidth,
              this.lastViewportHeight,
              this.currentPixelRatio,
            );
            this.world?.particles?.setPixelRatio(this.currentPixelRatio);
          } else if (avgFps < 55 && this.currentPixelRatio > 0.85) {
            this.perfTier = 4;
            this.currentPixelRatio = 0.85;
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.postProcessing?.setSize(
              this.lastViewportWidth,
              this.lastViewportHeight,
              this.currentPixelRatio,
            );
            this.world?.particles?.setPixelRatio(this.currentPixelRatio);
          }
        }
      } else {
        this.lowFpsStreak = 0;
      }
    }
  }

  private tick(now: number): void {
    if (this.disposed) return;

    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.orientationBlocked) {
      this.frameId = requestAnimationFrame((ts) => this.tick(ts));
      return;
    }

    if (this.screen !== 'paused') {
      this.elapsed += dt;
      this.world.update(this.elapsed, dt);

      // Update splash ring animation
      if (this.splashAge < 1.1) {
        this.splashAge += dt;
        const t = Math.min(1, this.splashAge / 0.85);
        const scale = 1 + t * 5.2;
        this.splashRing.scale.set(scale, scale, 1);
        (this.splashRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.72;
      } else {
        (this.splashRing.material as THREE.MeshBasicMaterial).opacity = 0;
      }

      // Banner timer decay
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) {
          this.bannerMessage = null;
          this.emitHud(true);
        }
      }
    }

    const mCtx = this.monsterUpdateCtx;
    mCtx.dt = dt;
    mCtx.elapsed = this.elapsed;

    if (this.screen === 'title') {
      this.updateTitleCamera(this.elapsed, dt);
      this.world.updateShadowFocus(
        this.currentLevel.startSpawn.position[0],
        this.currentLevel.startSpawn.position[2],
      );
      this.playerRig.setFirstPersonMode(false);
      this.playerRig.updateAnimation(dt, 0, true, false, 1);
      mCtx.activeGameplay = false;
      mCtx.playerInWater = false;
      mCtx.playerInSafeZone = true;
      for (let i = 0; i < this.monsters.length; i++) {
        this.monsters[i].update(mCtx);
      }
      for (let i = 0; i < this.monsters.length; i++) {
        this.monsters[i].separateFromPeers(this.monsters);
      }
    } else if (this.screen === 'playing') {
      if (!this.playerCaught) {
        this.runTimeSeconds += dt;
        this.timeRemainingSeconds = Math.max(
          0,
          this.currentLevel.timeLimitSeconds - this.runTimeSeconds,
        );
        if (this.timeRemainingSeconds <= 0) {
          this.triggerGameOver('time');
        } else {
          this.stepPlayerPhysics(dt);
          this.checkTriggers(dt);
        }
      } else if (this.cameraMode !== 'firstperson') {
        this.playerRig.setFirstPersonMode(false);
        this.playerAnimOpts.verticalVel = 0;
        this.playerAnimOpts.justLanded = false;
        this.playerAnimOpts.caught = true;
        this.playerRig.updateAnimation(dt, 0, false, this.inWater, 1, false, 0, this.playerAnimOpts);
      }
      // Re-check screen in case checkTriggers transitioned into 'victory' or timer hit 'gameover'
      if (this.screen === 'playing') {
        mCtx.activeGameplay = true;
        mCtx.playerInSafeZone = this.isPlayerInSafeZone();
        mCtx.playerInWater =
          !this.flying &&
          (this.inWater ||
            (this.jumpedFromWater &&
              this.playerPos.y <= this.currentLevel.waterConfig.surfaceY + 2.4));
        for (let i = 0; i < this.monsters.length; i++) {
          this.monsters[i].update(mCtx);
        }
        for (let i = 0; i < this.monsters.length; i++) {
          this.monsters[i].separateFromPeers(this.monsters);
        }
        this.world.updateShadowFocus(this.playerPos.x, this.playerPos.z);
        this.updateActiveCamera(dt);
      } else if (this.screen === 'victory') {
        this.updateVictoryCamera(this.elapsed);
      } else if (this.screen === 'gameover') {
        this.updateTitleCamera(this.elapsed, dt);
      }
    } else if (this.screen === 'victory') {
      this.playerRig.setFirstPersonMode(false);
      this.playerRig.updateAnimation(dt, 0, true, false, 1);
      mCtx.activeGameplay = false;
      mCtx.playerInWater = false;
      mCtx.playerInSafeZone = true;
      for (let i = 0; i < this.monsters.length; i++) {
        this.monsters[i].update(mCtx);
      }
      this.updateVictoryCamera(this.elapsed);
    } else if (this.screen === 'gameover') {
      this.playerRig.setFirstPersonMode(false);
      this.playerRig.updateAnimation(dt, 0, true, false, 1);
      mCtx.activeGameplay = false;
      mCtx.playerInWater = false;
      mCtx.playerInSafeZone = true;
      for (let i = 0; i < this.monsters.length; i++) {
        this.monsters[i].update(mCtx);
      }
      this.updateTitleCamera(this.elapsed, dt);
    }

    // Periodic lightweight HUD sync (throttled to 0.5s + dirty-checked to avoid React stutter)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.5 && this.screen === 'playing') {
      this.hudEmitAccum = 0;
      this.emitHud(false);
    }

    this.frameCounter += 1;
    if (this.renderer.shadowMap.enabled && this.frameCounter % 3 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (this.postProcessing && !this.isSoftwareGl) {
      this.world.renderReflection(this.renderer, this.camera);
      this.postProcessing.updateEffects(dt, {
        inWater: this.inWater,
        playerCaught: this.playerCaught,
        shakeIntensity: this.shakeIntensity,
      });
      this.postProcessing.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.monitorAndAdaptPerformance(rawDt);
    this.scheduleNextFrame();
  }

  private updateTitleCamera(elapsed: number, _dt: number): void {
    const angle = elapsed * 0.13 - 0.22;
    if (this.currentLevel.id === 1) {
      // Sweeping evening vista showcasing the ancient beige temple pillars, water, fog & spiral climb
      const camX = -8 + Math.sin(angle) * 18;
      const camZ = 122 + Math.cos(angle) * 12;
      const camY = 10.5 + Math.sin(elapsed * 0.35) * 1.4;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(14, 4.2, 86);
      return;
    }

    const [sx, sy, sz] = this.currentLevel.startSpawn.position;
    const yaw = this.currentLevel.startSpawn.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    const orbitSide = Math.sin(angle) * 16;
    const orbitBack = -12 + Math.cos(angle) * 9;
    const camX = sx + fx * orbitBack + rx * orbitSide;
    const camZ = sz + fz * orbitBack + rz * orbitSide;
    const camY = sy + 10.8 + Math.sin(elapsed * 0.35) * 1.4;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(sx + fx * 38, sy + 5.2, sz + fz * 38);
  }

  private updateVictoryCamera(elapsed: number): void {
    const [px, py, pz] = this.world.portal.def.position;
    const angle = elapsed * 0.38;
    const radius = 10.5;
    this.camera.position.set(
      px + Math.cos(angle) * radius,
      py + 4.8 + Math.sin(elapsed * 0.7) * 0.65,
      pz + Math.sin(angle) * radius,
    );
    this.camera.lookAt(px, py + 2.2, pz);
  }

  private stepPlayerPhysics(dt: number): void {
    // 1. Carry player with moving platform if grounded on one
    if (this.grounded && this.groundedPlatform) {
      this.playerPos.add(this.groundedPlatform.deltaPos);
    }

    // 2. Keyboard Q/E yaw look support for both camera modes
    const turnInput =
      (this.heldKeys.has('KeyQ') ? 1 : 0) - (this.heldKeys.has('KeyE') ? 1 : 0);
    if (turnInput !== 0) {
      if (this.cameraMode === 'firstperson') {
        this.cameraYaw += turnInput * 2.1 * dt;
        this.playerYaw = this.cameraYaw;
      } else {
        this.topDownOrbitAngle += turnInput * 1.9 * dt;
      }
    }

    // 3. Gather movement input from Keyboard + Virtual Joystick
    let inputX = 0;
    let inputZ = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) inputZ -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) inputZ += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) inputX -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) inputX += 1;

    inputX += this.joystickVec.x;
    inputZ += this.joystickVec.y;

    const inputLen = Math.hypot(inputX, inputZ);
    if (inputLen > 1) {
      inputX /= inputLen;
      inputZ /= inputLen;
    }

    // Transform input relative to active camera yaw
    const refYaw =
      this.cameraMode === 'firstperson' ? this.cameraYaw : this.topDownOrbitAngle;
    _forward.set(-Math.sin(refYaw), 0, -Math.cos(refYaw));
    _right.set(Math.cos(refYaw), 0, -Math.sin(refYaw));

    _moveDir
      .set(0, 0, 0)
      .addScaledVector(_forward, -inputZ)
      .addScaledVector(_right, inputX);

    if (this.ladderCooldown > 0) {
      this.ladderCooldown = Math.max(0, this.ladderCooldown - dt);
    }

    const jumpHeld = this.heldKeys.has('Space') || this.virtualJumpHeld;

    // 3A. Free-Flight Mode (toggled via Ctrl+F)
    if (this.flying) {
      const flyBlend = 1 - Math.exp(-10 * dt);
      const targetVx = _moveDir.x * FLY_SPEED;
      const targetVz = _moveDir.z * FLY_SPEED;
      const flyUp = jumpHeld ? 1 : 0;
      const flyDown =
        this.heldKeys.has('ShiftLeft') ||
        this.heldKeys.has('ShiftRight') ||
        this.heldKeys.has('KeyC')
          ? 1
          : 0;
      const targetVy = (flyUp - flyDown) * FLY_VERTICAL_SPEED;

      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, targetVx, flyBlend);
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, targetVz, flyBlend);
      this.playerVel.y = THREE.MathUtils.lerp(this.playerVel.y, targetVy, 1 - Math.exp(-12 * dt));

      const prevY = this.playerPos.y;
      this.playerPos.x += this.playerVel.x * dt;
      this.playerPos.z += this.playerVel.z * dt;
      this.playerPos.y += this.playerVel.y * dt;

      const maxBoundX = this.currentLevel.chamber.halfWidth - 9;
      const maxBoundZ = this.currentLevel.chamber.halfDepth - 9;
      const minFlyY = this.currentLevel.waterConfig.surfaceY + 0.15;
      this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -maxBoundX, maxBoundX);
      this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -maxBoundZ, maxBoundZ);
      this.playerPos.y = THREE.MathUtils.clamp(this.playerPos.y, minFlyY, 85);

      this.frameLandedPlatform = null;
      this.frameBestLandY = -Infinity;
      const CELL = 16;
      const queryPad = PLAYER_RADIUS + 0.7;
      const minCx = Math.floor((this.playerPos.x - queryPad) / CELL);
      const maxCx = Math.floor((this.playerPos.x + queryPad) / CELL);
      const minCz = Math.floor((this.playerPos.z - queryPad) / CELL);
      const maxCz = Math.floor((this.playerPos.z + queryPad) / CELL);
      const stamp = ++this.platformQueryStamp;

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const bucket = this.staticPlatformGrid.get(((cx + 512) << 12) | (cz + 512));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const idx = bucket[i];
            if (this.staticPlatformStamps[idx] === stamp) continue;
            this.staticPlatformStamps[idx] = stamp;
            this.testPlatformCollision(this.staticPlatforms[idx], prevY);
          }
        }
      }
      for (let i = 0; i < this.movingPlatforms.length; i++) {
        this.testPlatformCollision(this.movingPlatforms[i], prevY);
      }

      if (this.frameLandedPlatform && this.playerVel.y <= 0) {
        this.playerPos.y = Math.max(this.playerPos.y, this.frameBestLandY);
        this.playerVel.y = 0;
      }

      this.resolveSolidColliders();
      this.grounded = false;
      this.groundedPlatform = null;
      this.inWater = false;
      this.jumpedFromWater = false;
      this.wasInWaterRecently = false;
      this.airJumpsRemaining = MAX_AIR_JUMPS;
      this.squashY = THREE.MathUtils.damp(this.squashY, 1.0, 12, dt);

      const flyHorizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      if (this.cameraMode !== 'firstperson') {
        this.playerRig.setFirstPersonMode(false);
        this.playerAnimOpts.verticalVel = this.playerVel.y;
        this.playerAnimOpts.justLanded = false;
        this.playerAnimOpts.caught = false;
        this.playerRig.updateAnimation(dt, flyHorizSpeed, false, false, this.squashY, false, 0, this.playerAnimOpts);
      } else {
        this.playerRig.setFirstPersonMode(true);
      }
      return;
    }

    // 3B. Climbable Ladder Detection & Climbing Mode
    if (!this.activeLadder && this.ladderCooldown <= 0) {
      for (let i = 0; i < this.world.ladders.length; i++) {
        const lad = this.world.ladders[i];
        const dx = this.playerPos.x - (lad.def.x + lad.outwardX * 0.35);
        const dz = this.playerPos.z - (lad.def.z + lad.outwardZ * 0.35);
        const distSq = dx * dx + dz * dz;

        if (
          distSq <= 1.35 * 1.35 &&
          this.playerPos.y >= lad.def.bottomY - 0.5 &&
          this.playerPos.y <= lad.def.topY - 0.25
        ) {
          const towardLadder = -(_moveDir.x * lad.outwardX + _moveDir.z * lad.outwardZ);
          if (towardLadder > 0.2 || (this.inWater && (jumpHeld || _moveDir.lengthSq() > 0.05))) {
            this.activeLadder = lad;
            this.inWater = false;
            this.grounded = false;
            this.groundedPlatform = null;
            this.playerVel.set(0, 0, 0);
            this.showBanner('Climbing Ladder — Hold Move or Jump to climb up', 'info', 2.2);
            this.emitHud();
            break;
          }
        }
      }
    }

    if (this.activeLadder) {
      const lad = this.activeLadder;
      const towardLadder = -(_moveDir.x * lad.outwardX + _moveDir.z * lad.outwardZ);
      let climbDir = 0;
      if (towardLadder > 0.15 || jumpHeld || inputZ < -0.2) {
        climbDir = 1;
      } else if (towardLadder < -0.45 || inputZ > 0.35) {
        climbDir = -1;
      }

      const climbSpeed = climbDir * 5.6;
      const rungX = lad.def.x + lad.outwardX * 0.44;
      const rungZ = lad.def.z + lad.outwardZ * 0.44;
      const snap = 1 - Math.exp(-16 * dt);
      this.playerPos.x = THREE.MathUtils.lerp(this.playerPos.x, rungX, snap);
      this.playerPos.z = THREE.MathUtils.lerp(this.playerPos.z, rungZ, snap);
      this.playerPos.y += climbSpeed * dt;

      // Face inward toward the ladder rungs in Top-Down mode
      if (this.cameraMode === 'topdown') {
        const inwardYaw = Math.atan2(lad.outwardX, lad.outwardZ);
        let diff = inwardYaw - this.playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerYaw += diff * snap;
      }

      // Rhythmic ladder rung footsteps
      if (Math.abs(climbSpeed) > 0.5) {
        this.footstepAccum += dt * 1.4;
        if (this.footstepAccum >= 0.34) {
          this.footstepAccum = 0;
          this.audio.playFootstep();
        }
      }

      // Reached the top of the ladder -> vault cleanly onto the platform!
      if (this.playerPos.y >= lad.def.topY - 0.08) {
        this.playerPos.set(lad.def.exitPoint[0], lad.def.exitPoint[1] + 0.04, lad.def.exitPoint[2]);
        this.playerVel.set(0, 0, 0);
        this.activeLadder = null;
        this.ladderCooldown = 0.45;
        this.grounded = true;
        this.inWater = false;
        this.airJumpsRemaining = MAX_AIR_JUMPS;
        this.squashY = 0.86;
        this.audio.playLand(0.9);
        this.emitHud(true);
      } else if (this.playerPos.y <= this.currentLevel.waterConfig.surfaceY - 0.5 && climbDir < 0) {
        // Climbed back down into water
        this.activeLadder = null;
        this.ladderCooldown = 0.45;
        this.inWater = true;
        this.emitHud();
      }

      this.squashY = THREE.MathUtils.damp(this.squashY, 1.0, 12, dt);
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.setFirstPersonMode(this.cameraMode === 'firstperson');
      this.playerRig.updateAnimation(dt, 0, false, false, this.squashY, true, climbSpeed);
      return;
    }

    const maxSpeed = this.inWater ? WATER_MOVE_SPEED : MOVE_SPEED;
    const targetVx = _moveDir.x * maxSpeed;
    const targetVz = _moveDir.z * maxSpeed;

    // Snappy acceleration on stone, slightly floatier control mid-air or in water
    const accel = this.grounded ? 18 : this.inWater ? 8 : 11;
    const blend = 1 - Math.exp(-accel * dt);
    this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, targetVx, blend);
    this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, targetVz, blend);

    // Rotate character facing direction smoothly in Top-Down mode
    if (this.cameraMode === 'topdown' && _moveDir.lengthSq() > 0.04) {
      const desiredYaw = Math.atan2(-_moveDir.x, -_moveDir.z);
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-14 * dt));
    }

    // 4. Jump buffering + coyote time + mid-air double jump
    if (this.grounded || this.inWater) {
      this.coyoteTimer = COYOTE_TIME;
      this.airJumpsRemaining = MAX_AIR_JUMPS;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      if (this.coyoteTimer > 0) {
        const jumpingFromWater = this.inWater;
        this.playerVel.y = jumpingFromWater ? JUMP_VELOCITY * 1.08 : JUMP_VELOCITY;
        this.grounded = false;
        this.groundedPlatform = null;
        this.inWater = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.airJumpsRemaining = MAX_AIR_JUMPS;
        this.squashY = 1.22;
        this.audio.playJump(jumpingFromWater, false);

        if (jumpingFromWater) {
          this.jumpedFromWater = true;
          this.wasInWaterRecently = true;
          this.splashAge = 0;
          this.splashRing.position.set(
            this.playerPos.x,
            this.currentLevel.waterConfig.surfaceY + 0.1,
            this.playerPos.z,
          );
          this.world.particles.emitWaterSplash(
            this.playerPos.x,
            this.currentLevel.waterConfig.surfaceY,
            this.playerPos.z,
            0.85,
            this.currentLevel.theme.wakeColor,
          );
          this.notifyMonstersWaterMovement('jump');
        }
      } else if (this.airJumpsRemaining > 0) {
        this.airJumpsRemaining -= 1;
        this.playerVel.y = DOUBLE_JUMP_VELOCITY;
        this.grounded = false;
        this.groundedPlatform = null;
        this.jumpBufferTimer = 0;
        this.squashY = 1.28;
        this.world.particles.emitDoubleJump(this.playerPos.x, this.playerPos.y, this.playerPos.z);
        this.audio.playJump(false, true);
      }
    }

    // 5. Gravity & vertical integration
    if (!this.inWater) {
      this.playerVel.y -= GRAVITY * dt;
      this.playerVel.y = Math.max(this.playerVel.y, -28);
    } else {
      // Gentle buoyancy in water
      const waterRestY = this.currentLevel.waterConfig.surfaceY - 0.55;
      const depthError = waterRestY - this.playerPos.y;
      this.playerVel.y += depthError * 18 * dt;
      this.playerVel.y *= Math.exp(-6 * dt);
    }

    const prevY = this.playerPos.y;
    const prevGrounded = this.grounded;
    const fallSpeedBeforeLanding = -this.playerVel.y;

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;
    this.playerPos.y += this.playerVel.y * dt;

    // Keep player strictly inside the arena bounds
    const maxBoundX = this.currentLevel.chamber.halfWidth - 9;
    const maxBoundZ = this.currentLevel.chamber.halfDepth - 9;
    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -maxBoundX, maxBoundX);
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -maxBoundZ, maxBoundZ);

    // 6. Platform solid collision (side wall push-out + top landing + underside ceiling block)
    // Uses spatial hash grid for static platforms + direct check for moving platforms (zero closure GC!)
    this.frameLandedPlatform = null;
    this.frameBestLandY = -Infinity;

    const CELL = 16;
    const queryPad = PLAYER_RADIUS + 0.7;
    const minCx = Math.floor((this.playerPos.x - queryPad) / CELL);
    const maxCx = Math.floor((this.playerPos.x + queryPad) / CELL);
    const minCz = Math.floor((this.playerPos.z - queryPad) / CELL);
    const maxCz = Math.floor((this.playerPos.z + queryPad) / CELL);
    const stamp = ++this.platformQueryStamp;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.staticPlatformGrid.get(((cx + 512) << 12) | (cz + 512));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i];
          if (this.staticPlatformStamps[idx] === stamp) continue;
          this.staticPlatformStamps[idx] = stamp;
          this.testPlatformCollision(this.staticPlatforms[idx], prevY);
        }
      }
    }

    for (let i = 0; i < this.movingPlatforms.length; i++) {
      this.testPlatformCollision(this.movingPlatforms[i], prevY);
    }

    const landedPlatform = this.frameLandedPlatform;
    const bestLandY = this.frameBestLandY;

    // 6B. Multi-pass solid wall, ruin, pillar, obelisk, tree, brazier & rock-crag collision solver
    // Guarantees the player can NEVER walk, jump, or swim through any solid wall or structure!
    this.resolveSolidColliders();

    let justLanded = false;
    if (landedPlatform) {
      const exitedWaterNow = this.inWater || this.jumpedFromWater || this.wasInWaterRecently;
      this.playerPos.y = bestLandY;
      this.playerVel.y = 0;
      this.grounded = true;
      this.groundedPlatform = landedPlatform;
      this.inWater = false;
      this.airJumpsRemaining = MAX_AIR_JUMPS;
      this.jumpedFromWater = false;
      this.wasInWaterRecently = false;

      if (exitedWaterNow) {
        // Distinct "water se niklna" sound when climbing/jumping out of water onto dry stone
        this.audio.playWaterExit();
      } else if (!prevGrounded && fallSpeedBeforeLanding > 3.5) {
        justLanded = true;
        this.squashY = 0.8;
        this.world.particles.emitLandingDust(
          this.playerPos.x,
          this.playerPos.y,
          this.playerPos.z,
          this.currentLevel.theme.cobbleTint,
        );
        this.audio.playLand(fallSpeedBeforeLanding / 11);
      }
    } else {
      this.grounded = false;
      this.groundedPlatform = null;
    }

    // 7. Rotating obstacle bar collision (sweeping knockback if player doesn't jump over!)
    for (let i = 0; i < this.world.rotators.length; i++) {
      const rot = this.world.rotators[i];
      const [px, py, pz] = rot.def.pivot;
      const barY = py + rot.def.barHeightOffset;
      const barBottom = barY - rot.def.barRadius;
      const barTop = barY + rot.def.barRadius;

      // Vertical overlap check (jumping cleanly clears the sweeping beam!)
      if (this.playerPos.y + PLAYER_HEIGHT < barBottom || this.playerPos.y > barTop) {
        continue;
      }

      // Check center hub spindle collision
      const hubDx = this.playerPos.x - px;
      const hubDz = this.playerPos.z - pz;
      const hubMin = 0.45 + PLAYER_RADIUS;
      const hubDistSq = hubDx * hubDx + hubDz * hubDz;
      if (hubDistSq < hubMin * hubMin && hubDistSq > 0.0001) {
        const d = Math.sqrt(hubDistSq);
        const push = hubMin - d;
        this.playerPos.x += (hubDx / d) * push;
        this.playerPos.z += (hubDz / d) * push;
      }

      // Check each sweeping beam arm segment in XZ
      const armCount = rot.def.arms === 4 ? 2 : 1;
      const halfLen = rot.def.barLength * 0.5;
      const hitRadius = rot.def.barRadius + PLAYER_RADIUS;

      for (let a = 0; a < armCount; a++) {
        const theta = rot.angle + a * (Math.PI / 2);
        const dirX = Math.cos(theta);
        const dirZ = -Math.sin(theta);

        const relX = this.playerPos.x - px;
        const relZ = this.playerPos.z - pz;
        const proj = THREE.MathUtils.clamp(relX * dirX + relZ * dirZ, -halfLen, halfLen);

        const closestX = px + dirX * proj;
        const closestZ = pz + dirZ * proj;
        const sepX = this.playerPos.x - closestX;
        const sepZ = this.playerPos.z - closestZ;
        const sepDistSq = sepX * sepX + sepZ * sepZ;

        if (sepDistSq < hitRadius * hitRadius && Math.abs(proj) > 0.42) {
          const sepDist = Math.sqrt(Math.max(0.0001, sepDistSq));
          const nx = sepX / sepDist;
          const nz = sepZ / sepDist;
          const push = hitRadius - sepDist + 0.05;

          this.playerPos.x += nx * push;
          this.playerPos.z += nz * push;

          // Tangential sweep velocity imparts realistic knockback
          const tangX = -dirZ * Math.sign(rot.def.angularSpeed) * Math.sign(proj);
          const tangZ = dirX * Math.sign(rot.def.angularSpeed) * Math.sign(proj);
          this.playerVel.x = (nx * 0.55 + tangX * 0.85) * 8.5;
          this.playerVel.z = (nz * 0.55 + tangZ * 0.85) * 8.5;
          this.playerVel.y = Math.max(this.playerVel.y, 3.8);
          this.grounded = false;
          this.groundedPlatform = null;
          this.shakeIntensity = Math.min(0.45, this.shakeIntensity + 0.24);
          this.audio.playLand(1.6);
        }
      }
    }

    // Re-enforce solid wall/pillar collision after any rotating-bar knockback
    this.resolveSolidColliders();

    // 8. Water entry & continuous movement/running/jumping sensor for all monsters
    const waterSurfaceY = this.currentLevel.waterConfig.surfaceY;
    if (!this.grounded && this.playerPos.y <= waterSurfaceY - 0.32) {
      if (!this.inWater) {
        this.inWater = true;
        this.airJumpsRemaining = MAX_AIR_JUMPS;
        this.jumpedFromWater = false;
        this.wasInWaterRecently = true;
        this.waterMoveRippleTimer = 0;
        this.waterStepAccum = 0.16;
        this.splashAge = 0;
        this.splashRing.position.set(
          this.playerPos.x,
          waterSurfaceY + 0.1,
          this.playerPos.z,
        );
        const fallImpact = THREE.MathUtils.clamp(Math.abs(this.playerVel.y) / 11, 0.65, 1.45);
        this.world.particles.emitWaterSplash(
          this.playerPos.x,
          waterSurfaceY,
          this.playerPos.z,
          fallImpact,
          this.currentLevel.theme.wakeColor,
        );
        this.audio.playWaterFallIn(fallImpact);
        this.shakeIntensity = Math.min(0.3, this.shakeIntensity + 0.14);
        _splashPos.copy(this.playerPos);
        this.hooks.onWaterSplash?.(
          _splashPos,
          Math.min(1, Math.abs(this.playerVel.y) / 14),
        );
        this.emitHud(true);
      }
      if (this.playerPos.y < waterSurfaceY - 0.85) {
        this.playerPos.y = waterSurfaceY - 0.85;
      }
    }

    // 9. Relax squash-and-stretch + stone/water running sounds + broadcast ALL water movements
    this.squashY = THREE.MathUtils.damp(this.squashY, 1.0, 12, dt);

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);

    if (this.inWater) {
      const isMovingInWater = horizSpeed > 0.2 || _moveDir.lengthSq() > 0.01;
      if (isMovingInWater) {
        const moveKind = horizSpeed > 3.0 ? 'run' : 'move';
        this.notifyMonstersWaterMovement(moveKind);

        // Rhythmic "water mai runing" slosh-splash steps synced to player speed in water
        if (horizSpeed > 0.65) {
          const speedRatio = THREE.MathUtils.clamp(horizSpeed / WATER_MOVE_SPEED, 0.45, 1.2);
          this.waterStepAccum += dt * (2.6 + speedRatio * 1.4);
          if (this.waterStepAccum >= 1.0) {
            this.waterStepAccum = 0;
            this.audio.playWaterRunStep(speedRatio);
          }
        }

        this.waterMoveRippleTimer += dt;
        if (this.waterMoveRippleTimer >= 0.42) {
          this.waterMoveRippleTimer = 0;
          if (this.splashAge > 0.45) {
            this.splashAge = 0.25;
            this.splashRing.position.set(
              this.playerPos.x,
              waterSurfaceY + 0.1,
              this.playerPos.z,
            );
          }
        }
      } else {
        this.waterStepAccum = 0.5;
        // Even while treading water, monsters already hunting read surface disturbance
        for (let i = 0; i < this.monsters.length; i++) {
          if (this.monsters[i].getState() === MonsterState.CHASE) {
            this.monsters[i].onWaterMovement(this.playerPos, this.playerVel, 'move');
          }
        }
      }
    } else if (this.jumpedFromWater) {
      // Mid-air after jumping from water: monsters read the jump trajectory until player lands safely
      this.notifyMonstersWaterMovement('jump');
    }

    if (this.grounded && horizSpeed > 1.5) {
      const isRunning = horizSpeed > 4.2;
      this.footstepAccum += dt * (horizSpeed / MOVE_SPEED);
      if (this.footstepAccum >= (isRunning ? 0.3 : 0.38)) {
        this.footstepAccum = 0;
        this.audio.playFootstep(isRunning);
      }
    } else {
      this.footstepAccum = 0.22;
    }

    // Sync 3D player rig transform (skip hidden bone animation in First-Person mode to save CPU/GC)
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    if (this.cameraMode !== 'firstperson') {
      this.playerRig.setFirstPersonMode(false);
      this.playerAnimOpts.verticalVel = this.playerVel.y;
      this.playerAnimOpts.justLanded = justLanded;
      this.playerAnimOpts.caught = false;
      this.playerRig.updateAnimation(
        dt,
        horizSpeed,
        this.grounded,
        this.inWater,
        this.squashY,
        false,
        0,
        this.playerAnimOpts,
      );
    }
  }

  private testPlatformCollision(plat: RuntimePlatform, prevY: number): void {
    const reachX =
      plat.def.shape === 'box'
        ? plat.halfWidth + PLAYER_RADIUS + 0.6
        : plat.radius + PLAYER_RADIUS + 0.6;
    const reachZ =
      plat.def.shape === 'box'
        ? plat.halfDepth + PLAYER_RADIUS + 0.6
        : plat.radius + PLAYER_RADIUS + 0.6;
    if (
      Math.abs(this.playerPos.x - plat.currentPos.x) > reachX ||
      Math.abs(this.playerPos.z - plat.currentPos.z) > reachZ
    ) {
      return;
    }

    const topY = plat.currentPos.y;
    const bottomY = topY - plat.thickness;

    const onFootprint = pointOnPlatformXZ(
      this.playerPos.x,
      this.playerPos.z,
      plat,
      PLAYER_RADIUS * 0.72,
    );

    if (onFootprint) {
      const wasAbove = prevY >= topY - 0.24;
      const nowTouching = this.playerPos.y <= topY + 0.08;
      if (wasAbove && nowTouching && this.playerVel.y <= 0.6) {
        if (topY > this.frameBestLandY) {
          this.frameBestLandY = topY;
          this.frameLandedPlatform = plat;
        }
        return;
      }

      const headPrev = prevY + PLAYER_HEIGHT;
      const headNow = this.playerPos.y + PLAYER_HEIGHT;
      if (headPrev <= bottomY + 0.15 && headNow >= bottomY && this.playerVel.y > 0) {
        this.playerPos.y = bottomY - PLAYER_HEIGHT;
        this.playerVel.y = 0;
        return;
      }
    }

    if (this.playerPos.y + PLAYER_HEIGHT > bottomY + 0.08 && this.playerPos.y < topY - 0.16) {
      const dx = this.playerPos.x - plat.currentPos.x;
      const dz = this.playerPos.z - plat.currentPos.z;
      const canMantle =
        !this.grounded &&
        topY <= 1.45 &&
        this.playerVel.y > -2.0 &&
        topY - this.playerPos.y <= 1.15 &&
        _moveDir.lengthSq() > 0.04;

      if (plat.def.shape === 'box') {
        const clampX = THREE.MathUtils.clamp(dx, -plat.halfWidth, plat.halfWidth);
        const clampZ = THREE.MathUtils.clamp(dz, -plat.halfDepth, plat.halfDepth);
        const offX = dx - clampX;
        const offZ = dz - clampZ;
        const distSq = offX * offX + offZ * offZ;

        if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
          const pushInward = -(_moveDir.x * offX + _moveDir.z * offZ);
          if (canMantle && pushInward > 0.01) {
            const dist = Math.sqrt(Math.max(0.0001, distSq));
            this.playerPos.x -= (offX / dist) * 0.42;
            this.playerPos.z -= (offZ / dist) * 0.42;
            this.frameBestLandY = Math.max(this.frameBestLandY, topY);
            this.frameLandedPlatform = plat;
            this.audio.playJump();
            return;
          }

          if (distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const nx = offX / dist;
            const nz = offZ / dist;
            const push = PLAYER_RADIUS - dist;
            this.playerPos.x += nx * push;
            this.playerPos.z += nz * push;
            const vn = this.playerVel.x * nx + this.playerVel.z * nz;
            if (vn < 0) {
              this.playerVel.x -= vn * nx;
              this.playerVel.z -= vn * nz;
            }
          } else {
            const penX = plat.halfWidth - Math.abs(dx);
            const penZ = plat.halfDepth - Math.abs(dz);
            if (penX < penZ) {
              const s = dx >= 0 ? 1 : -1;
              this.playerPos.x += s * (penX + PLAYER_RADIUS);
              if (this.playerVel.x * s < 0) this.playerVel.x = 0;
            } else {
              const s = dz >= 0 ? 1 : -1;
              this.playerPos.z += s * (penZ + PLAYER_RADIUS);
              if (this.playerVel.z * s < 0) this.playerVel.z = 0;
            }
          }
        }
      } else {
        const minDist = plat.radius + PLAYER_RADIUS;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const pushInward = -(_moveDir.x * nx + _moveDir.z * nz);
          if (canMantle && pushInward > 0.02) {
            this.playerPos.x -= nx * 0.45;
            this.playerPos.z -= nz * 0.45;
            this.frameBestLandY = Math.max(this.frameBestLandY, topY);
            this.frameLandedPlatform = plat;
            this.audio.playJump();
            return;
          }

          const push = minDist - dist;
          this.playerPos.x += nx * push;
          this.playerPos.z += nz * push;
          const vn = this.playerVel.x * nx + this.playerVel.z * nz;
          if (vn < 0) {
            this.playerVel.x -= vn * nx;
            this.playerVel.z -= vn * nz;
          }
        }
      }
    }
  }

  private resolveSolidColliders(): void {
    const colliders = this.world.solidColliders;
    const r = PLAYER_RADIUS;
    const rSq = r * r;

    // 3 solver passes guarantee rock-solid corner sliding with zero wall clipping
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];

        // Skip if player cleanly clears collider vertically
        if (this.playerPos.y + PLAYER_HEIGHT <= c.minY + 0.05 || this.playerPos.y >= c.maxY - 0.05) {
          continue;
        }

        const dx = this.playerPos.x - c.x;
        const dz = this.playerPos.z - c.z;

        if (c.shape === 'box') {
          const hw = c.halfWidth ?? 0.5;
          const hd = c.halfDepth ?? 0.5;
          if (Math.abs(dx) > hw + r || Math.abs(dz) > hd + r) continue;
          const clampX = THREE.MathUtils.clamp(dx, -hw, hw);
          const clampZ = THREE.MathUtils.clamp(dz, -hd, hd);
          const offX = dx - clampX;
          const offZ = dz - clampZ;
          const distSq = offX * offX + offZ * offZ;

          if (distSq < rSq) {
            if (distSq > 0.00001) {
              const dist = Math.sqrt(distSq);
              const nx = offX / dist;
              const nz = offZ / dist;
              const push = r - dist;
              this.playerPos.x += nx * push;
              this.playerPos.z += nz * push;
              const vn = this.playerVel.x * nx + this.playerVel.z * nz;
              if (vn < 0) {
                this.playerVel.x -= vn * nx;
                this.playerVel.z -= vn * nz;
              }
            } else {
              // Player center is inside the box; push out along shallowest axis
              const penX = hw - Math.abs(dx);
              const penZ = hd - Math.abs(dz);
              if (penX < penZ) {
                const s = dx >= 0 ? 1 : -1;
                this.playerPos.x += s * (penX + r);
                if (this.playerVel.x * s < 0) this.playerVel.x = 0;
              } else {
                const s = dz >= 0 ? 1 : -1;
                this.playerPos.z += s * (penZ + r);
                if (this.playerVel.z * s < 0) this.playerVel.z = 0;
              }
            }
          }
        } else {
          const minDist = (c.radius ?? 0.5) + r;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            let nx = 1;
            let nz = 0;
            let dist = 0;
            if (distSq > 0.00001) {
              dist = Math.sqrt(distSq);
              nx = dx / dist;
              nz = dz / dist;
            }
            const push = minDist - dist;
            this.playerPos.x += nx * push;
            this.playerPos.z += nz * push;
            const vn = this.playerVel.x * nx + this.playerVel.z * nz;
            if (vn < 0) {
              this.playerVel.x -= vn * nx;
              this.playerVel.z -= vn * nz;
            }
          }
        }
      }
    }
  }

  private checkTriggers(_dt: number): void {
    // 1. Checkpoints 1 & 2 trigger volumes (ready for future respawn integration)
    for (let i = 0; i < this.world.checkpoints.length; i++) {
      const cp = this.world.checkpoints[i];
      if (cp.activated) continue;

      const dx = this.playerPos.x - cp.def.position[0];
      const dz = this.playerPos.z - cp.def.position[2];
      const dy = Math.abs(this.playerPos.y - cp.def.position[1]);

      if (dx * dx + dz * dz <= cp.def.triggerRadius * cp.def.triggerRadius && dy < 2.2) {
        cp.activated = true;
        cp.activationFlash = 1.0;
        cp.padMat.emissiveIntensity = 2.4;
        cp.crystalMat.emissiveIntensity = 3.6;
        this.world.particles.emitCheckpointBurst(
          cp.def.position[0],
          cp.def.position[1],
          cp.def.position[2],
          cp.def.glowColor,
        );

        this.checkpointsReached.add(cp.def.index);
        this.sortedCheckpoints = Array.from(this.checkpointsReached).sort((a, b) => a - b);
        if (cp.def.index > this.activeCheckpointIndex) {
          this.activeCheckpointIndex = cp.def.index;
          this.activeSpawnPos.set(...cp.def.spawnPoint);
          this.activeSpawnYaw = cp.def.spawnYaw;
          this.activeSpawnPlatformId = cp.def.platformId;
        }

        this.audio.playCheckpoint();
        this.hooks.onCheckpointReached?.(cp.def);
        this.emitHud(true);
      }
    }

    // 2. Final Glowing Portal trigger area — Complete Part 3 Victory System!
    const portal = this.world.portal;
    const pdx = this.playerPos.x - portal.def.position[0];
    const pdz = this.playerPos.z - portal.def.position[2];
    const pdy = this.playerPos.y - portal.def.position[1];

    const insidePortal =
      pdx * pdx + pdz * pdz <= portal.def.triggerRadius * portal.def.triggerRadius &&
      pdy >= -0.6 &&
      pdy <= portal.def.triggerHeight;

    if (insidePortal && !portal.entered && !this.playerCaught && this.screen === 'playing') {
      portal.entered = true;
      this.portalReached = true;
      this.playerVel.set(0, 0, 0);
      this.heldKeys.clear();
      this.joystickVec.set(0, 0);
      this.virtualJumpHeld = false;
      this.isPointerDragging = false;
      this.bannerMessage = null;
      this.bannerTimer = 0;

      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }

      // Immediately disengage all 3 monsters & prevent any further death triggers
      for (let i = 0; i < this.monsters.length; i++) {
        this.monsters[i].calmForVictory();
      }
      this.audio.playPortalTrigger();
      this.audio.setAmbientLevel(0.06);
      this.screen = 'victory';
      this.hooks.onPortalTriggered?.(portal.def);

      const summary: VictorySummary = {
        levelId: this.currentLevel.id,
        levelName: this.currentLevel.name,
        totalLevels: LEVELS.length,
        runTimeSeconds: Math.round(this.runTimeSeconds * 10) / 10,
        timeRemainingSeconds: Math.round(this.timeRemainingSeconds * 10) / 10,
        checkpointsReached: this.checkpointsReached.size,
        catchesCount: this.catchesCount,
        livesRemaining: this.lives,
        maxLives: MAX_PLAYER_LIVES,
        cameraMode: this.cameraMode,
      };
      this.onVictory?.(summary);
      this.emitHud();
    }
  }

  private triggerGameOver(reason: GameOverReason): void {
    if (this.screen !== 'playing') return;
    this.screen = 'gameover';
    this.playerCaught = false;
    this.flying = false;
    this.catchingMonster = null;
    this.playerVel.set(0, 0, 0);
    this.heldKeys.clear();
    this.joystickVec.set(0, 0);
    this.virtualJumpHeld = false;
    this.isPointerDragging = false;
    this.bannerMessage = null;
    this.bannerTimer = 0;
    this.playerRig.setFirstPersonMode(false);

    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }

    for (let i = 0; i < this.monsters.length; i++) {
      this.monsters[i].calmForVictory();
    }

    this.audio.playGameOver();
    this.audio.setAmbientLevel(0.06);

    const summary: GameOverSummary = {
      levelId: this.currentLevel.id,
      levelName: this.currentLevel.name,
      reason,
      runTimeSeconds: Math.round(this.runTimeSeconds * 10) / 10,
      timeRemainingSeconds: Math.round(this.timeRemainingSeconds * 10) / 10,
      checkpointsReached: this.checkpointsReached.size,
      catchesCount: this.catchesCount,
      livesRemaining: this.lives,
      maxLives: MAX_PLAYER_LIVES,
    };
    this.onGameOver?.(summary);
    this.emitHud();
  }

  private updateActiveCamera(dt: number): void {
    // Decay camera shake
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 9, dt);
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;

    if (this.cameraMode === 'topdown') {
      if (this.playerCaught) {
        const focusMonster = this.catchingMonster ?? this.monsters[0];
        if (focusMonster) {
          // Dramatic close-in overhead framing centered between caught player and attacking monster
          const midX = (this.playerPos.x + focusMonster.position.x) * 0.5;
          const midZ = (this.playerPos.z + focusMonster.position.z) * 0.5;
          _camGoal.set(
            midX + Math.sin(this.topDownOrbitAngle) * 8.5,
            this.playerPos.y + 9.2,
            midZ + Math.cos(this.topDownOrbitAngle) * 8.5,
          );
          this.camera.position.set(
            THREE.MathUtils.damp(this.camera.position.x, _camGoal.x, 8, dt) + shakeX,
            THREE.MathUtils.damp(this.camera.position.y, _camGoal.y, 8, dt) + shakeY,
            THREE.MathUtils.damp(this.camera.position.z, _camGoal.z, 8, dt),
          );
          _camTarget.set(midX, this.playerPos.y + 1.6, midZ);
          this.camera.lookAt(_camTarget);
          return;
        }
      }

      // Tactical Top-Down Roblox Obby Camera with smooth exponential damping
      const dist = 12.2;
      const height = 16.0;
      _camGoal.set(
        this.playerPos.x + Math.sin(this.topDownOrbitAngle) * dist,
        this.playerPos.y + height,
        this.playerPos.z + Math.cos(this.topDownOrbitAngle) * dist,
      );

      const dampLambda = 7.5;
      this.camera.position.set(
        THREE.MathUtils.damp(this.camera.position.x, _camGoal.x, dampLambda, dt) + shakeX,
        THREE.MathUtils.damp(this.camera.position.y, _camGoal.y, dampLambda, dt) + shakeY,
        THREE.MathUtils.damp(this.camera.position.z, _camGoal.z, dampLambda, dt),
      );

      // Look slightly ahead of player for clear jump depth perception
      _camTarget.set(
        this.playerPos.x - Math.sin(this.topDownOrbitAngle) * 2.1,
        this.playerPos.y + 0.85,
        this.playerPos.z - Math.cos(this.topDownOrbitAngle) * 2.1,
      );
      this.camera.lookAt(_camTarget);
    } else {
      // First-Person Eye-Level Camera with subtle walk head-bob
      const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (this.grounded && horizSpeed > 1.2) {
        this.walkBobPhase += dt * 10.5;
      }
      const headBob =
        this.grounded && horizSpeed > 1.2 ? Math.sin(this.walkBobPhase) * 0.055 : 0;

      this.camera.position.set(
        this.playerPos.x + shakeX * 0.5,
        this.playerPos.y + 1.56 + headBob + shakeY * 0.5,
        this.playerPos.z,
      );

      if (this.playerCaught) {
        const focusMonster = this.catchingMonster ?? this.monsters[0];
        if (focusMonster) {
          // Lock gaze directly onto the attacking monster's towering speaker head during catch sequence
          _lookAt.set(
            focusMonster.position.x,
            focusMonster.position.y + 2.65,
            focusMonster.position.z,
          );
          this.camera.lookAt(_lookAt);
        }
      } else {
        const cosPitch = Math.cos(this.fpPitch);
        _lookAt.set(
          this.camera.position.x - Math.sin(this.cameraYaw) * cosPitch,
          this.camera.position.y + Math.sin(this.fpPitch),
          this.camera.position.z - Math.cos(this.cameraYaw) * cosPitch,
        );
        this.camera.lookAt(_lookAt);
      }
    }
  }

  private notifyMonstersWaterMovement(kind: 'splash' | 'move' | 'run' | 'jump'): void {
    if (this.screen !== 'playing' || this.playerCaught) return;
    for (let i = 0; i < this.monsters.length; i++) {
      this.monsters[i].onWaterMovement(this.playerPos, this.playerVel, kind);
    }
  }

  /**
   * Ready for Part 2+ Monster AI: returns true whenever the player is standing safely on a
   * ceramic-tiled refuge block or elevated platform out of the water (monster cannot attack).
   */
  public isPlayerInSafeZone(): boolean {
    return this.flying || (this.grounded && !this.inWater && this.groundedPlatform !== null);
  }

  /** Returns all designated monster-safe water refuge platforms for future AI pathfinding */
  public getSafeZonePlatforms(): RuntimePlatform[] {
    return this.world.platforms.filter((p) => p.def.safeFromMonster || p.def.kind !== 'moving');
  }

  private getAggregateMonsterStatus(): { state: MonsterState; cooldownRemaining: number } {
    let state = MonsterState.WANDER;
    let maxCooldown = 0;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      const ms = m.getState();
      if (ms === MonsterState.ATTACK) {
        return { state: MonsterState.ATTACK, cooldownRemaining: 0 };
      }
      if (ms === MonsterState.CHASE) {
        state = MonsterState.CHASE;
      } else if (ms === MonsterState.SAFE_COOLDOWN) {
        if (state !== MonsterState.CHASE) state = MonsterState.SAFE_COOLDOWN;
        maxCooldown = Math.max(maxCooldown, m.getSafeCooldownRemaining());
      }
    }

    return { state, cooldownRemaining: maxCooldown };
  }

  private emitHud(force = true): void {
    const monsterStatus = this.getAggregateMonsterStatus();
    const elevation = Math.round(Math.max(0, this.playerPos.y) * 10) / 10;
    const cooldown = Math.ceil(monsterStatus.cooldownRemaining * 10) / 10;
    const remainSecsWhole = Math.ceil(this.timeRemainingSeconds);
    const hudKey = `${this.levelIndex}|${this.activeCheckpointIndex}|${this.sortedCheckpoints.length}|${this.inWater ? 1 : 0}|${this.flying ? 1 : 0}|${monsterStatus.state}|${cooldown}|${elevation}|${remainSecsWhole}|${this.lives}|${this.bannerMessage ?? ''}|${this.playerCaught ? 1 : 0}|${this.portalReached ? 1 : 0}`;
    if (!force && hudKey === this.lastHudKey) {
      return;
    }
    this.lastHudKey = hudKey;

    const label =
      this.activeCheckpointIndex === 0
        ? 'Start'
        : `Checkpoint ${this.activeCheckpointIndex}`;

    this.onHudUpdate({
      levelId: this.currentLevel.id,
      levelName: this.currentLevel.name,
      totalLevels: LEVELS.length,
      activeCheckpointIndex: this.activeCheckpointIndex,
      totalCheckpoints: this.currentLevel.checkpoints.length,
      activeCheckpointLabel: label,
      checkpointsReached: this.sortedCheckpoints,
      portalReached: this.portalReached,
      inWater: this.inWater,
      inSafeZone: this.isPlayerInSafeZone(),
      climbing: this.activeLadder !== null,
      cameraMode: this.cameraMode,
      elevation,
      bannerMessage: this.bannerMessage,
      bannerTone: this.bannerTone,
      monsterState: monsterStatus.state,
      safeCooldownRemaining: cooldown,
      playerCaught: this.playerCaught,
      runTimeSeconds: Math.round(this.runTimeSeconds * 10) / 10,
      timeRemainingSeconds: Math.round(this.timeRemainingSeconds * 10) / 10,
      timeLimitSeconds: this.currentLevel.timeLimitSeconds,
      lives: this.lives,
      maxLives: MAX_PLAYER_LIVES,
      catchesCount: this.catchesCount,
      flying: this.flying,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    cancelAnimationFrame(this.resizeRafId);
    clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('orientationchange', this.boundResize);
    window.visualViewport?.removeEventListener('resize', this.boundResize);
    window.visualViewport?.removeEventListener('scroll', this.boundResize);
    document.removeEventListener('fullscreenchange', this.boundResize);
    window.screen?.orientation?.removeEventListener?.('change', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.boundPointerDown);
    dom.removeEventListener('webglcontextlost', this.boundContextLost);

    if (document.pointerLockElement === dom) {
      document.exitPointerLock();
    }

    for (let i = 0; i < this.monsters.length; i++) {
      this.monsters[i].dispose();
    }
    for (let i = 0; i < this.monsterPool.length; i++) {
      this.monsterPool[i].dispose();
    }
    this.monsterPool.length = 0;

    for (const cached of this.worldCache.values()) {
      cached.world.dispose();
    }
    this.worldCache.clear();
    this.playerRig.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.splashRing.geometry.dispose();
    (this.splashRing.material as THREE.Material).dispose();
    this.postProcessing?.dispose();
    this.postProcessing = null;
    this.renderer.dispose();

    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
