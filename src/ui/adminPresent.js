import { AdminGift } from '../engine/AdminGift.js';

/**
 * What comes out of the Christmas present (TreeSecret.js): "Admin" appears above it, then flies into Settings and becomes the button
 * right below Fade (or below the last switch, in an arcade without Fade). That button opens the admin console without the password
 * until Christmas is over; after that it is back at the bottom of the list and asks for the password again.
 */

/** Puts the Admin button where it belongs: right below Fade while the present lasts, otherwise at the end of the list. Returns it. */
export function placeAdminButton(root) {
  const box = root.querySelector('.settings-box');
  const btn = box?.querySelector('.ad-btn');
  if (!btn || AdminGift.active() === btn.classList.contains('gift')) return btn ?? null;
  if (btn.classList.contains('gift')) {            // admin was locked again
    btn.classList.remove('gift', 'landed', 'arriving');
    ({ html: btn.innerHTML, title: btn.title } = btn.plain);
    box.append(btn);
    return btn;
  }
  btn.plain = { html: btn.innerHTML, title: btn.title };
  btn.classList.add('gift');
  btn.innerHTML = '<span aria-hidden="true">&#127873;</span>Admin';
  btn.title = 'Your Christmas present: the admin console, no password needed until 6 January';
  // The list is several columns wide, so the two share one cell: that way it really is below it.
  const above = box.querySelector('[data-cycle="fadeMode"]') ?? box.querySelector('[data-setting="compact"]');
  let cell = above?.closest('.gift-cell');
  if (above && !cell) { cell = document.createElement('div'); cell.className = 'gift-cell'; above.replaceWith(cell); cell.append(above); }
  cell?.append(btn);
  return btn;
}

/** present: { x, y, ok, text } from the present as it opens, x and y in screen pixels. `showMenu` is called when it sets off for Settings, so you see the present open first. */
export function adminArrives(root, present, showMenu) {
  document.querySelector('.xmas-admin.no')?.remove();
  const label = document.createElement('div');
  label.className = `xmas-admin${present.ok ? '' : ' no'}`;
  label.setAttribute('role', 'status');
  label.textContent = present.text;
  document.body.appendChild(label);
  const half = label.offsetWidth / 2 + 12;       // all of it stays on the screen, however long the words are
  label.style.left = `${Math.round(Math.min(innerWidth - half, Math.max(half, present.x)))}px`;
  label.style.top = `${Math.round(present.y)}px`;
  if (!present.ok) { setTimeout(() => label.remove(), 3600); return; }
  setTimeout(() => {
    const box = root.querySelector('.settings-box');
    if (!box) { label.remove(); return; }              // a game was opened meanwhile: the button is there next time
    showMenu?.();
    box.hidden = false;
    root.querySelector('.settings-btn')?.setAttribute('aria-expanded', 'true');
    const btn = placeAdminButton(root);
    btn.scrollIntoView({ block: 'center' });
    btn.classList.add('arriving');
    const from = label.getBoundingClientRect(); const to = btn.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2); const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const land = () => { label.remove(); btn.classList.remove('arriving'); btn.classList.add('landed'); };
    const base = 'translate(-50%, -50%)';
    const fly = label.animate?.([
      { transform: `${base} scale(1)` },
      { transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${Math.min(dy * 0.35, 0) - 90}px)) scale(1.15)`, offset: 0.4 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.42)` },
    ], { duration: 1050, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' });
    if (fly) fly.onfinish = land; else land();
  }, 1450);
}
