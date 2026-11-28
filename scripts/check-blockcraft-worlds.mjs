/**
 * Blockcraft's world types (src/games/blockcraft/worldtypes.js): Superflat and Debug terrain, the Amplified shape, spawning.
 *   node scripts/check-blockcraft-worlds.mjs
 */
import { generateFlatChunk, flatBlockAt, FLAT_TOP, debugLayout, debugBlockAt, generateDebugChunk, spawnFor, shapeFor, linesFor, AMPLIFIED, BEDROCK, DEBUG_FLOOR_Y, DEBUG_BLOCK_Y, DEBUG_GAP } from '../src/games/blockcraft/worldtypes.js';
import { heightAt, calibrateHeight, H } from '../src/engine/terrainHeight.js';
import { heightOfType } from '../src/games/blockcraft/rules.js';

let failed = 0;
const ok = (c, m, d = '') => { if (!c) { failed++; console.log(`\x1b[31mFAIL\x1b[0m ${m} ${d}`); } else console.log(`\x1b[32mok\x1b[0m   ${m}`); };
const CH = 16;
const at = (d, h, lx, y, lz) => d[(y * CH + lz) * CH + lx];

// ---------- superflat
const flat = generateFlatChunk(CH, 40);
ok(flat.length === CH * 40 * CH, 'a flat chunk is the right size');
ok(at(flat, 40, 3, 0, 4) === BEDROCK && at(flat, 40, 3, 5, 4) === 3 && at(flat, 40, 3, FLAT_TOP - 1, 4) === 2 && at(flat, 40, 3, FLAT_TOP, 4) === 1 && at(flat, 40, 3, FLAT_TOP + 1, 4) === 0, 'bedrock, stone, two of dirt, grass, then air');
ok(Array.from({ length: 10 }, (_, i) => flatBlockAt(i)).filter((x) => x === 0).length === 0 && flatBlockAt(50) === 0, 'the layers have no gaps and nothing floats above them');
ok(flat.every((v, i) => { const y = Math.floor(i / (CH * CH)); return v === flatBlockAt(y); }), 'every column of a flat chunk is the same');
const fs = spawnFor('superflat', 99); ok(fs.y > FLAT_TOP + 1 && fs.y < FLAT_TOP + 3, 'you spawn standing on the grass');

// ---------- debug
const BLOCKS = 25;
const layout = debugLayout(BLOCKS);
ok(layout.ids.length === 24 && layout.ids[0] === 1 && layout.ids.at(-1) === 24 && layout.width === 5 && layout.rows === 5, 'the debug grid holds every block id, in a 5 by 5 square');
const seen = new Set();
for (let z = layout.minZ; z <= layout.maxZ; z++) for (let x = layout.minX; x <= layout.maxX; x++) { const id = debugBlockAt(layout, x, DEBUG_BLOCK_Y, z); if (id) seen.add(id); }
ok(seen.size === 24, 'every block appears exactly once on the slab', String(seen.size));
ok(debugBlockAt(layout, 0, DEBUG_BLOCK_Y, 0) === 1 && debugBlockAt(layout, DEBUG_GAP, DEBUG_BLOCK_Y, 0) === 2 && debugBlockAt(layout, 1, DEBUG_BLOCK_Y, 0) === 0, 'blocks are two apart, with a gap between them');
ok(debugBlockAt(layout, 0, DEBUG_FLOOR_Y, 0) === 3 && debugBlockAt(layout, -8, DEBUG_FLOOR_Y, -8) === 3 && debugBlockAt(layout, -9, DEBUG_FLOOR_Y, 0) === 0 && debugBlockAt(layout, 500, DEBUG_FLOOR_Y, 0) === 0, 'there is a stone slab under them and void beyond it');
ok(debugBlockAt(layout, 0, 40, 0) === 0 && debugBlockAt(layout, 0, 5, 0) === 0, 'nothing above or below');
const dchunk = generateDebugChunk(0, 0, CH, 40, layout);
ok(at(dchunk, 40, 0, DEBUG_BLOCK_Y, 0) === 1 && at(dchunk, 40, 2, DEBUG_BLOCK_Y, 0) === 2 && at(dchunk, 40, 4, DEBUG_FLOOR_Y, 4) === 3, 'a debug chunk has the first blocks on its slab');
ok(generateDebugChunk(50, 50, CH, 40, layout).every((v) => v === 0) && generateDebugChunk(-5, 0, CH, 40, layout).every((v) => v === 0), 'chunks far away are empty void');
ok(generateDebugChunk(-1, -1, CH, 40, layout).some((v) => v === 3), 'the chunk corner at the spawn has slab under it');
const ds = spawnFor('debug', 99); ok(ds.x < 0 && ds.z < 0 && ds.y > DEBUG_FLOOR_Y, 'you spawn on the slab, beside the grid');
ok(debugBlockAt(layout, Math.floor(ds.x), DEBUG_FLOOR_Y, Math.floor(ds.z)) === 3, '...with stone under your feet');

// ---------- amplified
const cal = calibrateHeight(12345);
let max = 0, maxN = 0, minA = 99;
for (let x = -600; x < 600; x += 7) for (let z = -600; z < 600; z += 7) { max = Math.max(max, heightAt(x, z, 12345, cal, shapeFor('amplified'))); maxN = Math.max(maxN, heightAt(x, z, 12345, cal)); minA = Math.min(minA, heightAt(x, z, 12345, cal, shapeFor('amplified'))); }
ok(maxN <= H - 6 && max > H && max <= AMPLIFIED.top, 'amplified mountains are much taller than normal ones', `${maxN} vs ${max}`);
ok(minA >= 1 && max < heightOfType('amplified'), 'and fit inside the taller world');
let sameSea = true; for (let x = -200; x < 200; x += 9) for (let z = -200; z < 200; z += 9) { const n = heightAt(x, z, 12345, cal), a = heightAt(x, z, 12345, cal, shapeFor('amplified')); if (n <= 12 && a > 12) sameSea = false; if (n <= 12 && a !== n) sameSea = false; }
ok(sameSea, 'the sea and the coasts are the same as in a normal world');
ok(heightAt(10, 10, 5, calibrateHeight(5)) === heightAt(10, 10, 5, calibrateHeight(5), undefined), 'leaving the shape out gives exactly the old terrain (so the PvP server is unchanged)');
ok(shapeFor('normal') === undefined && shapeFor('superflat') === undefined && linesFor('amplified').snowLine > linesFor('normal').snowLine, 'only amplified has a shape, and a higher snow line');
ok(spawnFor('normal', 20).y === 20.2 && spawnFor('amplified', 70).y === 70.2, 'normal and amplified spawn on the surface');

console.log(failed ? `\n\x1b[31m${failed} check(s) failed.\x1b[0m` : '\n\x1b[32mAll Blockcraft world checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
