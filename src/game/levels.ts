import {
  CHECKPOINTS as L1_CHECKPOINTS,
  FINAL_PORTAL as L1_PORTAL,
  LADDERS as L1_LADDERS,
  MONSTER_SPAWN_ZONES as L1_MONSTERS,
  PLATFORMS as L1_PLATFORMS,
  POOLROOM_CHAMBER as L1_CHAMBER,
  POOLROOM_COLUMNS as L1_COLUMNS,
  ROTATING_OBSTACLES as L1_ROTATORS,
  START_SPAWN as L1_SPAWN,
  WATER_CONFIG as L1_WATER,
} from './mapData';
import {
  CheckpointDef,
  LevelDefinition,
  MonsterSpawnZone,
  PlatformDef,
  PoolroomColumnDef,
  PortalDef,
  RotatingObstacleDef,
} from './types';

export const DEFAULT_TIME_LIMIT_SECONDS = 600; // 10 minutes per level

/**
 * Generates dense jumpable safe water-refuge blocks for any custom map
 * while strictly guaranteeing >= 4.2m open monster corridors between every obstacle.
 */
function appendWaterRefugeBlocks(
  platforms: PlatformDef[],
  columns: PoolroomColumnDef[],
  monsterSpawns: MonsterSpawnZone[],
  startSpawn: [number, number, number],
  seedShift: number,
  gridExtent = 148,
): void {
  const MIN_MONSTER_CHANNEL = 4.2;
  const MIN_SPAWN_CLEARANCE = 6.2;

  const waterObstacles: Array<{ x: number; z: number; hw: number; hd: number }> = [
    { x: startSpawn[0], z: startSpawn[2], hw: 6.5, hd: 6.5 },
  ];

  for (let i = 0; i < columns.length; i++) {
    const c = columns[i];
    waterObstacles.push({
      x: c.x,
      z: c.z,
      hw: c.width * 0.5 + 0.65,
      hd: c.depth * 0.5 + 0.65,
    });
  }

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.pillarBase) {
      waterObstacles.push({
        x: p.position[0],
        z: p.position[2],
        hw: p.size[0] * 0.44,
        hd: p.size[2] * 0.44,
      });
    } else if (p.position[1] - p.size[1] <= 0.95 && !p.moving) {
      waterObstacles.push({
        x: p.position[0],
        z: p.position[2],
        hw: p.size[0] * 0.5,
        hd: p.size[2] * 0.5,
      });
    }
  }

  const hash = (a: number, b: number): number => {
    const v = Math.sin((a + seedShift) * 127.1 + (b - seedShift) * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  let idx = 1;
  for (let gx = -gridExtent; gx <= gridExtent; gx += 9.5) {
    for (let gz = -gridExtent; gz <= gridExtent; gz += 9.5) {
      // Leave scenic open water channels across diagonals & outer bands
      const wave = Math.sin((gx + seedShift) * 0.05) * Math.cos((gz - seedShift) * 0.05);
      if (wave > 0.62 && hash(gx, gz) < 0.68) continue;
      if (Math.abs(gx) > 112 || Math.abs(gz) > 112) {
        const bandX = Math.abs(((gx + 160) % 28.5) - 14.25) < 5.2;
        const bandZ = Math.abs(((gz + 160) % 28.5) - 14.25) < 5.2;
        if (!bandX && !bandZ) continue;
      }

      const jx = (hash(gx, gz) - 0.5) * 0.85;
      const jz = (hash(gz, gx) - 0.5) * 0.85;
      const x = Math.round((gx + jx) * 10) / 10;
      const z = Math.round((gz + jz) * 10) / 10;
      const sx = hash(gx + 5, gz) > 0.65 ? 4.5 : 4.2;
      const sz = hash(gx, gz + 9) > 0.65 ? 4.5 : 4.2;
      const hw = sx * 0.5;
      const hd = sz * 0.5;

      let clear = true;
      for (let j = 0; j < waterObstacles.length; j++) {
        const o = waterObstacles[j];
        const dx = Math.max(0, Math.abs(x - o.x) - hw - o.hw);
        const dz = Math.max(0, Math.abs(z - o.z) - hd - o.hd);
        if (dx * dx + dz * dz < MIN_MONSTER_CHANNEL * MIN_MONSTER_CHANNEL) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      for (let m = 0; m < monsterSpawns.length; m++) {
        const sp = monsterSpawns[m].preferredPos;
        const dx = Math.max(0, Math.abs(x - sp[0]) - hw);
        const dz = Math.max(0, Math.abs(z - sp[1]) - hd);
        if (dx * dx + dz * dz < MIN_SPAWN_CLEARANCE * MIN_SPAWN_CLEARANCE) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      const y = 0.82 + hash(x + 3, z + 7) * 0.22;
      platforms.push({
        id: `refuge_${seedShift}_${idx}`,
        kind: 'stone',
        shape: 'box',
        position: [x, Math.round(y * 100) / 100, z],
        size: [sx, 1.25, sz],
        tileTone: idx % 2 === 0 ? 'cream' : 'warm',
        safeFromMonster: true,
      });
      waterObstacles.push({ x, z, hw, hd });
      idx++;
    }
  }
}

// ============================================================================
// LEVEL 1: GOLDEN TEMPLE BASIN (Classic Evening Flooded Temple)
// ============================================================================
const LEVEL_1: LevelDefinition = {
  id: 1,
  key: 'golden-temple',
  name: 'Golden Temple Basin',
  mapType: 'Flooded Ancient Temple',
  difficulty: 'Normal',
  accentHex: '#f59e0b',
  description: 'Spiral temple pillars, narrow sky-beams & 4 sound-hunting monsters in golden dusk.',
  timeLimitSeconds: DEFAULT_TIME_LIMIT_SECONDS,
  waterConfig: L1_WATER,
  chamber: L1_CHAMBER,
  startSpawn: L1_SPAWN,
  monsterSpawns: L1_MONSTERS,
  platforms: L1_PLATFORMS,
  columns: L1_COLUMNS,
  rotatingObstacles: L1_ROTATORS,
  checkpoints: L1_CHECKPOINTS,
  portal: L1_PORTAL,
  ladders: L1_LADDERS,
  theme: {
    skyStops: [
      [0.0, '#1f2238'],
      [0.22, '#3d3652'],
      [0.38, '#7a5462'],
      [0.47, '#c77f59'],
      [0.52, '#dfba95'],
      [0.58, '#d8c6b2'],
      [1.0, '#cbbba8'],
    ],
    cloudWarmRgba: 'rgba(246, 184, 132, 0.26)',
    cloudCoolRgba: 'rgba(148, 122, 146, 0.22)',
    sunColor: '#fff5dc',
    sunGlowRgba: [
      'rgba(255, 244, 214, 0.96)',
      'rgba(255, 198, 130, 0.65)',
      'rgba(226, 132, 82, 0.26)',
    ],
    starAlpha: 0.3,
    fogColor: 0xd8c6b2,
    fogDensity: 0.0138,
    hemiSkyColor: 0xf6cfa4,
    hemiGroundColor: 0x7ea0a2,
    hemiIntensity: 1.22,
    sunLightColor: 0xffb974,
    sunLightIntensity: 2.25,
    rimLightColor: 0x8894c8,
    rimLightIntensity: 0.72,
    waterTroughRgb: [0.016, 0.125, 0.165],
    waterMidRgb: [0.036, 0.235, 0.285],
    waterCrestRgb: [0.072, 0.355, 0.405],
    waterRippleRgb: [0.11, 0.28, 0.31],
    waterSpecRgb: [0.42, 0.34, 0.24],
    stoneTint: 0xd9ccb2,
    cobbleTint: 0xe6dbc4,
    pillarTints: [0xe2d5ba, 0xc5ad8b, 0xcfc7ac],
    trimTint: 0xe8ddc6,
    cragTint: 0xc2b092,
    safeTrimColor: 0xd4c3a3,
    safeTrimEmissive: 0x6b5638,
    lanternColor: 0xffdf8e,
    mistColor: 0xf7ece0,
    mistOpacity: 0.28,
    wakeColor: 0x7dd3d8,
  },
};

// ============================================================================
// LEVEL 2: MOONLIT OBSIDIAN CITADEL (Night Gothic Fortress & Zigzag Battlements)
// ============================================================================
function buildLevel2(): LevelDefinition {
  const monsterSpawns: MonsterSpawnZone[] = [
    { id: 'obs_m1', preferredPos: [-36, 78], speedScale: 1.05 },
    { id: 'obs_m2', preferredPos: [44, 24], speedScale: 1.06 },
    { id: 'obs_m3', preferredPos: [-52, -36], speedScale: 1.08 },
    { id: 'obs_m4', preferredPos: [48, -82], speedScale: 1.07 },
  ];

  const columns: PoolroomColumnDef[] = [
    // Fortress Twin Gate Spires
    { id: 'obs_c_gate_w', shape: 'box', x: -12, z: 112, width: 5.5, depth: 5.5, height: 46, hasWaterPlinth: true },
    { id: 'obs_c_gate_e', shape: 'box', x: 12, z: 112, width: 5.5, depth: 5.5, height: 46, hasWaterPlinth: true },
    // West Bastion Climb Tower (Section 2)
    { id: 'obs_c_west_tower', shape: 'box', x: -42, z: 54, width: 6.0, depth: 6.0, height: 52, hasWaterPlinth: true },
    // East Citadel Watchtower (Section 4)
    { id: 'obs_c_east_tower', shape: 'box', x: 52, z: -24, width: 6.0, depth: 6.0, height: 54, hasWaterPlinth: true },
    // Northern Keep Twin Monoliths
    { id: 'obs_c_north_w', shape: 'box', x: -24, z: -98, width: 6.4, depth: 6.4, height: 54, hasWaterPlinth: true },
    { id: 'obs_c_north_e', shape: 'box', x: 24, z: -98, width: 6.4, depth: 6.4, height: 54, hasWaterPlinth: true },
    // Courtyard Fluted Gothic Columns
    { id: 'obs_c_1', shape: 'cylinder', x: -44, z: 102, width: 3.4, depth: 3.4, height: 48, hasWaterPlinth: true },
    { id: 'obs_c_2', shape: 'cylinder', x: 44, z: 96, width: 3.4, depth: 3.4, height: 48, hasWaterPlinth: true },
    { id: 'obs_c_3', shape: 'cylinder', x: 0, z: 42, width: 3.8, depth: 3.8, height: 50, hasWaterPlinth: true },
    { id: 'obs_c_4', shape: 'box', x: -64, z: 14, width: 6.5, depth: 6.5, height: 50, hasWaterPlinth: true },
    { id: 'obs_c_5', shape: 'cylinder', x: 64, z: 38, width: 3.6, depth: 3.6, height: 50, hasWaterPlinth: true },
    { id: 'obs_c_6', shape: 'cylinder', x: -16, z: -16, width: 3.6, depth: 3.6, height: 50, hasWaterPlinth: true },
    { id: 'obs_c_7', shape: 'box', x: -78, z: -64, width: 6.8, depth: 6.8, height: 52, hasWaterPlinth: true },
    { id: 'obs_c_8', shape: 'cylinder', x: 82, z: -68, width: 3.8, depth: 3.8, height: 52, hasWaterPlinth: true },
    { id: 'obs_c_9', shape: 'box', x: -96, z: 68, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },
    { id: 'obs_c_10', shape: 'box', x: 96, z: 72, width: 7.0, depth: 7.0, height: 52, hasWaterPlinth: true },
    { id: 'obs_c_11', shape: 'cylinder', x: -116, z: -12, width: 4.0, depth: 4.0, height: 54, hasWaterPlinth: true },
    { id: 'obs_c_12', shape: 'cylinder', x: 116, z: -12, width: 4.0, depth: 4.0, height: 54, hasWaterPlinth: true },
    { id: 'obs_c_13', shape: 'box', x: 0, z: -164, width: 8.0, depth: 8.0, height: 56, hasWaterPlinth: true },
    { id: 'obs_c_14', shape: 'cylinder', x: -84, z: -146, width: 4.2, depth: 4.2, height: 54, hasWaterPlinth: true },
    { id: 'obs_c_15', shape: 'cylinder', x: 84, z: -146, width: 4.2, depth: 4.2, height: 54, hasWaterPlinth: true },
    { id: 'obs_c_16', shape: 'box', x: -148, z: 126, width: 7.8, depth: 7.8, height: 54, hasWaterPlinth: true },
    { id: 'obs_c_17', shape: 'box', x: 148, z: 126, width: 7.8, depth: 7.8, height: 54, hasWaterPlinth: true },
  ];

  const platforms: PlatformDef[] = [
    // SECTION 1: SOUTH CITADEL GATE PIER -> ZIGZAG MOAT CROSSING (facing -Z)
    { id: 'obs_start', kind: 'start', shape: 'box', position: [0, 1.0, 134], size: [10.0, 1.4, 8.0], tileTone: 'cream', hasLanterns: true },
    { id: 'obs_s1_1', kind: 'stone', shape: 'box', position: [0, 1.3, 124.2], size: [3.4, 1.2, 3.4], tileTone: 'warm' },
    { id: 'obs_s1_2', kind: 'stone', shape: 'box', position: [-5.0, 1.8, 117.2], size: [3.2, 1.2, 3.2], tileTone: 'cream' },
    { id: 'obs_s1_3', kind: 'stone', shape: 'box', position: [0, 2.3, 110.2], size: [3.0, 1.2, 3.0], tileTone: 'warm' },
    { id: 'obs_s1_4', kind: 'stone', shape: 'box', position: [5.0, 2.8, 103.4], size: [3.0, 1.2, 3.0], tileTone: 'cream' },
    { id: 'obs_s1_5', kind: 'bridge', shape: 'box', position: [0, 3.2, 93.4], size: [1.5, 0.72, 11.4], tileTone: 'cream', isLedge: true },
    { id: 'obs_s1_rot1', kind: 'island', shape: 'box', position: [-5.8, 3.6, 81.8], size: [6.8, 0.95, 6.8], tileTone: 'warm', pillarBase: true },
    { id: 'obs_s1_mov1', kind: 'moving', shape: 'box', position: [-15.2, 4.2, 74.0], size: [3.4, 0.72, 3.4], moving: { axis: 'x', amplitude: 3.4, speed: 1.45, phase: 0 }, tileTone: 'cream', accentColor: 0x38bdf8 },
    { id: 'obs_s1_mov2', kind: 'moving', shape: 'box', position: [-25.0, 4.8, 66.2], size: [3.4, 0.72, 3.4], moving: { axis: 'x', amplitude: 3.4, speed: 1.45, phase: Math.PI }, tileTone: 'cream', accentColor: 0x38bdf8 },

    // SECTION 2: WEST BASTION SPIRAL ASCENT (around obs_c_west_tower [-42, 54])
    { id: 'obs_p1_1', kind: 'stone', shape: 'box', position: [-34.0, 5.4, 59.0], size: [2.8, 0.72, 2.8], tileTone: 'warm', isLedge: true },
    { id: 'obs_p1_2', kind: 'stone', shape: 'box', position: [-37.7, 6.7, 54.0], size: [2.6, 0.72, 2.8], tileTone: 'cream', isLedge: true },
    { id: 'obs_p1_3', kind: 'stone', shape: 'box', position: [-37.7, 8.0, 48.8], size: [2.6, 0.72, 2.8], tileTone: 'warm', isLedge: true },
    { id: 'obs_p1_4', kind: 'stone', shape: 'box', position: [-42.0, 9.3, 47.7], size: [2.8, 0.72, 2.6], tileTone: 'cream', isLedge: true },
    { id: 'obs_p1_5', kind: 'stone', shape: 'box', position: [-46.3, 10.6, 48.8], size: [2.6, 0.72, 2.6], tileTone: 'warm', isLedge: true },
    { id: 'obs_cp1', kind: 'checkpoint', shape: 'box', position: [-46.3, 11.4, 39.2], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0x38bdf8 },

    // SECTION 3: NORTHERN OBSIDIAN CAUSEWAY (West -> East across the Moonlit Moat)
    { id: 'obs_s3_b1', kind: 'bridge', shape: 'box', position: [-46.3, 11.8, 26.8], size: [1.45, 0.72, 10.2], tileTone: 'cream', isLedge: true },
    { id: 'obs_s3_rot2', kind: 'island', shape: 'box', position: [-42.0, 12.2, 14.6], size: [7.0, 0.95, 7.0], tileTone: 'warm', pillarBase: true },
    { id: 'obs_s3_m1', kind: 'moving', shape: 'box', position: [-32.0, 12.8, 9.4], size: [3.2, 0.72, 3.2], moving: { axis: 'z', amplitude: 3.6, speed: 1.55, phase: 0 }, tileTone: 'cream', accentColor: 0x818cf8 },
    { id: 'obs_s3_1', kind: 'stone', shape: 'box', position: [-23.4, 13.5, 6.0], size: [2.5, 0.78, 2.5], tileTone: 'warm', isLedge: true },
    { id: 'obs_s3_2', kind: 'stone', shape: 'box', position: [-15.8, 14.2, 2.4], size: [2.4, 0.78, 2.4], tileTone: 'cream', isLedge: true },
    { id: 'obs_s3_b2', kind: 'bridge', shape: 'box', position: [-3.8, 14.5, 2.4], size: [13.2, 0.72, 1.4], tileTone: 'cream', isLedge: true },
    { id: 'obs_s3_rot3', kind: 'island', shape: 'box', position: [9.8, 14.8, 2.4], size: [7.0, 0.95, 7.0], tileTone: 'warm', pillarBase: true },
    { id: 'obs_s3_m2', kind: 'moving', shape: 'box', position: [19.6, 15.2, 2.4], size: [3.2, 0.72, 3.2], moving: { axis: 'z', amplitude: 3.8, speed: 1.6, phase: 0.5 }, tileTone: 'cream', accentColor: 0x38bdf8 },
    { id: 'obs_s3_m3', kind: 'moving', shape: 'box', position: [27.4, 15.6, 2.4], size: [3.2, 0.72, 3.2], moving: { axis: 'z', amplitude: 3.8, speed: 1.6, phase: Math.PI + 0.5 }, tileTone: 'cream', accentColor: 0x38bdf8 },
    { id: 'obs_cp2', kind: 'checkpoint', shape: 'box', position: [38.0, 16.0, 2.4], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xa78bfa },

    // SECTION 4: EAST WATCHTOWER VERTICAL LIFTS & SPIRAL (around obs_c_east_tower [52, -24])
    { id: 'obs_s4_1', kind: 'stone', shape: 'box', position: [44.2, 16.6, -5.6], size: [2.5, 0.78, 2.5], tileTone: 'warm', isLedge: true },
    { id: 'obs_s4_lift1', kind: 'moving', shape: 'box', position: [47.7, 18.2, -13.2], size: [3.2, 0.72, 3.2], moving: { axis: 'y', amplitude: 1.7, speed: 1.45, phase: 0 }, tileTone: 'cream', accentColor: 0x2dd4bf },
    { id: 'obs_p2_1', kind: 'stone', shape: 'box', position: [47.7, 20.2, -20.6], size: [2.6, 0.72, 2.6], tileTone: 'warm', isLedge: true },
    { id: 'obs_p2_2', kind: 'stone', shape: 'box', position: [47.7, 21.5, -26.4], size: [2.6, 0.72, 2.6], tileTone: 'cream', isLedge: true },
    { id: 'obs_p2_3', kind: 'stone', shape: 'box', position: [52.0, 22.8, -28.3], size: [2.6, 0.72, 2.6], tileTone: 'warm', isLedge: true },
    { id: 'obs_p2_4', kind: 'stone', shape: 'box', position: [56.3, 24.1, -26.4], size: [2.6, 0.72, 2.6], tileTone: 'cream', isLedge: true },
    { id: 'obs_s4_rot4', kind: 'island', shape: 'box', position: [56.3, 24.8, -36.8], size: [6.8, 0.95, 6.8], tileTone: 'warm', pillarBase: true },
    { id: 'obs_s4_b1', kind: 'bridge', shape: 'box', position: [45.0, 25.2, -41.4], size: [10.4, 0.72, 1.35], tileTone: 'cream', isLedge: true },
    { id: 'obs_cp3', kind: 'checkpoint', shape: 'box', position: [31.6, 25.6, -41.4], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0x2dd4bf },

    // SECTION 5: HIGH CITADEL SKY-BATTLEMENTS -> NORTH KEEP SPIRE (25.6m -> 34.5m)
    { id: 'obs_s5_m1', kind: 'moving', shape: 'box', position: [21.6, 26.1, -46.8], size: [3.0, 0.72, 3.0], moving: { axis: 'x', amplitude: 3.6, speed: 1.7, phase: 0 }, tileTone: 'cream', accentColor: 0x818cf8 },
    { id: 'obs_s5_m2', kind: 'moving', shape: 'box', position: [14.0, 26.6, -54.0], size: [3.0, 0.72, 3.0], moving: { axis: 'x', amplitude: 3.6, speed: 1.7, phase: Math.PI }, tileTone: 'cream', accentColor: 0x818cf8 },
    { id: 'obs_s5_rot5', kind: 'island', shape: 'box', position: [6.0, 27.1, -61.6], size: [6.6, 0.95, 6.6], tileTone: 'warm', pillarBase: true },
    { id: 'obs_s5_1', kind: 'stone', shape: 'box', position: [-1.4, 27.9, -68.0], size: [2.3, 0.78, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'obs_s5_2', kind: 'stone', shape: 'box', position: [-8.0, 28.8, -73.8], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'obs_cp4', kind: 'checkpoint', shape: 'box', position: [-16.6, 29.5, -79.4], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xf472b6 },

    { id: 'obs_s6_lift2', kind: 'moving', shape: 'box', position: [-12.0, 31.4, -88.2], size: [3.1, 0.72, 3.1], moving: { axis: 'y', amplitude: 1.7, speed: 1.55, phase: 0.4 }, tileTone: 'cream', accentColor: 0x38bdf8 },
    { id: 'obs_s6_rot6', kind: 'island', shape: 'box', position: [-4.6, 33.2, -96.6], size: [6.4, 0.95, 6.4], tileTone: 'warm', pillarBase: true },
    { id: 'obs_s6_beam', kind: 'bridge', shape: 'box', position: [0, 33.8, -108.4], size: [1.3, 0.72, 11.4], tileTone: 'cream', isLedge: true },
    { id: 'obs_portal_isle', kind: 'portal', shape: 'box', position: [0, 34.5, -123.6], size: [12.8, 1.1, 12.8], tileTone: 'cream', pillarBase: true, safeFromMonster: true, hasLanterns: true, accentColor: 0x6366f1 },
  ];

  appendWaterRefugeBlocks(platforms, columns, monsterSpawns, [0, 1.0, 134], 211);

  const rotatingObstacles: RotatingObstacleDef[] = [
    { id: 'obs_r1', pivot: [-5.8, 3.6, 81.8], barHeightOffset: 0.62, barLength: 6.4, barRadius: 0.23, angularSpeed: 1.45, arms: 2, initialAngle: 0.2 },
    { id: 'obs_r2', pivot: [-42.0, 12.2, 14.6], barHeightOffset: 0.64, barLength: 6.6, barRadius: 0.23, angularSpeed: -1.5, arms: 4, initialAngle: 0.6 },
    { id: 'obs_r3', pivot: [9.8, 14.8, 2.4], barHeightOffset: 0.64, barLength: 6.6, barRadius: 0.23, angularSpeed: 1.6, arms: 4, initialAngle: 0.1 },
    { id: 'obs_r4', pivot: [56.3, 24.8, -36.8], barHeightOffset: 0.64, barLength: 6.4, barRadius: 0.23, angularSpeed: -1.68, arms: 4, initialAngle: 0.4 },
    { id: 'obs_r5', pivot: [6.0, 27.1, -61.6], barHeightOffset: 0.64, barLength: 6.2, barRadius: 0.23, angularSpeed: 1.78, arms: 4, initialAngle: 0.9 },
    { id: 'obs_r6', pivot: [-4.6, 33.2, -96.6], barHeightOffset: 0.64, barLength: 6.1, barRadius: 0.23, angularSpeed: -1.9, arms: 4, initialAngle: 0.3 },
  ];

  const checkpoints: CheckpointDef[] = [
    { id: 'obs_cp_1', index: 1, label: 'Checkpoint 1', platformId: 'obs_cp1', position: [-46.3, 11.4, 39.2], spawnPoint: [-46.3, 11.4, 41.0], spawnYaw: 0, triggerRadius: 2.7, glowColor: 0x38bdf8, accentHex: '#38bdf8' },
    { id: 'obs_cp_2', index: 2, label: 'Checkpoint 2', platformId: 'obs_cp2', position: [38.0, 16.0, 2.4], spawnPoint: [36.2, 16.0, 2.4], spawnYaw: -Math.PI * 0.72, triggerRadius: 2.7, glowColor: 0xa78bfa, accentHex: '#a78bfa' },
    { id: 'obs_cp_3', index: 3, label: 'Checkpoint 3', platformId: 'obs_cp3', position: [31.6, 25.6, -41.4], spawnPoint: [33.4, 25.6, -41.4], spawnYaw: Math.PI * 0.35, triggerRadius: 2.7, glowColor: 0x2dd4bf, accentHex: '#2dd4bf' },
    { id: 'obs_cp_4', index: 4, label: 'Checkpoint 4', platformId: 'obs_cp4', position: [-16.6, 29.5, -79.4], spawnPoint: [-18.2, 29.5, -78.0], spawnYaw: -Math.PI * 0.22, triggerRadius: 2.8, glowColor: 0xf472b6, accentHex: '#f472b6' },
  ];

  const portal: PortalDef = {
    id: 'obs_portal',
    platformId: 'obs_portal_isle',
    position: [0, 34.5, -125.6],
    rotationY: 0,
    triggerRadius: 2.4,
    triggerHeight: 4.8,
  };

  return {
    id: 2,
    key: 'obsidian-citadel',
    name: 'Moonlit Obsidian Citadel',
    mapType: 'Night Gothic Fortress',
    difficulty: 'Hard',
    accentHex: '#38bdf8',
    description: 'Starlit midnight moat, twin citadel towers & zigzag obsidian battlements.',
    timeLimitSeconds: DEFAULT_TIME_LIMIT_SECONDS,
    waterConfig: {
      surfaceY: 0,
      floorY: -4.2,
      extent: 640,
      monsterPatrolBounds: { minX: -190, maxX: 190, minZ: -190, maxZ: 190 },
    },
    chamber: { halfWidth: 205, halfDepth: 205, wallHeight: 56 },
    startSpawn: { position: [0, 1.0, 134.8], yaw: 0 },
    monsterSpawns,
    platforms,
    columns,
    rotatingObstacles,
    checkpoints,
    portal,
    ladders: [],
    theme: {
      skyStops: [
        [0.0, '#040714'],
        [0.24, '#0c1630'],
        [0.42, '#17284a'],
        [0.52, '#223659'],
        [0.6, '#1f2e47'],
        [1.0, '#131d30'],
      ],
      cloudWarmRgba: 'rgba(120, 162, 224, 0.2)',
      cloudCoolRgba: 'rgba(72, 92, 152, 0.24)',
      sunColor: '#e2eeff',
      sunGlowRgba: [
        'rgba(226, 240, 255, 0.94)',
        'rgba(125, 178, 248, 0.42)',
        'rgba(56, 98, 180, 0.16)',
      ],
      starAlpha: 0.85,
      fogColor: 0x1f2e47,
      fogDensity: 0.0132,
      hemiSkyColor: 0x9db8e8,
      hemiGroundColor: 0x2d4a68,
      hemiIntensity: 1.08,
      sunLightColor: 0xbdd6ff,
      sunLightIntensity: 2.05,
      rimLightColor: 0x7c6ae6,
      rimLightIntensity: 0.82,
      waterTroughRgb: [0.012, 0.048, 0.125],
      waterMidRgb: [0.025, 0.105, 0.235],
      waterCrestRgb: [0.055, 0.195, 0.345],
      waterRippleRgb: [0.1, 0.24, 0.42],
      waterSpecRgb: [0.46, 0.56, 0.78],
      stoneTint: 0x7c8aa1,
      cobbleTint: 0x9fb0c7,
      pillarTints: [0x6e7b8f, 0x5c6678, 0x8492a6],
      trimTint: 0xb8c7db,
      cragTint: 0x5d677a,
      safeTrimColor: 0x88b4d8,
      safeTrimEmissive: 0x1d4d73,
      lanternColor: 0x7dd3fc,
      mistColor: 0xaec8ec,
      mistOpacity: 0.24,
      wakeColor: 0x93c5fd,
    },
  };
}

// ============================================================================
// LEVEL 3: CRIMSON CALDERA SANCTUARY (Volcanic Crater Ring & Central Spire)
// ============================================================================
function buildLevel3(): LevelDefinition {
  const monsterSpawns: MonsterSpawnZone[] = [
    { id: 'cal_m1', preferredPos: [-48, 72], speedScale: 1.24 },
    { id: 'cal_m2', preferredPos: [56, 62], speedScale: 1.22 },
    { id: 'cal_m3', preferredPos: [72, -48], speedScale: 1.26 },
    { id: 'cal_m4', preferredPos: [-66, -54], speedScale: 1.25 },
    { id: 'cal_m5', preferredPos: [0, -18], speedScale: 1.28 },
    { id: 'cal_m6', preferredPos: [-20, 108], speedScale: 1.24 },
    { id: 'cal_m7', preferredPos: [52, 12], speedScale: 1.3 },
  ];

  const columns: PoolroomColumnDef[] = [
    // Giant Crater Ring Basalt Columns framing the central caldera spire
    { id: 'cal_c_s', shape: 'box', x: -34, z: 86, width: 6.2, depth: 6.2, height: 50, hasWaterPlinth: true },
    { id: 'cal_c_sw', shape: 'box', x: -78, z: 32, width: 6.4, depth: 6.4, height: 52, hasWaterPlinth: true },
    { id: 'cal_c_nw', shape: 'box', x: -64, z: -64, width: 6.4, depth: 6.4, height: 54, hasWaterPlinth: true },
    { id: 'cal_c_ne', shape: 'box', x: 64, z: -68, width: 6.4, depth: 6.4, height: 56, hasWaterPlinth: true },
    { id: 'cal_c_se', shape: 'box', x: 76, z: 38, width: 6.4, depth: 6.4, height: 56, hasWaterPlinth: true },
    // Fluted Crater Wall Colonnade
    { id: 'cal_c_1', shape: 'cylinder', x: 26, z: 92, width: 3.6, depth: 3.6, height: 48, hasWaterPlinth: true },
    { id: 'cal_c_2', shape: 'cylinder', x: -102, z: -12, width: 3.8, depth: 3.8, height: 52, hasWaterPlinth: true },
    { id: 'cal_c_3', shape: 'cylinder', x: 0, z: -98, width: 4.0, depth: 4.0, height: 54, hasWaterPlinth: true },
    { id: 'cal_c_4', shape: 'cylinder', x: 102, z: -12, width: 3.8, depth: 3.8, height: 54, hasWaterPlinth: true },
    { id: 'cal_c_5', shape: 'cylinder', x: -28, z: 24, width: 3.4, depth: 3.4, height: 48, hasWaterPlinth: true },
    { id: 'cal_c_6', shape: 'cylinder', x: 30, z: 24, width: 3.4, depth: 3.4, height: 48, hasWaterPlinth: true },
    { id: 'cal_c_7', shape: 'box', x: -134, z: 86, width: 7.4, depth: 7.4, height: 54, hasWaterPlinth: true },
    { id: 'cal_c_8', shape: 'box', x: 134, z: 86, width: 7.4, depth: 7.4, height: 54, hasWaterPlinth: true },
    { id: 'cal_c_9', shape: 'box', x: -134, z: -116, width: 7.6, depth: 7.6, height: 56, hasWaterPlinth: true },
    { id: 'cal_c_10', shape: 'box', x: 134, z: -116, width: 7.6, depth: 7.6, height: 56, hasWaterPlinth: true },
    { id: 'cal_c_11', shape: 'cylinder', x: 0, z: -158, width: 4.4, depth: 4.4, height: 56, hasWaterPlinth: true },
    { id: 'cal_c_12', shape: 'cylinder', x: -156, z: -14, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
    { id: 'cal_c_13', shape: 'cylinder', x: 156, z: -14, width: 4.4, depth: 4.4, height: 54, hasWaterPlinth: true },
  ];

  // Counter-Clockwise Crater Ring -> Central Caldera Spire Portal at [0, 38.2, 0]!
  const platforms: PlatformDef[] = [
    // SECTION 1: SOUTH CALDERA RIM -> PRECISION BASALT STEPS
    { id: 'cal_start', kind: 'start', shape: 'box', position: [0, 1.1, 134], size: [10.0, 1.4, 8.0], tileTone: 'cream', hasLanterns: true },
    { id: 'cal_s1_1', kind: 'stone', shape: 'box', position: [-3.8, 1.6, 125.6], size: [2.6, 1.2, 2.6], tileTone: 'warm' },
    { id: 'cal_s1_2', kind: 'stone', shape: 'box', position: [-8.6, 2.2, 120.4], size: [2.5, 1.2, 2.5], tileTone: 'cream' },
    { id: 'cal_s1_3', kind: 'stone', shape: 'box', position: [-13.6, 2.8, 115.0], size: [2.4, 1.2, 2.4], tileTone: 'warm' },
    { id: 'cal_s1_4', kind: 'moving', shape: 'box', position: [-18.6, 3.4, 109.6], size: [2.4, 0.78, 2.4], moving: { axis: 'y', amplitude: 0.7, speed: 1.85, phase: 0 }, tileTone: 'cream', accentColor: 0xf97316 },
    { id: 'cal_s1_5', kind: 'stone', shape: 'box', position: [-23.6, 4.0, 104.2], size: [2.4, 1.2, 2.4], tileTone: 'warm' },
    { id: 'cal_s1_6', kind: 'stone', shape: 'box', position: [-27.4, 4.5, 98.4], size: [2.3, 1.2, 2.3], tileTone: 'cream' },
    { id: 'cal_s1_mov1', kind: 'moving', shape: 'box', position: [-29.2, 5.0, 93.4], size: [2.6, 0.72, 2.6], moving: { axis: 'x', amplitude: 2.5, speed: 2.1, phase: 0 }, tileTone: 'cream', accentColor: 0xf97316 },

    // SECTION 2: SPIRAL CLIMB AROUND SOUTH-WEST CRATER MONOLITH [-34, 86] + RAZOR SKY-BEAM
    { id: 'cal_p1_1', kind: 'stone', shape: 'box', position: [-30.0, 5.6, 89.2], size: [2.3, 0.72, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_p1_2', kind: 'stone', shape: 'box', position: [-29.6, 6.8, 84.4], size: [2.3, 0.72, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'cal_p1_3', kind: 'stone', shape: 'box', position: [-34.0, 8.0, 81.4], size: [2.3, 0.72, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_p1_4', kind: 'stone', shape: 'box', position: [-38.6, 9.2, 83.4], size: [2.3, 0.72, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'cal_s2_b1', kind: 'bridge', shape: 'box', position: [-47.2, 9.9, 80.2], size: [10.8, 0.72, 1.25], tileTone: 'cream', isLedge: true },
    { id: 'cal_cp1', kind: 'checkpoint', shape: 'box', position: [-58.4, 10.6, 76.2], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xf97316 },

    // SECTION 3: WESTERN RIDGE -> HIGH-SPEED LAVA GAUNTLET
    { id: 'cal_s3_m1', kind: 'moving', shape: 'box', position: [-64.4, 11.3, 67.8], size: [2.6, 0.72, 2.6], moving: { axis: 'z', amplitude: 2.3, speed: 2.15, phase: 0 }, tileTone: 'cream', accentColor: 0xef4444 },
    { id: 'cal_s3_0', kind: 'stone', shape: 'box', position: [-67.6, 11.8, 62.4], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s3_rot1', kind: 'island', shape: 'box', position: [-70.2, 12.2, 56.2], size: [6.0, 0.95, 6.0], tileTone: 'warm', pillarBase: true },
    { id: 'cal_s3_1', kind: 'stone', shape: 'box', position: [-73.6, 13.0, 48.6], size: [2.3, 0.78, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'cal_s3_2', kind: 'stone', shape: 'box', position: [-74.2, 13.9, 42.8], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s3_2b', kind: 'moving', shape: 'box', position: [-74.2, 14.7, 36.8], size: [2.3, 0.78, 2.3], moving: { axis: 'x', amplitude: 1.8, speed: 2.05, phase: 0.4 }, tileTone: 'cream', isLedge: true, accentColor: 0xef4444 },
    { id: 'cal_s3_2c', kind: 'stone', shape: 'box', position: [-73.0, 15.4, 30.8], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s3_lift1', kind: 'moving', shape: 'box', position: [-74.0, 16.4, 24.4], size: [2.6, 0.72, 2.6], moving: { axis: 'y', amplitude: 1.45, speed: 2.15, phase: 0 }, tileTone: 'cream', accentColor: 0xf59e0b },
    { id: 'cal_s3_3', kind: 'stone', shape: 'box', position: [-74.0, 17.3, 19.6], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s3_b1', kind: 'bridge', shape: 'box', position: [-74.0, 17.8, 10.6], size: [1.2, 0.72, 12.2], tileTone: 'cream', isLedge: true },
    { id: 'cal_s3_rot2', kind: 'island', shape: 'box', position: [-74.0, 18.2, -1.6], size: [6.0, 0.95, 6.0], tileTone: 'warm', pillarBase: true },
    { id: 'cal_s3_m2', kind: 'moving', shape: 'box', position: [-72.6, 18.6, -9.0], size: [2.4, 0.72, 2.4], moving: { axis: 'x', amplitude: 2.3, speed: 2.25, phase: 0 }, tileTone: 'cream', accentColor: 0xef4444 },
    { id: 'cal_s3_m3', kind: 'moving', shape: 'box', position: [-71.0, 19.0, -14.8], size: [2.4, 0.72, 2.4], moving: { axis: 'x', amplitude: 2.3, speed: 2.25, phase: Math.PI }, tileTone: 'cream', accentColor: 0xef4444 },
    { id: 'cal_s3_4', kind: 'stone', shape: 'box', position: [-69.6, 19.4, -20.6], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s3_5', kind: 'moving', shape: 'box', position: [-68.8, 19.7, -25.4], size: [2.3, 0.78, 2.3], moving: { axis: 'y', amplitude: 0.75, speed: 2.15, phase: 0.6 }, tileTone: 'cream', isLedge: true, accentColor: 0xf59e0b },
    { id: 'cal_cp2', kind: 'checkpoint', shape: 'box', position: [-68.0, 20.0, -32.2], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xf59e0b },

    // SECTION 4: NORTHERN RIM RAZOR BRIDGE -> FAST PENDULUM RUN
    { id: 'cal_s4_1', kind: 'stone', shape: 'box', position: [-61.4, 20.6, -38.8], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s4_2', kind: 'moving', shape: 'box', position: [-56.2, 21.2, -44.0], size: [2.3, 0.78, 2.3], moving: { axis: 'y', amplitude: 0.8, speed: 2.1, phase: 0 }, tileTone: 'cream', isLedge: true, accentColor: 0xf97316 },
    { id: 'cal_s4_2b', kind: 'stone', shape: 'box', position: [-50.8, 21.8, -49.0], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s4_rot3', kind: 'island', shape: 'box', position: [-43.6, 22.3, -53.6], size: [5.8, 0.95, 5.8], tileTone: 'warm', pillarBase: true },
    { id: 'cal_s4_b1', kind: 'bridge', shape: 'box', position: [-30.7, 22.8, -56.4], size: [14.2, 0.72, 1.18], tileTone: 'cream', isLedge: true },
    { id: 'cal_s4_m1', kind: 'moving', shape: 'box', position: [-19.2, 23.1, -56.4], size: [2.4, 0.72, 2.4], moving: { axis: 'z', amplitude: 2.45, speed: 2.35, phase: 0 }, tileTone: 'cream', accentColor: 0xf97316 },
    { id: 'cal_s4_m2', kind: 'moving', shape: 'box', position: [-13.6, 23.4, -56.4], size: [2.4, 0.72, 2.4], moving: { axis: 'z', amplitude: 2.45, speed: 2.35, phase: Math.PI }, tileTone: 'cream', accentColor: 0xf97316 },
    { id: 'cal_s4_m3', kind: 'moving', shape: 'box', position: [-8.0, 23.6, -56.4], size: [2.4, 0.72, 2.4], moving: { axis: 'z', amplitude: 2.45, speed: 2.35, phase: 0 }, tileTone: 'cream', accentColor: 0xf97316 },
    { id: 'cal_s4_2c', kind: 'stone', shape: 'box', position: [-2.6, 23.8, -56.4], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s4_rot4', kind: 'island', shape: 'box', position: [3.6, 24.0, -56.4], size: [5.8, 0.95, 5.8], tileTone: 'warm', pillarBase: true },
    { id: 'cal_s4_3', kind: 'stone', shape: 'box', position: [11.0, 24.6, -56.4], size: [2.3, 0.78, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'cal_s4_4', kind: 'moving', shape: 'box', position: [17.2, 25.2, -56.4], size: [2.3, 0.78, 2.3], moving: { axis: 'z', amplitude: 2.1, speed: 2.25, phase: 0.5 }, tileTone: 'warm', isLedge: true, accentColor: 0xef4444 },
    { id: 'cal_s4_5', kind: 'stone', shape: 'box', position: [23.4, 25.8, -56.4], size: [2.3, 0.78, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'cal_cp3', kind: 'checkpoint', shape: 'box', position: [31.6, 26.2, -56.4], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xef4444 },

    // SECTION 5: EASTERN ASCENT & HIGH-SPEED ELEVATORS (26.2m -> 38.2m CENTER SPIRE!)
    { id: 'cal_s5_1', kind: 'stone', shape: 'box', position: [37.4, 26.9, -51.2], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'cal_s5_lift2', kind: 'moving', shape: 'box', position: [41.6, 28.2, -46.4], size: [2.6, 0.72, 2.6], moving: { axis: 'y', amplitude: 1.25, speed: 2.15, phase: 0 }, tileTone: 'cream', accentColor: 0xf59e0b },
    { id: 'cal_s5_lift3', kind: 'moving', shape: 'box', position: [46.2, 30.2, -41.4], size: [2.6, 0.72, 2.6], moving: { axis: 'y', amplitude: 1.25, speed: 2.15, phase: 1.5 }, tileTone: 'cream', accentColor: 0xf59e0b },
    { id: 'cal_s5_2', kind: 'stone', shape: 'box', position: [49.6, 31.6, -36.8], size: [2.2, 0.78, 2.2], tileTone: 'warm', isLedge: true },
    { id: 'cal_s5_rot5', kind: 'island', shape: 'box', position: [52.0, 32.8, -32.4], size: [5.8, 0.95, 5.8], tileTone: 'warm', pillarBase: true },
    { id: 'cal_s5_b1', kind: 'bridge', shape: 'box', position: [48.2, 33.4, -19.8], size: [1.18, 0.72, 13.6], tileTone: 'cream', isLedge: true },
    { id: 'cal_cp4', kind: 'checkpoint', shape: 'box', position: [41.4, 34.0, -6.8], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xfacc15 },

    // Final sprint straight West along X into the dead-center Volcanic Crown Portal!
    { id: 'cal_s6_m1', kind: 'moving', shape: 'box', position: [33.0, 34.8, -3.4], size: [2.5, 0.72, 2.5], moving: { axis: 'z', amplitude: 2.5, speed: 2.55, phase: 0 }, tileTone: 'cream', accentColor: 0xf97316 },
    { id: 'cal_s6_1', kind: 'moving', shape: 'box', position: [28.2, 35.5, -1.2], size: [2.3, 0.78, 2.3], moving: { axis: 'z', amplitude: 1.9, speed: 2.35, phase: Math.PI }, tileTone: 'warm', isLedge: true, accentColor: 0xef4444 },
    { id: 'cal_s6_rot6', kind: 'island', shape: 'box', position: [21.6, 36.2, 0], size: [5.6, 0.95, 5.6], tileTone: 'warm', pillarBase: true },
    { id: 'cal_s6_beam', kind: 'bridge', shape: 'box', position: [12.0, 37.2, 0], size: [8.6, 0.72, 1.12], tileTone: 'cream', isLedge: true },
    { id: 'cal_portal_isle', kind: 'portal', shape: 'box', position: [0, 38.2, 0], size: [12.6, 1.1, 12.6], tileTone: 'cream', pillarBase: true, safeFromMonster: true, hasLanterns: true, accentColor: 0xf97316 },
  ];

  appendWaterRefugeBlocks(platforms, columns, monsterSpawns, [0, 1.1, 134], 433);

  const rotatingObstacles: RotatingObstacleDef[] = [
    { id: 'cal_r1', pivot: [-70.2, 12.2, 56.2], barHeightOffset: 0.64, barLength: 5.8, barRadius: 0.24, angularSpeed: 2.25, arms: 4, initialAngle: 0.3 },
    { id: 'cal_r2', pivot: [-74.0, 18.2, -1.6], barHeightOffset: 0.64, barLength: 5.8, barRadius: 0.24, angularSpeed: -2.35, arms: 4, initialAngle: 0.7 },
    { id: 'cal_r3', pivot: [-43.6, 22.3, -53.6], barHeightOffset: 0.64, barLength: 5.7, barRadius: 0.24, angularSpeed: 2.45, arms: 4, initialAngle: 0.1 },
    { id: 'cal_r4', pivot: [3.6, 24.0, -56.4], barHeightOffset: 0.64, barLength: 5.7, barRadius: 0.24, angularSpeed: -2.55, arms: 4, initialAngle: 0.5 },
    { id: 'cal_r5', pivot: [52.0, 32.8, -32.4], barHeightOffset: 0.64, barLength: 5.7, barRadius: 0.24, angularSpeed: 2.65, arms: 4, initialAngle: 0.2 },
    { id: 'cal_r6', pivot: [21.6, 36.2, 0], barHeightOffset: 0.64, barLength: 5.5, barRadius: 0.24, angularSpeed: -2.85, arms: 4, initialAngle: 0.4 },
    // Razor Sky-Beam Sweepers across the narrow bridges
    { id: 'cal_rb_1', pivot: [-47.2, 9.9, 80.2], barHeightOffset: 0.66, barLength: 3.4, barRadius: 0.22, angularSpeed: 2.25, arms: 2, initialAngle: 0.1 },
    { id: 'cal_rb_2', pivot: [-74.0, 17.8, 10.6], barHeightOffset: 0.66, barLength: 3.4, barRadius: 0.22, angularSpeed: -2.35, arms: 2, initialAngle: 0.8 },
    { id: 'cal_rb_3', pivot: [-30.7, 22.8, -56.4], barHeightOffset: 0.66, barLength: 3.4, barRadius: 0.22, angularSpeed: 2.5, arms: 2, initialAngle: 0.4 },
    { id: 'cal_rb_4', pivot: [48.2, 33.4, -19.8], barHeightOffset: 0.66, barLength: 3.4, barRadius: 0.22, angularSpeed: -2.65, arms: 2, initialAngle: 0.2 },
    { id: 'cal_rb_5', pivot: [12.0, 37.2, 0], barHeightOffset: 0.66, barLength: 3.2, barRadius: 0.22, angularSpeed: 2.8, arms: 2, initialAngle: 0.6 },
  ];

  const checkpoints: CheckpointDef[] = [
    { id: 'cal_cp_1', index: 1, label: 'Checkpoint 1', platformId: 'cal_cp1', position: [-58.4, 10.6, 76.2], spawnPoint: [-56.8, 10.6, 76.2], spawnYaw: Math.PI * 0.15, triggerRadius: 2.7, glowColor: 0xf97316, accentHex: '#f97316' },
    { id: 'cal_cp_2', index: 2, label: 'Checkpoint 2', platformId: 'cal_cp2', position: [-68.0, 20.0, -32.2], spawnPoint: [-68.0, 20.0, -30.5], spawnYaw: -Math.PI * 0.18, triggerRadius: 2.7, glowColor: 0xf59e0b, accentHex: '#f59e0b' },
    { id: 'cal_cp_3', index: 3, label: 'Checkpoint 3', platformId: 'cal_cp3', position: [31.6, 26.2, -56.4], spawnPoint: [29.8, 26.2, -56.4], spawnYaw: -Math.PI * 0.78, triggerRadius: 2.7, glowColor: 0xef4444, accentHex: '#ef4444' },
    { id: 'cal_cp_4', index: 4, label: 'Checkpoint 4', platformId: 'cal_cp4', position: [41.4, 34.0, -6.8], spawnPoint: [42.6, 34.0, -8.2], spawnYaw: Math.PI * 0.56, triggerRadius: 2.8, glowColor: 0xfacc15, accentHex: '#facc15' },
  ];

  const portal: PortalDef = {
    id: 'cal_portal',
    platformId: 'cal_portal_isle',
    position: [-1.8, 38.2, 0],
    rotationY: Math.PI / 2,
    triggerRadius: 2.4,
    triggerHeight: 4.8,
  };

  return {
    id: 3,
    key: 'crimson-caldera',
    name: 'Crimson Caldera',
    mapType: 'Volcanic Crater Ring',
    difficulty: 'Extreme',
    accentHex: '#f97316',
    description: 'Smoky ember caldera, 7 fast hunter monsters, razor sky-beams & 11 spinning sweepers.',
    timeLimitSeconds: DEFAULT_TIME_LIMIT_SECONDS,
    waterConfig: {
      surfaceY: 0,
      floorY: -4.2,
      extent: 640,
      monsterPatrolBounds: { minX: -190, maxX: 190, minZ: -190, maxZ: 190 },
    },
    chamber: { halfWidth: 205, halfDepth: 205, wallHeight: 58 },
    startSpawn: { position: [0, 1.1, 134.8], yaw: 0.25 },
    monsterSpawns,
    platforms,
    columns,
    rotatingObstacles,
    checkpoints,
    portal,
    ladders: [],
    theme: {
      skyStops: [
        [0.0, '#160c12'],
        [0.24, '#36191b'],
        [0.4, '#6d2a20'],
        [0.48, '#ba4c27'],
        [0.54, '#8d3b2b'],
        [0.6, '#4a2623'],
        [1.0, '#331c1a'],
      ],
      cloudWarmRgba: 'rgba(255, 118, 62, 0.28)',
      cloudCoolRgba: 'rgba(96, 42, 46, 0.28)',
      sunColor: '#ffd4a3',
      sunGlowRgba: [
        'rgba(255, 210, 148, 0.94)',
        'rgba(255, 114, 52, 0.56)',
        'rgba(186, 42, 24, 0.24)',
      ],
      starAlpha: 0.2,
      fogColor: 0x4a2623,
      fogDensity: 0.0135,
      hemiSkyColor: 0xffa67a,
      hemiGroundColor: 0x3b4d3f,
      hemiIntensity: 1.15,
      sunLightColor: 0xff8a4c,
      sunLightIntensity: 2.35,
      rimLightColor: 0x67b89a,
      rimLightIntensity: 0.68,
      waterTroughRgb: [0.025, 0.095, 0.075],
      waterMidRgb: [0.055, 0.205, 0.145],
      waterCrestRgb: [0.115, 0.305, 0.195],
      waterRippleRgb: [0.22, 0.29, 0.14],
      waterSpecRgb: [0.68, 0.36, 0.18],
      stoneTint: 0x9c725e,
      cobbleTint: 0xc2987e,
      pillarTints: [0x826052, 0x6e5248, 0x967564],
      trimTint: 0xd1a98c,
      cragTint: 0x705145,
      safeTrimColor: 0xd99b66,
      safeTrimEmissive: 0x7c3a14,
      lanternColor: 0xffaa44,
      mistColor: 0xffb38a,
      mistOpacity: 0.26,
      wakeColor: 0xfdba74,
    },
  };
}

// ============================================================================
// LEVEL 4: ABYSSAL CRYSTAL VAULT (North-to-South Bioluminescent Colosseum)
// ============================================================================
function buildLevel4(): LevelDefinition {
  const monsterSpawns: MonsterSpawnZone[] = [
    { id: 'aby_m1', preferredPos: [-42, -72], speedScale: 1.12 },
    { id: 'aby_m2', preferredPos: [42, -62], speedScale: 1.1 },
    { id: 'aby_m3', preferredPos: [-58, 18], speedScale: 1.14 },
    { id: 'aby_m4', preferredPos: [58, 22], speedScale: 1.11 },
    { id: 'aby_m5', preferredPos: [0, 68], speedScale: 1.13 },
  ];

  const columns: PoolroomColumnDef[] = [
    // Four Colosseum Cardinal Pillars
    { id: 'aby_c_nw', shape: 'box', x: -34, z: -76, width: 6.2, depth: 6.2, height: 54, hasWaterPlinth: true },
    { id: 'aby_c_ne', shape: 'box', x: 34, z: -76, width: 6.2, depth: 6.2, height: 54, hasWaterPlinth: true },
    { id: 'aby_c_w', shape: 'box', x: -72, z: 0, width: 6.4, depth: 6.4, height: 56, hasWaterPlinth: true },
    { id: 'aby_c_e', shape: 'box', x: 72, z: 0, width: 6.4, depth: 6.4, height: 56, hasWaterPlinth: true },
    { id: 'aby_c_sw', shape: 'box', x: -48, z: 76, width: 6.4, depth: 6.4, height: 58, hasWaterPlinth: true },
    { id: 'aby_c_se', shape: 'box', x: 48, z: 76, width: 6.4, depth: 6.4, height: 58, hasWaterPlinth: true },
    // Fluted Quartz Colosseum Ring
    { id: 'aby_c_1', shape: 'cylinder', x: -84, z: -48, width: 3.8, depth: 3.8, height: 52, hasWaterPlinth: true },
    { id: 'aby_c_2', shape: 'cylinder', x: 84, z: -48, width: 3.8, depth: 3.8, height: 52, hasWaterPlinth: true },
    { id: 'aby_c_3', shape: 'cylinder', x: -24, z: -18, width: 3.4, depth: 3.4, height: 50, hasWaterPlinth: true },
    { id: 'aby_c_4', shape: 'cylinder', x: 24, z: -18, width: 3.4, depth: 3.4, height: 50, hasWaterPlinth: true },
    { id: 'aby_c_5', shape: 'cylinder', x: -94, z: 48, width: 3.8, depth: 3.8, height: 54, hasWaterPlinth: true },
    { id: 'aby_c_6', shape: 'cylinder', x: 94, z: 48, width: 3.8, depth: 3.8, height: 54, hasWaterPlinth: true },
    { id: 'aby_c_7', shape: 'box', x: -136, z: -102, width: 7.4, depth: 7.4, height: 56, hasWaterPlinth: true },
    { id: 'aby_c_8', shape: 'box', x: 136, z: -102, width: 7.4, depth: 7.4, height: 56, hasWaterPlinth: true },
    { id: 'aby_c_9', shape: 'box', x: -136, z: 102, width: 7.4, depth: 7.4, height: 58, hasWaterPlinth: true },
    { id: 'aby_c_10', shape: 'box', x: 136, z: 102, width: 7.4, depth: 7.4, height: 58, hasWaterPlinth: true },
    { id: 'aby_c_11', shape: 'cylinder', x: 0, z: 164, width: 4.4, depth: 4.4, height: 60, hasWaterPlinth: true },
    { id: 'aby_c_12', shape: 'cylinder', x: -162, z: 0, width: 4.4, depth: 4.4, height: 56, hasWaterPlinth: true },
    { id: 'aby_c_13', shape: 'cylinder', x: 162, z: 0, width: 4.4, depth: 4.4, height: 56, hasWaterPlinth: true },
  ];

  // Reverse North-to-South Approach ([0, 1.0, -136] facing +Z -> Southern Apex Portal at 41.5m!)
  const platforms: PlatformDef[] = [
    // SECTION 1: NORTHERN CRYSTAL PIER (Facing +Z Southward!)
    { id: 'aby_start', kind: 'start', shape: 'box', position: [0, 1.0, -136], size: [10.0, 1.4, 8.0], tileTone: 'cream', hasLanterns: true },
    { id: 'aby_s1_1', kind: 'stone', shape: 'box', position: [0, 1.5, -126.2], size: [3.2, 1.2, 3.2], tileTone: 'warm' },
    { id: 'aby_s1_2', kind: 'stone', shape: 'box', position: [5.4, 2.1, -119.4], size: [2.8, 1.2, 2.8], tileTone: 'cream' },
    { id: 'aby_s1_3', kind: 'stone', shape: 'box', position: [0, 2.8, -112.6], size: [2.8, 1.2, 2.8], tileTone: 'warm' },
    { id: 'aby_s1_4', kind: 'stone', shape: 'box', position: [-5.4, 3.5, -105.8], size: [2.8, 1.2, 2.8], tileTone: 'cream' },
    { id: 'aby_s1_m1', kind: 'moving', shape: 'box', position: [0, 4.3, -97.6], size: [3.2, 0.72, 3.2], moving: { axis: 'x', amplitude: 4.0, speed: 1.65, phase: 0 }, tileTone: 'cream', accentColor: 0x2dd4bf },
    { id: 'aby_s1_rot1', kind: 'island', shape: 'box', position: [0, 5.1, -87.4], size: [6.8, 0.95, 6.8], tileTone: 'warm', pillarBase: true },
    { id: 'aby_s1_b1', kind: 'bridge', shape: 'box', position: [0, 5.7, -75.4], size: [1.35, 0.72, 11.4], tileTone: 'cream', isLedge: true },
    { id: 'aby_cp1', kind: 'checkpoint', shape: 'box', position: [0, 6.4, -62.2], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0x2dd4bf },

    // SECTION 2: EAST COLOSSEUM WING & DUAL VERTICAL LIFTS
    { id: 'aby_s2_m1', kind: 'moving', shape: 'box', position: [9.8, 7.1, -56.4], size: [3.0, 0.72, 3.0], moving: { axis: 'z', amplitude: 3.8, speed: 1.7, phase: 0 }, tileTone: 'cream', accentColor: 0x22d3ee },
    { id: 'aby_s2_m2', kind: 'moving', shape: 'box', position: [18.4, 7.8, -50.2], size: [3.0, 0.72, 3.0], moving: { axis: 'z', amplitude: 3.8, speed: 1.7, phase: Math.PI }, tileTone: 'cream', accentColor: 0x22d3ee },
    { id: 'aby_s2_rot2', kind: 'island', shape: 'box', position: [28.6, 8.6, -44.0], size: [6.6, 0.95, 6.6], tileTone: 'warm', pillarBase: true },
    { id: 'aby_s2_1', kind: 'stone', shape: 'box', position: [37.4, 9.6, -37.8], size: [2.4, 0.78, 2.4], tileTone: 'cream', isLedge: true },
    { id: 'aby_s2_2', kind: 'stone', shape: 'box', position: [44.2, 10.6, -31.0], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'aby_s2_lift1', kind: 'moving', shape: 'box', position: [51.0, 12.6, -23.0], size: [3.1, 0.72, 3.1], moving: { axis: 'y', amplitude: 1.9, speed: 1.6, phase: 0 }, tileTone: 'cream', accentColor: 0x38bdf8 },
    { id: 'aby_s2_lift2', kind: 'moving', shape: 'box', position: [55.4, 15.6, -15.4], size: [3.1, 0.72, 3.1], moving: { axis: 'y', amplitude: 1.9, speed: 1.6, phase: Math.PI }, tileTone: 'cream', accentColor: 0x38bdf8 },
    { id: 'aby_cp2', kind: 'checkpoint', shape: 'box', position: [56.0, 17.8, -5.0], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0x38bdf8 },

    // SECTION 3: GREAT COLOSSEUM CROSS-SPAN SKY-BEAM (East +56 -> West -56!)
    { id: 'aby_s3_b1', kind: 'bridge', shape: 'box', position: [43.2, 18.4, -5.0], size: [11.8, 0.72, 1.3], tileTone: 'cream', isLedge: true },
    { id: 'aby_s3_rot3', kind: 'island', shape: 'box', position: [29.6, 19.0, -5.0], size: [6.4, 0.95, 6.4], tileTone: 'warm', pillarBase: true },
    { id: 'aby_s3_m1', kind: 'moving', shape: 'box', position: [19.4, 19.6, -5.0], size: [2.9, 0.72, 2.9], moving: { axis: 'z', amplitude: 4.0, speed: 1.8, phase: 0 }, tileTone: 'cream', accentColor: 0xa78bfa },
    { id: 'aby_s3_center', kind: 'island', shape: 'box', position: [8.4, 20.2, -5.0], size: [6.4, 0.95, 6.4], tileTone: 'cream', pillarBase: true },
    { id: 'aby_s3_m2', kind: 'moving', shape: 'box', position: [-2.6, 20.8, -5.0], size: [2.9, 0.72, 2.9], moving: { axis: 'z', amplitude: 4.0, speed: 1.8, phase: Math.PI }, tileTone: 'cream', accentColor: 0xa78bfa },
    { id: 'aby_s3_rot4', kind: 'island', shape: 'box', position: [-13.6, 21.4, -5.0], size: [6.4, 0.95, 6.4], tileTone: 'warm', pillarBase: true },
    { id: 'aby_s3_b2', kind: 'bridge', shape: 'box', position: [-27.2, 22.0, -5.0], size: [12.0, 0.72, 1.3], tileTone: 'cream', isLedge: true },
    { id: 'aby_s3_1', kind: 'stone', shape: 'box', position: [-38.4, 22.8, -5.0], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'aby_s3_2', kind: 'stone', shape: 'box', position: [-45.6, 23.6, -5.0], size: [2.3, 0.78, 2.3], tileTone: 'cream', isLedge: true },
    { id: 'aby_cp3', kind: 'checkpoint', shape: 'box', position: [-56.0, 24.4, -5.0], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xa78bfa },

    // SECTION 4: SOUTHWEST SKY-SPIRAL -> HIGH COLOSSEUM ARCHES
    { id: 'aby_s4_1', kind: 'stone', shape: 'box', position: [-56.0, 25.4, 5.2], size: [2.3, 0.78, 2.3], tileTone: 'warm', isLedge: true },
    { id: 'aby_s4_lift3', kind: 'moving', shape: 'box', position: [-53.2, 27.6, 14.0], size: [3.0, 0.72, 3.0], moving: { axis: 'y', amplitude: 2.0, speed: 1.65, phase: 0.2 }, tileTone: 'cream', accentColor: 0x2dd4bf },
    { id: 'aby_s4_rot5', kind: 'island', shape: 'box', position: [-47.2, 29.8, 24.0], size: [6.4, 0.95, 6.4], tileTone: 'warm', pillarBase: true },
    { id: 'aby_s4_m1', kind: 'moving', shape: 'box', position: [-39.6, 30.8, 34.4], size: [2.9, 0.72, 2.9], moving: { axis: 'x', amplitude: 3.8, speed: 1.85, phase: 0 }, tileTone: 'cream', accentColor: 0x22d3ee },
    { id: 'aby_s4_m2', kind: 'moving', shape: 'box', position: [-32.0, 31.8, 43.2], size: [2.9, 0.72, 2.9], moving: { axis: 'x', amplitude: 3.8, speed: 1.85, phase: Math.PI }, tileTone: 'cream', accentColor: 0x22d3ee },
    { id: 'aby_cp4', kind: 'checkpoint', shape: 'box', position: [-23.4, 32.8, 53.0], size: [8.0, 1.0, 8.0], tileTone: 'cream', pillarBase: true, hasLanterns: true, accentColor: 0xf43f5e },

    // SECTION 5: FINAL CRYSTAL SKY-STAIRCASE -> ABYSSAL APEX PORTAL (41.5m!)
    { id: 'aby_s5_1', kind: 'stone', shape: 'box', position: [-15.2, 33.9, 60.2], size: [2.2, 0.78, 2.2], tileTone: 'warm', isLedge: true },
    { id: 'aby_s5_2', kind: 'stone', shape: 'box', position: [-9.2, 35.1, 66.8], size: [2.2, 0.78, 2.2], tileTone: 'cream', isLedge: true },
    { id: 'aby_s5_lift4', kind: 'moving', shape: 'box', position: [-3.4, 37.2, 74.6], size: [3.0, 0.72, 3.0], moving: { axis: 'y', amplitude: 1.9, speed: 1.75, phase: 0 }, tileTone: 'cream', accentColor: 0xa78bfa },
    { id: 'aby_s5_rot6', kind: 'island', shape: 'box', position: [0, 39.2, 85.4], size: [6.2, 0.95, 6.2], tileTone: 'warm', pillarBase: true },
    { id: 'aby_s5_beam', kind: 'bridge', shape: 'box', position: [0, 40.3, 98.2], size: [1.25, 0.72, 12.2], tileTone: 'cream', isLedge: true },
    { id: 'aby_portal_isle', kind: 'portal', shape: 'box', position: [0, 41.5, 114.4], size: [13.0, 1.1, 13.0], tileTone: 'cream', pillarBase: true, safeFromMonster: true, hasLanterns: true, accentColor: 0x2dd4bf },
  ];

  appendWaterRefugeBlocks(platforms, columns, monsterSpawns, [0, 1.0, -136], 709);

  const rotatingObstacles: RotatingObstacleDef[] = [
    { id: 'aby_r1', pivot: [0, 5.1, -87.4], barHeightOffset: 0.64, barLength: 6.4, barRadius: 0.23, angularSpeed: 1.65, arms: 4, initialAngle: 0.2 },
    { id: 'aby_r2', pivot: [28.6, 8.6, -44.0], barHeightOffset: 0.64, barLength: 6.3, barRadius: 0.23, angularSpeed: -1.72, arms: 4, initialAngle: 0.6 },
    { id: 'aby_r3', pivot: [29.6, 19.0, -5.0], barHeightOffset: 0.64, barLength: 6.2, barRadius: 0.23, angularSpeed: 1.82, arms: 4, initialAngle: 0.1 },
    { id: 'aby_r4', pivot: [-13.6, 21.4, -5.0], barHeightOffset: 0.64, barLength: 6.2, barRadius: 0.23, angularSpeed: -1.85, arms: 4, initialAngle: 0.45 },
    { id: 'aby_r5', pivot: [-47.2, 29.8, 24.0], barHeightOffset: 0.64, barLength: 6.1, barRadius: 0.23, angularSpeed: 1.92, arms: 4, initialAngle: 0.8 },
    { id: 'aby_r6', pivot: [0, 39.2, 85.4], barHeightOffset: 0.64, barLength: 6.0, barRadius: 0.23, angularSpeed: -2.05, arms: 4, initialAngle: 0.3 },
  ];

  const checkpoints: CheckpointDef[] = [
    { id: 'aby_cp_1', index: 1, label: 'Checkpoint 1', platformId: 'aby_cp1', position: [0, 6.4, -62.2], spawnPoint: [0, 6.4, -64.0], spawnYaw: -Math.PI * 0.68, triggerRadius: 2.7, glowColor: 0x2dd4bf, accentHex: '#2dd4bf' },
    { id: 'aby_cp_2', index: 2, label: 'Checkpoint 2', platformId: 'aby_cp2', position: [56.0, 17.8, -5.0], spawnPoint: [56.0, 17.8, -6.6], spawnYaw: Math.PI / 2, triggerRadius: 2.7, glowColor: 0x38bdf8, accentHex: '#38bdf8' },
    { id: 'aby_cp_3', index: 3, label: 'Checkpoint 3', platformId: 'aby_cp3', position: [-56.0, 24.4, -5.0], spawnPoint: [-54.2, 24.4, -5.0], spawnYaw: Math.PI, triggerRadius: 2.7, glowColor: 0xa78bfa, accentHex: '#a78bfa' },
    { id: 'aby_cp_4', index: 4, label: 'Checkpoint 4', platformId: 'aby_cp4', position: [-23.4, 32.8, 53.0], spawnPoint: [-24.6, 32.8, 51.6], spawnYaw: -Math.PI * 0.78, triggerRadius: 2.8, glowColor: 0xf43f5e, accentHex: '#f43f5e' },
  ];

  const portal: PortalDef = {
    id: 'aby_portal',
    platformId: 'aby_portal_isle',
    position: [0, 41.5, 116.4],
    rotationY: Math.PI,
    triggerRadius: 2.4,
    triggerHeight: 4.8,
  };

  return {
    id: 4,
    key: 'abyssal-vault',
    name: 'Abyssal Crystal Vault',
    mapType: 'Bioluminescent Colosseum',
    difficulty: 'Nightmare',
    accentHex: '#2dd4bf',
    description: 'Reverse north-to-south colosseum cross, glowing teal abyss & 5 apex monsters.',
    timeLimitSeconds: DEFAULT_TIME_LIMIT_SECONDS,
    waterConfig: {
      surfaceY: 0,
      floorY: -4.2,
      extent: 640,
      monsterPatrolBounds: { minX: -190, maxX: 190, minZ: -190, maxZ: 190 },
    },
    chamber: { halfWidth: 205, halfDepth: 205, wallHeight: 62 },
    startSpawn: { position: [0, 1.0, -136.8], yaw: Math.PI },
    monsterSpawns,
    platforms,
    columns,
    rotatingObstacles,
    checkpoints,
    portal,
    ladders: [],
    theme: {
      skyStops: [
        [0.0, '#041218'],
        [0.24, '#09242d'],
        [0.4, '#113c47'],
        [0.5, '#1a575e'],
        [0.58, '#153b42'],
        [1.0, '#0c2329'],
      ],
      cloudWarmRgba: 'rgba(64, 224, 208, 0.22)',
      cloudCoolRgba: 'rgba(42, 134, 156, 0.24)',
      sunColor: '#ccfbf1',
      sunGlowRgba: [
        'rgba(204, 251, 241, 0.92)',
        'rgba(45, 212, 191, 0.45)',
        'rgba(14, 116, 144, 0.18)',
      ],
      starAlpha: 0.68,
      fogColor: 0x153b42,
      fogDensity: 0.0136,
      hemiSkyColor: 0x8be9e1,
      hemiGroundColor: 0x1e4e59,
      hemiIntensity: 1.18,
      sunLightColor: 0x9ef5ea,
      sunLightIntensity: 2.15,
      rimLightColor: 0x5686d6,
      rimLightIntensity: 0.78,
      waterTroughRgb: [0.008, 0.095, 0.125],
      waterMidRgb: [0.022, 0.235, 0.285],
      waterCrestRgb: [0.058, 0.415, 0.445],
      waterRippleRgb: [0.14, 0.42, 0.45],
      waterSpecRgb: [0.38, 0.68, 0.66],
      stoneTint: 0x8eb8bf,
      cobbleTint: 0xc2e2e6,
      pillarTints: [0x9ec4c9, 0x73989e, 0x8bb0b6],
      trimTint: 0xd0ecef,
      cragTint: 0x62848c,
      safeTrimColor: 0x5eead4,
      safeTrimEmissive: 0x115e59,
      lanternColor: 0x5eead4,
      mistColor: 0x99f6e4,
      mistOpacity: 0.3,
      wakeColor: 0x5eead4,
    },
  };
}

export const LEVELS: LevelDefinition[] = [
  LEVEL_1,
  buildLevel2(),
  buildLevel3(),
  buildLevel4(),
];
