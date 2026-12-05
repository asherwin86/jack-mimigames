/**
 * Corruption (the bonus sandbox game): the copy corrupts and repairs, the panel's actions work,
 * and nothing the game does touches the arcade's own saved data.
 *
 *   node scripts/check-corruption.mjs
 */
import { boot, check, finish } from './lib/game-harness.mjs';
import { glitchText, EFFECTS } from '../src/games/corruption.js';
import { CATALOG } from '../src/games/catalog.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const e = CATALOG.find((x) => x.id === 'corruption');
check(e && e.sandbox === true && e.n === 101, 'corruption: is a sandbox bonus game after the 100');

const { game, step, result } = await boot('corruption', 5);
check(game.tiles.length === 20, 'corruption: the copy has 20 tiles');
check(game.tiles.every((t) => t.cur === 0) && game.stats().broken === 0, 'corruption: it starts clean');
check(game.tiles[0].name === 'Cube Dodger', 'corruption: tiles carry the real game names (a copy)', game.tiles[0].name);

// it looks like the real menu: cards with the real blurbs that turn around, and a red/blue/red title
check(game.tiles[0].blurb === CATALOG[0].blurb && game.tiles[0].tag === CATALOG[0].tags[0], 'corruption: each card carries the real blurb and tag');
const y0 = game.tiles[2].group.rotation.y; step(30);
check(Math.abs(game.tiles[2].group.rotation.y - y0) > 0.5, 'corruption: the cards turn around all the time, like the real menu');
check(game.tiles[1].group.rotation.y !== game.tiles[2].group.rotation.y, 'corruption: ...each part-way through its turn');
const b0 = game.banner.rotation.y; step(30);
check(game.banner.rotation.y !== b0, 'corruption: the title turns around too');

// clicking a tile corrupts it, then it takes a moment to show
const t = game.tiles[7];
game.pokeTile(t);
check(t.goal === 1, 'corruption: poking a tile marks it corrupt');
step(120);
check(t.cur > 0.9 && game.stats().broken === 1, 'corruption: ...and it fully breaks within two seconds');
game.pokeTile(t, true);   // Shift-click repairs
step(120);
check(t.cur === 0 && t.goal === 0, 'corruption: Shift-click repairs it');

// the repair tool flips it around
game.act('tool-repair');
game.pokeTile(t);
check(t.goal === 0, 'corruption: with the repair tool a click repairs');
game.pokeTile(t, true);
check(t.goal === 1, 'corruption: ...and Shift-click corrupts instead');
game.act('tool-corrupt'); game.repairAll();

// panel actions
game.act('random'); check(game.tiles.filter((x) => x.goal === 1).length === 1, 'corruption: "Corrupt one" breaks exactly one tile');
game.act('burst'); check(game.tiles.filter((x) => x.goal === 1).length === 9, 'corruption: "Burst" breaks eight more');
game.act('all'); step(150);
check(game.stats().broken === 20 && game.stats().avg > 0.95, 'corruption: "Corrupt all" breaks the whole copy');
game.act('repair'); step(120);
check(game.stats().broken === 0 && game.level === 0, 'corruption: "Repair all" restores everything');

// the level slider
game.setLevel(0.5); step(150);
const half = game.stats().broken;
check(half >= 4 && half <= 16, 'corruption: the level slider at 50% breaks about half', String(half));
game.setLevel(1); step(150);
check(game.stats().broken === 20, 'corruption: ...and 100% breaks everything');
game.setLevel(0); step(150);
check(game.stats().broken === 0, 'corruption: ...and 0% lets it heal');
game.setLevel(0.5); step(100);
const fixed = game.tiles.find((x) => x.cur > 0.5); game.pokeTile(fixed, true); step(120);
check(fixed.cur === 0, 'corruption: a tile repaired by hand stays fixed even with the slider up');
game.repairAll();

// spreading
game.act('repair'); step(60);
game.spread = true; game.speed = 10;
game.corruptTile(game.tiles[0]); step(60);
const sick = game.tiles.filter((x) => x.goal === 1).length;
step(600);
check(game.tiles.filter((x) => x.goal === 1).length > sick, 'corruption: with spreading on, it creeps to the neighbours by itself');
const next = game.tiles.filter((x) => x.goal === 1);
check(next.every((x) => x.i === 0 || next.some((y) => y !== x && Math.abs(y.c - x.c) + Math.abs(y.r - x.r) === 1)), 'corruption: ...only to touching tiles');
game.spread = false; game.repairAll(); step(120);

// effects
check(EFFECTS.length >= 8 && game.fx.colours && !game.fx.flip, 'corruption: effects have their own defaults');
game.setEffect('flip', true); game.setEffect('wobble', false); game.corruptTile(game.tiles[3]); step(90);
check(Math.abs(Math.abs(game.tiles[3].group.rotation.z) - Math.PI) < 1e-6, 'corruption: the flip effect turns a broken tile upside down');
game.setEffect('flip', false); game.setEffect('wobble', true); game.setEffect('bogus', true);
check(!('bogus' in game.fx), 'corruption: an unknown effect is ignored');
game.repairAll(); step(120);
check(game.tiles.every((x) => x.group.scale.x === 1 && x.group.rotation.z === 0 && x.group.rotation.x === 0), 'corruption: repaired tiles go back to a clean pose');

// text glitching
let n = 0; const rng = () => (n = (n * 1103515245 + 12345 + 7) % 2147483648) / 2147483648;
check(glitchText('Cube Dodger', 0, rng) === 'Cube Dodger', 'corruption: clean text is untouched');
check(glitchText('Cube Dodger', 1, rng) !== 'Cube Dodger', 'corruption: full corruption mangles the text');
check(glitchText('Cube Dodger', 1, rng).includes(' '), 'corruption: ...but spaces stay');

// crash and reboot never end the run or leave state broken
game.crash(); check(game.crashed === true, 'corruption: crash switches to the fake crash screen');
game.corruptAll(); step(60);
game.reboot(); step(120);
check(!game.crashed && game.stats().broken === 0, 'corruption: rebooting gives a clean copy');
check(!result.ended, 'corruption: it is a sandbox: it never ends by itself');

// the camera and the numbers stay sane
game.corruptAll(); step(300);
check(game.tiles.every((x) => Number.isFinite(x.group.position.x + x.group.position.y + x.group.scale.y)) && Number.isFinite(game.camera.position.x), 'corruption: no NaN under full corruption');

// it keeps nothing and touches nothing of the arcade's
check(store.size === 0, 'corruption: nothing was written to the arcade\'s saved data', [...store.keys()].join());
finish('corruption');
