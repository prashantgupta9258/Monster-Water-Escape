import {
  CheckpointDef,
  LadderDef,
  PlatformDef,
  PoolroomColumnDef,
  PortalDef,
  RotatingObstacleDef,
  WaterZoneConfig,
} from './types';

/**
 * 8X Expanded Flooded Ancient Temple Moving Area:
 * Original chamber was 144x144 (20,736 sq u).
 * Expanded to 410x410 (168,100 sq u — 8.1X playable area) with 380x380 monster patrol basin (8.3X area).
 */
export const WATER_CONFIG: WaterZoneConfig = {
  surfaceY: 0,
  floorY: -4.2,
  extent: 640,
  monsterPatrolBounds: {
    minX: -190,
    maxX: 190,
    minZ: -190,
    maxZ: 190,
  },
};

export const POOLROOM_CHAMBER = {
  halfWidth: 205,
  halfDepth: 205,
  wallHeight: 54,
};

export const START_SPAWN = {
  position: [0, 0.9, 130.6] as [number, number, number],
  /** Facing -Z straight across the foggy evening flooded temple toward the ancient columns */
  yaw: 0,
};

/**
 * Spawn zones for the 4 roaming sound- & movement-hunting water horror monsters across the 8X temple basin.
 */
export const MONSTER_SPAWN_ZONES: Array<{
  id: string;
  preferredPos: [number, number];
  speedScale: number;
}> = [
  { id: 'monster_alpha', preferredPos: [-32, 86], speedScale: 1.0 },
  { id: 'monster_east', preferredPos: [92, -36], speedScale: 0.97 },
  { id: 'monster_north', preferredPos: [-68, -74], speedScale: 1.04 },
  { id: 'monster_southeast', preferredPos: [68, 52], speedScale: 1.01 },
];

/**
 * Extended & Extreme Ancient Flooded Temple Parkour Course across the 8X Arena:
 * - 10 grueling sections climbing from 0.9m up to 33.8m altitude
 * - Staggered water-level temple stepping stones with wide monster channels
 * - 4 steep spiral temple-pillar climbs (5 cantilevered ledges each)
 * - Ultra-narrow 1.25m–1.5m broken temple sky-bridges & 16 fast moving platforms (including 3 vertical sky-lifts)
 * - 13 high-speed 2-arm & 4-arm sweeping rotator summits
 * - 4 elevated temple checkpoints & the Grand Escape Portal at 33.8m elevation
 */
export const PLATFORMS: PlatformDef[] = [
  // =========================================================================
  // SECTION 1: FLOODED TEMPLE STEPPING STONES (Harder, narrower running jumps)
  // =========================================================================
  {
    id: 'start_platform',
    kind: 'start',
    shape: 'box',
    position: [0, 0.9, 130.0],
    size: [10.0, 1.4, 8.0], // z: 134..126
    tileTone: 'cream',
    hasLanterns: true,
  },
  {
    id: 'step_tile_1',
    kind: 'stone',
    shape: 'box',
    position: [0, 1.0, 120.0],
    size: [3.6, 1.3, 3.6], // z: 121.8..118.2 (gap 4.2m)
    tileTone: 'warm',
  },
  {
    id: 'step_tile_2',
    kind: 'stone',
    shape: 'box',
    position: [4.4, 1.2, 112.2],
    size: [3.2, 1.3, 3.2], // x: 2.8..6.0, z: 113.8..110.6 (diag gap 4.5m)
    tileTone: 'warm',
  },
  {
    id: 'step_tile_3',
    kind: 'stone',
    shape: 'box',
    position: [0.6, 1.35, 105.0],
    size: [3.0, 1.3, 3.0], // x: -0.9..2.1, z: 106.5..103.5 (gap 4.16m)
    tileTone: 'cream',
  },
  {
    id: 'step_tile_4',
    kind: 'stone',
    shape: 'box',
    position: [4.6, 1.5, 98.0],
    size: [3.0, 1.3, 3.0], // x: 3.1..6.1, z: 99.5..96.5 (gap 4.12m)
    tileTone: 'warm',
  },
  {
    id: 'step_tile_5',
    kind: 'stone',
    shape: 'box',
    position: [8.8, 1.7, 91.4],
    size: [2.8, 1.3, 2.8], // x: 7.4..10.2, z: 92.8..90.0 (gap 3.92m)
    tileTone: 'warm',
  },
  {
    id: 'step_tile_6',
    kind: 'stone',
    shape: 'box',
    position: [13.8, 1.9, 86.2],
    size: [2.8, 1.3, 2.8], // x: 12.4..15.2, z: 87.6..84.8 (gap 3.25m)
    tileTone: 'cream',
  },
  {
    id: 'moving_low_1',
    kind: 'moving',
    shape: 'box',
    position: [18.6, 2.4, 79.8],
    size: [3.4, 0.72, 3.4], // oscillates x: 15.4..21.8, z: 81.5..78.1
    moving: {
      axis: 'x',
      amplitude: 3.2,
      speed: 1.35,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0xf59e0b,
  },

  // =========================================================================
  // SECTION 2: ANCIENT TEMPLE PILLAR SPIRAL CLIMB #1 (around col_climb_1 [24, 71])
  // =========================================================================
  {
    id: 'p1_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [19.7, 3.2, 73.2],
    size: [2.6, 0.72, 2.6], // west face flush at x=21.0
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p1_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [19.7, 4.5, 67.6],
    size: [2.6, 0.72, 2.8], // NW wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p1_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [24.0, 5.8, 66.7],
    size: [2.8, 0.72, 2.6], // north face flush at z=68.0
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p1_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [28.3, 7.1, 67.4],
    size: [2.6, 0.72, 2.8], // NE corner wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p1_ledge_5',
    kind: 'stone',
    shape: 'box',
    position: [28.3, 8.3, 62.0],
    size: [2.6, 0.72, 2.6], // high launch stone
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'sky_bridge_1',
    kind: 'bridge',
    shape: 'box',
    position: [28.3, 8.6, 51.6],
    size: [1.45, 0.72, 12.2], // z: 57.7..45.5 (narrow beam)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'summit_pillar_1',
    kind: 'island',
    shape: 'box',
    position: [28.3, 9.0, 38.4],
    size: [6.6, 0.95, 6.6], // z: 41.7..35.1 — Rotator #1
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_s2_a',
    kind: 'moving',
    shape: 'box',
    position: [33.4, 9.2, 29.6],
    size: [3.4, 0.72, 3.4], // z: 31.3..27.9 (gap 3.8m)
    moving: {
      axis: 'x',
      amplitude: 3.8,
      speed: 1.45,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'moving_s2_b',
    kind: 'moving',
    shape: 'box',
    position: [38.2, 9.4, 22.4],
    size: [3.4, 0.72, 3.4], // z: 24.1..20.7 (opposite phase!)
    moving: {
      axis: 'x',
      amplitude: 3.8,
      speed: 1.45,
      phase: Math.PI,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },

  // === CHECKPOINT 1 ELEVATED TEMPLE SANCTUARY ===
  {
    id: 'checkpoint_1_island',
    kind: 'checkpoint',
    shape: 'box',
    position: [42.0, 9.6, 13.0],
    size: [7.8, 1.0, 7.8], // z: 16.9..9.1 (gap 3.8m)
    tileTone: 'cream',
    pillarBase: true,
    hasLanterns: true,
    accentColor: 0x2dd4bf,
  },

  // =========================================================================
  // SECTION 3: HIGH TEMPLE RUIN GAUNTLET & DOUBLE SWEEPERS
  // =========================================================================
  {
    id: 's3_stone_1',
    kind: 'stone',
    shape: 'box',
    position: [42.0, 10.2, 4.0],
    size: [2.8, 0.78, 2.8], // z: 5.4..2.6 (gap 3.7m)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 's3_stone_2',
    kind: 'stone',
    shape: 'box',
    position: [46.2, 10.8, -1.8],
    size: [2.6, 0.78, 2.6], // x: 44.9..47.5, z: -0.5..-3.1
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 's3_bridge_a',
    kind: 'bridge',
    shape: 'box',
    position: [50.4, 11.1, -10.8],
    size: [1.4, 0.72, 9.2], // z: -6.2..-15.4
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 's3_bridge_b',
    kind: 'bridge',
    shape: 'box',
    position: [50.4, 11.4, -23.6],
    size: [1.4, 0.72, 8.8], // z: -19.2..-28.0 (broken bridge gap 3.8m)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'summit_pillar_2',
    kind: 'island',
    shape: 'box',
    position: [54.0, 11.7, -35.4],
    size: [7.2, 0.95, 7.2], // z: -31.8..-39.0 — Rotator #2 (4-arm cross)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_s3_1',
    kind: 'moving',
    shape: 'box',
    position: [59.0, 11.9, -45.8],
    size: [3.4, 0.72, 3.4], // oscillates z: -42.2..-49.4
    moving: {
      axis: 'z',
      amplitude: 3.6,
      speed: 1.5,
      phase: 0.4,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_3',
    kind: 'island',
    shape: 'box',
    position: [62.0, 12.1, -56.4],
    size: [6.8, 0.95, 6.8], // z: -53.0..-59.8 — Rotator #3
    tileTone: 'warm',
    pillarBase: true,
  },

  // =========================================================================
  // SECTION 4: GRAND SPIRAL CLIMB #2 -> HIGH NORTHERN AQUEDUCT (18.6m high!)
  // =========================================================================
  {
    id: 'p2_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [62.0, 13.0, -63.7],
    size: [2.8, 0.72, 2.6], // south face of col_climb_2 [62, -68]
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p2_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [57.7, 14.3, -64.4],
    size: [2.6, 0.72, 2.8], // SW wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p2_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [57.7, 15.6, -69.6],
    size: [2.6, 0.72, 2.8], // west face
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p2_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [57.7, 16.9, -74.6],
    size: [2.6, 0.72, 2.6], // NW launch ledge
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_elev_1',
    kind: 'moving',
    shape: 'box',
    position: [54.6, 17.6, -80.4],
    size: [3.4, 0.72, 3.4], // Vertical temple sky-lift y: 16.2..19.0
    moving: {
      axis: 'y',
      amplitude: 1.4,
      speed: 1.35,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0xf59e0b,
  },
  {
    id: 'summit_pillar_4',
    kind: 'island',
    shape: 'box',
    position: [48.0, 18.4, -88.0],
    size: [7.2, 0.95, 7.2], // x: 44.4..51.6, z: -84.4..-91.6
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'aqueduct_stone_1',
    kind: 'stone',
    shape: 'box',
    position: [39.6, 18.4, -88.0],
    size: [2.6, 0.78, 2.6], // x: 38.3..40.9
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'aqueduct_stone_2',
    kind: 'stone',
    shape: 'box',
    position: [33.4, 18.6, -91.2],
    size: [2.4, 0.78, 2.4], // x: 32.2..34.6
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'aqueduct_bridge_1',
    kind: 'bridge',
    shape: 'box',
    position: [21.8, 18.4, -91.2],
    size: [13.2, 0.72, 1.45], // x: 15.2..28.4 (razor-thin temple sky-beam)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_aq_1',
    kind: 'moving',
    shape: 'box',
    position: [9.8, 18.4, -91.2],
    size: [3.4, 0.72, 3.4], // x: 8.1..11.5 (gap 3.7m)
    moving: {
      axis: 'z',
      amplitude: 3.6,
      speed: 1.55,
      phase: 0.2,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'moving_aq_2',
    kind: 'moving',
    shape: 'box',
    position: [2.4, 18.4, -91.2],
    size: [3.4, 0.72, 3.4], // x: 0.7..4.1 (opposite phase!)
    moving: {
      axis: 'z',
      amplitude: 3.6,
      speed: 1.55,
      phase: Math.PI + 0.2,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_5',
    kind: 'island',
    shape: 'box',
    position: [-7.0, 18.2, -91.2],
    size: [7.2, 0.95, 7.2], // x: -10.6..-3.4 — Rotator #4 (4-arm cross)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'aqueduct_stone_3',
    kind: 'stone',
    shape: 'box',
    position: [-15.8, 18.0, -88.6],
    size: [2.4, 0.78, 2.4], // x: -17.0..-14.6
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'aqueduct_stone_4',
    kind: 'stone',
    shape: 'box',
    position: [-22.0, 17.8, -92.0],
    size: [2.4, 0.78, 2.4], // x: -23.2..-20.8
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_aq_3',
    kind: 'moving',
    shape: 'box',
    position: [-30.6, 17.6, -91.0],
    size: [3.6, 0.72, 3.4], // x oscillates -27.0..-34.2
    moving: {
      axis: 'x',
      amplitude: 3.6,
      speed: 1.55,
      phase: 0.6,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'aqueduct_bridge_2',
    kind: 'bridge',
    shape: 'box',
    position: [-45.4, 17.2, -91.0],
    size: [13.2, 0.72, 1.5], // x: -52.0..-38.8
    tileTone: 'cream',
    isLedge: true,
  },

  // === CHECKPOINT 2 HIGH TEMPLE ALTAR ===
  {
    id: 'checkpoint_2_island',
    kind: 'checkpoint',
    shape: 'box',
    position: [-59.6, 16.8, -89.6],
    size: [8.0, 1.0, 8.0], // x: -63.6..-55.6, z: -93.6..-85.6
    tileTone: 'cream',
    pillarBase: true,
    hasLanterns: true,
    accentColor: 0xa78bfa,
  },

  // =========================================================================
  // SECTION 5: WESTERN PRECISION DROP-JUMPS & FAST SWEEPERS
  // =========================================================================
  {
    id: 'west_drop_1',
    kind: 'stone',
    shape: 'box',
    position: [-65.6, 15.6, -80.6],
    size: [2.8, 0.8, 2.8], // z: -82.0..-79.2
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'west_drop_2',
    kind: 'stone',
    shape: 'box',
    position: [-69.4, 14.2, -74.2],
    size: [2.6, 0.8, 2.6], // z: -75.5..-72.9
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'west_drop_3',
    kind: 'stone',
    shape: 'box',
    position: [-73.0, 12.8, -68.0],
    size: [2.4, 0.8, 2.4], // z: -69.2..-66.8
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'summit_pillar_6',
    kind: 'island',
    shape: 'box',
    position: [-76.4, 12.0, -58.8],
    size: [7.2, 0.95, 7.2], // z: -62.4..-55.2 — Rotator #5 (4-arm cross)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_w_1',
    kind: 'moving',
    shape: 'box',
    position: [-79.6, 12.0, -49.6],
    size: [3.4, 0.72, 3.4], // z: -51.3..-47.9
    moving: {
      axis: 'x',
      amplitude: 3.6,
      speed: 1.6,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'west_bridge_1',
    kind: 'bridge',
    shape: 'box',
    position: [-81.6, 11.8, -37.6],
    size: [1.5, 0.72, 13.0], // z: -44.1..-31.1
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_w_2',
    kind: 'moving',
    shape: 'box',
    position: [-81.6, 11.8, -24.4],
    size: [3.4, 0.72, 3.4], // z oscillates -27.6..-21.2
    moving: {
      axis: 'z',
      amplitude: 3.2,
      speed: 1.55,
      phase: 1.2,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_7',
    kind: 'island',
    shape: 'box',
    position: [-81.6, 11.6, -13.8],
    size: [6.8, 0.95, 6.8], // z: -17.2..-10.4 — Rotator #6 (fast 2-arm)
    tileTone: 'warm',
    pillarBase: true,
  },

  // =========================================================================
  // SECTION 6: TEMPLE PILLAR SPIRAL CLIMB #3 -> CHECKPOINT 3 SKY BASTION
  // =========================================================================
  {
    id: 'p3_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [-81.6, 12.6, -6.3],
    size: [2.8, 0.72, 2.6], // north face of col_climb_3 [-81.6, -2.0]
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p3_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [-77.3, 13.9, -5.6],
    size: [2.6, 0.72, 2.8], // NE corner wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p3_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [-77.3, 15.2, -0.4],
    size: [2.6, 0.72, 2.8], // east face
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p3_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [-77.3, 16.5, 4.6],
    size: [2.6, 0.72, 2.6], // SE wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p3_ledge_5',
    kind: 'stone',
    shape: 'box',
    position: [-71.8, 17.6, 6.4],
    size: [2.6, 0.72, 2.6], // high launch stone
    tileTone: 'warm',
    isLedge: true,
  },

  // === CHECKPOINT 3 SKY TEMPLE BASTION ===
  {
    id: 'checkpoint_3_island',
    kind: 'checkpoint',
    shape: 'box',
    position: [-62.6, 18.0, 6.4],
    size: [8.0, 1.0, 8.0], // x: -66.6..-58.6, z: 2.4..10.4
    tileTone: 'cream',
    pillarBase: true,
    hasLanterns: true,
    accentColor: 0xf59e0b,
  },

  // =========================================================================
  // SECTION 7: FINAL SKY-TEMPLE TRIAL -> GRAND ESCAPE PORTAL (20.8m HIGH!)
  // =========================================================================
  {
    id: 'final_bridge_1',
    kind: 'bridge',
    shape: 'box',
    position: [-50.2, 18.2, 6.4],
    size: [9.6, 0.72, 1.4], // x: -55.0..-45.4 (ultra-narrow temple sky-beam!)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'final_bridge_2',
    kind: 'bridge',
    shape: 'box',
    position: [-37.4, 18.5, 6.4],
    size: [8.6, 0.72, 1.4], // x: -41.7..-33.1 (mid-air gap 3.7m!)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'summit_pillar_8',
    kind: 'island',
    shape: 'box',
    position: [-26.0, 18.9, 6.4],
    size: [6.8, 0.95, 6.8], // x: -29.4..-22.6 — Rotator #7 (fast 4-arm cross)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_final_1',
    kind: 'moving',
    shape: 'box',
    position: [-18.0, 19.3, 2.2],
    size: [3.4, 0.72, 3.4], // z oscillates -1.6..6.0
    moving: {
      axis: 'z',
      amplitude: 3.8,
      speed: 1.6,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x818cf8,
  },
  {
    id: 'moving_final_2',
    kind: 'moving',
    shape: 'box',
    position: [-13.4, 19.7, -5.6],
    size: [3.4, 0.72, 3.4], // x oscillates -17.0..-9.8
    moving: {
      axis: 'x',
      amplitude: 3.6,
      speed: 1.65,
      phase: 1.5,
    },
    tileTone: 'cream',
    accentColor: 0x818cf8,
  },
  {
    id: 'final_step_1',
    kind: 'stone',
    shape: 'box',
    position: [-8.2, 20.1, -12.0],
    size: [2.5, 0.78, 2.5], // x: -9.45..-6.95, z: -13.25..-10.75
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'summit_pillar_9',
    kind: 'island',
    shape: 'box',
    position: [-1.0, 20.4, -15.2],
    size: [6.6, 0.95, 6.6], // x: -4.3..2.3, z: -18.5..-11.9 — Rotator #8 (fast 4-arm)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_final_3',
    kind: 'moving',
    shape: 'box',
    position: [6.4, 20.6, -21.6],
    size: [3.2, 0.72, 3.2], // z oscillates -18.8..-24.4
    moving: {
      axis: 'z',
      amplitude: 2.8,
      speed: 1.6,
      phase: 0.7,
    },
    tileTone: 'cream',
    accentColor: 0xa78bfa,
  },

  // === CHECKPOINT 4 ANCIENT SKY CITADEL (20.8m High!) ===
  {
    id: 'checkpoint_4_island',
    kind: 'checkpoint',
    shape: 'box',
    position: [16.8, 20.8, -24.6],
    size: [8.2, 1.0, 8.2], // x: 12.7..20.9, z: -28.7..-20.5
    tileTone: 'cream',
    pillarBase: true,
    hasLanterns: true,
    accentColor: 0x38bdf8,
  },

  // =========================================================================
  // SECTION 8: EASTERN SKY-BEAM LABYRINTH & TANDEM SKY-LIFTS (20.8m -> 26.2m)
  // =========================================================================
  {
    id: 's8_step_1',
    kind: 'stone',
    shape: 'box',
    position: [24.6, 21.1, -18.4],
    size: [2.3, 0.78, 2.3], // x: 23.45..25.75, z: -19.55..-17.25
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'moving_s8_1',
    kind: 'moving',
    shape: 'box',
    position: [31.2, 21.3, -15.6],
    size: [3.0, 0.72, 3.0], // x: 29.7..32.7
    moving: {
      axis: 'z',
      amplitude: 3.8,
      speed: 1.7,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'moving_s8_2',
    kind: 'moving',
    shape: 'box',
    position: [38.2, 21.5, -15.6],
    size: [3.0, 0.72, 3.0], // x: 36.7..39.7 (opposite phase!)
    moving: {
      axis: 'z',
      amplitude: 3.8,
      speed: 1.7,
      phase: Math.PI,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 's8_beam_1',
    kind: 'bridge',
    shape: 'box',
    position: [49.0, 21.8, -15.6],
    size: [11.0, 0.72, 1.3], // x: 43.5..54.5 (razor-thin 1.3m sky-beam!)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 's8_beam_2',
    kind: 'bridge',
    shape: 'box',
    position: [63.2, 22.1, -15.6],
    size: [9.6, 0.72, 1.3], // x: 58.4..68.0 (mid-air broken beam gap 3.9m!)
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'summit_pillar_10',
    kind: 'island',
    shape: 'box',
    position: [75.2, 22.3, -15.6],
    size: [6.6, 0.95, 6.6], // x: 71.9..78.5, z: -18.9..-12.3 — Rotator #9 (fast 4-arm)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 'moving_elev_2',
    kind: 'moving',
    shape: 'box',
    position: [82.0, 23.4, -8.2],
    size: [3.2, 0.72, 3.2], // Vertical Sky-Lift #2 (y: 21.9..24.9)
    moving: {
      axis: 'y',
      amplitude: 1.5,
      speed: 1.5,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0xf59e0b,
  },
  {
    id: 'moving_elev_3',
    kind: 'moving',
    shape: 'box',
    position: [85.2, 25.3, -1.2],
    size: [3.2, 0.72, 3.2], // Tandem Vertical Sky-Lift #3 (y: 23.8..26.8, opposite phase!)
    moving: {
      axis: 'y',
      amplitude: 1.5,
      speed: 1.5,
      phase: Math.PI,
    },
    tileTone: 'cream',
    accentColor: 0xf59e0b,
  },
  {
    id: 'summit_pillar_11',
    kind: 'island',
    shape: 'box',
    position: [88.0, 26.2, 7.2],
    size: [6.6, 0.95, 6.6], // x: 84.7..91.3, z: 3.9..10.5 — Rotator #10 (fast 4-arm)
    tileTone: 'warm',
    pillarBase: true,
  },

  // =========================================================================
  // SECTION 9: SPIRAL TEMPLE TOWER #4 & DUAL-ROTATOR SKY GAUNTLET (26.2m -> 32.6m)
  // =========================================================================
  {
    id: 'p4_ledge_1',
    kind: 'stone',
    shape: 'box',
    position: [88.0, 27.1, 14.0],
    size: [2.5, 0.72, 2.4], // north face of col_climb_4 [88.0, 18.2]
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p4_ledge_2',
    kind: 'stone',
    shape: 'box',
    position: [83.8, 28.35, 14.8],
    size: [2.4, 0.72, 2.5], // NW corner wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p4_ledge_3',
    kind: 'stone',
    shape: 'box',
    position: [83.8, 29.6, 19.6],
    size: [2.4, 0.72, 2.5], // west face
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'p4_ledge_4',
    kind: 'stone',
    shape: 'box',
    position: [88.0, 30.85, 22.4],
    size: [2.5, 0.72, 2.4], // south face wrap
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'p4_ledge_5',
    kind: 'stone',
    shape: 'box',
    position: [88.0, 31.8, 27.4],
    size: [2.4, 0.72, 2.4], // high sky-launch stone
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 's9_beam_1',
    kind: 'bridge',
    shape: 'box',
    position: [88.0, 32.0, 38.0],
    size: [1.3, 0.72, 10.8], // z: 32.6..43.4 (razor-thin 1.3m temple sky-beam!)
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'moving_s9_1',
    kind: 'moving',
    shape: 'box',
    position: [85.6, 32.1, 48.8],
    size: [3.0, 0.72, 3.0], // z: 47.3..50.3
    moving: {
      axis: 'x',
      amplitude: 4.2,
      speed: 1.75,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'moving_s9_2',
    kind: 'moving',
    shape: 'box',
    position: [85.6, 32.2, 55.8],
    size: [3.0, 0.72, 3.0], // z: 54.3..57.3 (opposite phase!)
    moving: {
      axis: 'x',
      amplitude: 4.2,
      speed: 1.75,
      phase: Math.PI,
    },
    tileTone: 'cream',
    accentColor: 0x38bdf8,
  },
  {
    id: 'summit_pillar_12',
    kind: 'island',
    shape: 'box',
    position: [85.6, 32.3, 64.4],
    size: [6.4, 0.95, 6.4], // z: 61.2..67.6 — Rotator #11 (fast 4-arm)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 's9_step_1',
    kind: 'stone',
    shape: 'box',
    position: [80.2, 32.5, 72.0],
    size: [2.2, 0.78, 2.2],
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 'summit_pillar_13',
    kind: 'island',
    shape: 'box',
    position: [73.6, 32.6, 78.4],
    size: [6.4, 0.95, 6.4], // x: 70.4..76.8, z: 75.2..81.6 — Rotator #12 (fast 4-arm)
    tileTone: 'warm',
    pillarBase: true,
  },

  // =========================================================================
  // SECTION 10: GRAND SKY-SANCTUM FINAL ASCENT -> ESCAPE PORTAL (33.8m HIGH!)
  // =========================================================================
  {
    id: 's10_zig_1',
    kind: 'stone',
    shape: 'box',
    position: [66.2, 32.8, 83.2],
    size: [2.1, 0.78, 2.1],
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 's10_zig_2',
    kind: 'stone',
    shape: 'box',
    position: [61.2, 33.0, 88.0],
    size: [2.1, 0.78, 2.1],
    tileTone: 'cream',
    isLedge: true,
  },
  {
    id: 's10_zig_3',
    kind: 'stone',
    shape: 'box',
    position: [56.0, 33.2, 84.4],
    size: [2.1, 0.78, 2.1],
    tileTone: 'warm',
    isLedge: true,
  },
  {
    id: 'moving_s10_1',
    kind: 'moving',
    shape: 'box',
    position: [50.4, 33.3, 88.6],
    size: [2.9, 0.72, 2.9],
    moving: {
      axis: 'z',
      amplitude: 3.8,
      speed: 1.8,
      phase: 0,
    },
    tileTone: 'cream',
    accentColor: 0x818cf8,
  },
  {
    id: 'moving_s10_2',
    kind: 'moving',
    shape: 'box',
    position: [44.0, 33.5, 92.6],
    size: [2.9, 0.72, 2.9],
    moving: {
      axis: 'z',
      amplitude: 3.8,
      speed: 1.8,
      phase: Math.PI,
    },
    tileTone: 'cream',
    accentColor: 0x818cf8,
  },
  {
    id: 'summit_pillar_14',
    kind: 'island',
    shape: 'box',
    position: [44.0, 33.6, 101.0],
    size: [6.4, 0.95, 6.4], // z: 97.8..104.2 — Rotator #13 (fastest 4-arm sweeper!)
    tileTone: 'warm',
    pillarBase: true,
  },
  {
    id: 's10_final_beam',
    kind: 'bridge',
    shape: 'box',
    position: [44.0, 33.7, 113.2],
    size: [1.25, 0.72, 10.6], // z: 107.9..118.5 (ultra-narrow 1.25m triumph beam!)
    tileTone: 'cream',
    isLedge: true,
  },

  // === GRAND ESCAPE PORTAL TEMPLE SANCTUARY (33.8m High!) ===
  {
    id: 'portal_sanctuary',
    kind: 'portal',
    shape: 'box',
    position: [44.0, 33.8, 128.6],
    size: [12.6, 1.1, 12.6], // x: 37.7..50.3, z: 122.3..134.9
    tileTone: 'cream',
    pillarBase: true,
    safeFromMonster: true,
    hasLanterns: true,
    accentColor: 0x8b5cf6,
  },

  // =========================================================================
  // MONSTER-SAFE TEMPLE WATER REFUGE STONES ACROSS THE 8X FLOODED BASIN
  // Spaced with huge 15m–35m open channels so all 4 monsters sprint freely!
  // =========================================================================
  { id: 'safe_w_1', kind: 'stone', shape: 'box', position: [-20, 0.85, 118], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_2', kind: 'stone', shape: 'box', position: [22, 0.85, 116], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_3', kind: 'stone', shape: 'box', position: [-16, 0.85, 90], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_4', kind: 'stone', shape: 'box', position: [30, 0.85, 88], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_5', kind: 'stone', shape: 'box', position: [8, 0.85, 64], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_6', kind: 'stone', shape: 'box', position: [44, 0.85, 54], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_7', kind: 'stone', shape: 'box', position: [-26, 0.85, 52], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_8', kind: 'stone', shape: 'box', position: [14, 0.85, 28], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_9', kind: 'stone', shape: 'box', position: [62, 0.85, 22], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_10', kind: 'stone', shape: 'box', position: [-18, 0.85, 18], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_11', kind: 'stone', shape: 'box', position: [-50, 0.85, 26], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_12', kind: 'stone', shape: 'box', position: [30, 0.85, -10], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_13', kind: 'stone', shape: 'box', position: [74, 0.85, -34], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_14', kind: 'stone', shape: 'box', position: [32, 0.85, -52], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_15', kind: 'stone', shape: 'box', position: [78, 0.85, -72], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_16', kind: 'stone', shape: 'box', position: [12, 0.85, -76], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_17', kind: 'stone', shape: 'box', position: [-28, 0.85, -68], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_18', kind: 'stone', shape: 'box', position: [-56, 0.85, -58], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_19', kind: 'stone', shape: 'box', position: [-102, 0.85, -48], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_20', kind: 'stone', shape: 'box', position: [-54, 0.85, -22], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_21', kind: 'stone', shape: 'box', position: [-104, 0.85, -6], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_22', kind: 'stone', shape: 'box', position: [-24, 0.85, -34], size: [4.8, 1.25, 4.8], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_23', kind: 'stone', shape: 'box', position: [12, 0.85, -44], size: [4.8, 1.25, 4.8], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_24', kind: 'stone', shape: 'box', position: [110, 0.85, 68], size: [5.2, 1.25, 5.2], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_25', kind: 'stone', shape: 'box', position: [120, 0.85, -45], size: [5.2, 1.25, 5.2], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_26', kind: 'stone', shape: 'box', position: [-130, 0.85, 62], size: [5.2, 1.25, 5.2], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_27', kind: 'stone', shape: 'box', position: [-118, 0.85, -108], size: [5.2, 1.25, 5.2], tileTone: 'cream', safeFromMonster: true },
  { id: 'safe_w_28', kind: 'stone', shape: 'box', position: [8, 0.85, -126], size: [5.2, 1.25, 5.2], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_29', kind: 'stone', shape: 'box', position: [96, 0.85, -126], size: [5.2, 1.25, 5.2], tileTone: 'warm', safeFromMonster: true },
  { id: 'safe_w_30', kind: 'stone', shape: 'box', position: [-78, 0.85, 118], size: [5.2, 1.25, 5.2], tileTone: 'cream', safeFromMonster: true },
];

/**
 * 45 Monumental Ancient Temple Pillars (light beige, pale brown, yellowish-gray weathered stone)
 * spanning the entire 8X (410x410) flooded evening sanctuary with wide open water highways.
 */
export const POOLROOM_COLUMNS: PoolroomColumnDef[] = [
  // === THE 4 MASSIVE SPIRAL-CLIMBABLE ANCIENT TEMPLE TOWERS ===
  { id: 'col_climb_1', shape: 'box', x: 24.0, z: 71.0, width: 6.0, depth: 6.0, height: 50, hasWaterPlinth: true },
  { id: 'col_climb_2', shape: 'box', x: 62.0, z: -68.0, width: 6.0, depth: 6.0, height: 52, hasWaterPlinth: true },
  { id: 'col_climb_3', shape: 'box', x: -81.6, z: -2.0, width: 6.0, depth: 6.0, height: 52, hasWaterPlinth: true },
  { id: 'col_climb_4', shape: 'box', x: 88.0, z: 18.2, width: 6.0, depth: 6.0, height: 54, hasWaterPlinth: true },

  // === INNER SANCTUARY FLUTED TEMPLE COLUMNS ===
  { id: 'col_in_1', shape: 'cylinder', x: -24, z: 108, width: 3.4, depth: 3.4, height: 48, hasWaterPlinth: true },
  { id: 'col_in_2', shape: 'cylinder', x: 30, z: 104, width: 3.4, depth: 3.4, height: 48, hasWaterPlinth: true },
  { id: 'col_in_3', shape: 'box', x: -38, z: 72, width: 6.2, depth: 6.2, height: 50, hasWaterPlinth: true },
  { id: 'col_in_4', shape: 'cylinder', x: -6, z: 48, width: 3.5, depth: 3.5, height: 48, hasWaterPlinth: true },
  { id: 'col_in_5', shape: 'cylinder', x: 56, z: 46, width: 3.5, depth: 3.5, height: 48, hasWaterPlinth: true },
  { id: 'col_in_6', shape: 'box', x: -36, z: 24, width: 6.0, depth: 6.0, height: 50, hasWaterPlinth: true },
  { id: 'col_in_7', shape: 'cylinder', x: 16, z: 2, width: 3.6, depth: 3.6, height: 50, hasWaterPlinth: true },
  { id: 'col_in_8', shape: 'cylinder', x: -38, z: -18, width: 3.5, depth: 3.5, height: 48, hasWaterPlinth: true },
  { id: 'col_in_9', shape: 'box', x: 34, z: -28, width: 6.0, depth: 6.0, height: 50, hasWaterPlinth: true },
  { id: 'col_in_10', shape: 'cylinder', x: -16, z: -56, width: 3.6, depth: 3.6, height: 50, hasWaterPlinth: true },
  { id: 'col_in_11', shape: 'box', x: 24, z: -64, width: 6.0, depth: 6.0, height: 50, hasWaterPlinth: true },
  { id: 'col_in_12', shape: 'cylinder', x: -46, z: -66, width: 3.5, depth: 3.5, height: 48, hasWaterPlinth: true },

  // === MID-RING ANCIENT COLONNADE (framing the 8X arena in evening fog) ===
  { id: 'col_mid_e1', shape: 'box', x: 96, z: 96, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },
  { id: 'col_mid_e2', shape: 'cylinder', x: 102, z: 42, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_e3', shape: 'box', x: 104, z: -12, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },
  { id: 'col_mid_e4', shape: 'cylinder', x: 104, z: -68, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_e5', shape: 'box', x: 98, z: -116, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },

  { id: 'col_mid_n1', shape: 'cylinder', x: 48, z: -126, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_n2', shape: 'box', x: -4, z: -128, width: 7.2, depth: 7.2, height: 52, hasWaterPlinth: true },
  { id: 'col_mid_n3', shape: 'cylinder', x: -58, z: -126, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_n4', shape: 'box', x: -108, z: -116, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },

  { id: 'col_mid_w1', shape: 'cylinder', x: -118, z: -64, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_w2', shape: 'box', x: -120, z: -12, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },
  { id: 'col_mid_w3', shape: 'cylinder', x: -116, z: 46, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_w4', shape: 'box', x: -104, z: 102, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },

  { id: 'col_mid_s1', shape: 'cylinder', x: -54, z: 138, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
  { id: 'col_mid_s2', shape: 'cylinder', x: 68, z: 144, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },

  // === OUTER TEMPLE PERIMETER RUIN MONOLITHS (160m–185m radius) ===
  { id: 'col_far_1', shape: 'box', x: 162, z: 142, width: 8.4, depth: 8.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_2', shape: 'cylinder', x: 168, z: 54, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_3', shape: 'box', x: 168, z: -48, width: 8.4, depth: 8.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_4', shape: 'cylinder', x: 158, z: -146, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_5', shape: 'box', x: 64, z: -172, width: 8.4, depth: 8.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_6', shape: 'cylinder', x: -56, z: -172, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_7', shape: 'box', x: -158, z: -146, width: 8.4, depth: 8.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_8', shape: 'cylinder', x: -168, z: -52, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_9', shape: 'box', x: -168, z: 52, width: 8.4, depth: 8.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_10', shape: 'cylinder', x: -156, z: 146, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_11', shape: 'box', x: -64, z: 174, width: 8.4, depth: 8.4, height: 54, hasWaterPlinth: true },
  { id: 'col_far_12', shape: 'cylinder', x: 64, z: 174, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
];

/**
 * Populates a rich network of jumpable ancient sunken-temple platforms across the entire 8X flooded basin:
 * 1. Player Jumpable Condition: Adjacent platforms sit ~4.3m–5.8m edge-to-edge (comfortably inside the
 *    player's 7.7m flat jump reach), letting the player leap directly from water platform to water platform.
 * 2. Compulsory Monster Passage Condition: STRICTLY enforces >= 4.2m open water corridor between EVERY
 *    pair of water obstacles (monster collision diameter is 2.60m, visual shoulders ~3.1m), so all 4
 *    monsters ALWAYS have ample room to sprint freely between every platform without snagging.
 */
function populateExpandedWaterPlatforms(): void {
  const MIN_MONSTER_CHANNEL = 4.2;
  const MIN_SPAWN_CLEARANCE = 6.2;

  const waterObstacles: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  for (let i = 0; i < POOLROOM_COLUMNS.length; i++) {
    const c = POOLROOM_COLUMNS[i];
    waterObstacles.push({
      x: c.x,
      z: c.z,
      hw: c.width * 0.5 + 0.65,
      hd: c.depth * 0.5 + 0.65,
    });
  }
  for (let i = 0; i < PLATFORMS.length; i++) {
    const p = PLATFORMS[i];
    if (p.pillarBase) {
      waterObstacles.push({
        x: p.position[0],
        z: p.position[2],
        hw: p.size[0] * 0.43,
        hd: p.size[2] * 0.43,
      });
    } else if (p.position[1] - p.size[1] <= 0.8 && !p.moving) {
      waterObstacles.push({
        x: p.position[0],
        z: p.position[2],
        hw: p.size[0] * 0.5,
        hd: p.size[2] * 0.5,
      });
    }
  }

  const hash = (a: number, b: number): number => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  // Candidate grid tuned so adjacent platforms have ~4.3m–5.8m jumpable gaps AND >= 4.2m monster channels:
  // - Central & mid playable temple area: 9.2m step with 4.2m–4.5m slabs
  // - Outer 8X frontier: jumpable 9.8m stepping chains along avenues & clusters
  const candidates: Array<[number, number, number, number]> = [];
  for (let gx = -115; gx <= 115; gx += 9.2) {
    for (let gz = -115; gz <= 134; gz += 9.2) {
      // Carve occasional scenic wide lagoons so the flooded temple keeps open dramatic vistas
      const openWave = Math.sin(gx * 0.055) * Math.cos(gz * 0.055);
      if (openWave > 0.68 && hash(gx, gz) < 0.65) continue;

      const jx = (hash(gx, gz) - 0.5) * 0.9;
      const jz = (hash(gz, gx) - 0.5) * 0.9;
      const pick = hash(gx + 19, gz - 11);
      const sx = pick < 0.3 ? 4.5 : 4.2;
      const sz = pick > 0.7 ? 4.5 : 4.2;
      candidates.push([
        Math.round((gx + jx) * 10) / 10,
        Math.round((gz + jz) * 10) / 10,
        sx,
        sz,
      ]);
    }
  }

  // Outer 8X expanse: jumpable sunken-temple stepping chains around the outer perimeter
  for (let gx = -168; gx <= 168; gx += 9.8) {
    for (let gz = -168; gz <= 168; gz += 9.8) {
      if (Math.abs(gx) <= 118 && Math.abs(gz) <= 136) continue;
      // Form connected jumpable stone causeways along bands every ~30m
      const onXBand = Math.abs(((gx + 180) % 29.4) - 14.7) < 5.5;
      const onZBand = Math.abs(((gz + 180) % 29.4) - 14.7) < 5.5;
      if (!onXBand && !onZBand) continue;
      const jx = (hash(gx * 2, gz) - 0.5) * 0.8;
      const jz = (hash(gz * 2, gx) - 0.5) * 0.8;
      candidates.push([
        Math.round((gx + jx) * 10) / 10,
        Math.round((gz + jz) * 10) / 10,
        4.4,
        4.4,
      ]);
    }
  }

  let idx = 31;
  for (let i = 0; i < candidates.length; i++) {
    const [x, z, sx, sz] = candidates[i];
    if (Math.abs(x) > 178 || Math.abs(z) > 178) continue;
    const hw = sx * 0.5;
    const hd = sz * 0.5;

    let clear = true;
    for (let j = 0; j < waterObstacles.length; j++) {
      const o = waterObstacles[j];
      const gx = Math.max(0, Math.abs(x - o.x) - hw - o.hw);
      const gz = Math.max(0, Math.abs(z - o.z) - hd - o.hd);
      if (gx * gx + gz * gz < MIN_MONSTER_CHANNEL * MIN_MONSTER_CHANNEL) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;

    for (let m = 0; m < MONSTER_SPAWN_ZONES.length; m++) {
      const sp = MONSTER_SPAWN_ZONES[m].preferredPos;
      const gx = Math.max(0, Math.abs(x - sp[0]) - hw);
      const gz = Math.max(0, Math.abs(z - sp[1]) - hd);
      if (gx * gx + gz * gz < MIN_SPAWN_CLEARANCE * MIN_SPAWN_CLEARANCE) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;

    const yPick = hash(x + 7, z + 13);
    const y = yPick < 0.35 ? 0.82 : yPick < 0.75 ? 0.92 : 1.02;
    PLATFORMS.push({
      id: `safe_w_${idx}`,
      kind: 'stone',
      shape: 'box',
      position: [x, y, z],
      size: [sx, 1.25, sz],
      tileTone: idx % 2 === 0 ? 'cream' : 'warm',
      safeFromMonster: true,
    });
    waterObstacles.push({ x, z, hw, hd });
    idx++;
  }
}

populateExpandedWaterPlatforms();

export const ROTATING_OBSTACLES: RotatingObstacleDef[] = [
  {
    id: 'rotator_1',
    pivot: [28.3, 9.0, 38.4],
    barHeightOffset: 0.62,
    barLength: 6.3,
    barRadius: 0.23,
    angularSpeed: 1.35,
    arms: 2,
    initialAngle: 0.4,
  },
  {
    id: 'rotator_2',
    pivot: [54.0, 11.7, -35.4],
    barHeightOffset: 0.64,
    barLength: 6.8,
    barRadius: 0.23,
    angularSpeed: -1.32,
    arms: 4,
    initialAngle: 0.9,
  },
  {
    id: 'rotator_3',
    pivot: [62.0, 12.1, -56.4],
    barHeightOffset: 0.64,
    barLength: 6.4,
    barRadius: 0.23,
    angularSpeed: 1.55,
    arms: 2,
    initialAngle: 0.2,
  },
  {
    id: 'rotator_4',
    pivot: [-7.0, 18.2, -91.2],
    barHeightOffset: 0.64,
    barLength: 6.8,
    barRadius: 0.23,
    angularSpeed: 1.45,
    arms: 4,
    initialAngle: 0,
  },
  {
    id: 'rotator_5',
    pivot: [-76.4, 12.0, -58.8],
    barHeightOffset: 0.64,
    barLength: 6.8,
    barRadius: 0.23,
    angularSpeed: -1.5,
    arms: 4,
    initialAngle: 0.6,
  },
  {
    id: 'rotator_6',
    pivot: [-81.6, 11.6, -13.8],
    barHeightOffset: 0.64,
    barLength: 6.4,
    barRadius: 0.23,
    angularSpeed: 1.65,
    arms: 2,
    initialAngle: 0.3,
  },
  {
    id: 'rotator_7',
    pivot: [-26.0, 18.9, 6.4],
    barHeightOffset: 0.64,
    barLength: 6.4,
    barRadius: 0.23,
    angularSpeed: -1.55,
    arms: 4,
    initialAngle: 0.15,
  },
  {
    id: 'rotator_8',
    pivot: [-1.0, 20.4, -15.2],
    barHeightOffset: 0.64,
    barLength: 6.3,
    barRadius: 0.23,
    angularSpeed: 1.65,
    arms: 4,
    initialAngle: 0.5,
  },
  {
    id: 'rotator_9',
    pivot: [75.2, 22.3, -15.6],
    barHeightOffset: 0.64,
    barLength: 6.4,
    barRadius: 0.23,
    angularSpeed: 1.75,
    arms: 4,
    initialAngle: 0.2,
  },
  {
    id: 'rotator_10',
    pivot: [88.0, 26.2, 7.2],
    barHeightOffset: 0.64,
    barLength: 6.4,
    barRadius: 0.23,
    angularSpeed: -1.75,
    arms: 4,
    initialAngle: 0.7,
  },
  {
    id: 'rotator_11',
    pivot: [85.6, 32.3, 64.4],
    barHeightOffset: 0.64,
    barLength: 6.2,
    barRadius: 0.23,
    angularSpeed: 1.8,
    arms: 4,
    initialAngle: 0.1,
  },
  {
    id: 'rotator_12',
    pivot: [73.6, 32.6, 78.4],
    barHeightOffset: 0.64,
    barLength: 6.2,
    barRadius: 0.23,
    angularSpeed: -1.85,
    arms: 4,
    initialAngle: 0.45,
  },
  {
    id: 'rotator_13',
    pivot: [44.0, 33.6, 101.0],
    barHeightOffset: 0.64,
    barLength: 6.2,
    barRadius: 0.23,
    angularSpeed: 1.9,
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
    position: [42.0, 9.6, 13.0],
    spawnPoint: [42.0, 9.6, 14.8],
    spawnYaw: 0, // facing -Z toward Section 3
    triggerRadius: 2.7,
    glowColor: 0x2dd4bf,
    accentHex: '#2dd4bf',
  },
  {
    id: 'checkpoint_2',
    index: 2,
    label: 'Checkpoint 2',
    platformId: 'checkpoint_2_island',
    position: [-59.6, 16.8, -89.6],
    spawnPoint: [-59.6, 16.8, -88.2],
    spawnYaw: Math.PI, // facing +Z toward Section 5 Western Drop-Jumps
    triggerRadius: 2.7,
    glowColor: 0xa78bfa,
    accentHex: '#a78bfa',
  },
  {
    id: 'checkpoint_3',
    index: 3,
    label: 'Checkpoint 3',
    platformId: 'checkpoint_3_island',
    position: [-62.6, 18.0, 6.4],
    spawnPoint: [-63.6, 18.0, 6.4],
    spawnYaw: -Math.PI / 2, // facing +X directly toward Section 7 Sky-Temple Trial
    triggerRadius: 2.7,
    glowColor: 0xf59e0b,
    accentHex: '#f59e0b',
  },
  {
    id: 'checkpoint_4',
    index: 4,
    label: 'Checkpoint 4',
    platformId: 'checkpoint_4_island',
    position: [16.8, 20.8, -24.6],
    spawnPoint: [15.4, 20.8, -24.6],
    spawnYaw: -Math.PI * 0.62, // facing East-Southeast toward Section 8 Sky-Beam Labyrinth
    triggerRadius: 2.8,
    glowColor: 0x38bdf8,
    accentHex: '#38bdf8',
  },
];

export const FINAL_PORTAL: PortalDef = {
  id: 'final_escape_portal',
  platformId: 'portal_sanctuary',
  position: [44.0, 33.8, 130.6],
  rotationY: Math.PI, // Facing -Z toward players arriving along s10_final_beam
  triggerRadius: 2.4,
  triggerHeight: 4.8,
};

/** Pure vertical temple pillar parkour — no ladders */
export const LADDERS: LadderDef[] = [];
