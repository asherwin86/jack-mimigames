import { isInstalledCopy } from './Install.js';
import { TARGET } from '../games/catalog.js';

/**
 * The arcades you can switch between: 51, 100, 200 and 1000 Mimi Games. Each is an app and a website of its own.
 *
 *  - In the Windows app, switching closes this app and starts the other one. Finding and starting it happens in the app's main
 *    process (electron/arcades.cjs); the page only says which one.
 *  - Everywhere else it goes to the other one's website: in the same tab on the web (so Back returns here), in the browser for the
 *    other installed copies. An arcade without a website (`site: null`) can only be switched to in the Windows app. Never put an
 *    address here before the website exists: until then anybody could claim it.
 */
const RELEASES = 'https://github.com/asherwin86';
export const ARCADES = [
  { id: '51', name: '51 Mimi Games', about: 'The sister arcade: Kart Circuit, Block Realm, Rival Arena and dozens more.', site: 'https://mimi-games-lg9l.onrender.com/', setup: `${RELEASES}/owen-minigames/releases/latest/download/51-mimi-games-windows-setup.exe` },
  { id: '100', name: '100 Mimi Games', about: '100 games in 3D, with Blockcraft, Kart Circuit and Corruption.', site: 'https://mimi-games-hzi0.onrender.com/', setup: `${RELEASES}/jack-mimigames/releases/latest/download/100-Mimi-Games-Setup.exe` },
  { id: '200', name: '200 Mimi Games', about: '200 games, an orange world, and a plane that drops the menu in.', site: null, setup: `${RELEASES}/jack-mimigames-200/releases/latest/download/200-Mimi-Games-Setup.exe` },
  { id: '1000', name: '1000 Mimi Games', about: 'The biggest one, and it is still growing.', site: null, setup: `${RELEASES}/jack-mimigames-1000/releases/latest/download/1000-Mimi-Games-Setup.exe` },
];
/** Which arcade this says it is: itself, except in the prank mode of 200, which pretends to be 100 and must then offer what the real 100 offers. */
let shown = String(TARGET);
export const pretendToBe = (id) => { shown = id ? String(id) : String(TARGET); };

/** The arcades to choose from: every one but this. */
export const otherArcades = () => ARCADES.filter((a) => a.id !== shown);
/** "51, 200 or 1000 Mimi Games" */
export const otherNames = () => `${otherArcades().map((a) => a.id).join(', ').replace(/, (\d+)$/, ' or $1')} Mimi Games`;

/** The switching half of the Windows app, or null everywhere else. */
export const windowsApp = () => { const a = typeof window !== 'undefined' ? window.mimiDesktop?.arcades : null; return a?.supported ? a : null; };

/** The address a switch goes to. `?fs=1` tells the other arcade it was reached by Switch, so it can go fullscreen (see armFullscreenOnArrival). */
export const switchUrl = (arcade) => `${arcade.site}?fs=1`;

/** Goes to another arcade. Resolves { ok: true }, { ok: false, missing: true } if there is nothing to switch to here, or { ok: false, msg }. */
export async function switchTo(id) {
  if (window.__corruptCopy) return { ok: false, msg: 'This is only a copy of the arcade. The real Switch button is on the real menu.' };   // inside the game Corruption
  const arcade = ARCADES.find((a) => a.id === id);
  const app = windowsApp();
  if (app) { try { return await app.launch(id); } catch { /* fall back to the website */ } }
  if (!arcade?.site) return { ok: false, missing: true };
  if (isInstalledCopy()) {
    try { window.open(switchUrl(arcade), '_blank', 'noopener'); return { ok: true }; } catch { /* fall through */ }
  }
  location.href = switchUrl(arcade);
  return { ok: true };
}

/**
 * Fullscreen on arrival. When the other arcade sends you here with `?fs=1`, this
 * page goes fullscreen so there is no browser bar.
 *
 * A browser only allows fullscreen after a tap or key press, and that does not
 * carry over to a new page. So: try straight away (some browsers allow it); if
 * refused, show a small "Tap anywhere for fullscreen" hint and do it on the first
 * tap or key press. iPhone Safari has no fullscreen for web pages at all, so
 * nothing happens there; it only loses its bar as a Home Screen app. Installed
 * copies (desktop app, Android app, Home Screen app) have no bar already.
 */
export function armFullscreenOnArrival() {
  let params;
  try { params = new URLSearchParams(location.search); } catch { return; }
  if (params.get('fs') !== '1') return;
  params.delete('fs');
  const rest = params.toString();
  try { history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash); } catch { /* no history API */ }

  const el = document.documentElement;
  const request = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!request || document.fullscreenElement || isInstalledCopy()) return;
  const go = () => {
    try { const r = request.call(el, { navigationUI: 'hide' }); return r && r.then ? r : Promise.resolve(); } catch (e) { return Promise.reject(e); }
  };
  go().catch(() => {
    const hint = document.createElement('div');
    hint.textContent = 'Tap anywhere for fullscreen';
    hint.setAttribute('role', 'status');
    hint.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483000;padding:8px 16px;border-radius:999px;background:rgba(8,12,20,.85);border:1px solid rgba(255,255,255,.3);color:#fff;font:700 13px system-ui,sans-serif;pointer-events:none;';
    document.body.appendChild(hint);
    const events = ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'keydown'];
    let timer = 0;
    let trying = false;
    const stop = () => { events.forEach((e) => removeEventListener(e, onGesture, true)); hint.remove(); clearTimeout(timer); };
    function onGesture(e) {
      if (e.type === 'keydown' && e.key === 'Escape') return;
      if (trying) return;
      trying = true;
      go().then(stop, () => { trying = false; });   // a press that does not count as a gesture is refused; wait for the next one
    }
    events.forEach((e) => addEventListener(e, onGesture, true));
    timer = setTimeout(stop, 10000);
  });
}
