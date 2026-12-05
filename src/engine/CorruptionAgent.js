import { CorruptionEngine } from './CorruptionEngine.js';

/**
 * The agent: the part of the sealed copy that listens to the Corruption game around it.
 *
 * This only ever runs inside the copy (a frame of this same page, opened by the Corruption bonus game with ?corruptcopy=1 and
 * sealed so it cannot reach the real arcade's saved data: index.html swaps its storage for an empty in-memory one, and the frame
 * has no same-origin access). It never loads in the real arcade.
 *
 * It takes orders only from the page that framed it (window.parent):
 *   { t:'cmd', name, arg }     press a corruption button (see CorruptionEngine.act)
 *   { t:'eval', id, code }     run code in the copy, live. `engine`, `arcade` (the copy's game engine) and `menu` are in scope.
 *   { t:'ping' }
 * and reports back { t:'hello' | 'state' | 'log' | 'console' | 'result' | 'pong' }.
 */
export function startAgent({ getMenu, getEngine }) {
  const parent = window.parent;
  if (!parent || parent === window) return null;
  const out = (msg) => { try { parent.postMessage({ source: 'corruption-copy', ...msg }, '*'); } catch { /* the page around the copy is gone */ } };

  const engine = new CorruptionEngine({ doc: document, onLog: (line) => out({ t: 'log', line }) });
  window.engine = engine;
  window.arcade = getEngine?.();
  window.menu = getMenu?.();

  // A small badge so it is always clear this is the copy.
  const badge = document.createElement('div');
  badge.textContent = 'COPY · sealed';
  badge.setAttribute('style', 'position:fixed;left:10px;bottom:8px;z-index:2147483600;pointer-events:none;font:700 10px ui-monospace,Consolas,monospace;letter-spacing:.12em;color:#ff2bd6;background:rgba(8,10,20,.8);border:1px solid #ff2bd6;border-radius:6px;padding:3px 7px');
  document.body.appendChild(badge);

  // While the tool is Corrupt or Repair a click on a tile breaks or heals it instead of opening the game; Play uses the copy normally.
  document.addEventListener('click', (e) => {
    const el = e.target?.closest?.('.tile');
    if (!el || engine.tool === 'play' || engine.crashed) return;
    const model = engine.tiles.find((t) => t.el === el);
    if (!model) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    engine.poke(model, e.shiftKey);
  }, true);
  document.addEventListener('keydown', (e) => { if (engine.crashed && (e.key === 'Enter' || e.key === 'Escape')) engine.reboot(); });

  // The loop.
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try { engine.update(dt); } catch (e) { out({ t: 'console', level: 'error', text: `engine: ${e && e.message}` }); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // What the copy prints and what goes wrong in it, so the game (and a remote screen) can show it.
  let budget = 20;
  setInterval(() => { budget = 20; }, 1000);
  const say = (level, args) => {
    if (budget-- <= 0) return;
    out({ t: 'console', level, text: args.map((a) => { try { return typeof a === 'string' ? a : JSON.stringify(a); } catch { return String(a); } }).join(' ').slice(0, 400) });
  };
  for (const level of ['log', 'warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => { orig(...args); say(level, args); };
  }
  window.addEventListener('error', (e) => say('error', [`${e.message}`]));
  window.addEventListener('unhandledrejection', (e) => say('error', [`unhandled: ${e.reason && e.reason.message || e.reason}`]));

  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const show = (v) => {
    if (v === undefined) return 'undefined';
    if (typeof v === 'function') return `[function ${v.name || ''}]`;
    if (v && typeof v === 'object' && v.nodeType) return `<${String(v.nodeName).toLowerCase()}>`;
    try { return typeof v === 'string' ? JSON.stringify(v) : (JSON.stringify(v) ?? String(v)); } catch { return String(v); }
  };

  /** Runs code in the copy. A lone expression gives its value back; a longer program gives the value of its last statement (like a console); `await` works. */
  async function run(code) {
    let fn;
    try { fn = new AsyncFunction('engine', 'arcade', 'menu', `return (${code}\n)`); } catch {
      // Not one expression. With `await` it has to be a function body; without, plain eval keeps the last statement's value.
      if (/\bawait\b/.test(code)) fn = new AsyncFunction('engine', 'arcade', 'menu', code);
      else return (0, eval)(code);   // eslint-disable-line no-eval -- the whole point: live code in the sealed copy
    }
    return fn(engine, window.arcade, window.menu);
  }

  window.addEventListener('message', async (e) => {
    if (e.source !== parent) return;   // only the game around the copy gives orders
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'cmd') engine.act(String(m.name), m.arg);
    else if (m.t === 'ping') out({ t: 'pong', at: m.at });
    else if (m.t === 'eval') {
      try { out({ t: 'result', id: m.id, ok: true, value: show(await run(String(m.code ?? ''))) }); } catch (err) { out({ t: 'result', id: m.id, ok: false, error: String((err && err.stack) || err).slice(0, 800) }); }
    }
  });

  setInterval(() => out({ t: 'state', ...engine.snapshot(), hash: location.hash }), 500);
  out({ t: 'hello', ...engine.snapshot() });
  return engine;
}
