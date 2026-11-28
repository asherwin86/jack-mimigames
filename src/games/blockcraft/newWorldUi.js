import { GAME_MODES, DIFFICULTIES, WORLD_TYPES, cleanSettings } from './rules.js';

/**
 * The Create New World screen: name, seed, game mode (survival, creative, hardcore), difficulty (peaceful, easy, normal, hard)
 * and world type (normal, amplified, superflat, debug). Only collects choices; blockcraft.js builds the world.
 */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function newWorldHtml() {
  return `
    <style>
      .bc-nw-root { position:absolute; inset:0; display:grid; place-items:center; background:rgba(4,8,16,.7); pointer-events:auto; z-index:6; }
      .bc-nw-root[hidden] { display:none; }
      .bc-nw-card { background:rgba(22,28,44,.98); border:1px solid rgba(255,255,255,.22); border-radius:14px; padding:18px 20px 16px; width:min(560px, 96vw); max-height:94vh;
        overflow-y:auto; display:flex; flex-direction:column; gap:10px; color:#fff; font:600 13px system-ui; box-shadow:0 20px 70px rgba(0,0,0,.65); }
      .bc-nw-card h2 { margin:0; font:800 21px system-ui; }
      .bc-nw-row { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
      .bc-nw-card label.bc-nw-f { display:flex; flex-direction:column; gap:3px; color:rgba(255,255,255,.65); font:700 10px system-ui; text-transform:uppercase; letter-spacing:.5px; }
      .bc-nw-card input[type=text] { background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.22); border-radius:6px; color:#fff; padding:7px 9px; font:600 14px system-ui; }
      .bc-nw-h { color:rgba(255,255,255,.65); font:700 10px system-ui; text-transform:uppercase; letter-spacing:.5px; margin-top:4px; }
      .bc-nw-opts { display:grid; gap:6px; }
      .bc-nw-opts.c3 { grid-template-columns:repeat(3,1fr); }
      .bc-nw-opts.c4 { grid-template-columns:repeat(4,1fr); }
      .bc-nw-opt { border:2px solid rgba(255,255,255,.16); background:rgba(255,255,255,.06); color:#fff; border-radius:8px; padding:9px 4px; cursor:pointer; font:800 13px system-ui; }
      .bc-nw-opt:hover { border-color:#9be7ff; }
      .bc-nw-opt.on { border-color:#fff; background:rgba(110,231,255,.2); }
      .bc-nw-opt:disabled { opacity:.35; cursor:default; }
      .bc-nw-blurb { color:rgba(255,255,255,.7); font:500 12px/1.4 system-ui; min-height:2.8em; }
      .bc-nw-pvp { display:flex; align-items:center; gap:7px; font:600 12px system-ui; color:rgba(255,255,255,.85); cursor:pointer; }
      .bc-nw-pvp[hidden] { display:none; }
      .bc-nw-btns { display:flex; gap:8px; justify-content:flex-end; margin-top:4px; }
      .bc-nw-btns button { padding:9px 18px; border-radius:8px; border:1px solid rgba(255,255,255,.28); background:rgba(255,255,255,.1); color:#fff; font:800 13px system-ui; cursor:pointer; }
      .bc-nw-btns .bc-nw-create { background:#6ee7ff; color:#04121a; border-color:#6ee7ff; }
    </style>
    <div class="bc-nw-root" hidden>
      <div class="bc-nw-card" role="dialog" aria-label="Create new world">
        <h2>Create New World</h2>
        <div class="bc-nw-row">
          <label class="bc-nw-f">World name<input type="text" class="bc-nw-name" maxlength="24" placeholder="My world" autocomplete="off" /></label>
          <label class="bc-nw-f">Seed<input type="text" class="bc-seed-input bc-nw-seed" maxlength="24" placeholder="random" autocomplete="off" /></label>
        </div>
        <div class="bc-nw-h">Game mode</div>
        <div class="bc-nw-opts c3" data-group="mode">${GAME_MODES.map((m) => `<button type="button" class="bc-nw-opt" data-v="${m.id}">${esc(m.name)}</button>`).join('')}</div>
        <div class="bc-nw-blurb" data-blurb="mode"></div>
        <div class="bc-nw-h">Difficulty</div>
        <div class="bc-nw-opts c4" data-group="difficulty">${DIFFICULTIES.map((d) => `<button type="button" class="bc-nw-opt" data-v="${d.id}">${esc(d.name)}</button>`).join('')}</div>
        <div class="bc-nw-blurb" data-blurb="difficulty"></div>
        <div class="bc-nw-h">World type</div>
        <div class="bc-nw-opts c4" data-group="type">${WORLD_TYPES.map((t) => `<button type="button" class="bc-nw-opt" data-v="${t.id}">${esc(t.name)}</button>`).join('')}</div>
        <div class="bc-nw-blurb" data-blurb="type"></div>
        <label class="bc-nw-pvp bc-nw-pvp-row" title="A PvP world has hearts, fighting and AI bots (Multiplayer panel → Bots)"><input type="checkbox" class="bc-pvp-check" /> PvP world (hearts, fighting and AI bots, on top of the mode)</label>
        <div class="bc-nw-btns"><button type="button" class="bc-nw-cancel">Cancel</button><button type="button" class="bc-nw-create">Create New World</button></div>
      </div>
    </div>`;
}

/**
 * Wires the dialog. Returns { open(), close() }. `onCreate({ name, seedText, settings, pvp })` is called with the choices.
 */
export function bindNewWorld(panel, onCreate) {
  const root = panel?.querySelector('.bc-nw-root');
  if (!root) return null;
  const state = { mode: 'survival', difficulty: 'normal', type: 'normal' };
  const lists = { mode: GAME_MODES, difficulty: DIFFICULTIES, type: WORLD_TYPES };

  const refresh = () => {
    const clean = cleanSettings(state);
    Object.assign(state, clean);
    for (const g of Object.keys(lists)) {
      root.querySelectorAll(`[data-group="${g}"] .bc-nw-opt`).forEach((b) => b.classList.toggle('on', b.dataset.v === state[g]));
      const sel = lists[g].find((x) => x.id === state[g]);
      root.querySelector(`[data-blurb="${g}"]`).textContent = sel ? sel.blurb : '';
    }
    const diff = root.querySelectorAll('[data-group="difficulty"] .bc-nw-opt');
    const locked = state.mode === 'hardcore' || state.mode === 'creative';   // hardcore is always Hard; creative has nothing hostile
    diff.forEach((b) => { b.disabled = locked; });
    if (state.mode === 'creative') root.querySelector('[data-blurb="difficulty"]').textContent = 'Creative has no fighters, so difficulty does not matter here.';
    else if (state.mode === 'hardcore') root.querySelector('[data-blurb="difficulty"]').textContent = 'Hardcore is always Hard. One life.';
    root.querySelector('.bc-nw-pvp-row').hidden = state.mode !== 'creative';   // survival already has hearts and fighters
  };

  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  for (const el of root.querySelectorAll('input')) {
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') create(); });
    el.addEventListener('keyup', (e) => e.stopPropagation());
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.bc-nw-opt');
    if (b && !b.disabled) { state[b.parentElement.dataset.group] = b.dataset.v; refresh(); }
  });
  const close = () => { root.hidden = true; removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } };
  function create() {
    const settings = cleanSettings(state);
    const pvp = settings.mode === 'creative' && !!root.querySelector('.bc-pvp-check')?.checked;
    onCreate({ name: root.querySelector('.bc-nw-name').value.trim(), seedText: root.querySelector('.bc-nw-seed').value.trim(), settings, pvp });
    close();
  }
  root.querySelector('.bc-nw-create').addEventListener('click', create);
  root.querySelector('.bc-nw-cancel').addEventListener('click', close);
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });

  return {
    open() {
      root.querySelector('.bc-nw-name').value = '';
      root.querySelector('.bc-nw-seed').value = '';
      const pvp = root.querySelector('.bc-pvp-check'); if (pvp) pvp.checked = false;
      refresh();
      root.hidden = false;
      addEventListener('keydown', onKey, true);
      root.querySelector('.bc-nw-name').focus();
    },
    close,
  };
}
