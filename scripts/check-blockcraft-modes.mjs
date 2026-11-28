/**
 * Blockcraft's game modes, difficulties and world types in the running game (headless, like check-blockcraft.mjs):
 * survival digging and placing, creative's free blocks, fall and drowning damage, hardcore's end, the four world types, and
 * saving and loading all of it.
 *   node scripts/check-blockcraft-modes.mjs
 */
import * as THREE from 'three';

globalThis.document ??= {
  createElement: () => ({
    width: 0, height: 0, style: {},
    getContext: () => ({ createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, clearRect() {}, set fillStyle(_) {}, get fillStyle() { return '#000'; } }),
  }),
};
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
{
  let a = 0x2f6e2b1;
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const memStore = new Map();
globalThis.localStorage ??= { getItem: (k) => (memStore.has(k) ? memStore.get(k) : null), setItem: (k, v) => { memStore.set(k, String(v)); }, removeItem: (k) => { memStore.delete(k); } };

const { default: Blockcraft } = await import('../src/games/blockcraft.js');

let failed = 0;
const ok = (c, m, d = '') => { if (!c) { failed++; console.log(`\x1b[31mFAIL\x1b[0m ${m} ${d}`); } else console.log(`\x1b[32mok\x1b[0m   ${m}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toasts = [];

function makeInput() {
  return {
    pointer: new THREE.Vector2(), delta: new THREE.Vector2(), down: false, clicked: false, wheel: 0, locked: false, keys: new Set(), held: null, pressed: new Set(),
    key: () => false, hit(k) { return this.pressed.has(k); }, axisX: () => 0, axisY: () => 0,
    button(n) { return this.held === n; }, clickedButton: () => false, requestLock() {}, exitLock() {}, pick: () => null,
    gpAxis: () => 0, gpButton: () => false, gpHit: () => false,
  };
}
function makeGame() {
  const input = makeInput();
  const g = new Blockcraft({
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: null, input,
    audio: new Proxy({}, { get: () => () => {} }),
    hud: { stat() {}, toast: (t) => toasts.push(t), hint() {}, panel: () => null, stats: new Map() },
    size: { w: 1280, h: 800 }, setCamera() {}, end() {},
  });
  g.start(); g.beginPlay();
  return { g, input };
}
const settle = (g, frames = 6) => { for (let i = 0; i < frames; i++) g.update(1 / 60); for (let i = 0; i < 400 && g.loadQueue.length; i++) g.buildChunk(g.loadQueue.shift()); };
const frames = (g, n, dt = 1 / 60) => { for (let i = 0; i < n; i++) g.update(dt); };
const bots = (g) => [...g.arena.players.values()].filter((p) => p.isBot).length;
const surfaceY = (g, x, z) => { for (let y = g.H - 1; y >= 0; y--) if (g.get(x, y, z) !== 0 && g.get(x, y, z) !== 7) return y; return -1; };
const make = (g, settings, extra = {}) => { g.createWorld({ name: 'T', seedText: 'modes', settings, pvp: false, ...extra }); settle(g); };

const { g, input } = makeGame();
const all = [g];

// ---------- the default (a world from before the screen existed)
ok(g.rules.creative && g.settings.type === 'normal' && g.inv.infinite, 'the first world is creative on normal, as worlds always were');
ok(g.inv.idAt(0) === 'sword' && g.inv.idAt(1) === 'bow' && g.inv.idAt(2) === 1 && g.slot === 2, 'it starts with the sword, the bow and a hotbar of blocks, holding the first block');
ok(!g.arena && !g.pvp && g.H === 40, 'no arena, no hearts, the original height');
g.toggleFly(); ok(g.flying, 'creative can fly');
g.toggleFly();

// ---------- creative
g.pitch = -1.2; input.locked = true;
settle(g);
let hit = g.raycast();
ok(!!hit, 'there is something to dig at');
if (hit) {
  g.set(hit.x, hit.y, hit.z, 3); g.mineKey = null; input.held = 0;
  frames(g, 3);
  ok(g.get(hit.x, hit.y, hit.z) === 0, 'creative breaks a block in one hit');
  g.set(hit.x, hit.y, hit.z, 24); g.mineKey = null; g.mineCool = 0;
  frames(g, 30);
  ok(g.get(hit.x, hit.y, hit.z) === 0, '...even bedrock');
  ok(g.inv.count(3) === 0 || g.inv.slots.filter((s) => s && s.id === 3).length <= 1, 'and breaking gives you nothing in creative (blocks are free anyway)');
  input.held = null;
  // placing
  g.selectSlot(2); hit = g.raycast();
  if (hit?.prev) {
    const placedBefore = g.placed;
    input.held = 2; g.cool = 0; frames(g, 2); input.held = null;
    ok(g.placed > placedBefore && g.inv.get(2).id === 1 && g.inv.get(2).n === 1, 'placing in creative never uses the block up');
  }
}
g.multiplayer = true;
ok(!g.paletteItems().includes(24) && g.paletteItems().includes(23), 'the palette in a multiplayer world leaves out the blocks the server does not know');
g.inv.set(2, 24);
hit = g.raycast();
if (hit?.prev) { const p0 = g.placed; input.held = 2; g.cool = 0; frames(g, 2); input.held = null; ok(g.placed === p0, 'and bedrock cannot be placed there'); }
g.multiplayer = false; g.inv.set(2, 1);
ok(g.paletteItems().includes(24) && g.paletteItems()[0] === 'sword', 'in a single-player world the palette has every block, tools first');
{
  const pre = g.hp;
  g.pos.y += 25; frames(g, 120);
  ok(g.hp === pre && !g.dead, 'creative takes no damage from a fall');
}

// ---------- survival: the setup and the difficulties
make(g, { mode: 'survival', difficulty: 'normal', type: 'normal' });
ok(g.rules.survival && !g.inv.infinite && !!g.arena && g.pvp, 'survival has an arena (hearts and fighters) and a counted inventory');
ok(g.inv.idAt(0) === 'sword' && g.inv.idAt(1) === 'bow' && g.inv.slots.slice(2).every((x) => x === null) && g.slot === 2 && g.heldItem() === null, 'you start with a sword, a bow and an empty hand ready to dig');
ok(bots(g) === 4, 'normal difficulty: four fighters', String(bots(g)));
g.flying = true; frames(g, 2); ok(!g.flying, 'you cannot fly in survival');
g.toggleFly(); ok(!g.flying, '...not even by pressing F');
ok(g.hasBots === false, 'the bots slider is not offered (the difficulty decides)');
for (const [d, n] of [['peaceful', 0], ['easy', 2], ['hard', 6]]) { make(g, { mode: 'survival', difficulty: d, type: 'normal' }); ok(bots(g) === n, `${d}: ${n} fighters`, String(bots(g))); }
make(g, { mode: 'hardcore', difficulty: 'peaceful', type: 'normal' });
ok(g.settings.difficulty === 'hard' && bots(g) === 6, 'hardcore is hard, whatever was asked');

// ---------- survival: digging and placing (on a flat world: dry ground in front of you)
make(g, { mode: 'survival', difficulty: 'peaceful', type: 'superflat' });
g.pitch = -1.2; input.locked = true; settle(g);
hit = g.raycast();
if (hit) {
  const at = { x: hit.x, y: hit.y, z: hit.z };
  const dig = (id, maxFrames = 600) => { g.set(at.x, at.y, at.z, id); g.mineKey = null; g.mineT = 0; input.held = 0; let f = 0; while (g.get(at.x, at.y, at.z) === id && f < maxFrames) { g.update(1 / 60); f++; } input.held = null; return f / 60; };
  g.set(at.x, at.y, at.z, 3); g.mineKey = null; input.held = 0; frames(g, 1);
  ok(g.get(at.x, at.y, at.z) === 3, 'one frame does not break stone in survival');
  input.held = null;
  const t = dig(3); ok(t > 0.5 && g.inv.count(10) === 1, 'digging stone takes a moment and gives cobblestone', `${t.toFixed(2)}s, ${g.inv.count(10)} cobble`);
  dig(1); ok(g.inv.count(2) === 1, 'grass gives dirt');
  dig(6); ok(g.inv.count(6) === 0, 'leaves give nothing');
  dig(12); ok(g.inv.count(12) === 1, 'ore gives itself');
  g.set(at.x, at.y, at.z, 24); g.mineKey = null; input.held = 0; frames(g, 400); input.held = null;
  ok(g.get(at.x, at.y, at.z) === 24 && !g.crack.visible, 'bedrock does not break in survival');
  g.set(at.x, at.y, at.z, 0);
  // placing
  g.inv.slots.fill(null); g.inv.set(0, 'sword'); g.inv.set(2, 10, 3); g.selectSlot(2); g.pitch = -0.55;   // look ahead, not at your own feet
  const place = () => { const h = g.raycast(); if (!h?.prev) return false; const p0 = g.placed; input.held = 2; g.cool = 0; frames(g, 2); input.held = null; return g.placed > p0; };
  ok(place() && g.inv.count(10) === 2, 'placing a block uses one up');
  g.yaw += 1.2; place(); g.yaw += 1.2; place();
  ok(g.inv.count(10) === 0 && g.inv.get(2) === null, 'the last one empties the slot');
  ok(!place(), 'with nothing in hand nothing is placed');
  g.selectSlot(0); ok(!place(), 'and a sword does not place either');
}
ok(g.inv.add(3, 20) === 0 && (g.invUi === undefined || true), 'the inventory takes items (the screen itself is checked in the browser)');

// ---------- survival: dangers (on a flat world, so the ground is dry and known)
make(g, { mode: 'survival', difficulty: 'peaceful', type: 'superflat' });
const ground = surfaceY(g, 0, 0) + 1;
g.pos.set(0.5, ground + 1, 0.5); g.vel.set(0, 0, 0); frames(g, 60);
const hp0 = g.hp;
g.pos.set(0.5, ground + 2.8, 0.5); g.vel.set(0, 0, 0); frames(g, 80);
ok(g.hp === hp0, 'a drop of less than three blocks does not hurt', `hp ${g.hp}`);
g.pos.set(0.5, ground + 9, 0.5); g.vel.set(0, 0, 0); frames(g, 120);
ok(g.hp < hp0 && g.hp >= hp0 - 8, 'a longer fall costs hearts (about a half-heart for every block over three)', `hp ${hp0} -> ${g.hp}`);
g.setHp(20); g.arena.players.get('host').hp = 20; g.arena.players.get('host').lastHurtAt = Date.now() + 1e9;   // no healing while we measure
g.pos.set(0.5, ground + 1, 0.5); g.vel.set(0, 0, 0); frames(g, 30);
for (let y = ground - 2; y <= ground + 5; y++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) g.set(Math.floor(0.5) + dx, y, Math.floor(0.5) + dz, 7);
g.pos.set(0.5, ground + 1, 0.5); g.vel.set(0, 0, 0); g.arena.players.get('host').hp = 20; g.setHp(20);
frames(g, 60 * 10); const before15 = g.hp;
ok(before15 === 20, 'you can stay under water for a while without harm', `hp ${before15}, air ${g.air.toFixed(1)}`);
frames(g, 60 * 8);
ok(g.hp < 20 && g.air === 0, 'but run out of air and you start to drown', `hp ${g.hp}, air ${g.air.toFixed(1)}`);
g.pos.set(0.5, ground + 20, 0.5); g.vel.set(0, 0, 0); frames(g, 2);   // out of the water
g.pos.set(0.5, ground + 8, 5.5); frames(g, 10);

// ---------- survival: death and coming back
make(g, { mode: 'survival', difficulty: 'peaceful', type: 'normal' });
g.inv.add(3, 12);
g.arena.envDamage('host', 99, 'a test');
ok(g.dead && g.hp === 0, 'at zero hearts you die');
await sleep(3300);
ok(!g.dead && g.hp === 20 && g.inv.count(3) === 12 && !g.over, 'and come back after a few seconds, still carrying your things');

// ---------- hardcore
make(g, { mode: 'hardcore', difficulty: 'hard', type: 'normal' });
const hcId = g.worldId;
g.inv.add(3, 5);
g.arena.envDamage('host', 99, 'a test');
ok(g.over && g.dead, 'in hardcore, dying ends the world');
await sleep(3300);
ok(g.dead && g.over, 'and nobody comes back');
const hcMeta = JSON.parse(memStore.get('mg.blockcraft.worlds.v1')).find((w) => w.id === hcId);
ok(hcMeta?.over === true && hcMeta.settings.mode === 'hardcore', 'the world list remembers it is over');
make(g, { mode: 'creative', difficulty: 'normal', type: 'normal' });
g.loadWorld(hcId);
ok(g.over && g.dead && g.rules.hardcore, 'opening it again shows it is still over');
frames(g, 5); const posBefore = g.pos.clone(); input.held = 0; frames(g, 5); input.held = null;
ok(g.pos.distanceTo(posBefore) < 5, '(and you cannot do anything in it)');
g.spectating = true; g.dead = false; g.flying = true; frames(g, 5);
ok(g.flying, 'but you can fly around and watch');
make(g, { mode: 'survival', difficulty: 'normal', type: 'normal' });
ok(!g.over && !g.spectating && !g.dead, 'the next world starts fresh');

// ---------- world types
make(g, { mode: 'creative', difficulty: 'normal', type: 'superflat' });
ok(g.H === 40 && g.get(5, 11, 5) === 1 && g.get(5, 10, 5) === 2 && g.get(5, 9, 5) === 2 && g.get(5, 5, 5) === 3 && g.get(5, 0, 5) === 24 && g.get(5, 12, 5) === 0, 'superflat: bedrock, stone, dirt, grass, then sky');
ok(g.get(-17, 11, 40) === 1 && g.chunkData.size > 10, '...everywhere');
const hasTree = [...g.chunkData.values()].some((d) => d.includes(5));
ok(!hasTree, '...with no trees or caves');
ok(Math.abs(g.pos.y - 12.2) < 0.5, 'you spawn standing on it');
make(g, { mode: 'survival', difficulty: 'normal', type: 'superflat' });
ok(bots(g) === 4 && [...g.arena.players.values()].filter((p) => p.isBot).every((p) => Math.abs(p.y - 12) < 1.5), 'survival fighters walk on the flat ground', [...g.arena.players.values()].filter((p) => p.isBot).map((p) => p.y.toFixed(1)).join(','));

make(g, { mode: 'creative', difficulty: 'normal', type: 'amplified' }, { seedText: 'tallworld' });
ok(g.H === 96, 'amplified worlds are 96 blocks tall');
{
  g.viewDist = 7; g.centerChunk = null; settle(g, 4);
  let max = 0;
  for (const key of g.chunkData.keys()) { const [cx, cz] = key.split(',').map(Number); for (let lz = 0; lz < 16; lz += 2) for (let lx = 0; lx < 16; lx += 2) max = Math.max(max, surfaceY(g, cx * 16 + lx, cz * 16 + lz)); }
  const normal = (() => { make(g, { mode: 'creative', difficulty: 'normal', type: 'normal' }, { seedText: 'tallworld' }); g.viewDist = 7; g.centerChunk = null; settle(g, 4); let m = 0; for (const key of g.chunkData.keys()) { const [cx, cz] = key.split(',').map(Number); for (let lz = 0; lz < 16; lz += 2) for (let lx = 0; lx < 16; lx += 2) m = Math.max(m, surfaceY(g, cx * 16 + lx, cz * 16 + lz)); } return m; })();
  ok(max > normal && normal <= 34, 'and their hills are taller than the same seed in a normal world', `${max} vs ${normal}`);
  g.viewDist = 5;
}
make(g, { mode: 'creative', difficulty: 'normal', type: 'amplified' }, { seedText: 'tallworld' });
ok(g.get(0, 95, 0) === 0 && g.clouds.children.every((c) => c.position.y > 96), 'the clouds are above the taller world');
g.set(3, 90, 3, 3); ok(g.get(3, 90, 3) === 3 && g.get(3, 96, 3) === 0, 'and you can build high up in it');

make(g, { mode: 'creative', difficulty: 'normal', type: 'debug' });
ok(g.get(0, 13, 0) === 1 && g.get(2, 13, 0) === 2 && g.get(1, 13, 0) === 0 && g.get(0, 12, 0) === 3 && g.get(-3, 12, -3) === 3, 'debug: every block in a grid on a stone slab');
ok(g.get(100, 13, 100) === 0 && g.get(100, 12, 100) === 0 && g.flying, 'void around it, and you start out flying');
{
  const ids = new Set(); for (let z = 0; z <= 8; z += 2) for (let x = 0; x <= 8; x += 2) ids.add(g.get(x, 13, z));
  ids.delete(0); ok(ids.size === 24 && ids.has(24) && ids.has(7), 'all 24 blocks are there, bedrock and water included', String(ids.size));
}
make(g, { mode: 'survival', difficulty: 'normal', type: 'debug' });
ok(bots(g) === 0, 'a survival debug world has no fighters (there is nowhere for them to walk)');
g.pos.set(0.5, -40, 0.5); const hpv = g.hp; frames(g, 4);
ok(g.pos.y > 0 && g.hp < hpv, 'falling into the void hurts and puts you back', `hp ${hpv} -> ${g.hp}`);

// ---------- hosting
make(g, { mode: 'creative', difficulty: 'normal', type: 'superflat' });
toasts.length = 0; await g.hostMultiplayer();
ok(g.netMode === null && toasts.some((t) => /Normal world/.test(t)), 'only a normal world can be hosted for friends');

// ---------- saving and loading
make(g, { mode: 'survival', difficulty: 'hard', type: 'amplified' }, { seedText: 'keepme', name: 'Keeper' });
g.inv.add(3, 33); g.inv.set(4, 8, 7); g.selectSlot(4);
g.set(1, 50, 1, 3);
g.arena.players.get('host').hp = 12; g.setHp(12);
g.dirty = true; g.save();
const keptId = g.worldId;
const g2 = makeGame(); all.push(g2.g);
ok(g2.g.worldId === keptId && g2.g.settings.mode === 'survival' && g2.g.settings.difficulty === 'hard' && g2.g.settings.type === 'amplified' && g2.g.H === 96, 'a new session continues the world with its mode, difficulty and type');
settle(g2.g);
ok(g2.g.inv.count(3) === 33 && g2.g.inv.get(4).id === 8 && g2.g.inv.get(4).n === 7 && g2.g.slot === 4 && g2.g.heldItem() === 8, 'it brings back the inventory and the slot you were holding');
ok(g2.g.hp === 12, 'and your hearts', `hp ${g2.g.hp}`);
ok(g2.g.get(1, 50, 1) === 3 && g2.g.rules.survival && !!g2.g.arena, 'and your building');
const meta = JSON.parse(memStore.get('mg.blockcraft.worlds.v1')).find((w) => w.id === keptId);
ok(meta.settings.type === 'amplified' && meta.name === 'Keeper', 'the world list has its settings');
const exported = JSON.parse(g2.g.exportWorlds()); ok(exported.worlds.find((w) => w.meta.id === keptId)?.data.settings?.mode === 'survival', 'an exported backup carries them too');

// a world saved before this screen existed
const oldId = 'legacy-1';
memStore.set('mg.blockcraft.world.' + oldId, JSON.stringify({ edits: {}, pos: { x: 0.5, y: 30, z: 0.5 }, yaw: 0, pitch: 0, flying: true, mined: 4, placed: 2 }));
memStore.set('mg.blockcraft.worlds.v1', JSON.stringify([{ id: oldId, name: 'Old', seed: 99, savedAt: Date.now() }, ...JSON.parse(memStore.get('mg.blockcraft.worlds.v1'))]));
g2.g.loadWorld(oldId);
ok(g2.g.settings.mode === 'creative' && g2.g.settings.type === 'normal' && g2.g.inv.idAt(2) === 1 && g2.g.flying && g2.g.mined === 4 && !g2.g.arena, 'an old world opens as creative on normal, with the usual hotbar and where it was');

// ---------- the Create New World screen's choices end up as a world
g2.g.createWorld({ name: '', seedText: 'abc', settings: { mode: 'hardcore', difficulty: 'peaceful', type: 'superflat' }, pvp: false });
ok(g2.g.worldName === 'abc' && g2.g.settings.mode === 'hardcore' && g2.g.settings.difficulty === 'hard' && g2.g.settings.type === 'superflat', 'the name falls back to the seed, hardcore forces hard');
const idA = g2.g.worldId; g2.g.createWorld({ name: '', seedText: 'abc', settings: { mode: 'creative' }, pvp: false });
ok(g2.g.worldId !== idA, 'two worlds with the same seed are two worlds');
g2.g.createWorld({ name: 'Fight', seedText: 'p', settings: { mode: 'creative' }, pvp: true });
ok(g2.g.pvpWorld && g2.g.pvp && !!g2.g.arena && g2.g.rules.creative && g2.g.hasBots, 'a creative PvP world still has its arena and its bots slider');

for (const x of all) { x.arena?.stop(); x.dispose?.(); }
console.log(failed ? `\n\x1b[31m${failed} check(s) failed.\x1b[0m` : '\n\x1b[32mAll Blockcraft mode checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
