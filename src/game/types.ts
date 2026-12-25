import * as THREE from 'three';

export type CameraMode = 'topdown' | 'firstperson';

export type GameScreen = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type GameOverReason = 'lives' | 'time';

export type LevelDifficulty = 'Normal' | 'Hard' | 'Extreme' | 'Nightmare';

export interface MonsterSpawnZone {
  id: string;
  preferredPos: [number, number];
  speedScale: number;
}

export interface LevelTheme {
  skyStops: Array<[number, string]>;
  cloudWarmRgba: string;
  cloudCoolRgba: string;
  sunColor: string;
  sunGlowRgba: [string, string, string];
  starAlpha: number;
  fogColor: number;
  fogDensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  sunLightColor: number;
  sunLightIntensity: number;
  rimLightColor: number;
  rimLightIntensity: number;
  waterTroughRgb: [number, number, number];
  waterMidRgb: [number, number, number];
  waterCrestRgb: [number, number, number];
  waterRippleRgb: [number, number, number];
  waterSpecRgb: [number, number, number];
  stoneTint: number;
  cobbleTint: number;
  pillarTints: [number, number, number];
  trimTint: number;
  cragTint: number;
  safeTrimColor: number;
  safeTrimEmissive: number;
  lanternColor: number;
  mistColor: number;
  mistOpacity: number;
  wakeColor: number;
}

export interface LevelDefinition {
  id: number;
  key: string;
  name: string;
  mapType: string;
  difficulty: LevelDifficulty;
  accentHex: string;
  description: string;
  timeLimitSeconds: number;
  waterConfig: WaterZoneConfig;
  chamber: {
    halfWidth: number;
    halfDepth: number;
    wallHeight: number;
  };
  startSpawn: {
    position: [number, number, number];
    yaw: number;
  };
  monsterSpawns: MonsterSpawnZone[];
  platforms: PlatformDef[];
  columns: PoolroomColumnDef[];
  rotatingObstacles: RotatingObstacleDef[];
  checkpoints: CheckpointDef[];
  portal: PortalDef;
  ladders: LadderDef[];
  theme: LevelTheme;
}

export interface VictorySummary {
  levelId: number;
  levelName: string;
  totalLevels: number;
  runTimeSeconds: number;
  timeRemainingSeconds: number;
  checkpointsReached: number;
  catchesCount: number;
  livesRemaining: number;
  maxLives: number;
  cameraMode: CameraMode;
}

export interface GameOverSummary {
  levelId: number;
  levelName: string;
  reason: GameOverReason;
  runTimeSeconds: number;
  timeRemainingSeconds: number;
  checkpointsReached: number;
  catchesCount: number;
  livesRemaining: number;
  maxLives: number;
}

export enum MonsterState {
  WANDER = 'WANDER',
  CHASE = 'CHASE',
  SAFE_COOLDOWN = 'SAFE_COOLDOWN',
  ATTACK = 'ATTACK',
  RESET = 'RESET',
}

export type PlatformShape = 'box' | 'cylinder' | 'octagon';

export type PlatformKind =
  | 'start'
  | 'stone'
  | 'bridge'
  | 'island'
  | 'moving'
  | 'checkpoint'
  | 'portal';

export interface MovingSpec {
  axis: 'x' | 'y' | 'z';
  amplitude: number;
  speed: number;
  phase: number;
}

export interface PlatformDef {
  id: string;
  kind: PlatformKind;
  shape: PlatformShape;
  /** Center X, Top Surface Y, Center Z */
  position: [number, number, number];
  /** For box: [width, thickness, depth]. For cylinder/octagon: [radius, thickness, radius] */
  size: [number, number, number];
  rotationY?: number;
  moving?: MovingSpec;
  hasCragUnderside?: boolean;
  hasBalustrade?: boolean;
  hasRuinArch?: boolean;
  hasHorrorWalls?: 'chapel' | 'watchtower' | 'graveyard' | 'cathedral';
  hasDeadTree?: boolean;
  hasBraziers?: boolean;
  tileTone?: 'warm' | 'cream';
  /** Giant climbable concrete Poolrooms megacolumn shaft beneath a high tiled summit */
  pillarBase?: boolean;
  /** Cantilevered ceramic-tiled parkour ledge/bridge without a full shaft to the water */
  isLedge?: boolean;
  /** Monster-safe tiled refuge block in the water (monster cannot attack player standing here) */
  safeFromMonster?: boolean;
  hasLanterns?: boolean;
  accentColor?: number;
}

export interface PoolroomColumnDef {
  id: string;
  shape: 'box' | 'cylinder';
  x: number;
  z: number;
  /** For box: full width X. For cylinder: radius */
  width: number;
  /** For box: full depth Z. Unused for cylinder */
  depth: number;
  height: number;
  /** Optional subtle architectural base plinth rising slightly out of the water */
  hasWaterPlinth?: boolean;
}

export interface SolidCollider {
  shape: 'box' | 'cylinder';
  /** World center X, Z */
  x: number;
  z: number;
  minY: number;
  maxY: number;
  /** For box: halfWidth & halfDepth. For cylinder: radius */
  halfWidth?: number;
  halfDepth?: number;
  radius?: number;
}

export interface RotatingObstacleDef {
  id: string;
  /** Pivot center X, platform top Y, center Z */
  pivot: [number, number, number];
  /** Height of the sweeping bar above platform top Y */
  barHeightOffset: number;
  /** Full length of the bar (centered on pivot) */
  barLength: number;
  /** Radius/half-thickness of the bar */
  barRadius: number;
  /** Angular velocity in rad/s */
  angularSpeed: number;
  /** Number of arms (2 = straight bar, 4 = cross) */
  arms: 2 | 4;
  initialAngle?: number;
}

export interface CheckpointDef {
  id: string;
  index: number;
  label: string;
  platformId: string;
  /** World center X, platform top Y, center Z */
  position: [number, number, number];
  /** Safe player respawn offset on the checkpoint platform */
  spawnPoint: [number, number, number];
  spawnYaw: number;
  triggerRadius: number;
  glowColor: number;
  accentHex: string;
}

export interface PortalDef {
  id: string;
  platformId: string;
  /** Center X, platform top Y, center Z */
  position: [number, number, number];
  /** Rotation around Y in radians (facing player approach) */
  rotationY: number;
  triggerRadius: number;
  triggerHeight: number;
}

export interface WaterZoneConfig {
  surfaceY: number;
  floorY: number;
  extent: number;
  /** Radius of the central playable basin ready for future monster roaming */
  monsterPatrolBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
}

export interface RuntimePlatform {
  def: PlatformDef;
  group: THREE.Group;
  /** Base center X, top surface Y, center Z */
  basePos: THREE.Vector3;
  /** Current frame center X, top surface Y, center Z */
  currentPos: THREE.Vector3;
  /** Per-frame world displacement delta for carrying the player */
  deltaPos: THREE.Vector3;
  /** Cached dimensions */
  halfWidth: number;
  halfDepth: number;
  thickness: number;
  radius: number;
}

export interface RuntimeRotator {
  def: RotatingObstacleDef;
  group: THREE.Group;
  angle: number;
}

export interface RuntimeCheckpoint {
  def: CheckpointDef;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  crystalMesh: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  crystalMat: THREE.MeshStandardMaterial;
  light?: THREE.PointLight;
  particles: THREE.Points;
  activated: boolean;
  activationFlash: number;
}

export interface RuntimePortal {
  def: PortalDef;
  group: THREE.Group;
  vortexMat: THREE.ShaderMaterial;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  particles: THREE.Points;
  particleAngles: Float32Array;
  particleRadii: Float32Array;
  particleSpeeds: Float32Array;
  particleDepths: Float32Array;
  lightBlue: THREE.PointLight;
  lightPurple?: THREE.PointLight;
  entered: boolean;
}

export interface LadderDef {
  id: string;
  platformId: string;
  /** Ladder anchor position in XZ on the platform rim */
  x: number;
  z: number;
  bottomY: number;
  topY: number;
  /** Outward facing yaw (local +Z points from platform into water) */
  facingYaw: number;
  /** Safe landing spot on top of the platform when finishing climb */
  exitPoint: [number, number, number];
}

export interface RuntimeLadder {
  def: LadderDef;
  group: THREE.Group;
  /** Unit outward normal in XZ pointing away from the platform into the water */
  outwardX: number;
  outwardZ: number;
}

export interface HudSnapshot {
  levelId: number;
  levelName: string;
  totalLevels: number;
  activeCheckpointIndex: number;
  totalCheckpoints: number;
  activeCheckpointLabel: string;
  checkpointsReached: number[];
  portalReached: boolean;
  inWater: boolean;
  inSafeZone: boolean;
  climbing: boolean;
  cameraMode: CameraMode;
  elevation: number;
  bannerMessage: string | null;
  bannerTone: 'info' | 'checkpoint' | 'portal' | 'water' | 'danger';
  monsterState: MonsterState;
  safeCooldownRemaining: number;
  playerCaught: boolean;
  runTimeSeconds: number;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  lives: number;
  maxLives: number;
  catchesCount: number;
  flying: boolean;
}

export interface FutureIntegrationHooks {
  /** Hook ready for Part 2+ checkpoint respawn & persistence integration */
  onCheckpointReached?: (checkpoint: CheckpointDef) => void;
  /** Hook ready for Part 2+ win-condition integration */
  onPortalTriggered?: (portal: PortalDef) => void;
  /** Hook ready for Part 2+ monster sound-detection in water */
  onWaterSplash?: (position: THREE.Vector3, intensity: number) => void;
}
