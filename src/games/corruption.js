import { Game } from '../engine/Game.js';
import { sky, clamp, rand, randInt } from '../engine/utils.js';
import { buildBackdrop } from '../ui/Backdrop.js';
import { CATALOG, ALL_TAGS, TARGET } from './catalog.js';
import { CHANGELOG } from '../changelog.js';

/**
 * Corruption: a sandbox for wrecking a COPY of the arcade.
 *
 * The menu you see is built here from the game list and the real menu's own styles, so it looks
 * the same, but it is a separate, lifeless copy: its buttons do nothing, it reads none of the arcade's
 * saves, scores, settings or wallet, and it writes nothing. Whatever you corrupt is gone when you
 * close the game. The corruption panel (right side) is the control room.
 */

const GLITCH = ['#ff2bd6', '#39ff88', '#05060a', '#ff3030', '#00e5ff', '#ffe14a'];
const NOISE = '▓▒░█#@%&?0123456789!<>/\\';
const ZALGO = ['̀', '́', '̂', '̈', '̖', '̛', '̴', '̷'];
const DEFAULT_COLS = 6;

/** Every effect the panel can switch on. `on` is what the copy starts with. */
export const EFFECTS = [
  { id: 'colours', label: 'Colour glitch', on: true },
  { id: 'scramble', label: 'Scramble names', on: true },
  { id: 'wobble', label: 'Wobble and tilt', on: true },
  { id: 'melt', label: 'Melt', on: true },
  { id: 'static', label: 'TV static', on: false },
  { id: 'flip', label: 'Flip upside down', on: false },
  { id: 'blackout', label: 'Blackout', on: false },
  { id: 'bars', label: 'Tearing bars', on: false },
];

export function glitchText(text, c, rng = Math.random) {
  if (c <= 0.02) return text;
  let out = '';
  for (const ch of text) {
    if (ch === ' ') { out += ch; continue; }
    const r = rng();
    if (r < c * 0.55) out += NOISE[Math.floor(rng() * NOISE.length)];
    else if (c > 0.6 && r < c * 0.8) out += ch + ZALGO[Math.floor(rng() * ZALGO.length)] + ZALGO[Math.floor(rng() * ZALGO.length)];
    else out += ch;
  }
  return out;
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CSS = `
<style>
  #hud { z-index: 0; }   /* its own layer, so the start and pause cards (in #ui) always stay on top of this copy */
  .hud-bar { z-index: 40; }
  .cp-menu { pointer-events: auto; z-index: 1; padding-right: 262px; }
  .cp-menu.cp-wide { padding-right: 0; }
  .cp-menu button, .cp-menu input { cursor: default; }
  .cp-menu .tile { cursor: crosshair; overflow: hidden; }
  .cp-static { position:absolute; inset:0; pointer-events:none; mix-blend-mode:screen; border-radius:inherit; }
  .cp-fx { position:absolute; inset:0; pointer-events:none; z-index:3; overflow:hidden; }
  .cp-bar { position:absolute; left:0; right:0; height:12px; opacity:0; mix-blend-mode:screen; }
  .cp-box { position:absolute; right:12px; top:62px; width:236px; max-height:calc(100% - 80px); overflow:auto; pointer-events:auto;
    background:rgba(8,10,20,.93); border:1px solid #ff2bd6; border-radius:10px; padding:10px 12px; color:#e8ecff;
    font:12px/1.35 ui-monospace,Consolas,monospace; box-shadow:0 0 22px rgba(255,43,214,.35); z-index:6; }
  .cp-box h3 { margin:0 0 2px; font-size:13px; letter-spacing:.14em; color:#ff2bd6; }
  .cp-safe { color:#39ff88; font-size:11px; margin-bottom:8px; }
  .cp-box label { display:flex; align-items:center; gap:7px; margin:3px 0; cursor:pointer; }
  .cp-box input[type=range] { width:100%; accent-color:#ff2bd6; }
  .cp-row { display:flex; gap:6px; flex-wrap:wrap; margin:6px 0; }
  .cp-box button { background:#1b1f38; color:#e8ecff; border:1px solid #4a3d7a; border-radius:6px; padding:5px 8px; font:inherit; cursor:pointer; }
  .cp-box button:hover { border-color:#ff2bd6; }
  .cp-box button.cp-danger { background:#4a0f2a; border-color:#ff3030; }
  .cp-box button.on { background:#ff2bd6; color:#0b0e17; border-color:#ff2bd6; }
  .cp-sub { margin:9px 0 3px; color:#8f98c8; text-transform:uppercase; font-size:10px; letter-spacing:.12em; }
  .cp-log { height:70px; overflow:hidden; background:#05060a; border-radius:6px; padding:4px 6px; color:#39ff88; font-size:11px; white-space:pre-line; }
  .cp-mini { position:absolute; right:12px; top:62px; pointer-events:auto; z-index:6; }
  .cp-crash { position:absolute; inset:0; background:#0a2a8a; color:#fff; pointer-events:auto; z-index:20; display:flex; flex-direction:column;
    align-items:center; justify-content:center; text-align:center; font:16px/1.5 ui-monospace,Consolas,monospace; padding:30px; cursor:pointer; }
  .cp-crash b { font-size:46px; display:block; margin-bottom:8px; }
</style>`;

/** The copy of the menu: the real menu's markup and classes, with nothing wired up. */
function menuHtml() {
  const taglineText = CATALOG.length > TARGET ? `${TARGET} games + ${CATALOG.length - TARGET} bonus` : `${CATALOG.length} of ${TARGET} built`;
  const tiles = CATALOG.map((e, i) => `
        <button class="tile" data-i="${i}" type="button" tabindex="-1" style="animation-delay:-${(i * 0.37).toFixed(2)}s">
          <span class="num">#${String(e.n).padStart(3, '0')}</span>
          <span class="name">${esc(e.name)}</span>
          <span class="blurb">${esc(e.blurb)}</span>
          <span class="foot"><span class="tag">${esc(e.tags[0])}</span></span>
        </button>`).join('');
  return `
    <div class="menu cp-menu" data-cp="menu">
      <div class="menu-head">
        <h1><span class="red">100</span> <span class="blue">Mimi</span> <span class="red">Games</span></h1>
        <p>${taglineText} &middot; every one rendered in 3D</p>
        <div class="showcase">
          <video class="trailer" controls preload="none" poster="trailer-poster.jpg"></video>
          <div class="whats-new">
            <h2>What's new</h2>
            <ul>${CHANGELOG.map((c) => `<li><strong>${esc(c.title)}</strong><span>${esc(c.detail)}</span></li>`).join('')}</ul>
          </div>
        </div>
        <div class="menu-tools">
          <input type="search" readonly tabindex="-1" placeholder="Search, or say what you feel like: relaxing, racing, like Tetra Drop…" aria-label="Find a game" />
          <button class="surprise-btn" type="button" tabindex="-1">&#127922; Surprise me</button>
          <button class="settings-btn" type="button" tabindex="-1"><span class="gear" aria-hidden="true">&#9881;</span>Settings</button>
          <button class="coins-btn" type="button" tabindex="-1"><span class="rc-coin" aria-hidden="true"></span><span class="coins-n">0</span></button>
          <button class="install-btn" type="button" tabindex="-1"><span aria-hidden="true">&#11015;</span><span>Get the app</span></button>
          <button class="switch-btn" type="button" tabindex="-1"><span aria-hidden="true">&#8644;</span><span>Switch to 51 Mimi Games</span></button>
          <button class="bug-btn" type="button" tabindex="-1"><span aria-hidden="true">&#128030;</span><span>Report a bug</span></button>
          <button class="account-btn" type="button" tabindex="-1"><span class="acct-icon" aria-hidden="true">&#128100;</span><span class="acct-label">Sign in</span></button>
        </div>
        <div class="chips">${['All', ...ALL_TAGS].map((t, k) => `<button class="chip${k === 0 ? ' on' : ''}" type="button" tabindex="-1">${esc(t)}</button>`).join('')}</div>
      </div>
      <div class="grid">${tiles}</div>
    </div>
    <div class="cp-fx" data-cp="fx">${'<div class="cp-bar"></div>'.repeat(6)}</div>`;
}

function panelHtml() {
  return `
  <div class="cp-box" data-cp="box">
    <h3>CORRUPTION PANEL</h3>
    <div class="cp-safe">Copy only. The real arcade can't be touched from here.</div>
    <div class="cp-sub">Corruption level <span data-cp="levelText">0%</span></div>
    <input type="range" min="0" max="100" value="0" data-cp="level">
    <div class="cp-sub">Click does</div>
    <div class="cp-row">
      <button type="button" data-act="tool-corrupt" class="on">Corrupt</button>
      <button type="button" data-act="tool-repair">Repair</button>
    </div>
    <div class="cp-sub">Effects</div>
    ${EFFECTS.map((e) => `<label><input type="checkbox" data-fx="${e.id}"${e.on ? ' checked' : ''}> ${e.label}</label>`).join('')}
    <div class="cp-sub">Spread</div>
    <label><input type="checkbox" data-cp="spread"> Corruption spreads on its own</label>
    <input type="range" min="1" max="10" value="4" data-cp="speed">
    <div class="cp-sub">Actions</div>
    <div class="cp-row">
      <button type="button" data-act="random">Corrupt one</button>
      <button type="button" data-act="burst">Burst</button>
      <button type="button" data-act="all" class="cp-danger">Corrupt all</button>
      <button type="button" data-act="repair">Repair all</button>
      <button type="button" data-act="crash" class="cp-danger">Crash it</button>
    </div>
    <div class="cp-sub">Log</div>
    <div class="cp-log" data-cp="log"></div>
    <div class="cp-row"><button type="button" data-act="hide">Hide panel (C)</button></div>
  </div>
  <button type="button" class="cp-mini" data-act="show" hidden>Corruption panel (C)</button>`;
}

/** A silent stand-in for the arcade's sound, so the copied backdrop never plays anything. */
const SILENT = new Proxy({}, { get: () => () => {} });

export default class Corruption extends Game {
  start() {
    // ----- state (all in memory only) -----
    this.fx = Object.fromEntries(EFFECTS.map((e) => [e.id, e.on]));
    this.level = 0;
    this.spread = false;
    this.speed = 4;
    this.tool = 'corrupt';
    this.spreadClock = 0;
    this.textClock = 0;
    this.colsClock = 0;
    this.crashed = false;
    this.panelVisible = true;
    this.logLines = [];
    this.cols = DEFAULT_COLS;
    this.headShown = 'clean';

    // ----- the arcade's own backdrop: the rainbow sky and the floating props -----
    this.backdrop = null;
    try {
      this.backdrop = buildBackdrop(this.ctx.size, SILENT);
      this.backdrop.setMusic?.(false);
      this.scene.background = this.backdrop.scene.background;
      this.scene.fog = this.backdrop.scene.fog;
      for (const child of [...this.backdrop.scene.children]) this.scene.add(child);
      this.useCamera(this.backdrop.camera);
    } catch (e) {
      console.error(e);
      this.backdrop = null;
      sky(this.scene, '#15305c', '#0b0e17', 120, 400);
    }

    // ----- the tiles: a model per game, and (in a browser) a copy of the real tile to show it -----
    this.panel = this.hud.panel?.(CSS + menuHtml() + panelHtml()) ?? null;
    const els = this.panel ? [...this.panel.querySelectorAll('.cp-menu .tile')] : [];
    this.tiles = CATALOG.map((e, i) => {
      const el = els[i] ?? null;
      return {
        i, c: i % this.cols, r: Math.floor(i / this.cols), name: e.name, blurb: e.blurb, tag: e.tags[0], num: `#${String(e.n).padStart(3, '0')}`,
        el,
        nodes: el ? { num: el.querySelector('.num'), name: el.querySelector('.name'), blurb: el.querySelector('.blurb'), tag: el.querySelector('.tag') } : null,
        cur: 0,                      // how corrupted it looks right now, 0..1
        goal: 0,                     // what the player asked for (click, burst, spread)
        thr: Math.random() * 0.85,   // where the level slider reaches this tile
        seed: Math.random() * 100,
        colour: GLITCH[0],
        pose: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
        dirty: false,
        staticEl: null,
      };
    });
    this.menuEl = this.$('[data-cp=menu]');
    this.bars = this.panel ? [...this.panel.querySelectorAll('.cp-bar')] : [];
    this.collectHeadText();

    this.bindPanel();
    this.hud.hint('Click a tile to corrupt it (Shift-click repairs) · C hides the panel · Space corrupts a random tile');
    this.log(`copy of the arcade loaded: ${this.tiles.length} clean tiles`);
    this.refreshPanel();
  }

  // ------------------------------------------------------------------ panel

  bindPanel() {
    const p = this.panel;
    if (!p) return;
    // The arcade reads clicks on the whole window, so keep everything here off it.
    this.onPanelDown = (e) => e.stopPropagation();
    this.onPanelClick = (e) => {
      const b = e.target.closest?.('[data-act]');
      if (b) { this.act(b.dataset.act); return; }
      const tileEl = e.target.closest?.('.cp-menu .tile');
      if (tileEl) { this.pokeTile(this.tiles[Number(tileEl.dataset.i)], e.shiftKey); return; }
      if (e.target.closest?.('.cp-menu button')) e.preventDefault();   // the copy's other buttons do nothing
    };
    this.onPanelInput = (e) => {
      const t = e.target;
      if (t.dataset?.fx) this.setEffect(t.dataset.fx, t.checked);
      else if (t.dataset?.cp === 'level') this.setLevel(Number(t.value) / 100);
      else if (t.dataset?.cp === 'spread') { this.spread = t.checked; this.log(this.spread ? 'spreading: ON' : 'spreading: off'); }
      else if (t.dataset?.cp === 'speed') this.speed = Number(t.value);
    };
    p.addEventListener('pointerdown', this.onPanelDown);
    p.addEventListener('click', this.onPanelClick);
    p.addEventListener('input', this.onPanelInput);
  }

  $(sel) { return this.panel?.querySelector(sel) ?? null; }

  refreshPanel() {
    if (!this.panel) return;
    const lt = this.$('[data-cp=levelText]');
    if (lt) lt.textContent = `${Math.round(this.level * 100)}%`;
    this.panel.querySelectorAll('[data-act^=tool-]').forEach((b) => b.classList.toggle('on', b.dataset.act === `tool-${this.tool}`));
    const log = this.$('[data-cp=log]');
    if (log) log.textContent = this.logLines.join('\n');
  }

  log(line) {
    this.logLines.push(`> ${line}`);
    if (this.logLines.length > 5) this.logLines.shift();
    this.refreshPanel();
  }

  /** Everything a panel button can do — public so tests drive it the same way. */
  act(name) {
    switch (name) {
      case 'tool-corrupt': this.tool = 'corrupt'; break;
      case 'tool-repair': this.tool = 'repair'; break;
      case 'random': this.corruptRandom(1); break;
      case 'burst': this.corruptRandom(8); break;
      case 'all': this.corruptAll(); break;
      case 'repair': this.repairAll(); break;
      case 'crash': this.crash(); break;
      case 'hide': this.setPanelVisible(false); break;
      case 'show': this.setPanelVisible(true); break;
      default: return;
    }
    this.refreshPanel();
  }

  setPanelVisible(on) {
    this.panelVisible = on;
    const box = this.$('[data-cp=box]');
    const mini = this.$('.cp-mini');
    if (box) box.hidden = !on;
    if (mini) mini.hidden = on;
    this.menuEl?.classList.toggle('cp-wide', !on);
  }

  setEffect(id, on) {
    if (!(id in this.fx)) return;
    this.fx[id] = !!on;
    this.log(`${id}: ${on ? 'ON' : 'off'}`);
  }

  setLevel(v) {
    this.level = clamp(v, 0, 1);
    if (this.panel) {
      const s = this.$('[data-cp=level]');
      if (s && Number(s.value) !== Math.round(this.level * 100)) s.value = String(Math.round(this.level * 100));
    }
    this.refreshPanel();
  }

  // ------------------------------------------------------------ corruption

  corruptTile(tile, amount = 1) {
    tile.goal = clamp(Math.max(tile.goal, amount), 0, 1);
    this.audio.tone?.(rand(90, 260), 0.05, { type: 'sawtooth', gain: 0.05 });
  }

  repairTile(tile) {
    tile.goal = 0;
    tile.thr = 2;          // the level slider can't re-corrupt a tile you fixed by hand
    this.audio.tone?.(620, 0.06, { type: 'sine', gain: 0.05 });
  }

  corruptRandom(n) {
    const clean = this.tiles.filter((t) => t.goal < 1);
    for (let k = 0; k < n && clean.length; k++) {
      const t = clean.splice(randInt(0, clean.length - 1), 1)[0];
      this.corruptTile(t);
      if (n === 1) this.log(`${t.name} corrupted`);
    }
    if (n > 1) this.log(`burst: ${n} tiles corrupted`);
  }

  corruptAll() {
    for (const t of this.tiles) this.corruptTile(t);
    this.log('everything corrupted');
  }

  repairAll() {
    for (const t of this.tiles) { t.goal = 0; t.thr = Math.random() * 0.85; }   // a clean copy: the slider works on every tile again
    this.level = 0;
    const s = this.$('[data-cp=level]');
    if (s) s.value = '0';
    this.log('copy restored');
    this.refreshPanel();
  }

  /** The fake blue screen. It only covers the game; clicking or pressing a key reboots it. */
  crash() {
    if (this.crashed) return;
    this.crashed = true;
    this.log('the copy has crashed');
    this.audio.boom?.();
    if (!this.panel) return;
    const div = document.createElement('div');
    div.className = 'cp-crash';
    div.innerHTML = '<div><b>:(</b>The copy of the arcade ran into a problem.<br>'
      + 'Only this copy crashed. The real 100 Mimi Games is fine.<br><br>'
      + 'CORRUPTION_PANEL_WENT_TOO_FAR<br><br>Click anywhere to reboot the copy.</div>';
    div.addEventListener('click', () => this.reboot());
    this.panel.appendChild(div);
    this.crashEl = div;
  }

  reboot() {
    this.crashed = false;
    this.crashEl?.remove();
    this.crashEl = null;
    this.repairAll();
    this.log('rebooted: clean copy');
  }

  /** The number of tiles that are clearly broken, and the average. */
  stats() {
    const broken = this.tiles.filter((t) => t.cur > 0.5).length;
    const avg = this.tiles.reduce((s, t) => s + t.cur, 0) / this.tiles.length;
    return { broken, avg };
  }

  /** Tiles that touch this one in the grid (left, right, above, below). */
  neighbours(t) {
    return this.tiles.filter((o) => (o.r === t.r && Math.abs(o.c - t.c) === 1) || (o.c === t.c && Math.abs(o.r - t.r) === 1));
  }

  // ------------------------------------------------------------------ frame

  update(dt) {
    if (this.input.hit('KeyC')) this.setPanelVisible(!this.panelVisible);
    if (this.input.hit('Space')) this.corruptRandom(1);
    if (this.input.hit('Backspace', 'KeyR')) this.repairAll();
    if (this.crashed && this.input.hit('Enter', 'Escape')) this.reboot();

    this.backdrop?.update(dt);
    this.measureCols(dt);
    this.runSpread(dt);

    let avg = 0;
    for (const t of this.tiles) {
      const goal = Math.max(t.goal, this.level > t.thr ? clamp((this.level - t.thr) * 8, 0.35, 1) : 0);
      // Corruption creeps in; repair snaps back faster.
      const rate = goal > t.cur ? 0.9 : 2.5;
      t.cur += clamp(goal - t.cur, -rate * dt, rate * dt);
      avg += t.cur;
      this.animate(t);
    }
    avg /= this.tiles.length;

    this.textClock += dt;
    if (this.textClock > 0.12) {
      this.textClock = 0;
      for (const t of this.tiles) this.refreshLook(t);
      this.corruptHead(avg);
    }
    this.animateBars(avg);

    // The whole page shakes a little once a lot is corrupted.
    if (this.menuEl) {
      const shake = this.fx.wobble ? avg * 5 : 0;
      this.menuEl.style.translate = shake > 0.05 ? `${rand(-shake, shake).toFixed(1)}px ${rand(-shake, shake).toFixed(1)}px` : '';
    }

    const s = this.stats();
    this.hud.stat('Broken', `${s.broken} / ${this.tiles.length}`);
    this.hud.stat('Corruption', `${Math.round(avg * 100)}%`, avg > 0.7);
  }

  /** How many tiles fit in a row at this window size (the real grid reflows), so "touching" stays right. */
  measureCols(dt) {
    this.colsClock += dt;
    if (this.colsClock < 1 || !this.tiles[0]?.el) return;
    this.colsClock = 0;
    const top = this.tiles[0].el.offsetTop;
    let n = 0;
    for (const t of this.tiles) { if (t.el.offsetTop !== top) break; n++; }
    if (n > 0 && n !== this.cols) {
      this.cols = n;
      for (const t of this.tiles) { t.c = t.i % n; t.r = Math.floor(t.i / n); }
    }
  }

  /** What clicking a tile does: the chosen tool, or the opposite while Shift is held. */
  pokeTile(tile, invert = false) {
    if (!tile || this.crashed) return;
    const repair = (this.tool === 'repair') !== invert;
    if (repair) { this.repairTile(tile); this.log(`${tile.name} repaired`); } else { this.corruptTile(tile); this.log(`${tile.name} corrupted`); }
  }

  /** Corruption that spreads: fully broken tiles infect a neighbour now and then. */
  runSpread(dt) {
    if (!this.spread) return;
    this.spreadClock += dt;
    const every = 1.4 / this.speed;
    if (this.spreadClock < every) return;
    this.spreadClock = 0;
    const sick = this.tiles.filter((t) => t.cur > 0.8);
    if (!sick.length) return;
    const from = sick[randInt(0, sick.length - 1)];
    const near = this.neighbours(from).filter((t) => t.goal < 1);
    if (near.length) this.corruptTile(near[randInt(0, near.length - 1)]);
  }

  /** The pose of a tile (jitter, tilt, melt, flip) — kept as numbers so it can be checked, then put on the page. */
  animate(t) {
    const c = t.cur;
    const p = t.pose;
    if (c < 0.01) {
      if (t.dirty) { p.x = 0; p.y = 0; p.rot = 0; p.sx = 1; p.sy = 1; this.applyPose(t); this.clearLook(t); t.dirty = false; }
      return;
    }
    t.dirty = true;
    const wob = this.fx.wobble ? c : 0;
    const melt = this.fx.melt ? c : 0;
    p.x = wob * (rand(-7, 7) + Math.sin(this.time * 9 + t.seed) * 4);
    p.y = wob * rand(-5, 5) + melt * 26;
    p.rot = wob * Math.sin(this.time * 4 + t.seed) * 0.16 + (this.fx.flip && c > 0.5 ? Math.PI : 0);
    p.sx = 1 + wob * rand(-0.05, 0.05);
    p.sy = 1 - melt * 0.5 + wob * rand(-0.04, 0.04);
    this.applyPose(t);
  }

  applyPose(t) {
    if (!t.el) return;
    const p = t.pose;
    // The independent transform properties stack on the tile's own turning animation instead of replacing it.
    t.el.style.translate = p.x || p.y ? `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px` : '';
    t.el.style.rotate = p.rot ? `${p.rot.toFixed(3)}rad` : '';
    t.el.style.scale = p.sx !== 1 || p.sy !== 1 ? `${p.sx.toFixed(3)} ${p.sy.toFixed(3)}` : '';
  }

  /** Re-draws a tile's text and colours; clean tiles are only touched once, when they heal. */
  refreshLook(t) {
    if (!t.el || !t.dirty) return;
    const c = t.cur;
    const n = t.nodes;
    const scr = (s, k = 1) => (this.fx.scramble ? glitchText(s, c * k) : s);
    n.num.textContent = scr(t.num);
    n.name.textContent = scr(t.name);
    n.blurb.textContent = scr(t.blurb, 0.8);
    n.tag.textContent = scr(t.tag);

    const blackout = this.fx.blackout && c > 0.6;
    if (this.fx.colours && Math.random() < 0.25 + c * 0.5) t.colour = GLITCH[randInt(0, GLITCH.length - 1)];
    const glitchy = this.fx.colours && c > 0.2;
    t.el.style.background = blackout ? '#000' : glitchy ? `linear-gradient(160deg, ${t.colour}, #0a0a14)` : '';
    t.el.style.borderColor = glitchy ? t.colour : '';
    for (const k of Object.keys(n)) n[k].style.opacity = blackout && c > 0.8 ? '0' : '';

    if (this.fx.static && c > 0.05) {
      if (!t.staticEl) { t.staticEl = document.createElement('i'); t.staticEl.className = 'cp-static'; t.el.appendChild(t.staticEl); }
      const a = randInt(2, 7); const b = a + randInt(3, 26);
      t.staticEl.style.backgroundImage = `repeating-linear-gradient(${randInt(0, 180)}deg, rgba(255,255,255,.75) 0 ${a}px, rgba(0,0,0,.6) ${a}px ${b}px)`;
      t.staticEl.style.opacity = String(Math.min(0.85, c * 0.9));
    } else if (t.staticEl) {
      t.staticEl.style.opacity = '0';
    }
  }

  /** Puts a healed tile back exactly as the real one looks. */
  clearLook(t) {
    if (!t.el) return;
    const n = t.nodes;
    n.num.textContent = t.num; n.name.textContent = t.name; n.blurb.textContent = t.blurb; n.tag.textContent = t.tag;
    t.el.style.background = ''; t.el.style.borderColor = '';
    for (const k of Object.keys(n)) n[k].style.opacity = '';
    if (t.staticEl) t.staticEl.style.opacity = '0';
  }

  /** Every piece of text in the menu's header (title, tagline, what's new, buttons, chips) so it can be scrambled too. */
  collectHeadText() {
    this.headText = [];
    const head = this.$('.menu-head');
    if (!head || typeof document.createTreeWalker !== 'function') return;
    const walker = document.createTreeWalker(head, 4);   // 4 = text nodes
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeValue.trim()) this.headText.push({ node: n, orig: n.nodeValue });
    }
    this.searchBox = head.querySelector('input');
    this.searchOrig = this.searchBox?.placeholder ?? '';
    this.titleSpans = [...head.querySelectorAll('h1 span')];
  }

  corruptHead(avg) {
    if (!this.headText?.length) return;
    if (avg < 0.03) {
      if (this.headShown === 'clean') return;
      this.headShown = 'clean';
      for (const h of this.headText) h.node.nodeValue = h.orig;
      if (this.searchBox) this.searchBox.placeholder = this.searchOrig;
      for (const s of this.titleSpans) s.style.color = '';
      return;
    }
    this.headShown = 'bad';
    if (this.fx.scramble) {
      for (const h of this.headText) h.node.nodeValue = glitchText(h.orig, avg * 0.8);
      if (this.searchBox) this.searchBox.placeholder = glitchText(this.searchOrig, avg * 0.8);
    }
    if (this.fx.colours && avg > 0.3) for (const s of this.titleSpans) s.style.color = Math.random() < avg * 0.5 ? GLITCH[randInt(0, GLITCH.length - 1)] : '';
  }

  animateBars(avg) {
    for (const bar of this.bars) {
      const on = this.fx.bars && avg > 0.03;
      if (!on) { bar.style.opacity = '0'; continue; }
      if (Math.random() < 0.08 + avg * 0.4) {
        bar.style.top = `${rand(8, 92).toFixed(1)}%`;
        bar.style.height = `${rand(4, 24 + avg * 60).toFixed(0)}px`;
        bar.style.background = GLITCH[randInt(0, GLITCH.length - 1)];
        bar.style.opacity = rand(0.25, 0.65).toFixed(2);
      } else {
        bar.style.opacity = String(Number(bar.style.opacity || 0) * 0.8);
      }
    }
  }

  dispose() {
    this.panel?.removeEventListener('pointerdown', this.onPanelDown);
    this.panel?.removeEventListener('click', this.onPanelClick);
    this.panel?.removeEventListener('input', this.onPanelInput);
    this.crashEl?.remove();
    try { this.backdrop?.dispose?.(); } catch (e) { console.error(e); }
  }
}
