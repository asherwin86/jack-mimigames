import { otherArcades, switchTo, windowsApp } from '../engine/Arcades.js';
import { platform } from '../engine/Install.js';
import { keepInside } from '../engine/ParentalState.js';

/**
 * "Switch arcade": pick 51, 100, 200 or 1000 Mimi Games and go there (see engine/Arcades.js for what going there means on each
 * device). An arcade that is not on this device says so, with a way to get it. Lives on document.body like the account window.
 */
let open = null;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** `note`: a sentence to start with, instead of the question. */
export function openSwitchDialog({ note = '' } = {}) {
  if (open || keepInside()) return;   // parental controls: no way out of the arcade
  const app = windowsApp();
  const arcades = otherArcades();
  const root = document.createElement('div');
  root.className = 'acct-backdrop';
  document.body.appendChild(root);
  const close = () => { root.remove(); removeEventListener('keydown', onKey, true); open = null; };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } };
  addEventListener('keydown', onKey, true);
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  open = { close };

  root.innerHTML = `
    <div class="acct-card inst" role="dialog" aria-label="Switch arcade">
      <button class="acct-x" data-act="close" aria-label="Close">&times;</button>
      <h2>Switch arcade</h2>
      <p class="acct-note" data-el="note" aria-live="polite">${esc(note || 'Where do you want to go?')}</p>
      <div class="arc-list" data-el="list"></div>
    </div>`;
  const $note = root.querySelector('[data-el="note"]');
  const $list = root.querySelector('[data-el="list"]');
  const say = (text) => { $note.textContent = text; };

  const picture = (a) => `<img class="arc-pic" src="icons/arcade-${a.id}.webp" alt="" width="64" height="64" />`;
  const words = (a, extra = '') => `<span class="arc-text"><strong>${esc(a.name)}</strong><span>${esc(a.about)}</span>${extra}</span>`;
  /** An arcade you can go to is one big button. The others say why not, and how to get them. */
  const card = (a, found) => {
    if (found) return `<button class="arc-card" type="button" data-go="${a.id}">${picture(a)}${words(a)}<span class="arc-go" aria-hidden="true">Go &rarr;</span></button>`;
    const buttons = app
      ? `<button class="acct-btn small primary" type="button" data-get="${a.id}">Get it</button><button class="acct-btn small" type="button" data-find="${a.id}">I have it, find it</button>`
      : platform() === 'windows' ? `<button class="acct-btn small primary" type="button" data-get="${a.id}">Get the Windows app</button>` : '';
    return `<div class="arc-card off">${picture(a)}${words(a, `<em>${app ? 'Not on this computer yet.' : 'Only as a Windows app for now.'}</em>${buttons ? `<span class="arc-row">${buttons}</span>` : ''}`)}</div>`;
  };

  async function render() {
    let found = arcades.filter((a) => a.site).map((a) => a.id);
    if (app) {
      try { found = (await app.list()).filter((a) => a.found).map((a) => a.id); } catch { found = []; }
      if (!open) return;
    }
    $list.innerHTML = arcades.map((a) => card(a, found.includes(a.id))).join('');
    $list.querySelector('[data-go]')?.focus({ preventScroll: true });
  }

  async function go(id) {
    const a = arcades.find((x) => x.id === id);
    for (const b of $list.querySelectorAll('button')) b.disabled = true;
    say(app ? `Opening ${a.name}. This one closes.` : `Off to ${a.name}!`);
    const r = await switchTo(id);
    if (r.ok) { if (!app) close(); return; }
    await render();
    say(r.missing ? `${a.name} is not where it was. Press "I have it, find it" and pick it.` : r.msg || `Couldn't start ${a.name}.`);
  }

  root.querySelector('[data-act="close"]').onclick = close;
  $list.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = arcades.find((x) => x.id === (b.dataset.go || b.dataset.get || b.dataset.find));
    if (b.dataset.go) { go(a.id); return; }
    if (b.dataset.get) {
      window.open(a.setup, '_blank', 'noopener');
      say(`Your browser is downloading ${a.name}. Open the download to install it, then press Switch arcade again.`);
      return;
    }
    const r = await app.choose(a.id).catch(() => ({ ok: false }));
    if (r.ok) go(a.id);
    else if (!r.canceled) say(r.msg || `Couldn't use that file.`);
  });
  // Right-click an arcade in the Windows app: use another copy of it.
  $list.addEventListener('contextmenu', async (e) => {
    const b = e.target.closest('[data-go]');
    if (!app || !b) return;
    e.preventDefault();
    const r = await app.choose(b.dataset.go).catch(() => ({ ok: false }));
    if (!r.ok && !r.canceled) say(r.msg || `Couldn't use that file.`);
  });
  if (app) $list.innerHTML = arcades.map((a) => `<div class="arc-card off">${picture(a)}${words(a)}</div>`).join('');   // while it looks for them
  render();
}
