/**
 * The Christmas secret, without a browser: moving the trees with a mouse, a finger and a controller, what is in the present and
 * who gets it, what happens when admin is locked again, and that it all ends with Christmas.
 *
 *   node scripts/check-tree-secret.mjs
 */
import * as THREE from 'three';

let W = 1280; let H = 720;
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const handlers = {};
const classes = new Set();
let onTop = null;            // what lies over the trees at the spot that is asked about
let clock = 0;
const RealDate = Date;
let today = '2026-12-20T15:00:00';
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [today])); } };
performance.now = () => clock;
const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
const shapes = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
set('document', {
  createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => shapes }), elementFromPoint: () => onTop,
  body: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } } },
});
set('window', {
  addEventListener: (k, fn) => { (handlers[k] ??= new Set()).add(fn); }, removeEventListener: (k, fn) => handlers[k]?.delete(fn),
});
set('innerWidth', W); set('innerHeight', H);
const shaken = [];
set('navigator', { getGamepads: () => [{ vibrationActuator: { playEffect: (kind, how) => { shaken.push(how.duration); return Promise.resolve(); } } }] });

const { buildChristmas } = await import('../src/ui/Christmas.js');
const { presentIsFull, shake } = await import('../src/ui/TreeSecret.js');
const { RocoinTools } = await import('../src/engine/RocoinTools.js');
const { AdminGift } = await import('../src/engine/AdminGift.js');
const { Rocoins } = await import('../src/engine/Rocoins.js');
const { Settings } = await import('../src/engine/Settings.js');

let failures = 0;
const check = (label, ok, note = '') => { console.log(`${ok ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  ${label}${note !== '' ? `  ${note}` : ''}`); if (!ok) failures++; };
const fire = (name, e) => { let stopped = false; const ev = { button: 0, pointerType: 'mouse', target: onTop, preventDefault() { stopped = true; }, ...e }; for (const fn of handlers[name] ?? []) fn(ev); return stopped; };

const sounds = [];
const audio = { tone: (f) => sounds.push(['tone', f]), noise: () => sounds.push(['noise']), thud: () => sounds.push(['thud']) };
let xmas; let secret; let got;
function start(w = 1280, h = 720) {
  W = w; H = h; set('innerWidth', w); set('innerHeight', h);
  xmas?.dispose();
  const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 100);
  xmas = buildChristmas(new THREE.Scene(), camera, audio);
  xmas.setVisible(true);
  secret = xmas.secret; got = []; sounds.length = shaken.length = 0; onTop = null;
  secret.onPresent = (p) => got.push(p);
}
const run = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { clock += 1000 / 60; xmas.update(1 / 60, clock / 1000); } };
/** Where a tree's middle is on the screen, in pixels. */
const spot = (c) => {
  const h = 9 * Math.tan(THREE.MathUtils.degToRad(55 / 2)); const w = h * (W / H);
  return { x: ((c.holder.position.x / w) * 0.5 + 0.5) * W, y: (0.5 - ((c.holder.position.y + 1.6 * c.scale) / h) * 0.5) * H };
};
/** Picks up the left tree with the mouse and carries it to the right. */
function carry(px = 460, up = 60) {
  const s = spot(secret.trees[0]);
  fire('pointermove', { clientX: s.x, clientY: s.y });
  fire('pointerdown', { clientX: s.x, clientY: s.y });
  for (let i = 1; i <= 10; i++) { fire('pointermove', { clientX: s.x + (px * i) / 10, clientY: s.y - (up * i) / 10 }); run(0.04); }
  return s;
}
const letGo = () => fire('pointerup', {});
const lock = () => { RocoinTools.setInfinite(false); RocoinTools.lock(); };

// ---------- a new player finds it ----------
start();
RocoinTools.onLock = () => secret.refill();
let s = spot(secret.trees[0]);
check('the mouse is on the left tree', secret.touches(s.x, s.y) && !secret.touches(W / 2, 40));
run(1);
check('nothing gives the present away before the tree moves', secret.state === 'hidden' && !secret.present.g.visible);
s = carry(70, 0);
check('moved a little: it shows, closed and still', secret.state === 'there' && secret.present.g.visible && secret.present.lid.position.x === 0 && got.length === 0);
for (let i = 1; i <= 10; i++) { fire('pointermove', { clientX: s.x + 70 + 39 * i, clientY: s.y - 6 * i }); run(0.04); }
check('moved away: it rumbles', secret.state === 'rumble' && secret.busy(), secret.state);
const still = secret.trees[0].home.x; let wobble = 0;
for (let i = 0; i < 80; i++) { run(1 / 60); wobble = Math.max(wobble, Math.abs(secret.present.g.position.x - still * ((9 + 0.7 * secret.trees[0].scale) / 9))); }
check('it really shakes, you hear it and the controller feels it', wobble > 0.03 && sounds.filter(([k]) => k === 'noise').length >= 10 && shaken.length === 2, `${wobble.toFixed(3)} ${shaken}`);
check('nothing comes out while it rumbles', got.length === 0);
run(0.6);
check('it opens and Admin comes out, once', secret.state === 'open' && got.length === 1 && got[0].ok && got[0].text === 'Admin', JSON.stringify(got));
check('at the spot where the present is', got[0].x > 0 && got[0].x < W * 0.35 && got[0].y > H * 0.4 && got[0].y < H, `${Math.round(got[0].x)},${Math.round(got[0].y)}`);
check('admin is unlocked, without the password', RocoinTools.isUnlocked() && !RocoinTools.knowsPassword());
letGo(); run(4);
const tree = secret.trees[0];
check('let go: the tree is back on the ground, where you left it', tree.off.y === 0 && tree.off.x > 2 && !classes.has('tree-held'), `${tree.off.x.toFixed(2)},${tree.off.y}`);
check('the light and the sparks are over, the lid lies beside the box', !secret.present.beam.visible && !secret.present.sparks.visible && secret.present.lid.position.x > 1);
check('and only the once', got.length === 1);

// ---------- you already have admin ----------
for (const [who, prepare] of [['admin from the present', () => {}], ['admin with the password', () => { lock(); Settings.set('rocoinToolsUnlocked', true); }]]) {
  prepare(); start(); RocoinTools.onLock = () => secret.refill();
  carry(); letGo();
  let rumbled = false;
  for (let i = 0; i < 180; i++) { run(1 / 60); rumbled ||= secret.state === 'rumble'; }
  check(`${who}: the present is there, open and empty, and does not rumble`, secret.state === 'empty' && secret.present.g.visible && !rumbled && secret.present.lid.position.x > 1 && got.length === 0 && shaken.length === 0, secret.state);
  const h = spot({ holder: { position: { x: secret.trees[0].home.x, y: secret.trees[0].home.y - 0.9 * secret.trees[0].scale } }, scale: secret.trees[0].scale });
  fire('pointerdown', { clientX: h.x, clientY: h.y }); letGo();
  check(`${who}: clicking it says so`, got.length === 1 && !got[0].ok && got[0].text === 'Empty! You already have Admin', JSON.stringify(got[0]?.text));
}
lock(); run(2);
check('admin locked again: the tree hops back in front of the present', secret.state === 'hidden' && secret.trees[0].off.x === 0 && !secret.present.g.visible, `${secret.trees[0].off.x}`);
got.length = 0; carry(); letGo(); run(2.2);
check('and there is something in it again', secret.state === 'open' && got.length === 1 && got[0].ok);

// ---------- a finger, a controller ----------
lock(); start();
s = spot(secret.trees[0]);
check('a finger on the tree does not scroll the page, beside it it does', fire('touchstart', { touches: [{ clientX: s.x, clientY: s.y }] }) && !fire('touchstart', { touches: [{ clientX: W / 2, clientY: 60 }] }));
fire('pointerdown', { clientX: s.x, clientY: s.y, pointerType: 'touch' });
for (let i = 1; i <= 10; i++) { fire('pointermove', { clientX: s.x + 46 * i, clientY: s.y, pointerType: 'touch' }); run(0.04); }
fire('pointerup', { pointerType: 'touch' }); run(2.2);
check('a finger can move it', secret.state === 'open' && got[0]?.ok, secret.state);

lock(); start();
s = spot(secret.trees[0]);
check('controller: the cursor on the tree', secret.pad(s.x, s.y, false) === 1 && secret.pad(W / 2, 60, false) === 0);
secret.pad(W / 2, 60, true);
check('controller: sliding onto it with A already down does not grab it', secret.pad(s.x, s.y, true) === 1 && !secret.held);
secret.pad(s.x, s.y, false);
check('controller: hold A on the tree', secret.pad(s.x, s.y, true) === 2 && secret.held === secret.trees[0]);
for (let i = 1; i <= 10; i++) { secret.pad(s.x + 46 * i, s.y - 5 * i, true); run(0.04); }
check('controller: it moves with the stick', secret.trees[0].off.x > 2);
secret.pad(s.x + 460, s.y - 50, false); run(2.4);
check('controller: let go of A, and the present opens', !secret.held && got[0]?.ok && shaken.length === 2, `${secret.state} ${shaken}`);

// ---------- what is in the way, and when the menu waits ----------
lock(); start();
s = spot(secret.trees[0]);
onTop = { matches: () => false };
fire('pointerdown', { clientX: s.x, clientY: s.y });
check('a game tile over the tree: the tile gets the click', !secret.held && !secret.touches(s.x, s.y) && secret.pad(s.x, s.y, false) === 0);
onTop = null;
fire('pointermove', { clientX: s.x, clientY: s.y });
check('the menu waits while the mouse is on the tree', secret.busy());
clock += 9000;
check('but not for ever', !secret.busy());
check('looking back gives a few seconds to take hold of it', secret.busy(clock - 2000) && !secret.busy(clock - 9000));
fire('pointermove', { clientX: W / 2, clientY: 60 });
check('nor when the mouse is somewhere else', !secret.busy());
secret.paused = true;
check('while the plane brings the menu, the trees cannot be moved', !secret.touches(s.x, s.y));

for (const [w, h] of [[390, 844], [844, 390], [1024, 768], [1920, 1080], [3440, 1440]]) {
  lock(); start(w, h);
  s = spot(secret.trees[0]);
  const ok = secret.touches(s.x, s.y);
  carry(w * 0.45, 0); letGo(); run(2.4);
  check(`${w} x ${h}: it can be found`, ok && got[0]?.ok && Math.abs(secret.trees[0].holder.position.x) < 9 * Math.tan(THREE.MathUtils.degToRad(27.5)) * (w / h), secret.state);
}

// ---------- parental controls ----------
lock(); start();
window.MimiParental = { enabled: () => true, gameBlocked: () => false, keepInside: () => false };
carry(); letGo(); run(2.4);
check('parental controls on: no admin, ask a grown-up', got.length === 1 && !got[0].ok && /grown-up/.test(got[0].text) && !RocoinTools.isUnlocked(), got[0]?.text);
delete window.MimiParental;

// ---------- it ends with Christmas ----------
lock();
check('there is something in it from 1 December to 6 January', ['2026-12-01', '2026-12-30', '2027-01-06'].every((d) => presentIsFull(new RealDate(`${d}T12:00:00`))) && ['2026-11-30', '2027-01-07', '2026-07-01'].every((d) => !presentIsFull(new RealDate(`${d}T12:00:00`))));
today = '2026-07-01T12:00:00'; start(); carry(); letGo(); run(2.4);
check('trees shown in July with ?season=christmas: nothing in it', secret.state === 'empty' && !RocoinTools.isUnlocked() && got.length === 0);
today = '2026-12-20T15:00:00';
AdminGift.open(); RocoinTools.setInfinite(true);
check('with the present you can switch on infinite Rocoins', Rocoins.balance() === Infinity);
today = '2027-01-06T23:00:00';
check('still admin on 6 January', RocoinTools.isUnlocked() && !RocoinTools.endOfChristmas() && Rocoins.balance() === Infinity);
today = '2027-01-07T00:10:00';
check('on 7 January it is over, and so are the infinite Rocoins', !RocoinTools.isUnlocked() && RocoinTools.endOfChristmas() && Rocoins.balance() !== Infinity);
check('which happens once', !RocoinTools.endOfChristmas());
today = '2027-12-10T12:00:00';
check('next Christmas there is a new one', !RocoinTools.isUnlocked() && presentIsFull());
Settings.set('rocoinToolsUnlocked', true); RocoinTools.setInfinite(true);
today = '2028-01-20T12:00:00';
check('with the password nothing ends', RocoinTools.isUnlocked() && !RocoinTools.endOfChristmas() && Rocoins.balance() === Infinity);

check('the shake: a little try, a pause, then properly', shake(0.2) > 0 && shake(0.6) === 0 && shake(1.2) > shake(0.2) && shake(5) === 0);
xmas.dispose();
check('leaving the menu lets go of everything', Object.values(handlers).every((h) => h.size === 0) && !classes.has('tree-held') && !classes.has('tree-hover'));

console.log(failures ? `\n${failures} failed` : '\nAll good');
process.exit(failures ? 1 : 0);
