/**
 * The corruption engine (it runs inside the sealed copy of the arcade): tiles corrupt and repair, the panel's actions
 * work, corruption spreads, and healing puts everything back. Also the bonus game's own wiring.
 *
 *   node scripts/check-corruption.mjs
 */
import { CorruptionEngine, EFFECTS, glitchText } from '../src/engine/CorruptionEngine.js';
import { CATALOG, TARGET } from '../src/games/catalog.js';
import { seeded } from '../src/engine/utils.js';

let failed = 0;
const check = (c, m, d = '') => { if (!c) failed++; console.log((c ? '\x1b[32mok\x1b[0m   ' : '\x1b[31mFAIL\x1b[0m ') + m + (d ? ' ' + d : '')); };

const e = CATALOG.find((x) => x.id === 'corruption');
const N = CATALOG.length;   // the same check runs in every size of arcade
const HERE = CATALOG.indexOf(e);
check(e && e.sandbox === true && e.n > Math.min(TARGET, 200), 'corruption: is a sandbox bonus game, numbered after the others');

const logs = [];
const eng = new CorruptionEngine({ rng: seeded(5), onLog: (l) => logs.push(l) });
eng.setTiles(CATALOG.map((c) => ({ id: c.id, name: c.name, blurb: c.blurb, tag: c.tags[0], num: `#${String(c.n).padStart(3, '0')}` })));
const DT = 1 / 60;
const step = (n = 1) => { for (let i = 0; i < n; i++) eng.update(DT); };

check(eng.tiles.length === N, `engine: a tile for every game (${N})`);
check(eng.tiles.every((t) => t.cur === 0) && eng.stats().broken === 0, 'engine: it starts clean');
check(eng.tiles[0].name === 'Cube Dodger' && eng.tiles[0].num === '#001' && eng.tiles[0].blurb === CATALOG[0].blurb, 'engine: tiles carry the real number, name and blurb');
check(eng.tiles[HERE].name === 'Corruption', 'engine: ...including the bonus game itself');

// poking a tile
const t = eng.tiles[7];
eng.poke(t);
check(t.goal === 1, 'engine: poking a tile marks it corrupt');
step(120);
check(t.cur > 0.9 && eng.stats().broken === 1, 'engine: ...and it fully breaks within two seconds');
eng.poke(t, true);
step(120);
check(t.cur === 0 && t.goal === 0, 'engine: an inverted poke (Shift) repairs it');
eng.act('tool-repair');
eng.poke(t);
check(t.goal === 0, 'engine: with the repair tool a poke repairs');
eng.poke(t, true);
check(t.goal === 1, 'engine: ...and an inverted poke corrupts instead');
eng.act('tool-play'); eng.poke(t);
check(eng.tool === 'play' && t.goal === 1, 'engine: with the Play tool a poke does nothing (the copy can be used like the arcade)');
eng.act('tool-corrupt'); eng.repairAll();

// panel actions
eng.act('random'); check(eng.tiles.filter((x) => x.goal === 1).length === 1, 'engine: "random" breaks exactly one tile');
eng.act('burst'); check(eng.tiles.filter((x) => x.goal === 1).length === 9, 'engine: "burst" breaks eight more');
eng.act('all'); step(150);
check(eng.stats().broken === N && eng.stats().avg > 0.95, 'engine: "all" breaks the whole copy');
eng.act('repair'); step(120);
check(eng.stats().broken === 0 && eng.level === 0, 'engine: "repair" restores everything');
check(eng.act('nonsense') === false, 'engine: an unknown action is refused');

// the level slider
eng.act('level', 0.5); step(150);
const half = eng.stats().broken;
check(half >= N * 0.38 && half <= N * 0.66, 'engine: the level slider at 50% breaks about half', String(half));
eng.act('level', 1); step(150);
check(eng.stats().broken === N, 'engine: ...and 100% breaks everything');
eng.act('level', 0); step(150);
check(eng.stats().broken === 0, 'engine: ...and 0% lets it heal');
eng.act('level', 0.5); step(100);
const fixed = eng.tiles.find((x) => x.cur > 0.5); eng.poke(fixed, true); step(120);
check(fixed.cur === 0, 'engine: a tile repaired by hand stays fixed even with the slider up');
eng.act('level', 7); check(eng.level === 1, 'engine: the level is kept between 0 and 1');
eng.repairAll();

// spreading
step(60);
eng.setSpread(true); eng.setSpeed(10);
eng.corruptTile(eng.tiles[0]); step(60);
const sick = eng.tiles.filter((x) => x.goal === 1).length;
step(600);
check(eng.tiles.filter((x) => x.goal === 1).length > sick, 'engine: with spreading on, it creeps to the neighbours by itself');
const next = eng.tiles.filter((x) => x.goal === 1);
check(next.every((x) => x.i === 0 || next.some((y) => y !== x && Math.abs(y.c - x.c) + Math.abs(y.r - x.r) === 1)), 'engine: ...only to touching tiles');
eng.setSpread(false); eng.repairAll(); step(120);

// effects
check(EFFECTS.length >= 8 && eng.fx.colours && !eng.fx.flip, 'engine: effects have their own defaults');
eng.setEffect('flip', true); eng.setEffect('wobble', false); eng.corruptTile(eng.tiles[3]); step(90);
check(Math.abs(Math.abs(eng.tiles[3].pose.rot) - Math.PI) < 1e-6, 'engine: the flip effect turns a broken tile upside down');
eng.setEffect('flip', false); eng.setEffect('wobble', true);
check(eng.setEffect('bogus', true) === false && !('bogus' in eng.fx), 'engine: an unknown effect is ignored');
eng.repairAll(); step(120);
check(eng.tiles.every((x) => x.pose.sx === 1 && x.pose.sy === 1 && x.pose.rot === 0 && x.pose.x === 0 && x.pose.y === 0), 'engine: repaired tiles go back to a clean pose');

// text glitching
let n = 0; const rng = () => (n = (n * 1103515245 + 12345 + 7) % 2147483648) / 2147483648;
check(glitchText('Cube Dodger', 0, rng) === 'Cube Dodger', 'engine: clean text is untouched');
check(glitchText('Cube Dodger', 1, rng) !== 'Cube Dodger', 'engine: full corruption mangles the text');
check(glitchText('Cube Dodger', 1, rng).includes(' '), 'engine: ...but spaces stay');

// crash and reboot
eng.act('crash'); check(eng.crashed === true, 'engine: crash switches to the crashed state');
eng.act('all'); step(60);
check(eng.snapshot().crashed === true && eng.snapshot().broken > 0, 'engine: the snapshot reports the crash and the damage');
eng.reboot(); step(120);
check(!eng.crashed && eng.stats().broken === 0, 'engine: rebooting gives a clean copy');
eng.act('all'); step(300);
check(eng.tiles.every((x) => Number.isFinite(x.pose.x + x.pose.y + x.pose.sy + x.pose.rot)), 'engine: no NaN under full corruption');
check(logs.length > 5 && logs.every((l) => typeof l === 'string'), 'engine: it logs what it does');

// the page parts, on a stand-in page: tiles are found, survive a redraw, and heal back to the original text
const mkEl = (txt) => {
  const kids = { '.num': { textContent: txt.num, style: {} }, '.name': { textContent: txt.name, style: {} }, '.blurb': { textContent: txt.blurb, style: {} }, '.tag': { textContent: txt.tag, style: {} } };
  return { dataset: { id: txt.id }, style: {}, offsetTop: 0, querySelector: (s) => kids[s] ?? null, appendChild() {}, kids };
};
const page = { els: [mkEl({ id: 'a', num: '#001', name: 'Cube Dodger', blurb: 'Sprint.', tag: 'reflex' }), mkEl({ id: 'b', num: '#002', name: 'Sky Hoops', blurb: 'Fly.', tag: 'flight' })] };
const doc = { querySelectorAll: () => page.els, querySelector: () => null, getElementById: () => null, createTreeWalker: undefined, body: { appendChild() {} } };
const pe = new CorruptionEngine({ doc, rng: seeded(2) });
pe.update(0.6);
check(pe.tiles.length === 2 && pe.tiles[1].name === 'Sky Hoops', 'page: the tiles on the page are found');
pe.corruptTile(pe.tiles[0]);
for (let i = 0; i < 90; i++) pe.update(DT);
check(page.els[0].kids['.name'].textContent !== 'Cube Dodger' && page.els[0].style.rotate !== undefined, 'page: a corrupted tile is scrambled on the page');
const fresh = mkEl({ id: 'a', num: '#001', name: 'Cube Dodger', blurb: 'Sprint.', tag: 'reflex' });
page.els = [fresh, page.els[1]];
pe.update(0.6);
check(pe.tiles[0].el === fresh && pe.tiles[0].goal === 1, 'page: when the page redraws its tiles the corruption follows the game, not the element');
pe.repairAll();
for (let i = 0; i < 120; i++) pe.update(DT);
check(fresh.kids['.name'].textContent === 'Cube Dodger' && fresh.kids['.blurb'].textContent === 'Sprint.' && fresh.style.background === '', 'page: healing puts the text and colours back exactly');

// the logo and the search box
{
  const node = (v) => ({ nodeValue: v });
  const word = (v) => { const n = node(v); return { style: {}, n, offsetWidth: v.length * 30, get textContent() { return n.nodeValue; } }; };
  const words = [word('100'), word('Mimi'), word('Games')]; const tagline = node('100 games'); const box = { placeholder: 'Search the games' };
  const nodes = [...words.map((w) => w.n), tagline];
  const menuHead = { querySelector: () => box, querySelectorAll: () => words };
  let tiles = [mkEl({ id: 'a', num: '#001', name: 'Cube Dodger', blurb: 'Sprint.', tag: 'reflex' })];
  const d2 = { querySelectorAll: () => tiles, querySelector: (q) => (q === '.menu-head' ? menuHead : null), getElementById: () => null, body: { appendChild() {} },
    createTreeWalker: () => { let i = 0; return { nextNode: () => nodes[i++] ?? null }; }, createElement: () => ({ getContext: () => ({ measureText: (t) => ({ width: [...t].length * 80 }) }) }),
    defaultView: { getComputedStyle: () => ({ fontSize: '50px', fontStyle: 'normal', fontWeight: '800', fontFamily: 'Arial' }) } };
  const le = new CorruptionEngine({ doc: d2, rng: seeded(4) });
  const run = (n) => { for (let i = 0; i < n; i++) le.update(DT); };
  const logo = () => words.map((w) => w.n.nodeValue).join(' ');
  run(40); le.act('all'); run(120);
  check(logo() !== '100 Mimi Games' && box.placeholder !== 'Search the games', 'logo: it scrambles with the page');
  check(words.every((w) => w.style.width === `${(w.offsetWidth / 50).toFixed(3)}em` && /em$/.test(w.style.letterSpacing)), 'logo: ...but every word keeps its real length, so it does not get shorter');
  tiles = [tiles[0], mkEl({ id: 'b', num: '#002', name: 'Sky Hoops', blurb: 'Fly.', tag: 'flight' })]; run(60);
  le.setEffect('scramble', false); run(30);
  check(logo() === '100 Mimi Games' && tagline.nodeValue === '100 games' && box.placeholder === 'Search the games', 'logo: switching "Scramble names" off puts the real texts back, even after the page redrew its tiles', logo());
  check(words.every((w) => !w.style.width && !w.style.letterSpacing), 'logo: ...and lets go of the lengths');
  le.setEffect('scramble', true); run(30); check(logo() !== '100 Mimi Games', 'logo: switching it on scrambles again');
  le.repairAll(); run(200);
  check(logo() === '100 Mimi Games' && words.every((w) => !w.style.color), 'logo: healing brings back the real logo and its colours');
}

// the bonus game around the copy: what it forwards, and what it refuses to
const { boot, check: gcheck } = await import('./lib/game-harness.mjs');
const { default: Corruption, SNIPPETS, copyUrl } = await import('../src/games/corruption.js');
const { game: g, result } = await boot('corruption');
const sent = [];
const says = [];
g.toCopy = (m) => sent.push(m);
g.say = (text) => says.push(text);
g.copyReady = false; g.act('crash');
check(sent.length === 0 && /not running yet/.test(says.at(-1)), 'game: "Crash it" says so when there is no copy to crash, instead of doing nothing');
g.copyReady = true; g.act('crash');
check(sent.length === 1 && sent[0].name === 'crash', 'game: ...and crashes it when there is one');
sent.length = 0;
g.reloadCopy = () => sent.push({ t: 'RELOAD' });
check(g instanceof Corruption && !result.ended, 'game: it starts, and is a sandbox that never ends by itself');
g.fromRemote({ t: 'cmd', name: 'burst' });
check(sent.length === 1 && sent[0].t === 'cmd' && sent[0].name === 'burst', 'game: a remote button press is forwarded to the copy');
g.fromRemote({ t: 'eval', id: 'r1', code: 'engine.corruptRandom(3)' });
check(sent[1].t === 'eval' && sent[1].id === 'r1' && sent[1].code === 'engine.corruptRandom(3)', 'game: remote code is forwarded to the copy (and only to the copy)');
const before = sent.length;
g.fromRemote({ t: 'steal', what: 'accounts' }); g.fromRemote({ t: 'cmd', name: 42 }); g.fromRemote({ t: 'eval', code: 5 }); g.fromRemote(null); g.fromRemote('x');
check(sent.length === before, 'game: anything that is not a known command is ignored');
g.fromRemote({ t: 'reload' });
check(sent.at(-1).t === 'RELOAD', 'game: a remote reboot reboots the copy');
check(copyUrl({ protocol: 'https:', origin: 'https://example.com', pathname: '/' }) === 'https://example.com/?corruptcopy=1', 'game: the copy is this same page, asked to be a copy');
check(copyUrl({ protocol: 'file:', origin: 'null', pathname: '/x' }) === null && copyUrl({ protocol: 'file:' }, 1864) === 'http://localhost:1864/?corruptcopy=1', 'game: in the desktop app\'s file window the copy uses the server inside the app (or says it cannot)');
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/games/corruption.js', import.meta.url), 'utf8');
  const allow = src.match(/setAttribute\('allow', '([^']+)'\)/)?.[1] ?? '';
  check(allow.split(';').every((x) => x.trim().endsWith(' *')) && /gamepad/.test(allow), 'game: what the copy may use is allowed for a page without an address (Firefox needs the star)', allow);
  const { Input } = await import('../src/engine/Input.js');
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => { throw new Error('SecurityError'); } });
  let pad = 'threw'; try { pad = Input.prototype._pad.call({ gamepadIndex: 0 }); } catch { /* reported below */ }
  check(pad === null, 'game: a page that may not read controllers simply has none');
  delete navigator.getGamepads;
}
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const parses = (code) => { try { new AsyncFunction('engine', 'arcade', 'menu', `return (${code}\n)`); return true; } catch { try { new AsyncFunction('engine', 'arcade', 'menu', code); return true; } catch { return false; } } };
check(SNIPPETS.length >= 8 && SNIPPETS.every((s) => parses(s.code)), 'game: every example in the code box is valid code');

console.log(failed ? `\n\x1b[31m${failed} check(s) failed.\x1b[0m` : '\n\x1b[32mAll corruption checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
