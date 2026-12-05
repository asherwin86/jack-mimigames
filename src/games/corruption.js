import * as THREE from 'three';
import { Game } from '../engine/Game.js';
import { sky, clamp, rand, randInt } from '../engine/utils.js';
import { CATALOG } from './catalog.js';

/**
 * Corruption: a sandbox for wrecking a COPY of the arcade.
 *
 * The wall of tiles you see is drawn by this game from the game names alone. It is not
 * the real menu: nothing here reads or writes the arcade's saves, scores, settings or
 * wallet, and nothing is stored when you leave. Whatever you corrupt is gone when you
 * close the game. The corruption panel (right side) is the control room.
 */

const COLS = 5;
const ROWS = 4;
const TILE_W = 3.45;     // a real menu tile is 230 x 128 px: same shape here
const TILE_H = 1.92;
const GAP_X = 3.7;
const GAP_Y = 2.12;
const WALL_X = -1.9;     // the panel sits on the right, so the menu sits a little left
const GRID_TOP = 3.9;    // y of the first row of tiles
const GLITCH = ['#ff2bd6', '#39ff88', '#05060a', '#ff3030', '#00e5ff', '#ffe14a'];
const TAGLINE = '100 of 100 built · every one rendered in 3D';
const CHIPS = ['all', 'reflex', 'puzzle', 'sport', 'aim', 'racing'];
const NOISE = '▓▒░█#@%&?0123456789!<>/\\';
const ZALGO = ['̀', '́', '̂', '̈', '̖', '̛', '̴', '̷'];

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

const PANEL_CSS = `
<style>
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
  .cp-log { height:70px; overflow:hidden; background:#05060a; border-radius:6px; padding:4px 6px; color:#39ff88; font-size:11px; }
  .cp-mini { position:absolute; right:12px; top:62px; pointer-events:auto; z-index:6; }
  .cp-crash { position:absolute; inset:0; background:#0a2a8a; color:#fff; pointer-events:auto; z-index:20; display:flex; flex-direction:column;
    align-items:center; justify-content:center; text-align:center; font:16px/1.5 ui-monospace,Consolas,monospace; padding:30px; cursor:pointer; }
  .cp-crash b { font-size:46px; display:block; margin-bottom:8px; }
</style>`;

function panelHtml() {
  return `${PANEL_CSS}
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

function labelTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default class Corruption extends Game {
  start() {
    sky(this.scene, '#15305c', '#0b0e17', 120, 400);   // the arcade's dark blue backdrop
    this.camera.position.set(0, 3.2, 16.8);
    this.camera.lookAt(0, 3.2, 0);
    this.camHome = this.camera.position.clone();

    // ----- state (all in memory only) -----
    this.fx = Object.fromEntries(EFFECTS.map((e) => [e.id, e.on]));
    this.level = 0;
    this.spread = false;
    this.speed = 4;
    this.tool = 'corrupt';
    this.spreadClock = 0;
    this.textClock = 0;
    this.crashed = false;
    this.logLines = [];

    // ----- the copy of the arcade -----
    this.wall = new THREE.Group();
    this.wall.position.x = WALL_X;
    this.add(this.wall);

    const games = [...CATALOG].sort((a, b) => a.n - b.n).slice(0, COLS * ROWS);
    this.tiles = [];
    this.picks = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        const g = games[i];
        const group = new THREE.Group();
        const home = new THREE.Vector3((c - (COLS - 1) / 2) * GAP_X, GRID_TOP - r * GAP_Y, 0);
        group.position.copy(home);

        // One flat card carries the whole picture of the tile, like the real menu's tiles.
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 288;
        const tex = labelTexture(canvas);
        const card = new THREE.Mesh(
          new THREE.PlaneGeometry(TILE_W, TILE_H),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }),
        );
        group.add(card);

        const tile = {
          i, c, r, name: g?.name ?? `Game ${i + 1}`, blurb: g?.blurb ?? '', tag: g?.tags?.[0] ?? '', num: g?.n ?? i + 1,
          group, card, canvas, tex, home,
          cur: 0,                // how corrupted it looks right now, 0..1
          goal: 0,               // what the player asked for (click, burst, spread)
          thr: Math.random() * 0.85,   // where the level slider reaches this tile
          seed: Math.random() * 100,
          shown: null,
          colour: GLITCH[0],
        };
        card.userData.tile = tile;
        this.tiles.push(tile);
        this.picks.push(card);
        this.wall.add(group);
        this.redraw(tile, 0);
      }
    }

    // The title, turning around like the real one, then the tagline, search box and chips.
    this.bannerCanvas = document.createElement('canvas');
    this.bannerCanvas.width = 1024; this.bannerCanvas.height = 160;
    this.bannerTex = labelTexture(this.bannerCanvas);
    this.banner = new THREE.Mesh(new THREE.PlaneGeometry(10.24, 1.6), new THREE.MeshBasicMaterial({ map: this.bannerTex, transparent: true, side: THREE.DoubleSide }));
    this.banner.position.set(WALL_X, 8.5, 0);
    this.add(this.banner);
    this.bannerShown = null;
    this.drawBanner(0);

    this.toolsCanvas = document.createElement('canvas');
    this.toolsCanvas.width = 1600; this.toolsCanvas.height = 200;
    this.toolsTex = labelTexture(this.toolsCanvas);
    this.tools = new THREE.Mesh(new THREE.PlaneGeometry(16, 2), new THREE.MeshBasicMaterial({ map: this.toolsTex, transparent: true }));
    this.tools.position.set(WALL_X, 6.55, 0);
    this.add(this.tools);
    this.toolsShown = null;
    this.drawTools(0);

    // Tearing bars: thin strips that flash across the wall when "Tearing bars" is on.
    this.bars = [];
    for (let k = 0; k < 6; k++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.16), new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0 }));
      bar.position.set(WALL_X, 3, 0.5);
      this.bars.push(bar);
      this.add(bar);
    }

    // ----- the panel -----
    this.panel = this.hud.panel?.(panelHtml()) ?? null;
    this.bindPanel();
    this.hud.hint('Click a tile to corrupt it (Shift-click repairs) · C hides the panel · Space corrupts a random tile');
    this.log('copy of the arcade loaded: 20 clean tiles');
    this.refreshPanel();
  }

  // ------------------------------------------------------------------ panel

  bindPanel() {
    const p = this.panel;
    if (!p) return;
    this.onPanelClick = (e) => {
      const b = e.target.closest?.('[data-act]');
      if (!b) return;
      this.act(b.dataset.act);
    };
    this.onPanelInput = (e) => {
      const t = e.target;
      if (t.dataset?.fx) this.setEffect(t.dataset.fx, t.checked);
      else if (t.dataset?.cp === 'level') this.setLevel(Number(t.value) / 100);
      else if (t.dataset?.cp === 'spread') { this.spread = t.checked; this.log(this.spread ? 'spreading: ON' : 'spreading: off'); }
      else if (t.dataset?.cp === 'speed') this.speed = Number(t.value);
    };
    // The arcade reads clicks on the whole window, so keep the panel's own clicks off the wall behind it.
    this.onPanelDown = (e) => e.stopPropagation();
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
    if (log) log.style.whiteSpace = 'pre-line';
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

  /** The share of tiles that are clearly broken, and the average. */
  stats() {
    const broken = this.tiles.filter((t) => t.cur > 0.5).length;
    const avg = this.tiles.reduce((s, t) => s + t.cur, 0) / this.tiles.length;
    return { broken, avg };
  }

  // ------------------------------------------------------------------ frame

  update(dt) {
    if (this.input.hit('KeyC')) this.setPanelVisible(!(this.panelVisible ?? true));
    if (this.input.hit('Space')) this.corruptRandom(1);
    if (this.input.hit('Backspace', 'KeyR')) this.repairAll();
    if (this.crashed && (this.input.hit('Enter', 'Escape') || this.clickedNow())) this.reboot();

    if (this.clickedNow() && !this.crashed) this.clickWall();
    this.runSpread(dt);

    let avg = 0;
    for (const t of this.tiles) {
      const goal = Math.max(t.goal, this.level > t.thr ? clamp((this.level - t.thr) * 8, 0.35, 1) : 0);
      // Corruption creeps in; repair snaps back faster.
      const rate = goal > t.cur ? 0.9 : 2.5;
      t.cur += clamp(goal - t.cur, -rate * dt, rate * dt);
      avg += t.cur;
      this.animate(t, dt);
    }
    avg /= this.tiles.length;

    this.textClock += dt;
    const retext = this.textClock > 0.12;
    if (retext) {
      this.textClock = 0;
      for (const t of this.tiles) this.refreshText(t);
      this.drawBanner(avg);
      this.drawTools(avg);
    }
    // The title turns around, as the real one does.
    this.banner.rotation.y = (this.time / 6) * Math.PI * 2;

    this.animateBars(avg);

    // The whole screen shakes a little once a lot is corrupted.
    const shake = this.fx.wobble ? avg * 0.18 : 0;
    this.camera.position.set(this.camHome.x + rand(-shake, shake), this.camHome.y + rand(-shake, shake), this.camHome.z);

    const s = this.stats();
    this.hud.stat('Broken', `${s.broken} / ${this.tiles.length}`);
    this.hud.stat('Corruption', `${Math.round(avg * 100)}%`, avg > 0.7);
  }

  clickWall() {
    const hit = this.pickAt(this.picks);
    const tile = hit?.object?.userData?.tile;
    if (!tile) return;
    this.pokeTile(tile, this.input.key('ShiftLeft', 'ShiftRight'));
  }

  /** What clicking a tile does: the chosen tool, or the opposite while Shift is held. */
  pokeTile(tile, invert = false) {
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
    const near = this.tiles.filter((t) => t.goal < 1 && Math.abs(t.c - from.c) + Math.abs(t.r - from.r) === 1);
    if (near.length) this.corruptTile(near[randInt(0, near.length - 1)]);
  }

  animate(t, dt) {
    const c = t.cur;
    const g = t.group;
    // Every tile turns around all the time, each part-way through its turn (4 s a turn), like the real menu.
    const spin = ((this.time + t.i * 0.37) / 4) * Math.PI * 2;
    if (c < 0.01) {
      g.position.copy(t.home);
      g.rotation.set(0, spin, 0);
      g.scale.set(1, 1, 1);
      t.card.visible = true;
      return;
    }
    const wob = this.fx.wobble ? c : 0;
    const jx = wob * rand(-0.09, 0.09) + wob * Math.sin(this.time * 9 + t.seed) * 0.06;
    const jy = wob * rand(-0.06, 0.06);
    const melt = this.fx.melt ? c : 0;
    g.position.set(t.home.x + jx, t.home.y + jy - melt * 0.55, wob * rand(0, 0.4));
    g.rotation.z = wob * Math.sin(this.time * 4 + t.seed) * 0.28 + (this.fx.flip && c > 0.5 ? Math.PI : 0);
    g.rotation.x = this.fx.flip && c > 0.5 ? 0.0 : wob * Math.sin(this.time * 3 + t.seed) * 0.12;
    g.rotation.y = spin;
    g.scale.set(1 + wob * rand(-0.06, 0.06), 1 - melt * 0.55 + wob * rand(-0.05, 0.05), 1);
    t.card.visible = true;
  }

  /** Re-draws a tile's picture when its text or look changed. */
  refreshText(t) {
    const c = t.cur;
    // Only redraw when something changed: clean tiles are drawn once.
    if (c < 0.01 && t.shown === 'clean') return;
    if (this.fx.colours && Math.random() < 0.25 + c * 0.5) t.colour = GLITCH[randInt(0, GLITCH.length - 1)];
    this.redraw(t, c);
  }

  /** Paints a tile the way the real menu does: blue card, number, name, blurb and a tag. */
  redraw(t, c) {
    const ctx = t.canvas.getContext('2d');
    if (!ctx) return;
    const W = 512; const H = 288;
    const bad = c > 0.02;
    const blackout = this.fx.blackout && c > 0.6;
    const glitchy = bad && this.fx.colours;
    const scr = (str, k = 1) => (bad && this.fx.scramble ? glitchText(str, c * k) : str);

    ctx.clearRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, W * 0.55, H);
    if (blackout) { grad.addColorStop(0, '#000000'); grad.addColorStop(1, '#000000'); }
    else if (glitchy && c > 0.2) { grad.addColorStop(0, t.colour); grad.addColorStop(1, '#0a0a14'); }
    else { grad.addColorStop(0, '#1a5fa8'); grad.addColorStop(1, '#0b2c52'); }
    ctx.fillStyle = grad;
    roundRect(ctx, 3, 3, W - 6, H - 6, 34);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = glitchy && c > 0.2 ? t.colour : 'rgba(110,231,255,0.45)';
    ctx.stroke();

    if (!(blackout && c > 0.8)) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#8fc4ea';
      ctx.font = 'bold 24px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(scr(`#${String(t.num).padStart(3, '0')}`), 40, 62);
      ctx.fillStyle = '#e8ecf7';
      ctx.font = 'bold 40px system-ui, Segoe UI, Roboto, sans-serif';
      ctx.fillText(scr(t.name), 40, 112, W - 80);
      ctx.fillStyle = '#b3d2ee';
      ctx.font = '24px system-ui, Segoe UI, Roboto, sans-serif';
      wrapLines(ctx, scr(t.blurb, 0.8), W - 80, 3).forEach((l, k) => ctx.fillText(l, 40, 152 + k * 30));
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.font = '21px system-ui, Segoe UI, Roboto, sans-serif';
      const tag = scr(t.tag);
      const tw = ctx.measureText(tag).width + 22;
      roundRect(ctx, 40, H - 54, tw, 32, 9);
      ctx.stroke();
      ctx.fillStyle = '#b3d2ee';
      ctx.fillText(tag, 51, H - 31);
    }

    if (this.fx?.static && c > 0.05) {
      const n = Math.floor(c * 220);
      for (let k = 0; k < n; k++) {
        ctx.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#000000';
        ctx.fillRect(Math.random() * W, Math.random() * H, rand(3, 44), rand(2, 7));
      }
    }
    t.tex.needsUpdate = true;
    t.shown = bad ? null : 'clean';
  }

  /** "100 Mimi Games": red, blue, red — as on the real menu. */
  drawBanner(c) {
    const key = c > 0.03 ? `g${Math.random()}` : 'clean';
    if (key === 'clean' && this.bannerShown === 'clean') return;
    this.bannerShown = key;
    const ctx = this.bannerCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 1024, 160);
    ctx.textBaseline = 'middle';
    ctx.font = '800 96px system-ui, Segoe UI, Roboto, sans-serif';
    const parts = [['100', '#ff4554'], ['Mimi', '#00c3e3'], ['Games', '#ff4554']].map(([w, col]) => [c > 0.03 && this.fx.scramble ? glitchText(w, c) : w, c > 0.5 && this.fx.colours && Math.random() < 0.4 ? GLITCH[randInt(0, GLITCH.length - 1)] : col]);
    const gap = 26;
    const widths = parts.map(([w]) => ctx.measureText(w).width);
    let x = 512 - (widths.reduce((a, b) => a + b, 0) + gap * 2) / 2;
    parts.forEach(([w, col], k) => { ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.fillText(w, x, 82); x += widths[k] + gap; });
    this.bannerTex.needsUpdate = true;
  }

  /** The tagline, the search box and the category chips under the title. */
  drawTools(c) {
    const key = c > 0.03 ? `g${Math.random()}` : 'clean';
    if (key === 'clean' && this.toolsShown === 'clean') return;
    this.toolsShown = key;
    const ctx = this.toolsCanvas.getContext('2d');
    if (!ctx) return;
    const bad = c > 0.03 && this.fx.scramble;
    const scr = (str) => (bad ? glitchText(str, c) : str);
    ctx.clearRect(0, 0, 1600, 200);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8e9ab8';
    ctx.font = '28px system-ui, Segoe UI, Roboto, sans-serif';
    ctx.fillText(scr(TAGLINE), 800, 26);

    // search box, then Surprise me and Settings, then the coin button
    const pill = (x, y, w, h, label, { on = false, align = 'center' } = {}) => {
      ctx.fillStyle = on ? 'rgba(110,231,255,0.1)' : 'rgba(255,255,255,0.05)';
      roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = on ? '#6ee7ff' : 'rgba(255,255,255,0.14)'; ctx.stroke();
      ctx.fillStyle = on ? '#6ee7ff' : '#8e9ab8';
      ctx.textAlign = align;
      ctx.fillText(scr(label), align === 'left' ? x + 32 : x + w / 2, y + h / 2 + 2, w - 56);
    };
    ctx.font = '25px system-ui, Segoe UI, Roboto, sans-serif';
    pill(150, 58, 860, 58, 'Search, or say what you feel like: relaxing, racing, like Tetra Drop…', { align: 'left' });
    ctx.font = '600 25px system-ui, Segoe UI, Roboto, sans-serif';
    pill(1030, 58, 190, 58, 'Surprise me');
    pill(1240, 58, 150, 58, 'Settings');
    pill(1410, 58, 100, 58, '0');
    ctx.font = '600 23px system-ui, Segoe UI, Roboto, sans-serif';
    let x = 800 - (CHIPS.length * 150) / 2;
    CHIPS.forEach((label, k) => { pill(x + k * 150 + 6, 140, 138, 44, label, { on: k === 0 }); });
    this.toolsTex.needsUpdate = true;
  }

  animateBars(avg) {
    for (const bar of this.bars) {
      const on = this.fx.bars && avg > 0.03;
      if (!on) { bar.material.opacity = 0; continue; }
      if (Math.random() < 0.08 + avg * 0.4) {
        bar.position.y = rand(-2.5, 10);
        bar.scale.y = rand(0.4, 3 + avg * 4);
        bar.material.color.set(GLITCH[randInt(0, GLITCH.length - 1)]);
        bar.material.opacity = rand(0.25, 0.7);
      } else {
        bar.material.opacity *= 0.8;
      }
    }
  }

  dispose() {
    this.panel?.removeEventListener('pointerdown', this.onPanelDown);
    this.panel?.removeEventListener('click', this.onPanelClick);
    this.panel?.removeEventListener('input', this.onPanelInput);
    this.crashEl?.remove();
    for (const t of this.tiles ?? []) { t.tex.dispose(); t.card.material.dispose(); t.card.geometry.dispose(); }
    this.bannerTex?.dispose();
    this.toolsTex?.dispose();
  }
}

/** Splits text into at most `max` lines that fit `maxW`, ending the last one with an ellipsis if it was cut. */
function wrapLines(ctx, text, maxW, max) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > max) { lines.length = max; lines[max - 1] = `${lines[max - 1].replace(/\s+\S*$/, '')}…`; }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
