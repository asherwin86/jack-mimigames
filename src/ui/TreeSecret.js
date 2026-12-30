import * as THREE from 'three';
import { controlsOn } from '../engine/ParentalState.js';
import { isChristmas } from '../engine/Seasons.js';
import { AdminGift } from '../engine/AdminGift.js';
import { RocoinTools } from '../engine/RocoinTools.js';

/**
 * The Christmas secret. The trees in the corners of the menu can be picked up and moved: with the mouse, a finger, or a controller
 * (hold A). There is a present behind the left one. Move that tree away and the present rumbles a bit, pops open, and "Admin" comes
 * out of it and goes into Settings (ui/adminPresent.js shows that part).
 *
 * If you already have admin, from the present or with the password, the present is still there but there is nothing in it: it stands
 * open and does not rumble. Lock admin again and the tree hops back in front of a full one.
 *
 * The trees hang off the camera (ui/Christmas.js), so everything here is measured on the flat sheet they stand on: 0,0 is the
 * middle of the screen and view() says how far it is to the edges.
 *
 * The menu asks busy() and touches() before it fades back in: rest the mouse on a tree, look away until the menu has faded, and
 * the tree can still be moved without the menu jumping back over it.
 */
const GRAVITY = 24;
const FREE = { x: 2.5, y: 1.6 };        // how far the tree has to go (in tree units) before the present behind it is clear
const RUMBLE = 1.7;                     // seconds it shakes before it opens
const SHOW = RUMBLE + 2.8;              // until "Admin" has landed in Settings
const TAKE_HOLD = 8000;                 // ms the menu waits for a mouse that rests on a tree
const BOX = { wide: 1.3, tall: 0.95 };
const LID_OFF = { x: 1.5, y: 0.31, z: 0.25, turn: -3.0 };   // where the lid ends up, beside the box

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lit = (color, glow, side = THREE.FrontSide) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow, side });

/** How hard it shakes at a moment: a little try, a pause, then properly. */
export const shake = (t) => (t < 0 || t >= RUMBLE ? 0 : t < 0.5 ? 0.55 : t < 0.8 ? 0 : 1);

/** Is there anything in the present? Only at Christmas (by the real date), and only for someone who does not have admin yet. */
export const presentIsFull = (date = new Date()) => isChristmas(date) && !RocoinTools.isUnlocked();

/** Only the bare parts of the page let you through to the trees; tiles, buttons, videos and windows on top of the menu do not. */
const BARE = 'html, body, canvas, #app, #stage, #ui, .menu, .menu-head, .menu-head > p, .menu-tools, .tools-break, .showcase, .chips, .grid, .find-note';
const bare = (el) => !el || !el.matches || el.matches(BARE);

function buildPresent() {
  const g = new THREE.Group();
  const gold = lit(0xffb81c, 0.5); const red = lit(0xd8262f, 0.55);
  const none = new THREE.MeshBasicMaterial({ visible: false });
  const box = (w, h, d, m, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.y = y; return b; };
  const { wide, tall } = BOX;
  // A real, hollow box: the walls outside (sides of a BoxGeometry go right, left, top, bottom, front, back), a dark inside, and the ribbon round it.
  g.add(box(wide, tall, wide, [gold, gold, none, gold, gold, gold], tall / 2));
  g.add(box(wide - 0.02, tall - 0.04, wide - 0.02, lit(0x6b3d0c, 0.22, THREE.BackSide), tall / 2 + 0.02));
  g.add(box(wide + 0.03, tall, 0.26, [red, red, none, none, none, none], tall / 2), box(0.26, tall, wide + 0.03, [none, none, none, none, red, red], tall / 2));
  const lid = new THREE.Group();
  lid.add(box(1.46, 0.3, 1.46, gold, 0.15), box(1.49, 0.31, 0.26, red, 0.15), box(0.26, 0.31, 1.49, red, 0.15));
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 8, 16), red);
    loop.position.set(side * 0.21, 0.46, 0); loop.rotation.set(0, side * 0.5, side * 0.35);
    lid.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), red);
  knot.position.y = 0.36;
  lid.add(knot);
  g.add(lid);
  // the light that comes out when it opens: bright in the box, gone at the top
  const cone = new THREE.CylinderGeometry(1.5, 0.45, 3.4, 24, 1, true);
  const glow = [];
  for (let i = 0; i < cone.attributes.position.count; i++) { const k = cone.attributes.position.getY(i) < 0 ? 1 : 0; glow.push(k, 0.88 * k, 0.45 * k); }
  cone.setAttribute('color', new THREE.Float32BufferAttribute(glow, 3));
  const beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.y = 2.3;
  g.add(beam);
  // and the sparks
  const N = 46;
  const at = new Float32Array(N * 3); const speed = [];
  for (let i = 0; i < N; i++) { at[i * 3 + 1] = 0.8; const a = (i / N) * Math.PI * 2; const out = 0.8 + (i % 5) * 0.55; speed.push([Math.cos(a) * out, 3.6 + ((i * 7) % 11) * 0.32, Math.sin(a) * out]); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe98a, size: 0.16, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sparks.frustumCulled = false;
  g.add(sparks);
  g.visible = false;
  return {
    g, lid, beam, sparks, at, speed, geo,
    /** Closed with its bow on, or standing open with the lid beside it. */
    set(open) {
      if (open) lid.position.set(LID_OFF.x, LID_OFF.y, LID_OFF.z); else lid.position.set(0, tall, 0);
      lid.rotation.z = open ? LID_OFF.turn : 0;
      beam.visible = sparks.visible = false;
    },
  };
}

/**
 * trees: [left, right], each { holder, home: {x, y}, scale }; dist: how far in front of the camera they stand; inTree(u, v): is that
 * point, in tree units from the foot of the trunk, on the tree?
 */
export function createTreeSecret({ group, trees, dist, inTree, view, audio }) {
  const present = buildPresent();
  group.add(present.g);
  for (const c of trees) Object.assign(c, { off: { x: 0, y: 0 }, goal: { x: 0, y: 0 }, vy: 0, tilt: 0, hop: false });
  const left = trees[0];

  let held = null;          // { c, dx, dy, pad }
  let last = null;          // where the mouse is, and since when
  let padWas = false;
  let state = 'hidden';     // hidden -> there (it shows from behind the tree) -> rumble -> open, or -> empty when there is nothing in it
  let time = 0;             // since the present was clear
  let pop = 0;
  let quake = 0;            // which of the two shakes has had its sound

  const body = () => globalThis.document?.body?.classList;
  const point = (x, y) => { const { w, h } = view(); return { x: ((x / innerWidth) * 2 - 1) * w, y: (1 - (y / innerHeight) * 2) * h }; };
  const usable = () => group.visible && !api.paused;
  const treeAt = (x, y) => {
    if (!usable()) return null;
    const p = point(x, y);
    return trees.find((c) => inTree((p.x - c.holder.position.x) / c.scale, (p.y - c.holder.position.y) / c.scale)) ?? null;
  };
  const elementAt = (x, y) => globalThis.document?.elementFromPoint?.(x, y);
  const overPresent = (x, y) => {
    const p = point(x, y); const { home, scale } = left;
    return usable() && Math.abs(p.x - home.x) < 1.1 * scale && p.y > home.y - 0.3 * scale && p.y < home.y + 1.9 * scale;
  };

  function grab(c, x, y, pad = false) {
    const p = point(x, y);
    held = { c, dx: c.holder.position.x - p.x, dy: c.holder.position.y - p.y, pad };
    c.vy = 0; c.hop = false; c.goal = { ...c.off };
    body()?.add('tree-held');
    audio?.tone?.([300, 430], 0.08, { type: 'triangle', gain: 0.06 });
  }
  function drag(x, y) {
    const { c, dx, dy } = held; const p = point(x, y); const { w, h } = view();
    c.goal.x = clamp(p.x + dx, -w + c.scale, w - c.scale) - c.home.x;
    c.goal.y = clamp(p.y + dy - c.home.y, 0, Math.max(0, 2 * h - 4 * c.scale));
  }
  function letGo() { held = null; body()?.remove('tree-held'); }

  /** A shake you can hear and, on a controller, feel. */
  function rumbleOnce(hard) {
    for (let i = 0; i < (hard ? 9 : 5); i++) audio?.noise?.(0.09, { gain: hard ? 0.13 : 0.08, cutoff: 190, sweep: 0.8, delay: i * 0.095 });
    try {
      for (const p of navigator.getGamepads?.() ?? []) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: hard ? 850 : 450, strongMagnitude: hard ? 0.9 : 0.5, weakMagnitude: hard ? 0.7 : 0.3 })?.catch?.(() => {});
    } catch { /* no controller, or not allowed */ }
  }

  /** Tells the menu what came out of it, and where that is on the screen: a little above the open box. */
  function tell(ok, text) {
    const { w, h } = view(); const { home, scale } = left;
    api.onPresent?.({ ok, text, x: ((home.x / w) * 0.5 + 0.5) * innerWidth, y: (0.5 - ((home.y + 1.5 * scale) / h) * 0.5) * innerHeight });
  }
  function open() {
    state = 'open'; time = RUMBLE;
    present.beam.visible = present.sparks.visible = true;
    audio?.noise?.(0.16, { gain: 0.14, cutoff: 1800, sweep: 0.3 });
    [0, 4, 7, 12, 16, 19].forEach((n, i) => { audio?.tone?.(523.25 * 2 ** (n / 12), 0.5, { type: 'triangle', gain: 0.1, delay: 0.06 + i * 0.08 }); audio?.tone?.(1046.5 * 2 ** (n / 12), 0.4, { type: 'sine', gain: 0.04, delay: 0.06 + i * 0.08 }); });
    if (controlsOn()) tell(false, 'Parental controls are on, so ask a grown-up');
    else tell(AdminGift.open(), 'Admin');
  }
  /** A click (or A) on the present itself. */
  function tap(x, y) {
    if (!overPresent(x, y)) return;
    if (state === 'rumble') open();      // cannot wait
    else if (state === 'empty' || (state === 'open' && time > SHOW)) tell(false, RocoinTools.isUnlocked() ? 'Empty! You already have Admin' : 'Empty!');
  }

  // ------------------------------------------------------------- mouse and touch
  const onMove = (e) => {
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (held && !held.pad) drag(e.clientX, e.clientY);
    body()?.toggle('tree-hover', !held && e.pointerType !== 'touch' && bare(e.target) && !!treeAt(e.clientX, e.clientY));
  };
  const onDown = (e) => {
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (held || (e.button ?? 0) !== 0 || !bare(e.target)) return;
    const c = treeAt(e.clientX, e.clientY);
    if (c) grab(c, e.clientX, e.clientY); else tap(e.clientX, e.clientY);
  };
  const onUp = (e) => {
    if (held && !held.pad) letGo();
    if (e?.pointerType === 'touch') last = null;       // a finger that has gone is not resting on anything
  };
  /** A finger on a tree moves the tree, not the page. */
  const onTouch = (e) => { const f = e.touches?.[0]; if (f && bare(e.target) && treeAt(f.clientX, f.clientY)) e.preventDefault(); };

  const listeners = [['pointermove', onMove], ['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onUp], ['blur', onUp], ['touchstart', onTouch, { passive: false }]];
  for (const [name, fn, opts] of listeners) globalThis.window?.addEventListener?.(name, fn, opts);

  const api = {
    paused: false,        // while something else is going on (the plane bringing the menu in)
    onPresent: null,      // ({ x, y, ok, text }) => void
    trees, present,
    get state() { return state; },
    get held() { return held?.c ?? null; },
    /** Is this spot of the screen a tree you could pick up? */
    touches(x, y, el = elementAt(x, y)) { return bare(el) && !!treeAt(x, y); },
    /**
     * Something is going on with the trees, so the menu should stay as it is. A mouse that only rests on one counts for a few
     * seconds, from when it last moved or from `since` (when somebody looked back at the screen): time to take hold of it.
     */
    busy(since = 0) {
      if (!usable()) return false;
      if (held || state === 'rumble' || (state === 'open' && time < SHOW)) return true;
      return !!last && performance.now() - Math.max(last.t, since) < TAKE_HOLD && api.touches(last.x, last.y);
    },

    /** The controller's cursor, every frame: 0 nothing, 1 it is on a tree, 2 it is moving one (A is down). */
    pad(x, y, a) {
      if (x === null || !usable()) { if (held?.pad) letGo(); padWas = false; return 0; }
      if (held?.pad) { if (a) { drag(x, y); padWas = a; return 2; } letGo(); }
      const clear = bare(elementAt(x, y));
      const c = clear ? treeAt(x, y) : null;
      if (c && a && !padWas && !held) { grab(c, x, y, true); padWas = a; return 2; }
      if (clear && !c && a && !padWas) tap(x, y);
      padWas = a;
      return c ? 1 : 0;
    },

    /** Admin was locked again: the tree hops back in front of the present, and the next time there is something in it. */
    refill() {
      if (state === 'hidden') return;
      if (held?.c === left) letGo();
      state = 'hidden'; left.hop = true;
    },

    update(dt) {
      for (const c of trees) {
        const was = c.off.x;
        if (held?.c === c) {
          const k = 1 - Math.exp(-24 * dt);
          c.off.x += (c.goal.x - c.off.x) * k; c.off.y += (c.goal.y - c.off.y) * k;
        } else {
          if (c.hop) { c.off.x *= Math.exp(-7 * dt); if (Math.abs(c.off.x) < 0.03) { c.off.x = 0; c.hop = false; } }
          if (c.off.y > 0 || c.vy > 0) {        // let go in the air: down it comes, with a bounce
            c.vy -= GRAVITY * dt; c.off.y += c.vy * dt;
            if (c.off.y <= 0) { const hit = -c.vy; c.off.y = 0; c.vy = hit > 4 ? hit * 0.28 : 0; if (hit > 2.5) audio?.thud?.(); }
          }
        }
        const lean = dt > 0 ? clamp(((c.off.x - was) / dt) * 0.03, -0.32, 0.32) : 0;   // the top lags behind
        c.tilt += (lean - c.tilt) * (1 - Math.exp(-10 * dt));
        c.holder.position.x = c.home.x + c.off.x; c.holder.position.y = c.home.y + c.off.y; c.holder.rotation.z = c.tilt;
      }

      const g = present.g;
      const gone = Math.hypot(left.off.x / FREE.x, left.off.y / FREE.y) / left.scale;
      if (state === 'hidden') {
        if (left.hop) return;
        if (gone <= 0.12) { g.visible = false; return; }
        state = 'there'; pop = 0; g.visible = true;
        present.set(!presentIsFull());
      }
      if (state === 'there' && gone >= 1) {
        const full = presentIsFull();
        present.set(!full);
        state = full ? 'rumble' : 'empty'; time = 0; quake = 0;
      }
      const back = (dist + 0.7 * left.scale) / dist;   // it stands a little further away than the tree, in the same place on the screen
      pop = Math.min(1, pop + dt * 6);
      g.scale.setScalar(left.scale * (0.6 + 0.4 * pop));
      g.position.set(left.home.x * back, left.home.y * back, -dist * back);
      g.rotation.set(0.08, 0.35, 0);
      if (state === 'there' || state === 'empty') return;

      time += dt;
      const { lid, beam, sparks, at, speed, geo } = present;
      if (state === 'rumble') {
        const n = time < 0.5 ? 1 : time >= 0.8 ? 2 : 0;
        if (n && n !== quake) { quake = n; rumbleOnce(n === 2); }
        const s = shake(time) * left.scale;
        g.position.x += Math.sin(time * 71) * 0.055 * s; g.position.y += Math.abs(Math.sin(time * 43)) * 0.05 * s;
        g.rotation.z = Math.sin(time * 57) * 0.075 * shake(time);
        lid.position.y = BOX.tall + Math.abs(Math.sin(time * 37)) * 0.09 * shake(time);
        if (time >= RUMBLE) open();
        return;
      }
      if (time > SHOW) { if (beam.visible) present.set(true); return; }
      const t = time - RUMBLE;
      const k = Math.min(t * 1.8, 1);
      lid.position.set(LID_OFF.x * k, Math.max(LID_OFF.y, BOX.tall + 6.2 * t - 8.5 * t * t), LID_OFF.z * k);   // up, over and down beside the box
      lid.rotation.z = Math.min(t * 4.5, LID_OFF.turn);
      beam.material.opacity = clamp(t * 5, 0, 0.5) * clamp((2.6 - t) / 1.2, 0, 1);
      beam.rotation.y = t;
      sparks.material.opacity = clamp((1.5 - t) * 1.6, 0, 1);
      if (t < 1.6) {
        for (let i = 0; i < speed.length; i++) { const [a, b, c] = speed[i]; at[i * 3] = a * t; at[i * 3 + 1] = 0.8 + b * t - 4.2 * t * t; at[i * 3 + 2] = c * t; }
        geo.attributes.position.needsUpdate = true;
      }
    },

    dispose() {
      letGo();
      body()?.remove('tree-hover');
      for (const [name, fn] of listeners) globalThis.window?.removeEventListener?.(name, fn);
    },
  };
  return api;
}
