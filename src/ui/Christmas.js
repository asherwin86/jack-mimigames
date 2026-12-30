import * as THREE from 'three';
import { isChristmas } from '../engine/Seasons.js';
import { createTreeSecret } from './TreeSecret.js';

export { isChristmas };

/**
 * The Christmas theme for the menu background: a decorated tree with presents in each bottom corner, falling snow, and (through
 * the body class "xmas") a string of fairy lights along the top of the menu. It shows from 1 December to 6 January and cannot be
 * turned off: it is Christmas. Add ?season=christmas to the address to see it any day, or ?season=off to hide it.
 *
 * Everything hangs off the camera, so it stays in its corner whatever the background behind it is doing. The trees can be picked up
 * and moved, and there is something behind the left one: see TreeSecret.js.
 */
const DIST = 9;          // how far in front of the camera it all sits (nearer than anything flying past)
const TREE_HEIGHT = 5.3; // the model's own height, trunk to star
const TIERS = [{ r: 1.75, h: 1.9, y: 0.7 }, { r: 1.38, h: 1.7, y: 1.85 }, { r: 1.0, h: 1.55, y: 2.95 }];
const BAUBLES = [0xff3b47, 0xffd23f, 0x4aa8ff, 0xff7ad9, 0xffffff];

const lit = (color, glow = 0.45) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });

function star(r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.45 : r;
    if (i) s.lineTo(Math.cos(a) * d, Math.sin(a) * d); else s.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: r * 0.3, bevelEnabled: false });
  geo.center();
  return new THREE.Mesh(geo, lit(0xffe14a, 1));
}

function present(size, wrap, ribbon) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), lit(wrap, 0.35)));
  const band = lit(ribbon, 0.6);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(size * 1.04, size * 1.04, size * 0.18), band));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(size * 0.18, size * 1.04, size * 1.04), band));
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(size * 0.16, size * 0.05, 8, 14), band);
    loop.position.set(side * size * 0.15, size * 0.6, 0);
    loop.rotation.y = side * 0.5;
    g.add(loop);
  }
  return g;
}

/** A tree standing on y = 0, with its twinkling lights listed so they can be blinked. */
export function buildTree() {
  const tree = new THREE.Group();
  const lights = [];
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.8, 12), lit(0x7a4a22, 0.3));
  trunk.position.y = 0.4;
  tree.add(trunk);
  const bulb = new THREE.SphereGeometry(0.065, 8, 6);
  const ball = new THREE.SphereGeometry(0.14, 14, 10);
  TIERS.forEach((t, k) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 28), lit(k % 2 ? 0x17903f : 0x12793a, 0.28));
    cone.position.y = t.y + t.h / 2;
    tree.add(cone);
    // where a point sits on the cone's skin: u is how far up (0 bottom, 1 tip), a the angle round
    const skin = (u, a, out = 0.02) => [Math.cos(a) * (t.r * (1 - u) + out), t.y + t.h * u, Math.sin(a) * (t.r * (1 - u) + out)];
    for (let i = 0; i < 9 - k; i++) {
      const b = new THREE.Mesh(ball, lit(BAUBLES[(i + k * 2) % BAUBLES.length], 0.55));
      b.position.set(...skin(0.12 + (i % 3) * 0.16, (i / (9 - k)) * Math.PI * 2 + k, 0.08));
      tree.add(b);
    }
    for (let i = 0; i < 26 - k * 5; i++) {
      const u = 0.05 + (i / (26 - k * 5)) * 0.6;
      const l = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial({ color: BAUBLES[i % BAUBLES.length] }));
      l.position.set(...skin(u, i * 1.9 + k, 0.07));
      l.userData = { phase: i * 0.7 + k * 2, base: new THREE.Color(BAUBLES[i % BAUBLES.length]) };
      tree.add(l);
      lights.push(l);
    }
  });
  const top = star(0.42);
  top.position.y = 4.85;
  tree.add(top);
  return { tree, lights, star: top };
}

/** Is this spot on a tree? In the tree's own units from the foot of its trunk, presents included, and a little generous for fingers. */
export function inTree(u, v) {
  const a = Math.abs(u);
  if (v < -0.25 || v > 5.45) return false;
  if (v < 0.75) return a < 2.05;
  const wide = Math.max(v > 4.3 ? 0.4 : 0, ...TIERS.map((t) => (v >= t.y && v <= t.y + t.h ? t.r * (1 - (v - t.y) / t.h) : 0)));
  return a < wide + 0.2;
}

export function buildChristmas(scene, camera, audio) {
  if (!camera.parent) scene.add(camera);
  const group = new THREE.Group();
  camera.add(group);

  const corners = [-1, 1].map((side) => {
    const holder = new THREE.Group();
    const { tree, lights, star: top } = buildTree();
    holder.add(tree);
    [[0.95, 0xd8262f, 0xffe14a, -1.35, 0.9], [0.7, 0x2b6fd6, 0xffffff, 1.3, 1.05], [0.55, 0xffffff, 0xd8262f, 0.55, 1.65]].forEach(([s, wrap, ribbon, x, z], i) => {
      const p = present(s, wrap, ribbon);
      p.position.set(x * -side, s / 2, z);
      p.rotation.y = 0.3 + i * 0.5;
      holder.add(p);
    });
    group.add(holder);
    return { holder, side, lights, top, home: { x: 0, y: 0 }, scale: 1 };
  });

  // Snow: points in a slab in front of the camera, falling and wrapping round.
  const FLAKES = 500;
  const pos = new Float32Array(FLAKES * 3);
  const speed = [];
  for (let i = 0; i < FLAKES; i++) {
    pos.set([(Math.random() - 0.5) * 24, (Math.random() - 0.5) * 12, -(5 + Math.random() * 9)], i * 3);
    speed.push(0.4 + Math.random() * 0.9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
  snow.frustumCulled = false;
  group.add(snow);

  /** How far it is from the middle of the screen to its edges, at the distance the trees stand. */
  const view = () => { const h = DIST * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); return { w: h * camera.aspect, h }; };
  const place = () => {
    const { w, h } = view();
    for (const c of corners) {
      const scale = Math.min((h * 1.15) / TREE_HEIGHT, (w * 0.42) / 3.5);
      c.holder.scale.setScalar(scale);
      c.scale = scale;
      c.home.x = c.side * (w - 2.05 * scale); c.home.y = -h + 0.75 * scale;   // clear of the bottom edge, so the presents show
      c.holder.position.set(c.home.x, c.home.y, -DIST);
      c.holder.rotation.x = 0.08;
    }
  };
  place();
  const secret = createTreeSecret({ group, trees: corners, dist: DIST, inTree, view, audio });
  let aspect = camera.aspect;
  const white = new THREE.Color(0xffffff);

  const setVisible = (on) => {
    group.visible = !!on;
    globalThis.document?.body?.classList.toggle('xmas', !!on);
  };

  return {
    group,
    trees: corners.map((c) => c.holder),
    secret,
    setVisible,
    update(dt, t) {
      if (!group.visible) return;
      if (camera.aspect !== aspect) { aspect = camera.aspect; place(); }
      secret.update(dt);
      for (const c of corners) {
        for (const l of c.lights) l.material.color.copy(l.userData.base).lerp(white, Math.max(0, Math.sin(t * 3 + l.userData.phase)) * 0.7);
        c.top.rotation.y = t * 1.2;
      }
      for (let i = 0; i < FLAKES; i++) {
        let y = pos[i * 3 + 1] - speed[i] * dt;
        if (y < -6) y += 12;
        pos[i * 3 + 1] = y;
        pos[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.25;
      }
      geo.attributes.position.needsUpdate = true;
    },
    dispose() {
      secret.dispose();
      globalThis.document?.body?.classList.remove('xmas');
    },
  };
}
