import {
  CheckpointDef,
  LadderDef,
  PlatformDef,
  PoolroomColumnDef,
  PortalDef,
  RotatingObstacleDef,
  WaterZoneConfig,
} from './types';

export const WATER_CONFIG: WaterZoneConfig = {
  surfaceY: 0,
  floorY: -4.2,
  extent: 196,
  // Expansive flooded Poolrooms basin reserved for future Part 2+ monster roaming & sound detection
  monsterPatrolBounds: {
    minX: -66,
    maxX: 66,
    minZ: -66,
    maxZ: 66,
  },
};

export const POOLROOM_CHAMBER = {
  halfWidth: 72,
  halfDepth: 72,
  wallHeight: 42,
};

export const START_SPAWN = {
  position: [0, 0.78, 56.8] as [number, number, number],
  /** Facing -Z straight across the foggy emerald Poolrooms hall toward the giant climbable pillars */
  yaw: 0,
};

/**
 * Massive Backrooms Poolrooms ("Don't Splash the Water") Pillar-Climb Parkour Course.
 *
 * Features:
 * - Low ceramic-tiled water stepping blocks leading straight to colossal concrete megacolumns
 * - 3 full spiral-ascent pillar climbs (cantilevered tiled ledges bolted around 42m megacolumns!)
 * - 7 giant climbable Poolrooms megapillars with tiled summits high in the beige mist (6m to 11m!)
 * - High-altitude narrow tiled sky-bridges, 4 moving tiled sky-platforms, 5 pillar-top rotators,
 *   2 glowing Checkpoints on elevated megapillars, and the Final Escape Portal at 11m elevation.
 * - Zero ladders (pure jump parkour + low-block water mantle + checkpoint respawn).
 *
 * Physics calibration:
 * - Player max jump height ~ 2.36u, flat horizontal jump distance ~ 7.1u
 * - Every climb step-up is <= 0.95u and every horizontal gap is 0.7u–2.2u with clear corner wraps.
 */
export const PLATFORMS: PlatformDef[] = [
  // === SECTION 1: WATER-LEVEL TILED STARTING DECK & STEPPING BLOCKS ===
  // Spaced with >= 4.2m open emerald-water channels behind and between every block so the monster passes freely
  {
    id: 'start_platform',
    kind: 'start',
    shape: 'box',
    position: [0, 0.78, 56.2],
    size: [9.6, 1.35, 8.0], // z: 60.2 to 52.2 (5.4m open channel behind start_platform to south ledge)
    tileTone: 'cream',
  },
  {
    id: 'step_tile_1',
    kind: 'stone',
    shape: 'box',
    position: [0, 0.85, 45.8],
    size: [5.0, 1.25, 4.4], // z: 48.0 to 43.6 (4.2m monster passage & jump gap from start)
    tileTone: 'warm',
  },
  {
    id: 'step_tile_2',
    kind: 'stone',
    shape: 'box',
    position: [6.1, 1.05, 37.2],
    size: [4.6, 1.25, 4.4], // x: 3.8..8.4, z: 39.4..35.0 (4.4m from step_tile_1, 4.2m to p1_ledge_1)
    tileTone: 'warm',
  },

  // === SECTION 2: GIANT PILLAR CLIMB #1 (Spiral Ascent around col_front_e_box [18.5, 36.0]) ===
  {
    id: 'p1_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [14.1, 1.85, 37.5],
    size: [3.0, 0.72, 3.0], // x: 12.6..15.6 (flush against pillar west face)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p1_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [14.1, 2.9, 32.8],
    size: [3.0, 0.72, 3.4], // wraps past north edge z=33.1 for unobstructed corner jump!
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p1_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [18.5, 3.85, 31.6],
    size: [3.6, 0.72, 3.0], // north face z: 30.1..33.1
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p1_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [22.9, 4.8, 31.6],
    size: [3.0, 0.72, 3.0], // north-east corner launch ledge
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'sky_bridge_1',
    kind: 'bridge',
    shape: 'box',
    position: [22.4, 5.45, 25.0],
    size: [2.6, 0.72, 6.8], // z: 28.4..21.6 (gap 1.7, dy +0.65)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'summit_pillar_1',
    kind: 'island',
    shape: 'box',
    position: [22.4, 6.05, 16.0],
    size: [6.8, 0.9, 6.8], // z: 19.4..12.6 (gap 2.2) — GIANT CLIMBABLE PILLAR A
    tileTone: 'warm',
    pillarBase: true,
  },

  // === SECTION 3: HIGH PILLAR-TO-PILLAR PARKOUR -> CHECKPOINT 1 MEGAPILAR ===
  {
    id: 'high_step_e1',
    kind: 'stone',
    shape: 'box',
    position: [24.6, 6.35, 8.8],
    size: [3.8, 0.75, 3.8], // z: 10.7..6.9 (gap 1.9)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'moving_sky_1',
    kind: 'moving',
    shape: 'box',
    position: [26.4, 6.55, 1.0],
    size: [4.4, 0.72, 4.2], // oscillates z between 4.0 and -2.0
    moving: {
      axis: 'z',
      amplitude: 3.0,
      speed: 1.1,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_2',
    kind: 'island',
    shape: 'box',
    position: [28.0, 6.8, -9.2],
    size: [7.4, 0.9, 7.2], // z: -5.6..-12.8 — GIANT CLIMBABLE PILLAR B
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'east_step_cp1',
    kind: 'stone',
    shape: 'box',
    position: [31.2, 6.2, -16.8],
    size: [4.0, 0.78, 4.0], // z: -14.8..-18.8 (gap 2.0)
    tileTone: 'warm',
    isLedge: true,
  },

  // === CHECKPOINT 1 ELEVATED POOLROOM MEGAPILAR ===
  {
    id: 'checkpoint_1_island',
    kind: 'checkpoint',
    shape: 'box',
    position: [32.6, 5.8, -24.6],
    size: [7.8, 0.95, 7.6], // z: -20.8..-28.4 (gap 2.0)
    tileTone: 'cream',
    pillarBase: true,
    accentColor: 0x2dd4bf,
  },

  // === SECTION 4: GIANT PILLAR CLIMB #2 (Spiral Ascent up col_north_climb_box [32.6, -36.4]) ===
  {
    id: 'p2_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [32.6, 6.5, -31.9],
    size: [3.4, 0.72, 3.0], // south face z: -30.4..-33.4 (gap 2.0 from CP1)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p2_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [28.1, 7.45, -31.9],
    size: [3.0, 0.72, 3.0], // south-west corner wrap x: 26.6..29.6
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p2_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [28.1, 8.4, -36.5],
    size: [3.0, 0.72, 3.4], // west face z: -34.8..-38.2
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p2_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [28.1, 9.35, -41.1],
    size: [3.0, 0.72, 3.4], // west-north wrap z: -39.4..-42.8
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_high_n1',
    kind: 'moving',
    shape: 'box',
    position: [24.0, 9.6, -47.0],
    size: [4.4, 0.72, 4.0], // oscillates z between -44.8 and -49.2
    moving: {
      axis: 'z',
      amplitude: 2.2,
      speed: 1.15,
      phase: 0.9,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_3',
    kind: 'island',
    shape: 'box',
    position: [16.8, 9.8, -51.0],
    size: [7.6, 0.95, 7.6], // x: 13.0..20.6 — GIANT NORTHERN MEGAPILAR (9.8m high!)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'sky_bridge_2',
    kind: 'bridge',
    shape: 'box',
    position: [6.0, 9.9, -51.0],
    size: [10.4, 0.72, 2.2], // x: 0.8..11.2 (high-altitude narrow sky-bridge!)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_lr_high',
    kind: 'moving',
    shape: 'box',
    position: [-6.0, 9.9, -51.0],
    size: [4.6, 0.72, 4.2], // oscillates x between -3.0 and -9.0
    moving: {
      axis: 'x',
      amplitude: 3.0,
      speed: 1.05,
      phase: 0.4,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_4',
    kind: 'island',
    shape: 'box',
    position: [-17.2, 9.6, -51.0],
    size: [7.8, 0.95, 7.6], // x: -13.3..-21.1 — GIANT NORTH-WEST MEGAPILAR
    tileTone: 'warm',
    pillarBase: true,
  },

  // === SECTION 5: STEPPED WESTERN LEDGES & HIGH BRIDGE -> CHECKPOINT 2 ===
  {
    id: 'west_pillar_step_1',
    kind: 'stone',
    shape: 'box',
    position: [-24.8, 8.6, -45.6],
    size: [4.6, 0.85, 4.6],
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'west_pillar_step_2',
    kind: 'stone',
    shape: 'box',
    position: [-29.4, 7.5, -39.4],
    size: [4.6, 0.85, 4.6],
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'sky_bridge_3',
    kind: 'bridge',
    shape: 'box',
    position: [-32.2, 6.8, -29.6],
    size: [2.2, 0.72, 11.4], // z: -35.3..-23.9
    tileTone: 'cream',
    isLedge: true,
  },

  // === CHECKPOINT 2 ELEVATED POOLROOM MEGAPILAR ===
  {
    id: 'checkpoint_2_island',
    kind: 'checkpoint',
    shape: 'box',
    position: [-33.3, 6.4, -18.2],
    size: [7.8, 0.95, 7.8], // x: -37.2..-29.4, z: -22.1..-14.3 (4.59m clear water channel to col_final_climb_box)
    tileTone: 'cream',
    pillarBase: true,
    accentColor: 0xa78bfa,
  },

  // === SECTION 6: FINAL PILLAR CLIMB #3 (Spiral Ascent up col_final_climb_box [-22.0, -13.6]) ===
  {
    id: 'p3_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [-26.3, 7.05, -14.8],
    size: [3.0, 0.72, 3.4], // west face x: -27.8..-24.8 (gap 0.7 from CP2)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p3_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [-26.3, 8.0, -10.2],
    size: [3.0, 0.72, 3.2], // west-south wrap z: -11.8..-8.6
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p3_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [-22.0, 8.95, -9.3],
    size: [3.4, 0.72, 3.0], // south face z: -10.8..-7.8
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p3_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [-17.7, 9.9, -9.3],
    size: [3.0, 0.72, 3.0], // south-east launch ledge
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'summit_pillar_5',
    kind: 'island',
    shape: 'box',
    position: [-11.8, 10.35, -13.6],
    size: [6.4, 0.95, 6.4], // x: -15.0..-8.6 — FINAL ROTATOR MEGAPILAR (4.19m clear water passage to col_final_climb_box)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_final_sky',
    kind: 'moving',
    shape: 'box',
    position: [-5.8, 10.7, -13.6],
    size: [4.4, 0.72, 4.2], // oscillates z between -10.6 and -16.6
    moving: {
      axis: 'z',
      amplitude: 3.0,
      speed: 1.22,
      phase: 1.8,
    },
    tileTone: 'cream',
    accentColor: 0x818cf8,
  },

  // === GRAND ESCAPE PORTAL MEGAPILAR SANCTUARY (11.0m High!) ===
  {
    id: 'portal_sanctuary',
    kind: 'portal',
    shape: 'box',
    position: [4.6, 11.0, -13.6],
    size: [12.4, 1.1, 12.4], // x: -1.6..10.8, z: -19.8..-7.4
    tileTone: 'cream',
    pillarBase: true,
    safeFromMonster: true,
    accentColor: 0x8b5cf6,
  },

  // === 16 WIDELY SPACED MONSTER-SAFE TILED WATER REFUGE BLOCKS ===
  // Generous 6m–14m open emerald-water channels surround every block so the monster moves freely
  // while players always have safe ceramic-tiled refuge blocks across the entire basin.
  { id: 'safe_water_1', kind: 'stone', shape: 'box', position: [-12.2, 0.78, 46.5], size: [4.6, 1.25, 4.6], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_2', kind: 'stone', shape: 'box', position: [-8.5, 0.78, 33.5], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_3', kind: 'stone', shape: 'box', position: [5.5, 0.78, 28.0], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },

  // Central wide open Poolrooms basin
  { id: 'safe_water_4', kind: 'stone', shape: 'box', position: [-8.0, 0.8, 18.5], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_5', kind: 'stone', shape: 'box', position: [8.5, 0.78, 13.5], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_6', kind: 'stone', shape: 'box', position: [-8.0, 0.78, 3.0], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_water_7', kind: 'stone', shape: 'box', position: [10.5, 0.8, -0.5], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },

  // Western open water highway
  { id: 'safe_water_8', kind: 'stone', shape: 'box', position: [-31.5, 0.78, 30.0], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_9', kind: 'stone', shape: 'box', position: [-33.0, 0.8, 14.0], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_water_10', kind: 'stone', shape: 'box', position: [-32.5, 0.78, -2.5], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },

  // Northern wide water channels
  { id: 'safe_water_11', kind: 'stone', shape: 'box', position: [-23.5, 0.78, -28.0], size: [4.6, 1.25, 4.6], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_12', kind: 'stone', shape: 'box', position: [-10.5, 0.8, -27.5], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_water_13', kind: 'stone', shape: 'box', position: [6.5, 0.78, -28.0], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_14', kind: 'stone', shape: 'box', position: [8.2, 0.8, -40.2], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },

  // Eastern open water highway
  { id: 'safe_water_15', kind: 'stone', shape: 'box', position: [34.5, 0.78, 25.0], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_water_16', kind: 'stone', shape: 'box', position: [36.0, 0.8, 7.0], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
];

/**
 * 21 colossal Poolrooms concrete megacolumns (including the 3 parkour-climbable spiral towers)
 * spaced with wide open water highways so the monster can roam and sprint freely across the basin.
 */
export const POOLROOM_COLUMNS: PoolroomColumnDef[] = [
  // === THE 3 MASSIVE SPIRAL-CLIMBABLE PARKOUR MEGACOLUMNS ===
  { id: 'col_front_e_box', shape: 'box', x: 18.5, z: 36.0, width: 5.8, depth: 5.8, height: 42, hasWaterPlinth: true },
  { id: 'col_north_climb_box', shape: 'box', x: 32.6, z: -36.4, width: 6.0, depth: 6.0, height: 42, hasWaterPlinth: true },
  { id: 'col_final_climb_box', shape: 'box', x: -22.0, z: -13.6, width: 5.6, depth: 5.6, height: 42, hasWaterPlinth: true },

  // === WIDE-SPACED ATMOSPHERIC INNER POOLROOMS MEGACOLUMNS ===
  { id: 'col_front_w_cyl', shape: 'cylinder', x: -20.5, z: 38.0, width: 3.1, depth: 3.1, height: 42, hasWaterPlinth: true },
  { id: 'col_basin_sw_cyl', shape: 'cylinder', x: -22.5, z: 6.0, width: 3.1, depth: 3.1, height: 42, hasWaterPlinth: true },
  { id: 'col_basin_e_box', shape: 'box', x: 18.0, z: -26.5, width: 5.6, depth: 5.6, height: 42 },
  { id: 'col_basin_n_box', shape: 'box', x: -1.5, z: -36.5, width: 5.6, depth: 5.6, height: 42 },

  // Outer gallery colossal columns along East, North, West & South flooded aisles
  { id: 'col_outer_se_1', shape: 'box', x: 48.0, z: 42.0, width: 6.6, depth: 6.6, height: 42 },
  { id: 'col_outer_se_2', shape: 'cylinder', x: 49.0, z: 16.0, width: 3.4, depth: 3.4, height: 42 },
  { id: 'col_outer_e_3', shape: 'box', x: 49.0, z: -12.0, width: 6.6, depth: 6.6, height: 42 },
  { id: 'col_outer_ne_4', shape: 'cylinder', x: 49.0, z: -38.0, width: 3.4, depth: 3.4, height: 42 },
  { id: 'col_outer_ne_5', shape: 'box', x: 48.0, z: -57.5, width: 6.6, depth: 6.6, height: 42 },

  { id: 'col_outer_n_1', shape: 'cylinder', x: 30.5, z: -57.6, width: 3.4, depth: 3.4, height: 42 },
  { id: 'col_outer_n_2', shape: 'box', x: -6.0, z: -57.2, width: 6.4, depth: 6.4, height: 42 },
  { id: 'col_outer_nw_3', shape: 'cylinder', x: -35.0, z: -57.4, width: 3.4, depth: 3.4, height: 42 },

  { id: 'col_outer_w_1', shape: 'box', x: -50.0, z: -36.0, width: 6.6, depth: 6.6, height: 42 },
  { id: 'col_outer_w_2', shape: 'cylinder', x: -50.0, z: -10.0, width: 3.5, depth: 3.5, height: 42 },
  { id: 'col_outer_sw_3', shape: 'box', x: -48.0, z: 18.0, width: 6.6, depth: 6.6, height: 42 },
  { id: 'col_outer_sw_4', shape: 'cylinder', x: -46.0, z: 44.0, width: 3.4, depth: 3.4, height: 42 },

  { id: 'col_south_w', shape: 'box', x: -26.0, z: 55.0, width: 5.8, depth: 5.8, height: 42 },
  { id: 'col_south_e', shape: 'cylinder', x: 26.0, z: 55.0, width: 3.1, depth: 3.1, height: 42 },
];

export const ROTATING_OBSTACLES: RotatingObstacleDef[] = [
  {
    id: 'rotator_1',
    pivot: [22.4, 6.05, 16.0],
    barHeightOffset: 0.62,
    barLength: 6.4,
    barRadius: 0.23,
    angularSpeed: 1.08,
    arms: 2,
    initialAngle: 0.4,
  },
  {
    id: 'rotator_2',
    pivot: [28.0, 6.8, -9.2],
    barHeightOffset: 0.64,
    barLength: 6.8,
    barRadius: 0.23,
    angularSpeed: -1.1,
    arms: 2,
    initialAngle: 1.0,
  },
  {
    id: 'rotator_3',
    pivot: [16.8, 9.8, -51.0],
    barHeightOffset: 0.64,
    barLength: 7.0,
    barRadius: 0.23,
    angularSpeed: 1.15,
    arms: 4,
    initialAngle: 0,
  },
  {
    id: 'rotator_4',
    pivot: [-17.2, 9.6, -51.0],
    barHeightOffset: 0.64,
    barLength: 7.0,
    barRadius: 0.23,
    angularSpeed: -1.15,
    arms: 2,
    initialAngle: 0.7,
  },
  {
    id: 'rotator_5',
    pivot: [-11.8, 10.35, -13.6],
    barHeightOffset: 0.64,
    barLength: 6.0,
    barRadius: 0.23,
    angularSpeed: 1.25,
    arms: 4,
    initialAngle: 0.3,
  },
];

export const CHECKPOINTS: CheckpointDef[] = [
  {
    id: 'checkpoint_1',
    index: 1,
    label: 'Checkpoint 1',
    platformId: 'checkpoint_1_island',
    position: [32.6, 5.8, -24.6],
    spawnPoint: [32.6, 5.8, -22.8],
    spawnYaw: 0, // facing -Z toward Pillar Climb #2
    triggerRadius: 2.6,
    glowColor: 0x2dd4bf,
    accentHex: '#2dd4bf',
  },
  {
    id: 'checkpoint_2',
    index: 2,
    label: 'Checkpoint 2',
    platformId: 'checkpoint_2_island',
    position: [-33.3, 6.4, -18.2],
    spawnPoint: [-33.3, 6.4, -17.8],
    spawnYaw: -Math.PI / 2, // facing +X directly toward Final Pillar Climb #3 & Portal
    triggerRadius: 2.6,
    glowColor: 0xa78bfa,
    accentHex: '#a78bfa',
  },
];

export const FINAL_PORTAL: PortalDef = {
  id: 'final_escape_portal',
  platformId: 'portal_sanctuary',
  position: [6.4, 11.0, -13.6],
  rotationY: -Math.PI / 2, // Facing -X toward players arriving from moving_final_sky
  triggerRadius: 2.3,
  triggerHeight: 4.8,
};

/** Ladders removed per user request — pure vertical pillar parkour! */
export const LADDERS: LadderDef[] = [];
