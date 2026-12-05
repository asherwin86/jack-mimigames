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
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const e = CATALOG.find((x) => x.id === 'corruption');
check(e && e.sandbox === true && e.n === 101, 'corruption: is a sandbox bonus game after the 100');

const { game, step, result } = await boot('corruption', 5);
check(!!game.backdrop, 'corruption: it uses the arcade\'s own backdrop (sky and floating props)');
check(game.tiles.length === CATALOG.length && CATALOG.length === 101, 'corruption: the copy has a tile for every game (101)');
check(game.tiles.every((t) => t.cur === 0) && game.stats().broken === 0, 'corruption: it starts clean');
check(game.tiles[0].name === 'Cube Dodger', 'corruption: tiles carry the real game names (a copy)', game.tiles[0].name);

// it is a copy of the real menu's data: real names, blurbs and tags, in order
check(game.tiles[0].blurb === CATALOG[0].blurb && game.tiles[0].tag === CATALOG[0].tags[0] && game.tiles[0].num === '#001', 'corruption: each tile carries the real number, blurb and tag');
check(game.tiles[100].name === 'Corruption', 'corruption: ...including the bonus game itself, last');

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
check(game.stats().broken === game.tiles.length && game.stats().avg > 0.95, 'corruption: "Corrupt all" breaks the whole copy');
game.act('repair'); step(120);
check(game.stats().broken === 0 && game.level === 0, 'corruption: "Repair all" restores everything');

// the level slider
game.setLevel(0.5); step(150);
const half = game.stats().broken;
check(half >= 38 && half <= 66, 'corruption: the level slider at 50% breaks about half', String(half));
game.setLevel(1); step(150);
check(game.stats().broken === game.tiles.length, 'corruption: ...and 100% breaks everything');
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
check(next.every((x) => x.i === 0 || next.some((y) => y !== x && Math.abs(y.c - x.c) + Math.abs(y.r - x.r) === 1)) && game.cols === 6, 'corruption: ...only to touching tiles');
game.spread = false; game.repairAll(); step(120);

// effects
check(EFFECTS.length >= 8 && game.fx.colours && !game.fx.flip, 'corruption: effects have their own defaults');
game.setEffect('flip', true); game.setEffect('wobble', false); game.corruptTile(game.tiles[3]); step(90);
check(Math.abs(Math.abs(game.tiles[3].pose.rot) - Math.PI) < 1e-6, 'corruption: the flip effect turns a broken tile upside down');
game.setEffect('flip', false); game.setEffect('wobble', true); game.setEffect('bogus', true);
check(!('bogus' in game.fx), 'corruption: an unknown effect is ignored');
game.repairAll(); step(120);
check(game.tiles.every((x) => x.pose.sx === 1 && x.pose.sy === 1 && x.pose.rot === 0 && x.pose.x === 0 && x.pose.y === 0), 'corruption: repaired tiles go back to a clean pose');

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
check(game.tiles.every((x) => Number.isFinite(x.pose.x + x.pose.y + x.pose.sy + x.pose.rot)), 'corruption: no NaN under full corruption');

// it keeps nothing and touches nothing of the arcade's
check(store.size === 0, 'corruption: nothing was written to the arcade\'s saved data', [...store.keys()].join());
finish('corruption');
