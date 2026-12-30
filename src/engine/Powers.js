import { Rocoins } from './Rocoins.js';

/**
 * Powers: what the admin panel sells. Each power costs Rocoins, which come
 * only from challenges (see challenges.js). Every game gets the generic ones
 * below; a game can add its own by defining `adminPowers()` (Blockcraft and
 * Kart Circuit do) and can hide the generic set with `genericPowers = false`
 * (Kart Circuit draws in its own frame, so they'd do nothing there).
 *
 * A power looks like:
 *   { id, name, icon, cost, desc,
 *     toggle?    true = stays on until turned off again (turning it off is free)
 *     active?(ctx)     for toggles: is it on?
 *     available?(ctx)  true, or a string saying why not
 *     run(ctx)         does it; returns a message, false (nothing happened —
 *                      coins go back), { ok:false, msg } (same, with a reason)
 *                      or a Promise of any of these }
 *
 * ctx = { engine, game, entry }.
 *
 * The shop opens on the menu too. With no game running there is nothing to use a power on yet, so one bought there waits
 * (`isReady`) and switches itself on in the next game that can use it (`startReady`).
 */

const inGame = (ctx) => (ctx.game && !ctx.game.finished ? true : 'Start a game first.');
const genericOk = (ctx) => {
  if (!ctx.game) return 'Start a game first.';
  if (ctx.game.finished) return 'This run is over.';
  if (ctx.game.genericPowers === false) return 'This game has its own powers below.';
  return true;
};

/** A power that flips a class on the game canvas. */
function canvasFx(id, cls) {
  return (ctx) => {
    const c = ctx.engine.canvas;
    c.classList.add(cls);
    ctx.engine.fx.set(id, () => c.classList.remove(cls));
    return true;
  };
}

export function confetti() {
  if (typeof document === 'undefined') return;
  const layer = document.createElement('div');
  layer.className = 'rc-confetti';
  const colours = ['#6ee7ff', '#ff6b9d', '#ffd166', '#a78bfa', '#7ee081'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colours[i % colours.length];
    p.style.animationDelay = `${Math.random() * 0.5}s`;
    p.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 240}px`);
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3600);
}

export const GENERIC_POWERS = [
  {
    id: 'slowmo', name: 'Slow-mo', icon: '🐌', cost: 15,
    desc: 'The game runs at half speed for 25 seconds. Timers slow down too.',
    available: genericOk,
    run: ({ engine }) => { engine.setSlowmo(25, 0.5); return 'Slow-mo on for 25 seconds.'; },
  },
  {
    id: 'widecam', name: 'Wide view', icon: '🔭', cost: 8, toggle: true,
    desc: 'Pull the camera lens wide so you can see more around you.',
    available: (ctx) => {
      const ok = genericOk(ctx);
      if (ok !== true) return ok;
      return ctx.engine.camera?.isPerspectiveCamera ? true : "This game's camera can't be widened.";
    },
    active: (ctx) => ctx.engine.fx.has('widecam'),
    run: ({ engine }) => {
      const cam = engine.camera;
      const base = cam.fov;
      cam.fov = Math.min(110, base + 25);
      cam.updateProjectionMatrix();
      engine.fx.set('widecam', () => { cam.fov = base; cam.updateProjectionMatrix(); });
      return 'Wide view on.';
    },
  },
  {
    id: 'wireframe', name: 'Wireframe world', icon: '🕸️', cost: 5, toggle: true,
    desc: 'Draw everything as a see-through mesh. Just for the look.',
    available: genericOk,
    active: (ctx) => ctx.engine.fx.has('wireframe'),
    run: ({ engine }) => {
      const changed = [];
      engine.scene?.traverse((o) => {
        for (const m of [].concat(o.material || [])) {
          if (m && 'wireframe' in m && !m.wireframe) { m.wireframe = true; changed.push(m); }
        }
      });
      engine.fx.set('wireframe', () => { for (const m of changed) m.wireframe = false; });
      return 'Wireframe on.';
    },
  },
  {
    id: 'disco', name: 'Disco colours', icon: '🌈', cost: 4, toggle: true,
    desc: 'The whole screen cycles through every colour.',
    available: genericOk,
    active: (ctx) => ctx.engine.fx.has('disco'),
    run: canvasFx('disco', 'fx-disco'),
  },
  {
    id: 'retro', name: 'Retro screen', icon: '📺', cost: 4, toggle: true,
    desc: 'Faded, warm, old-television colours.',
    available: genericOk,
    active: (ctx) => ctx.engine.fx.has('retro'),
    run: canvasFx('retro', 'fx-retro'),
  },
  {
    id: 'confetti', name: 'Confetti', icon: '🎉', cost: 3,
    desc: 'A burst of confetti across the screen. Works in every game.',
    available: inGame,
    run: () => { confetti(); return 'Party time!'; },
  },
];

/** Every power you could use right now: the generic set (unless the game hides
 *  it) followed by the game's own. */
export function allPowers(ctx) {
  const own = (typeof ctx.game?.adminPowers === 'function' ? ctx.game.adminPowers() : []) || [];
  return [...GENERIC_POWERS, ...own.map((p) => ({ ...p, own: true }))];
}

/** Why a power can't be used right now, or null if it can. */
export function whyNot(p, ctx) {
  const ok = p.available ? p.available(ctx) : true;
  return ok === true ? null : String(ok);
}

// ---------- bought ahead, waiting for a game ----------

const READY_KEY = 'mg.powers.ready';   // on this device: { power id: Rocoins paid }, so closing the arcade loses nothing
let ready = null;

function waiting() {
  if (ready) return ready;
  ready = {};
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(READY_KEY)); } catch { /* nothing saved, or unreadable */ }
  for (const p of GENERIC_POWERS) if (saved && p.id in saved) ready[p.id] = Math.min(p.cost, Math.max(0, Math.floor(Number(saved[p.id])) || 0));
  return ready;
}
const saveWaiting = () => { try { localStorage.setItem(READY_KEY, JSON.stringify(ready)); } catch { /* private mode: lasts this session */ } };

/** Takes a power off the waiting list. Returns the Rocoins that were paid for it. */
function takeWaiting(p) {
  const paid = waiting()[p.id];
  delete ready[p.id];
  saveWaiting();
  return paid;
}

/** Has this power been bought already, and is it waiting for a game? */
export const isReady = (p) => !p.own && p.id in waiting();

/** No game is running (the menu, or a run that is over), so buying this now is for the next one. */
export const buysAhead = (p, ctx) => !p.own && (!ctx.game || Boolean(ctx.game.finished));

/**
 * Switches on every waiting power this game can use; the others keep waiting. Call it when the game is really being played,
 * so slow-mo does not run out on a Start screen. Resolves to what to tell the player ('' if nothing was waiting).
 */
export async function startReady(ctx) {
  const msgs = [];
  const kept = [];
  for (const p of GENERIC_POWERS) {
    if (!isReady(p)) continue;
    if (whyNot(p, ctx)) { kept.push(p.name); continue; }
    msgs.push((await runPaid(p, ctx, takeWaiting(p))).msg);
  }
  if (kept.length) msgs.push(`Saved for another game: ${kept.join(', ')}.`);
  return msgs.join(' ');
}

/** Forgets the in-memory copy so the next read comes from storage (tests). */
export const dropReady = () => { ready = null; };

const norm = (s) => String(s).toLowerCase().replace(/^\//, '').replace(/[^a-z0-9]/g, '');

/** Finds a power from what someone typed: id, name, or an unambiguous start of either. */
export function findPower(query, list) {
  const q = norm(query);
  if (!q) return null;
  const exact = list.find((p) => norm(p.id) === q || norm(p.name) === q);
  if (exact) return exact;
  const starts = list.filter((p) => norm(p.id).startsWith(q) || norm(p.name).startsWith(q));
  return starts.length === 1 ? starts[0] : null;
}

const backAgain = (paid) => { if (paid) Rocoins.refund(paid); return paid ? ` You got your ${paid} Rocoins back.` : ''; };

/**
 * Uses a power. Toggles that are already on switch off for free; everything
 * else is paid for first, and paid back if it turns out it couldn't be done.
 * With no game running it is bought for the next one, and using it again
 * cancels that. `free` is for the admin console. Resolves to { ok, msg }.
 */
export async function usePower(p, ctx, { free = false } = {}) {
  if (isReady(p)) return { ok: true, msg: `${p.name} cancelled.${backAgain(takeWaiting(p))}` };
  if (p.toggle && p.active?.(ctx)) {
    const undo = ctx.engine.fx.get(p.id);
    ctx.engine.fx.delete(p.id);
    try { undo?.(); } catch (e) { console.error(e); }
    return { ok: true, msg: `${p.name} off.` };
  }
  const ahead = buysAhead(p, ctx);
  const why = ahead ? null : whyNot(p, ctx);
  if (why) return { ok: false, msg: why };
  const paid = free || Rocoins.infinite() ? 0 : p.cost;   // infinite Rocoins takes nothing, so there is nothing to give back either
  if (!Rocoins.spend(paid)) {
    const need = p.cost - Rocoins.balance();
    return { ok: false, msg: `${p.name} costs ${p.cost} Rocoins — you need ${need} more. Do challenges to earn them.` };
  }
  if (ahead) {
    waiting()[p.id] = paid;
    saveWaiting();
    return { ok: true, msg: `${p.name} is ready. It starts when you play your next game.` };
  }
  return runPaid(p, ctx, paid);
}

/** Runs a power that has been paid for, and gives the Rocoins back if it couldn't be done. */
async function runPaid(p, ctx, paid) {
  try {
    const r = await p.run(ctx);
    if (r === false || (r && typeof r === 'object' && r.ok === false)) {
      return { ok: false, msg: `${(r && r.msg) || `${p.name} didn't work here.`}${backAgain(paid)}` };
    }
    if (r && typeof r === 'object') return { ok: true, msg: r.msg || `${p.name} used.` };
    return { ok: true, msg: typeof r === 'string' ? r : `${p.name} ${p.toggle ? 'on' : 'used'}.` };
  } catch (e) {
    console.error(e);
    return { ok: false, msg: `${p.name} failed.${backAgain(paid)}` };
  }
}
