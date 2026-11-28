import { SLOTS, HOTBAR_SLOTS } from './inventory.js';

/**
 * The inventory screen (press E, or the INV button on a touch screen, or X on a controller).
 *   Creative: every block and tool in a palette; click one to put it in the hotbar slot you are holding (shift-click: the next
 *             free slot). Click a hotbar slot to select it, right-click it to empty it.
 *   Survival: your 27 stored slots above the hotbar. Click to pick a stack up and put it down, right-click to take half or
 *             put one down, shift-click to move a stack between the hotbar and the rest.
 * It only draws and handles clicks; the contents live in game.inv (inventory.js) and the game decides what a block is called
 * and looks like (game.iconHtml, game.itemName, game.paletteItems).
 */
export function inventoryHtml() {
  return `
    <style>
      .bc-inv-root { position:absolute; inset:0; display:grid; place-items:center; background:rgba(4,8,16,.62); pointer-events:auto; z-index:5; }
      .bc-inv-root[hidden] { display:none; }
      .bc-inv-card { background:rgba(22,28,44,.97); border:1px solid rgba(255,255,255,.22); border-radius:12px; padding:14px 16px 12px;
        width:min(520px, 96vw); max-height:92vh; display:flex; flex-direction:column; gap:10px; color:#fff; font:600 13px system-ui; box-shadow:0 18px 60px rgba(0,0,0,.6); }
      .bc-inv-head { display:flex; align-items:center; gap:10px; }
      .bc-inv-head b { font:800 17px system-ui; }
      .bc-inv-mode { color:rgba(255,255,255,.6); font-size:12px; }
      .bc-inv-x { margin-left:auto; border:none; background:rgba(255,255,255,.12); color:#fff; border-radius:6px; font:700 18px/1 system-ui; padding:3px 9px; cursor:pointer; }
      .bc-inv-palette { display:grid; grid-template-columns:repeat(auto-fill, minmax(46px, 1fr)); gap:4px; overflow-y:auto; max-height:34vh; padding:2px; }
      .bc-inv-grid { display:grid; grid-template-columns:repeat(9, 1fr); gap:4px; }
      .bc-inv-slot { position:relative; aspect-ratio:1; min-height:42px; border-radius:6px; border:2px solid rgba(255,255,255,.14); background:rgba(255,255,255,.06);
        display:grid; place-items:center; cursor:pointer; padding:0; color:#fff; }
      .bc-inv-slot:hover { border-color:#9be7ff; background:rgba(110,231,255,.14); }
      .bc-inv-slot.on { border-color:#fff; background:rgba(255,255,255,.16); }
      .bc-inv-slot .bc-count { right:4px; bottom:2px; }
      .bc-inv-slot .bc-key { top:1px; left:4px; }
      .bc-inv-label { color:rgba(255,255,255,.55); font:700 10px system-ui; text-transform:uppercase; letter-spacing:.5px; margin:2px 0 -4px; }
      .bc-inv-hint { color:rgba(255,255,255,.5); font:500 11px/1.4 system-ui; }
      .bc-inv-cursor { position:fixed; left:0; top:0; width:44px; height:44px; pointer-events:none; display:none; z-index:7; transform:translate(-50%,-50%); place-items:center; }
      .bc-inv-cursor .bc-count { right:0; bottom:0; }
    </style>
    <div class="bc-inv-root" hidden>
      <div class="bc-inv-card" role="dialog" aria-label="Inventory">
        <div class="bc-inv-head"><b>Inventory</b><span class="bc-inv-mode"></span><button class="bc-inv-x" type="button" aria-label="Close">&times;</button></div>
        <div class="bc-inv-body"></div>
        <div class="bc-inv-hint"></div>
      </div>
      <div class="bc-inv-cursor"></div>
    </div>`;
}

export function createInventoryUi(game) {
  const panel = game.hud.$panel;
  const root = panel?.querySelector('.bc-inv-root');
  if (!root) return null;
  const body = root.querySelector('.bc-inv-body');
  const cursorEl = root.querySelector('.bc-inv-cursor');
  let cursor = null;   // the stack being carried (survival)
  let isOpen = false;

  const slotHtml = (i, extra = '') => {
    const it = game.inv.get(i);
    const count = !game.rules.infiniteBlocks && it && it.n > 1 ? `<span class="bc-count">${it.n}</span>` : '';
    return `<button type="button" class="bc-inv-slot${i === game.slot && i < HOTBAR_SLOTS ? ' on' : ''}" data-slot="${i}" title="${it ? game.itemName(it.id) : ''}">${extra}${it ? game.iconHtml(it.id) : ''}${count}</button>`;
  };

  function draw() {
    const creative = game.rules.infiniteBlocks;
    root.querySelector('.bc-inv-mode').textContent = creative ? 'Creative: every block is free' : 'Survival';
    const hotbar = Array.from({ length: HOTBAR_SLOTS }, (_, i) => slotHtml(i, `<span class="bc-key">${i + 1}</span>`)).join('');
    if (creative) {
      const palette = game.paletteItems().map((id) => `<button type="button" class="bc-inv-slot" data-item="${id}" title="${game.itemName(id)}">${game.iconHtml(id)}</button>`).join('');
      body.innerHTML = `<div class="bc-inv-label">Blocks and tools</div><div class="bc-inv-palette">${palette}</div><div class="bc-inv-label">Hotbar</div><div class="bc-inv-grid">${hotbar}</div>`;
      root.querySelector('.bc-inv-hint').textContent = 'Click a block to put it in the selected hotbar slot. Shift-click puts it in the next free slot. Right-click a slot to empty it. Press 1 to 9 to pick a slot.';
    } else {
      const main = Array.from({ length: SLOTS - HOTBAR_SLOTS }, (_, k) => slotHtml(HOTBAR_SLOTS + k)).join('');
      body.innerHTML = `<div class="bc-inv-label">Backpack</div><div class="bc-inv-grid">${main}</div><div class="bc-inv-label">Hotbar</div><div class="bc-inv-grid">${hotbar}</div>`;
      root.querySelector('.bc-inv-hint').textContent = 'Click to pick up and put down a stack. Right-click takes half or puts one down. Shift-click moves a stack between the hotbar and the backpack. Blocks you dig land here.';
    }
    drawCursor();
  }

  function drawCursor() {
    if (!cursor) { cursorEl.style.display = 'none'; cursorEl.innerHTML = ''; return; }
    cursorEl.style.display = 'grid';
    cursorEl.innerHTML = `${game.iconHtml(cursor.id)}${cursor.n > 1 ? `<span class="bc-count">${cursor.n}</span>` : ''}`;
  }

  function firstFreeHotbar() {
    for (let i = 0; i < HOTBAR_SLOTS; i++) if (!game.inv.get(i)) return i;
    return -1;
  }

  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('mousemove', (e) => { cursorEl.style.left = `${e.clientX}px`; cursorEl.style.top = `${e.clientY}px`; });
  root.querySelector('.bc-inv-x').addEventListener('click', () => close());
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });

  body.addEventListener('mousedown', (e) => {
    const right = e.button === 2;
    const palette = e.target.closest('[data-item]');
    if (palette && game.rules.infiniteBlocks) {   // creative palette
      const raw = palette.dataset.item;
      const id = /^\d+$/.test(raw) ? Number(raw) : raw;
      if (right) return;
      const slot = e.shiftKey ? firstFreeHotbar() : game.slot;
      game.inv.set(slot >= 0 ? slot : game.slot, id);
      if (e.shiftKey && slot >= 0) game.selectSlot(slot); else game.refreshHotbar();
      game.audio.blip(3);
      draw();
      return;
    }
    const el = e.target.closest('[data-slot]');
    if (!el) return;
    const i = Number(el.dataset.slot);
    if (game.rules.infiniteBlocks) {   // creative hotbar: select, or (right-click) empty
      if (right) { game.inv.set(i, null); game.refreshHotbar(); game.audio.blip(1); draw(); return; }
      game.selectSlot(i);
      draw();
      return;
    }
    // survival
    if (e.shiftKey) { game.inv.quickMove(i); }
    else cursor = game.inv.click(i, cursor, right);
    game.refreshHotbar();
    game.audio.blip(2);
    draw();
  });

  function onKey(e) {
    if (e.code === 'KeyE' || e.key === 'Escape' || e.code === 'Tab') { e.stopImmediatePropagation(); e.preventDefault(); close(); return; }
    const m = /^Digit([1-9])$/.exec(e.code);
    if (m) { game.selectSlot(Number(m[1]) - 1); e.stopImmediatePropagation(); e.preventDefault(); draw(); }
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    game.invOpen = true;
    try { game.input.exitLock(); } catch { /* no pointer lock in tests */ }
    draw();
    root.hidden = false;
    addEventListener('keydown', onKey, true);
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    game.invOpen = false;
    root.hidden = true;
    removeEventListener('keydown', onKey, true);
    if (cursor) {   // put back what is being carried; whatever does not fit is lost, like dropping it
      game.inv.add(cursor.id, cursor.n);
      cursor = null;
      drawCursor();
    }
    game.refreshHotbar();
  }

  return {
    open, close,
    toggle: () => (isOpen ? close() : open()),
    isOpen: () => isOpen,
    refresh: () => { if (isOpen) draw(); },
  };
}
