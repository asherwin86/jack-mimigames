/**
 * The corruption engine: what actually breaks things in the Corruption bonus game.
 *
 * It runs INSIDE the sealed copy of the arcade (never in the real one; see CorruptionAgent.js), and it acts on the copy's real
 * menu: every `.tile` gets a "how corrupted" value that creeps up when you corrupt it and heals when you repair it, and the
 * corruption shows as tilt, melt, flipping, scrambled text, glitch colours, static and a black-out. The title, tagline and
 * buttons scramble as the average rises, and the whole page shakes and tears.
 *
 * The model (tiles, levels, spreading) is plain data so it can be tested without a page; the page parts only run when a
 * document is given. Anything here can be called from the code console, e.g.  engine.corruptRandom(5)
 */

export const GLITCH = ['#ff2bd6', '#39ff88', '#05060a', '#ff3030', '#00e5ff', '#ffe14a'];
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

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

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

export class CorruptionEngine {
  constructor({ doc = null, rng = Math.random, onLog = null } = {}) {
    this.doc = doc;
    this.rng = rng;
    this.onLog = onLog;
    this.fx = Object.fromEntries(EFFECTS.map((e) => [e.id, e.on]));
    this.level = 0;
    this.spread = false;
    this.speed = 4;
    this.tool = 'corrupt';
    this.cols = DEFAULT_COLS;
    this.time = 0;
    this.crashed = false;
    this.models = new Map();   // id -> model: kept when the page redraws its tiles, so corruption survives a search
    this.tiles = [];           // the models in the order they are on the page
    this._clock = { text: 0, scan: 0, cols: 0, spread: 0 };
    this.headShown = 'clean';
    this.headText = [];
    this.title = [];           // the logo's words, and how long each one really is
    this.bars = [];
  }

  rand(a, b) { return a + this.rng() * (b - a); }
  randInt(a, b) { return Math.floor(this.rand(a, b + 1)); }
  log(line) { this.onLog?.(String(line)); }

  // ------------------------------------------------------------------ tiles

  /** Gives the engine its tiles as plain data (tests, or a page that is not the arcade). */
  setTiles(list) {
    this.tiles = list.map((t, i) => this.model(String(t.id ?? i), t, null, i));
  }

  model(id, t, el, i) {
    t = t || {};
    let m = this.models.get(id);
    if (!m) {
      m = {
        id, i, c: i % this.cols, r: Math.floor(i / this.cols),
        name: t.name ?? '', blurb: t.blurb ?? '', tag: t.tag ?? '', num: t.num ?? '',
        cur: 0,                            // how corrupted it looks right now, 0..1
        goal: 0,                           // what was asked for (click, burst, spread)
        thr: this.rng() * 0.85,            // where the level slider reaches this tile
        seed: this.rng() * 100,
        colour: GLITCH[0],
        pose: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
        dirty: false, el: null, nodes: null, staticEl: null,
      };
      this.models.set(id, m);
    }
    m.i = i; m.c = i % this.cols; m.r = Math.floor(i / this.cols);
    this.bind(m, el, t);
    return m;
  }

  /** Points a model at the page's current element for that tile (the page makes new ones when it redraws). */
  bind(m, el, t) {
    if (!el) return;
    if (m.el === el) return;
    m.el = el;
    m.nodes = { num: el.querySelector('.num'), name: el.querySelector('.name'), blurb: el.querySelector('.blurb'), tag: el.querySelector('.tag') };
    m.staticEl = null;
    // The texts as the page made them, unless the tile is mid-corruption (then the stored originals stay).
    if (!m.dirty || !m.name) {
      m.num = m.nodes.num?.textContent ?? t?.num ?? m.num;
      m.name = m.nodes.name?.textContent ?? t?.name ?? m.name;
      m.blurb = m.nodes.blurb?.textContent ?? t?.blurb ?? m.blurb;
      m.tag = m.nodes.tag?.textContent ?? t?.tag ?? m.tag;
    }
    if (m.dirty) m.looked = false;
  }

  /** Finds the page's tiles (the arcade menu's `.tile` buttons) and keeps the models in step with them. */
  scan() {
    const doc = this.doc;
    if (!doc) return;
    const els = [...doc.querySelectorAll('.menu .tile, .grid .tile')];
    const same = els.length === this.tiles.length && els.every((el, k) => this.tiles[k].el === el);
    if (same) return;
    this.tiles = els.map((el, i) => this.model(el.dataset.id || (el.dataset.link ? `link:${el.dataset.link}` : `tile-${i}`), null, el, i));
    this.head();
  }

  head() {
    const doc = this.doc;
    // While it is scrambled, the page does not show the real texts: keep the ones we have (this runs again whenever the page redraws its tiles).
    const bad = this.headShown === 'bad';
    const known = new Map(bad ? this.headText.map((h) => [h.node, h.orig]) : []);
    this.headText = [];
    const head = doc?.querySelector('.menu-head');
    if (!head || typeof doc.createTreeWalker !== 'function') return;
    const walker = doc.createTreeWalker(head, 4);   // 4 = text nodes
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const orig = known.get(n) ?? n.nodeValue;
      if (orig.trim()) this.headText.push({ node: n, orig });
    }
    const box = head.querySelector('input');
    if (!bad || box !== this.searchBox) this.searchOrig = box?.placeholder ?? '';
    this.searchBox = box;
    const held = new Map(this.title.map((w) => [w.el, w]));
    this.title = [...head.querySelectorAll('h1 span')].map((el) => held.get(el) ?? { el, em: 0, font: '' });
  }

  // ------------------------------------------------------------ corruption

  setEffect(id, on) {
    if (!(id in this.fx)) return false;
    this.fx[id] = !!on;
    this.log(`${id}: ${on ? 'ON' : 'off'}`);
    return true;
  }

  setLevel(v) { this.level = clamp(Number(v) || 0, 0, 1); }
  setSpread(on) { this.spread = !!on; this.log(this.spread ? 'spreading: ON' : 'spreading: off'); }
  setSpeed(n) { this.speed = clamp(Number(n) || 4, 1, 10); }
  setTool(t) { this.tool = t === 'repair' ? 'repair' : t === 'play' ? 'play' : 'corrupt'; }

  corruptTile(tile, amount = 1) { tile.goal = clamp(Math.max(tile.goal, amount), 0, 1); }

  repairTile(tile) {
    tile.goal = 0;
    tile.thr = 2;          // the level slider can't re-corrupt a tile you fixed by hand
  }

  corruptRandom(n = 1) {
    const clean = this.tiles.filter((t) => t.goal < 1);
    for (let k = 0; k < n && clean.length; k++) {
      const t = clean.splice(this.randInt(0, clean.length - 1), 1)[0];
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
    for (const m of this.models.values()) { m.goal = 0; m.thr = this.rng() * 0.85; }   // a clean copy: the slider works on every tile again
    this.level = 0;
    this.log('copy restored');
  }

  /** What clicking a tile does: the chosen tool, or the opposite when `invert` is set (Shift). */
  poke(tile, invert = false) {
    if (!tile || this.crashed || this.tool === 'play') return;   // 'play' leaves tiles alone so the copy can be used like the arcade
    const repair = (this.tool === 'repair') !== invert;
    if (repair) { this.repairTile(tile); this.log(`${tile.name} repaired`); } else { this.corruptTile(tile); this.log(`${tile.name} corrupted`); }
  }

  /** The fake blue screen. It covers the copy only; click or press Enter to reboot. */
  crash() {
    if (this.crashed) return;
    this.crashed = true;
    this.log('the copy has crashed');
    const doc = this.doc;
    if (!doc) return;
    const div = doc.createElement('div');
    div.setAttribute('style', 'position:fixed;inset:0;z-index:2147483000;background:#0a2a8a;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;font:16px/1.5 ui-monospace,Consolas,monospace;padding:30px;cursor:pointer');
    div.innerHTML = '<div><div style="font-size:46px;margin-bottom:8px">:(</div>The copy of the arcade ran into a problem.<br>Only this copy crashed. The real 100 Mimi Games is fine.<br><br>CORRUPTION_PANEL_WENT_TOO_FAR<br><br>Click anywhere to reboot the copy.</div>';
    div.addEventListener('click', () => this.reboot());
    doc.body.appendChild(div);
    this.crashEl = div;
  }

  reboot() {
    this.crashed = false;
    this.crashEl?.remove();
    this.crashEl = null;
    this.repairAll();
    this.log('rebooted: clean copy');
  }

  /** Runs a panel button by name — the same names the panels and the remote use. */
  act(name, arg) {
    switch (name) {
      case 'random': this.corruptRandom(1); break;
      case 'burst': this.corruptRandom(8); break;
      case 'all': this.corruptAll(); break;
      case 'repair': this.repairAll(); break;
      case 'crash': this.crash(); break;
      case 'reboot': this.reboot(); break;
      case 'tool-corrupt': this.setTool('corrupt'); break;
      case 'tool-repair': this.setTool('repair'); break;
      case 'tool-play': this.setTool('play'); break;
      case 'level': this.setLevel(arg); break;
      case 'effect': this.setEffect(arg?.id, arg?.on); break;
      case 'spread': this.setSpread(arg); break;
      case 'speed': this.setSpeed(arg); break;
      default: return false;
    }
    return true;
  }

  stats() {
    const n = this.tiles.length || 1;
    const broken = this.tiles.filter((t) => t.cur > 0.5).length;
    const avg = this.tiles.reduce((s, t) => s + t.cur, 0) / n;
    return { broken, total: this.tiles.length, avg };
  }

  snapshot() {
    const s = this.stats();
    return { ...s, level: this.level, fx: { ...this.fx }, spread: this.spread, speed: this.speed, tool: this.tool, crashed: this.crashed };
  }

  /** Tiles that touch this one in the grid (left, right, above, below). */
  neighbours(t) {
    return this.tiles.filter((o) => (o.r === t.r && Math.abs(o.c - t.c) === 1) || (o.c === t.c && Math.abs(o.r - t.r) === 1));
  }

  // ------------------------------------------------------------------ frame

  update(dt) {
    this.time += dt;
    const k = this._clock;
    k.scan += dt;
    if (this.doc && k.scan > 0.5) { k.scan = 0; this.scan(); }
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
    avg = this.tiles.length ? avg / this.tiles.length : 0;
    this.avg = avg;

    k.text += dt;
    if (k.text > 0.12) {
      k.text = 0;
      for (const t of this.tiles) this.look(t);
      this.corruptHead(avg);
    }
    this.page(avg);
    return avg;
  }

  measureCols(dt) {
    this._clock.cols += dt;
    if (this._clock.cols < 1 || !this.tiles[0]?.el) return;
    this._clock.cols = 0;
    const top = this.tiles[0].el.offsetTop;
    let n = 0;
    for (const t of this.tiles) { if (t.el.offsetTop !== top) break; n++; }
    if (n > 0 && n !== this.cols) {
      this.cols = n;
      this.tiles.forEach((t, i) => { t.c = i % n; t.r = Math.floor(i / n); });
    }
  }

  /** Corruption that spreads: fully broken tiles infect a neighbour now and then. */
  runSpread(dt) {
    if (!this.spread) return;
    this._clock.spread += dt;
    const every = 1.4 / this.speed;
    if (this._clock.spread < every) return;
    this._clock.spread = 0;
    const sick = this.tiles.filter((t) => t.cur > 0.8);
    if (!sick.length) return;
    const from = sick[this.randInt(0, sick.length - 1)];
    const near = this.neighbours(from).filter((t) => t.goal < 1);
    if (near.length) this.corruptTile(near[this.randInt(0, near.length - 1)]);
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
    p.x = wob * (this.rand(-7, 7) + Math.sin(this.time * 9 + t.seed) * 4);
    p.y = wob * this.rand(-5, 5) + melt * 26;
    p.rot = wob * Math.sin(this.time * 4 + t.seed) * 0.16 + (this.fx.flip && c > 0.5 ? Math.PI : 0);
    p.sx = 1 + wob * this.rand(-0.05, 0.05);
    p.sy = 1 - melt * 0.5 + wob * this.rand(-0.04, 0.04);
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
  look(t) {
    if (!t.el || !t.dirty) return;
    const c = t.cur;
    const n = t.nodes;
    const scr = (s, k = 1) => (this.fx.scramble ? glitchText(s, c * k, this.rng) : s);
    if (n.num) n.num.textContent = scr(t.num);
    if (n.name) n.name.textContent = scr(t.name);
    if (n.blurb) n.blurb.textContent = scr(t.blurb, 0.8);
    if (n.tag) n.tag.textContent = scr(t.tag);

    const blackout = this.fx.blackout && c > 0.6;
    if (this.fx.colours && this.rng() < 0.25 + c * 0.5) t.colour = GLITCH[this.randInt(0, GLITCH.length - 1)];
    const glitchy = this.fx.colours && c > 0.2;
    t.el.style.background = blackout ? '#000' : glitchy ? `linear-gradient(160deg, ${t.colour}, #0a0a14)` : '';
    t.el.style.borderColor = glitchy ? t.colour : '';
    t.el.style.overflow = 'hidden';
    for (const k of Object.keys(n)) if (n[k]) n[k].style.opacity = blackout && c > 0.8 ? '0' : '';

    if (this.fx.static && c > 0.05) {
      if (!t.staticEl) {
        t.staticEl = this.doc.createElement('i');
        t.staticEl.setAttribute('style', 'position:absolute;inset:0;pointer-events:none;mix-blend-mode:screen;border-radius:inherit');
        t.el.appendChild(t.staticEl);
      }
      const a = this.randInt(2, 7); const b = a + this.randInt(3, 26);
      t.staticEl.style.backgroundImage = `repeating-linear-gradient(${this.randInt(0, 180)}deg, rgba(255,255,255,.75) 0 ${a}px, rgba(0,0,0,.6) ${a}px ${b}px)`;
      t.staticEl.style.opacity = String(Math.min(0.85, c * 0.9));
    } else if (t.staticEl) {
      t.staticEl.style.opacity = '0';
    }
  }

  /** Puts a healed tile back exactly as the page made it. */
  clearLook(t) {
    if (!t.el) return;
    const n = t.nodes;
    if (n.num) n.num.textContent = t.num;
    if (n.name) n.name.textContent = t.name;
    if (n.blurb) n.blurb.textContent = t.blurb;
    if (n.tag) n.tag.textContent = t.tag;
    t.el.style.background = ''; t.el.style.borderColor = ''; t.el.style.overflow = '';
    for (const k of Object.keys(n)) if (n[k]) n[k].style.opacity = '';
    if (t.staticEl) t.staticEl.style.opacity = '0';
  }

  corruptHead(avg) {
    if (!this.headText.length) return;
    if (avg >= 0.03 && this.fx.scramble) {
      if (this.headShown === 'clean') { this.headShown = 'bad'; this.holdTitle(); }
      for (const h of this.headText) h.node.nodeValue = glitchText(h.orig, avg * 0.8, this.rng);
      if (this.searchBox) this.searchBox.placeholder = glitchText(this.searchOrig, avg * 0.8, this.rng);
      this.fitTitle();
    } else if (this.headShown === 'bad') {   // healed, or "Scramble names" was switched off
      this.headShown = 'clean';
      for (const h of this.headText) h.node.nodeValue = h.orig;
      if (this.searchBox) this.searchBox.placeholder = this.searchOrig;
      for (const { el } of this.title) { el.style.display = ''; el.style.width = ''; el.style.whiteSpace = ''; el.style.letterSpacing = ''; }
    }
    const colourful = this.fx.colours && avg > 0.3;
    if (colourful || this.headColoured) for (const { el } of this.title) el.style.color = colourful && this.rng() < avg * 0.5 ? GLITCH[this.randInt(0, GLITCH.length - 1)] : '';
    this.headColoured = colourful;
  }

  /** Scrambled letters are thinner or wider than the real ones, which made the logo jump shorter and longer: its words keep their real length. */
  holdTitle() {
    const view = this.doc?.defaultView;
    if (!view) return;
    for (const w of this.title) {
      const cs = view.getComputedStyle(w.el);
      const size = parseFloat(cs.fontSize) || 16;
      w.em = w.el.offsetWidth / size;   // in letter heights, so it still fits after the window changes size
      w.font = `${cs.fontStyle} ${cs.fontWeight} 100px ${cs.fontFamily}`;
      w.el.style.display = 'inline-block'; w.el.style.whiteSpace = 'nowrap'; w.el.style.width = `${w.em.toFixed(3)}em`;
    }
  }

  /** Spreads or squeezes the scrambled letters until each word is as long as it was. */
  fitTitle() {
    this.ruler ??= this.doc?.createElement?.('canvas')?.getContext?.('2d') ?? null;
    if (!this.ruler) return;
    for (const w of this.title) {
      if (!w.em) continue;
      const text = w.el.textContent;
      const letters = [...text].filter((ch) => !ZALGO.includes(ch)).length || 1;
      this.ruler.font = w.font;
      w.el.style.letterSpacing = `${((w.em - this.ruler.measureText(text).width / 100) / letters).toFixed(3)}em`;
    }
  }

  /** The page itself: it shakes, the picture shifts colour, and bars tear across it. */
  page(avg) {
    const doc = this.doc;
    if (!doc) return;
    const shake = this.fx.wobble ? avg * 5 : 0;
    const menu = doc.querySelector('.menu');
    if (menu) menu.style.translate = shake > 0.05 ? `${this.rand(-shake, shake).toFixed(1)}px ${this.rand(-shake, shake).toFixed(1)}px` : '';
    const stage = doc.getElementById('stage');
    if (stage) stage.style.filter = this.fx.colours && avg > 0.05 ? `hue-rotate(${Math.round(this.rand(-1, 1) * avg * 90)}deg) saturate(${(1 + avg).toFixed(2)})` : '';
    if (!this.bars.length && this.fx.bars) {
      this.layer = doc.createElement('div');
      this.layer.setAttribute('style', 'position:fixed;inset:0;pointer-events:none;z-index:2147482000;overflow:hidden');
      for (let i = 0; i < 6; i++) {
        const b = doc.createElement('div');
        b.setAttribute('style', 'position:absolute;left:0;right:0;height:12px;opacity:0;mix-blend-mode:screen');
        this.layer.appendChild(b);
        this.bars.push(b);
      }
      doc.body.appendChild(this.layer);
    }
    for (const bar of this.bars) {
      const on = this.fx.bars && avg > 0.03;
      if (!on) { bar.style.opacity = '0'; continue; }
      if (this.rng() < 0.08 + avg * 0.4) {
        bar.style.top = `${this.rand(8, 92).toFixed(1)}%`;
        bar.style.height = `${this.rand(4, 24 + avg * 60).toFixed(0)}px`;
        bar.style.background = GLITCH[this.randInt(0, GLITCH.length - 1)];
        bar.style.opacity = this.rand(0.25, 0.65).toFixed(2);
      } else {
        bar.style.opacity = String(Number(bar.style.opacity || 0) * 0.8);
      }
    }
  }
}
