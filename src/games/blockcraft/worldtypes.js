/**
 * Terrain for the world types that do not use the normal generator: Superflat and Debug, plus the shape numbers for Amplified.
 * Pure (no THREE, no DOM), so scripts/check-blockcraft-worlds.mjs can check them. Block ids are Blockcraft's own.
 */
export const BEDROCK = 24;
export const STONE = 3;
export const DIRT = 2;
export const GRASS = 1;

/** Amplified: the same noise, stretched. Heights run up to 90 in a 96-high world, climbing more sharply. */
export const AMPLIFIED = Object.freeze({ top: 90, pow: 1.7, snowLine: 64, treeLine: 58 });
export const NORMAL_LINES = Object.freeze({ snowLine: 26, treeLine: 26 });
export const linesFor = (type) => (type === 'amplified' ? AMPLIFIED : NORMAL_LINES);
export const shapeFor = (type) => (type === 'amplified' ? { top: AMPLIFIED.top, pow: AMPLIFIED.pow } : undefined);

/* ----------------------------------------------------------------- superflat */

export const FLAT_TOP = 11;   // the grass layer: bedrock at 0, stone below, two layers of dirt, grass on top
export const flatBlockAt = (y) => (y === 0 ? BEDROCK : y === FLAT_TOP ? GRASS : y > FLAT_TOP ? 0 : y >= FLAT_TOP - 2 ? DIRT : STONE);

export function generateFlatChunk(chunk, height) {
  const data = new Uint8Array(chunk * height * chunk);
  for (let y = 0; y <= FLAT_TOP; y++) data.fill(flatBlockAt(y), y * chunk * chunk, (y + 1) * chunk * chunk);
  return data;
}

/* --------------------------------------------------------------------- debug */

export const DEBUG_FLOOR_Y = 12;
export const DEBUG_BLOCK_Y = 13;
export const DEBUG_GAP = 2;          // one empty block between neighbours, so each can be seen from every side

/** The grid of blocks in a debug world: every block id from 1 up to `blockCount - 1`, row after row. */
export function debugLayout(blockCount) {
  const ids = [];
  for (let id = 1; id < blockCount; id++) ids.push(id);
  const width = Math.max(1, Math.ceil(Math.sqrt(ids.length)));
  const rows = Math.ceil(ids.length / width);
  return { ids, width, rows, minX: -8, maxX: (width - 1) * DEBUG_GAP + 8, minZ: -8, maxZ: (rows - 1) * DEBUG_GAP + 8 };
}

/** What block (if any) a debug world has at a world column and height. A stone slab, with one block of each kind on it. */
export function debugBlockAt(layout, x, y, z) {
  if (x < layout.minX || x > layout.maxX || z < layout.minZ || z > layout.maxZ) return 0;
  if (y === DEBUG_FLOOR_Y) return STONE;
  if (y !== DEBUG_BLOCK_Y || x < 0 || z < 0 || x % DEBUG_GAP !== 0 || z % DEBUG_GAP !== 0) return 0;
  const i = (z / DEBUG_GAP) * layout.width + x / DEBUG_GAP;
  return layout.ids[i] ?? 0;
}

export function generateDebugChunk(cx, cz, chunk, height, layout) {
  const data = new Uint8Array(chunk * height * chunk);
  const ox = cx * chunk, oz = cz * chunk;
  if (ox > layout.maxX || ox + chunk <= layout.minX || oz > layout.maxZ || oz + chunk <= layout.minZ) return data;
  for (const y of [DEBUG_FLOOR_Y, DEBUG_BLOCK_Y]) {
    for (let lz = 0; lz < chunk; lz++) {
      for (let lx = 0; lx < chunk; lx++) {
        const id = debugBlockAt(layout, ox + lx, y, oz + lz);
        if (id) data[(y * chunk + lz) * chunk + lx] = id;
      }
    }
  }
  return data;
}

/** Where a new player stands, per world type (`normalSpawnY` is the surface at the origin for normal and amplified worlds). */
export function spawnFor(type, normalSpawnY) {
  if (type === 'superflat') return { x: 0.5, y: FLAT_TOP + 1.2, z: 0.5 };
  if (type === 'debug') return { x: -4.5, y: DEBUG_FLOOR_Y + 1.2, z: -4.5 };
  return { x: 0.5, y: normalSpawnY + 0.2, z: 0.5 };
}

/** Falling this far below the lowest block (in a world with a void) puts you back at the start. */
export const VOID_Y = -12;
