import { Game } from '../engine/Game.js';
import { EFFECTS } from '../engine/CorruptionEngine.js';
import { hubUrl } from '../engine/Account.js';
import { desktopHost } from '../engine/Host.js';

/**
 * Corruption: a sandbox for wrecking a running COPY of the arcade.
 *
 * The big window is a second copy of this very arcade (a frame of this page, opened with ?corruptcopy=1). It is sealed: it gets its
 * own empty in-memory storage and no same-origin access, so nothing it does can touch the real arcade's saves, scores, settings,
 * account or wallet, and everything is gone when you close the game. You wreck it from the panel on the right, or by typing real
 * code that runs inside the copy while it is running. A second device can do the same through the remote control (the relay is
 * hub-server/corruptRelay.js, the screen is public/corruption-remote.html).
 *
 * This file only holds the controls. The breaking itself is src/engine/CorruptionEngine.js, run inside the copy by
 * src/engine/CorruptionAgent.js, which takes orders from this page and nobody else.
 */

/** Code the console starts with: every panel button is really one of these. */
export const SNIPPETS = [
  { name: 'Corrupt a random tile', code: 'engine.corruptRandom(1)' },
  { name: 'Corrupt 20 tiles', code: 'engine.corruptRandom(20)' },
  { name: 'Set the corruption level to 60%', code: 'engine.setLevel(0.6)' },
  { name: 'Turn the whole menu upside down', code: "document.querySelector('.menu').style.transform = 'rotate(180deg)'" },
  { name: 'Rename every game', code: "document.querySelectorAll('.tile .name').forEach((n, i) => { n.textContent = 'ERROR_' + (i * 7919 % 1000); })" },
  { name: 'Rewrite the title forever', code: "setInterval(() => { document.querySelector('h1').textContent = Math.random().toString(36).slice(2, 12).toUpperCase(); }, 150)" },
  { name: 'Break the menu code (its render)', code: "menu.render = function () { throw new Error('the menu was corrupted'); }; menu.render" },
  { name: 'Make the sky flash', code: "arcade.idleScene?.setBlack?.(true); setInterval(() => { document.body.style.filter = 'invert(' + (Math.random() < 0.5 ? 1 : 0) + ')'; }, 120)" },
  { name: 'Delete every other tile', code: "[...document.querySelectorAll('.tile')].filter((_, i) => i % 2).forEach((t) => t.remove())" },
  { name: 'Count the tiles', code: "document.querySelectorAll('.tile').length" },
];

const CSS = `
<style>
  #hud { z-index: 0; }   /* its own layer, so the start and pause cards (in #ui) always stay on top of this */
  .hud-bar { z-index: 40; }
  .cp-frame { position:absolute; left:0; top:0; bottom:0; right:262px; width:calc(100% - 262px); height:100%; border:0; background:#0b0e17; pointer-events:auto; z-index:1; }
  .cp-frame.cp-wide { right:0; width:100%; }
  .cp-nocopy { position:absolute; left:0; top:60px; bottom:0; right:262px; display:grid; place-items:center; padding:30px; text-align:center; color:#e8ecff; font:15px/1.5 system-ui,sans-serif; z-index:2; pointer-events:none; }
  .cp-box { position:absolute; right:12px; top:62px; width:236px; max-height:calc(100% - 80px); overflow:auto; pointer-events:auto;
    background:rgba(8,10,20,.95); border:1px solid #ff2bd6; border-radius:10px; padding:10px 12px; color:#e8ecff;
    font:12px/1.35 ui-monospace,Consolas,monospace; box-shadow:0 0 22px rgba(255,43,214,.35); z-index:6; }
  .cp-box h3 { margin:0 0 2px; font-size:13px; letter-spacing:.14em; color:#ff2bd6; }
  .cp-safe { color:#39ff88; font-size:11px; margin-bottom:8px; }
  .cp-box label { display:flex; align-items:center; gap:7px; margin:3px 0; cursor:pointer; }
  .cp-box input[type=range] { width:100%; accent-color:#ff2bd6; }
  .cp-row { display:flex; gap:6px; flex-wrap:wrap; margin:6px 0; }
  .cp-box button, .cp-box select { background:#1b1f38; color:#e8ecff; border:1px solid #4a3d7a; border-radius:6px; padding:5px 8px; font:inherit; cursor:pointer; }
  .cp-box select { width:100%; }
  .cp-box button:hover { border-color:#ff2bd6; }
  .cp-box button.cp-danger { background:#4a0f2a; border-color:#ff3030; }
  .cp-box button.on { background:#ff2bd6; color:#0b0e17; border-color:#ff2bd6; }
  .cp-sub { margin:9px 0 3px; color:#8f98c8; text-transform:uppercase; font-size:10px; letter-spacing:.12em; }
  .cp-code { width:100%; box-sizing:border-box; height:92px; resize:vertical; background:#05060a; color:#9fffd0; border:1px solid #4a3d7a; border-radius:6px; padding:5px 6px; font:11px/1.35 ui-monospace,Consolas,monospace; }
  .cp-out { height:84px; overflow:auto; background:#05060a; border-radius:6px; padding:4px 6px; color:#39ff88; font-size:11px; white-space:pre-wrap; word-break:break-word; }
  .cp-out .e { color:#ff6b6b; }
  .cp-out .s { color:#8f98c8; }
  .cp-code-big { color:#ffe14a; letter-spacing:.2em; font-size:18px; font-weight:700; }
  .cp-url { word-break:break-all; color:#6ee7ff; font-size:11px; margin:2px 0; }
  .cp-mini { position:absolute; right:12px; top:62px; pointer-events:auto; z-index:6; }
</style>`;

const panelHtml = () => `
  <div class="cp-box" data-cp="box">
    <h3>CORRUPTION PANEL</h3>
    <div class="cp-safe">A sealed copy. The real arcade can't be touched from here.</div>
    <div class="cp-sub">Corruption level <span data-cp="levelText">0%</span></div>
    <input type="range" min="0" max="100" value="0" data-cp="level">
    <div class="cp-sub">Clicking a tile in the copy</div>
    <div class="cp-row">
      <button type="button" data-act="tool-corrupt" class="on">Corrupts</button>
      <button type="button" data-act="tool-repair">Repairs</button>
      <button type="button" data-act="tool-play">Plays</button>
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
      <button type="button" data-act="reload">Reboot the copy</button>
    </div>
    <div class="cp-sub">Code (runs inside the copy, live)</div>
    <select data-cp="snippet"><option value="">Pick an example…</option>${SNIPPETS.map((s, i) => `<option value="${i}">${s.name}</option>`).join('')}</select>
    <textarea class="cp-code" data-cp="code" spellcheck="false" placeholder="engine.corruptRandom(5)&#10;document.title = 'oops'&#10;menu.render = () => { throw 1 }"></textarea>
    <div class="cp-row"><button type="button" data-act="run" class="on">Run (Ctrl+Enter)</button><button type="button" data-act="clear-out">Clear</button></div>
    <div class="cp-out" data-cp="out"></div>
    <div class="cp-sub">Remote control</div>
    <div data-cp="remote"><button type="button" data-act="remote-on">Control from another device</button></div>
    <div class="cp-row"><button type="button" data-act="hide">Hide panel (C)</button></div>
  </div>
  <button type="button" class="cp-mini" data-act="show" hidden>Corruption panel (C)</button>`;

/** The address of the sealed copy (this same page, framed). Null when this page cannot be framed (the desktop app's own window). */
export function copyUrl(loc = (typeof location !== 'undefined' ? location : null), hostPort = null) {
  if (!loc) return null;
  if (loc.protocol === 'file:') return hostPort ? `http://localhost:${hostPort}/?corruptcopy=1` : null;
  return `${loc.origin}${loc.pathname}?corruptcopy=1`;
}

const timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

export default class Corruption extends Game {
  start() {
    this.fx = Object.fromEntries(EFFECTS.map((e) => [e.id, e.on]));
    this.level = 0;
    this.tool = 'corrupt';
    this.spread = false;
    this.speed = 4;
    this.state = { broken: 0, total: 0, avg: 0 };
    this.remote = null;
    this.outLines = [];
    this.pending = new Map();      // eval id -> where the answer goes
    this.upQueue = [];             // what is waiting to be sent to a remote screen
    this.evalCount = 0;
    this.panelVisible = true;

    this.scene.background = null;
    this.panel = this.hud.panel?.(CSS + panelHtml()) ?? null;
    if (!this.panel) return;       // no page (tests): nothing to show

    this.bindPanel();
    this.hud.hint('A sealed copy of the arcade. Click its tiles to corrupt them, use the panel, or type code that runs inside it.');
    this.openCopy();
  }

  // ------------------------------------------------------------------ the copy

  /** Says why there is no copy, in the space where it would be. */
  noCopy(text) {
    this.panel?.querySelector('.cp-nocopy')?.remove();
    const note = document.createElement('div');
    note.className = 'cp-nocopy';
    note.textContent = text;
    this.panel?.prepend(note);
  }

  async openCopy() {
    if (typeof window !== 'undefined' && window.__corruptCopy) { this.noCopy('This is already a copy, and a copy inside a copy would never end. Open Corruption from the real arcade.'); return; }
    let port = null;
    if (typeof location !== 'undefined' && location.protocol === 'file:') {
      // The desktop app's window is a file, which cannot be framed safely: use the server the app runs on this computer.
      try { const info = await desktopHost()?.info?.(); if (info?.ok) port = info.port; } catch { /* no host server */ }
    }
    const url = copyUrl(location, port);
    if (!url) {
      this.noCopy('The copy needs the website, or the server inside the Windows app (Host in the menu). It is not running here yet.');
      return;
    }
    const frame = document.createElement('iframe');
    frame.className = 'cp-frame';
    frame.title = 'Sealed copy of the arcade';
    // Scripts may run (it is the arcade), but with no same-origin access it can never reach this page's storage, cookies or DOM.
    frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-forms');
    // The stars matter: a sealed page belongs to no site, so in Firefox a permission without one never reaches it (and reading a controller threw an error on every frame).
    frame.setAttribute('allow', 'autoplay *; gamepad *; fullscreen *');
    frame.src = url;
    this.panel.prepend(frame);
    this.frame = frame;
    this.waitForCopy();

    this.onMessage = (e) => {
      if (!this.frame || e.source !== this.frame.contentWindow) return;   // only our own copy speaks to us
      const m = e.data;
      if (!m || m.source !== 'corruption-copy') return;
      this.fromCopy(m);
    };
    window.addEventListener('message', this.onMessage);

  }

  /** The copy is loading: say so, and if it never answers say that too, instead of leaving a black screen. */
  waitForCopy() {
    this.copyReady = false;
    this.noCopy('Starting the copy of the arcade…');
    clearTimeout(this.bootTimer);
    // Some places cannot run a sealed copy (an app that serves its own files without allowing other pages to load them).
    this.bootTimer = setTimeout(() => {
      if (!this.copyReady) this.noCopy('The copy did not start. Try "Reboot the copy" in the panel. If that does not help, this version of the app cannot run it; the website and the Windows app can.');
    }, 20000);
  }

  /** Orders to the copy. Only the shapes the agent understands are ever sent. */
  toCopy(msg) {
    try { this.frame?.contentWindow?.postMessage(msg, '*'); } catch { /* the copy is still loading */ }
  }

  fromCopy(m) {
    if (m.t === 'hello') {
      this.copyReady = true;
      clearTimeout(this.bootTimer);
      this.panel?.querySelector('.cp-nocopy')?.remove();
      // A freshly booted copy starts clean: give it the settings the panel shows.
      this.toCopy({ t: 'cmd', name: 'tool-' + this.tool });
      for (const [id, on] of Object.entries(this.fx)) this.toCopy({ t: 'cmd', name: 'effect', arg: { id, on } });
      this.toCopy({ t: 'cmd', name: 'spread', arg: this.spread });
      this.toCopy({ t: 'cmd', name: 'speed', arg: this.speed });
      this.toCopy({ t: 'cmd', name: 'level', arg: this.level });
      this.say('the copy booted', 's');
    } else if (m.t === 'state') {
      this.state = { broken: m.broken, total: m.total, avg: m.avg };
      this.syncPanel(m);
    } else if (m.t === 'result') {
      const text = m.ok ? `← ${m.value}` : `✗ ${m.error}`;
      if (this.pending.has(m.id)) { this.pending.delete(m.id); this.say(text, m.ok ? '' : 'e'); }
    } else if (m.t === 'console') {
      this.say(`[${m.level}] ${m.text}`, m.level === 'error' ? 'e' : 's');
    } else if (m.t === 'log') {
      this.say(m.line, 's');
    }
    if (this.remote?.open && ['state', 'result', 'console', 'log', 'hello'].includes(m.t)) this.queueUp(m);
  }

  // ------------------------------------------------------------------ panel

  $(sel) { return this.panel?.querySelector(sel) ?? null; }

  bindPanel() {
    const p = this.panel;
    // The arcade reads clicks on the whole window; keep everything done on this panel off it.
    this.onPanelDown = (e) => e.stopPropagation();
    this.onPanelClick = (e) => {
      const b = e.target.closest?.('[data-act]');
      if (b) this.act(b.dataset.act);
    };
    this.onPanelInput = (e) => {
      const t = e.target;
      this.localAt = Date.now();   // the copy's own report must not undo what is being dragged right now
      if (t.dataset?.fx) { this.fx[t.dataset.fx] = t.checked; this.toCopy({ t: 'cmd', name: 'effect', arg: { id: t.dataset.fx, on: t.checked } }); }
      else if (t.dataset?.cp === 'level') { this.level = Number(t.value) / 100; this.toCopy({ t: 'cmd', name: 'level', arg: this.level }); this.showLevel(); }
      else if (t.dataset?.cp === 'spread') { this.spread = t.checked; this.toCopy({ t: 'cmd', name: 'spread', arg: this.spread }); }
      else if (t.dataset?.cp === 'speed') { this.speed = Number(t.value); this.toCopy({ t: 'cmd', name: 'speed', arg: this.speed }); }
      else if (t.dataset?.cp === 'snippet') {
        const s = SNIPPETS[Number(t.value)];
        if (s) this.$('[data-cp=code]').value = s.code;
      }
    };
    this.onKey = (e) => {
      if (e.target?.dataset?.cp === 'code' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.act('run'); }
      e.stopPropagation();   // typing in the code box must not drive the arcade's own keys (C, Space...)
    };
    p.addEventListener('pointerdown', this.onPanelDown);
    p.addEventListener('click', this.onPanelClick);
    p.addEventListener('input', this.onPanelInput);
    p.addEventListener('keydown', this.onKey);
    p.addEventListener('keyup', (e) => e.stopPropagation());
  }

  showLevel() {
    const lt = this.$('[data-cp=levelText]');
    if (lt) lt.textContent = `${Math.round(this.level * 100)}%`;
  }

  /** Mirrors what the copy says is happening (so a remote screen changing things shows here too). */
  syncPanel(m) {
    if (Date.now() - (this.localAt || 0) < 900) return;
    if (typeof m.level === 'number' && Math.abs(m.level - this.level) > 0.004) {
      this.level = m.level;
      const s = this.$('[data-cp=level]'); if (s) s.value = String(Math.round(m.level * 100));
    }
    if (m.tool && m.tool !== this.tool) this.tool = m.tool;
    this.panel?.querySelectorAll('[data-act^=tool-]').forEach((b) => b.classList.toggle('on', b.dataset.act === `tool-${this.tool}`));
    if (m.fx) for (const [id, on] of Object.entries(m.fx)) {
      this.fx[id] = on;
      const c = this.$(`[data-fx=${id}]`); if (c && c.checked !== on) c.checked = on;
    }
    if (typeof m.spread === 'boolean') { this.spread = m.spread; const c = this.$('[data-cp=spread]'); if (c && c.checked !== m.spread) c.checked = m.spread; }
    this.showLevel();
  }

  say(text, cls = '') {
    this.outLines.push({ text, cls });
    if (this.outLines.length > 60) this.outLines.shift();
    const out = this.$('[data-cp=out]');
    if (!out) return;
    const line = document.createElement('div');
    if (cls) line.className = cls;
    line.textContent = text;
    out.appendChild(line);
    while (out.childNodes.length > 60) out.firstChild.remove();
    out.scrollTop = out.scrollHeight;
  }

  /** Everything a panel button can do — the same names the remote screen uses. */
  act(name) {
    switch (name) {
      case 'random': case 'burst': case 'all': case 'repair': case 'crash':
        if (this.copyReady) this.toCopy({ t: 'cmd', name }); else this.say('The copy is not running yet, so there is nothing to break.', 'e');
        break;
      case 'tool-corrupt': case 'tool-repair': case 'tool-play':
        this.tool = name.slice(5);
        this.toCopy({ t: 'cmd', name });
        this.panel?.querySelectorAll('[data-act^=tool-]').forEach((b) => b.classList.toggle('on', b.dataset.act === name));
        break;
      case 'reload': this.reloadCopy(); break;
      case 'run': this.runCode(this.$('[data-cp=code]')?.value ?? ''); break;
      case 'clear-out': { const o = this.$('[data-cp=out]'); if (o) o.textContent = ''; this.outLines = []; break; }
      case 'hide': this.setPanelVisible(false); break;
      case 'show': this.setPanelVisible(true); break;
      case 'remote-on': this.startRemote(); break;
      case 'remote-off': this.stopRemote(); break;
      default: return false;
    }
    return true;
  }

  /** Sends code into the copy and waits for what it says. */
  runCode(code, from = 'you') {
    if (!code.trim()) return null;
    const id = `e${++this.evalCount}`;
    this.pending.set(id, from);
    this.say(`${from === 'you' ? '→' : '→ (remote)'} ${code.length > 90 ? `${code.slice(0, 90)}…` : code}`, 's');
    this.toCopy({ t: 'eval', id, code });
    return id;
  }

  reloadCopy() {
    if (!this.frame) return;
    this.waitForCopy();
    this.frame.src = this.frame.src;   // boots a fresh, clean copy
    this.say('rebooting the copy…', 's');
  }

  setPanelVisible(on) {
    this.panelVisible = on;
    const box = this.$('[data-cp=box]');
    const mini = this.$('.cp-mini');
    if (box) box.hidden = !on;
    if (mini) mini.hidden = on;
    this.frame?.classList.toggle('cp-wide', !on);
  }

  // ------------------------------------------------------------------ remote control

  /** Places for the relay, best first: this page's own server, then the server inside the Windows app. */
  async relayBases() {
    const bases = [];
    const add = (b) => { b = String(b || '').replace(/\/+$/, ''); if (b && !bases.includes(b)) bases.push(b); };
    if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) add(location.origin);
    try { add(hubUrl()); } catch { /* no hub chosen */ }
    let info = null;
    try { info = await desktopHost()?.info?.(); } catch { /* not the desktop app */ }
    if (info?.ok) add(`http://localhost:${info.port}`);
    return { bases, info };
  }

  async startRemote() {
    const box = this.$('[data-cp=remote]');
    if (!box) return;
    box.innerHTML = '<span class="cp-sub">Connecting…</span>';
    const { bases, info } = await this.relayBases();
    let session = null;
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/corrupt/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: timeout(5000) });
        const j = await res.json();
        if (j.ok) { session = { base, code: j.code, token: j.token }; break; }
      } catch { /* try the next one */ }
    }
    if (!session) {
      box.innerHTML = '<div class="cp-sub">The remote control needs the server inside the Windows app (Host in the menu) or the website\'s server, and none answered.</div><button type="button" data-act="remote-on">Try again</button>';
      return;
    }
    this.remote = { ...session, open: true, since: 0, info };
    // The links other devices should open: this computer's Wi-Fi addresses when the relay is on this computer.
    const here = /\/\/(localhost|127\.0\.0\.1)/.test(session.base);
    const bases2 = here && info?.addresses?.length ? info.addresses.map((a) => `${info.scheme || 'http'}://${a.ip}:${info.port}`) : [session.base];
    const links = bases2.map((b) => `${b}/corruption-remote.html?code=${session.code}`);
    box.innerHTML = `<div>Open this on the other device:</div>${links.map((l) => `<div class="cp-url">${l}</div>`).join('')}
      <div>or open <b>corruption-remote.html</b> there and type the code:</div><div class="cp-code-big">${session.code}</div>
      <div class="cp-safe">It can only reach this sealed copy. Anyone with the code can type code into the copy, so only share it with who you want to.</div>
      <button type="button" data-act="remote-off" class="cp-danger">Stop remote control</button>`;
    this.say(`remote control on: code ${session.code}`, 's');
    this.pollRemote();
    this.pumpUp();
  }

  async post(action, body) {
    const r = this.remote;
    const res = await fetch(`${r.base}/api/corrupt/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: r.code, token: r.token, ...body }) });
    return res.json();
  }

  /** Waits for orders from the other device and forwards the allowed ones (and only those) to the copy. */
  async pollRemote() {
    while (this.remote?.open) {
      try {
        const j = await this.post('host-poll', { since: this.remote.since });
        if (!j.ok) { this.say('remote control ended', 's'); this.stopRemote(false); return; }
        this.remote.since = j.last ?? this.remote.since;
        for (const { msg } of j.msgs) this.fromRemote(msg);
      } catch { await new Promise((r) => setTimeout(r, 1500)); }
    }
  }

  fromRemote(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'cmd' && typeof m.name === 'string') {
      if (m.name === 'reload') this.reloadCopy(); else this.toCopy({ t: 'cmd', name: m.name, arg: m.arg });
    } else if (m.t === 'eval' && typeof m.code === 'string') {
      // The answer goes back to the remote screen under the id it chose.
      this.toCopy({ t: 'eval', id: String(m.id || '').slice(0, 20) || `r${++this.evalCount}`, code: m.code });
      this.say(`→ (remote) ${m.code.length > 80 ? `${m.code.slice(0, 80)}…` : m.code}`, 's');
    } else if (m.t === 'reload') this.reloadCopy();
    else if (m.t === 'ping') this.queueUp({ t: 'pong' });
  }

  queueUp(m) {
    if (m.t === 'state') this.upQueue = this.upQueue.filter((x) => x.t !== 'state');   // only the newest state matters
    this.upQueue.push(m);
    if (this.upQueue.length > 80) this.upQueue.splice(0, this.upQueue.length - 80);
  }

  async pumpUp() {
    while (this.remote?.open) {
      await new Promise((r) => setTimeout(r, 350));
      if (!this.upQueue.length) continue;
      const msgs = this.upQueue.splice(0, 40);
      try { await this.post('up', { msgs }); } catch { /* it will catch up */ }
    }
  }

  async stopRemote(tell = true) {
    const r = this.remote;
    if (!r) return;
    r.open = false;
    if (tell) { try { await this.post('close', {}); } catch { /* already gone */ } }
    this.remote = null;
    const box = this.$('[data-cp=remote]');
    if (box) box.innerHTML = '<button type="button" data-act="remote-on">Control from another device</button>';
  }

  // ------------------------------------------------------------------ frame

  update() {
    if (this.input.hit('KeyC')) this.setPanelVisible(!this.panelVisible);
    this.hud.stat('Broken', `${this.state.broken} / ${this.state.total || '—'}`);
    this.hud.stat('Corruption', `${Math.round(this.state.avg * 100)}%`, this.state.avg > 0.7);
  }

  dispose() {
    this.stopRemote(true);
    clearTimeout(this.bootTimer);
    if (this.onMessage) window.removeEventListener('message', this.onMessage);
    this.panel?.removeEventListener('pointerdown', this.onPanelDown);
    this.panel?.removeEventListener('click', this.onPanelClick);
    this.panel?.removeEventListener('input', this.onPanelInput);
    this.panel?.removeEventListener('keydown', this.onKey);
    if (this.frame) { this.frame.src = 'about:blank'; this.frame.remove(); this.frame = null; }
  }
}
