// Browser test of the "Switch arcade" window: on the web, on an iPad and in a pretend Windows app (needs the page at the address given
// and Playwright). Usage: node check-switch-page.mjs <address> <this arcade's number> [folder for pictures or -] [parts, like web,pad]
import { chromium } from 'playwright';

const [BASE, HERE] = [process.argv[2] || 'http://127.0.0.1:5173/', process.argv[3] || '100'];
const pictures = process.argv[4] && process.argv[4] !== '-' ? process.argv[4] : null;
const only = process.argv[5]?.split(',');   // the parts do not depend on each other, so they can run at the same time
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
let failures = 0;
const ok = (n, c, x = '') => { if (!c) failures++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const errs = [];
const OTHERS = ['51', '100', '200', '1000'].filter((i) => i !== HERE);
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

/** `app`: which arcades the pretend Windows app says are on the computer (null: a browser). */
async function open({ ua = WINDOWS, app = null, viewport = { width: 1280, height: 800 }, touch = false, pad = false } = {}) {
  const ctx = await b.newContext({ viewport, userAgent: app ? `${ua} Electron/33.4.11` : ua, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  // The other arcades and the downloads are only pretend here. The arcade being tested may itself be on onrender.com.
  await ctx.route(/onrender\.com|github\.com/, (r) => (r.request().url().startsWith(new URL('/', BASE).href) ? r.continue() : r.fulfill({ contentType: 'text/html', body: '<title>the other one</title>' })));
  await p.addInitScript(({ app, touch, pad, others }) => {
    if (pad) { window.__pad = { id: 'pad', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad]; }
    window.__plugIn = () => dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: window.__pad }));
    if (!localStorage.getItem('mg.settings.v1')) localStorage.setItem('mg.settings.v1', JSON.stringify({ bgProps: false, planeDrop: false }));
    if (touch) Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });
    if (!app) return;
    window.__calls = []; window.__here = new Set(app); window.__answer = null;
    window.mimiDesktop = { arcades: {
      supported: true,
      list: async () => others.map((id) => ({ id, name: `${id} Mimi Games`, found: window.__here.has(id) })),
      choose: async (id) => { window.__calls.push(`choose ${id}`); const r = window.__pick || { ok: false, canceled: true }; if (r.ok) window.__here.add(id); return r; },
      launch: async (id) => { window.__calls.push(`launch ${id}`); return window.__answer || { ok: true }; },
    } };
  }, { app, touch, pad, others: OTHERS });
  await p.goto(`${BASE}?season=off&drop=off`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__mimiEngine && document.querySelector('.menu .tile'), null, { timeout: 30000 });
  await p.evaluate(() => { const e = window.__mimiEngine; e.renderer.setPixelRatio(0.3); e.resize(); });
  return p;
}
const press = async (p) => { await p.locator('.switch-btn').click(); await p.waitForSelector('.arc-card'); await p.waitForTimeout(120); };
const cards = (p) => p.$$eval('.arc-card', (c) => c.map((x) => ({ id: x.querySelector('img').src.match(/arcade-(\d+)/)[1], go: x.matches('button[data-go]'), get: !!x.querySelector('[data-get]'), find: !!x.querySelector('[data-find]'), why: x.querySelector('em')?.textContent || '', pic: x.querySelector('img').naturalWidth })));
const note = (p) => p.textContent('[data-el="note"]');
const shut = (p) => p.evaluate(() => !document.querySelector('.arc-list'));

if (!only || only.includes('web')) { // a browser on a computer
  const p = await open();
  ok('the button says Switch arcade, and which there are', /Switch arcade/.test(await p.textContent('.switch-btn')) && (await p.getAttribute('.switch-btn', 'title')) === `Go to another arcade: ${OTHERS[0]}, ${OTHERS[1]} or ${OTHERS[2]} Mimi Games`, await p.getAttribute('.switch-btn', 'title'));
  await press(p);
  const c = await cards(p);
  ok('the window has the other three arcades, with their pictures', c.map((x) => x.id).join() === OTHERS.join() && c.every((x) => x.pic > 0), JSON.stringify(c));
  ok('51 can be switched to from any browser', c.find((x) => x.id === '51').go);
  const off = c.filter((x) => !x.go);
  ok('one without a website says so and offers its Windows app', off.every((x) => x.get && !x.find && /Windows app/.test(x.why)), JSON.stringify(off));
  if (pictures) await p.screenshot({ path: `${pictures}/web.png` });
  if (off.length) {
    const [pop] = await Promise.all([p.waitForEvent('popup'), p.click(`[data-get="${off[0].id}"]`)]);
    ok('the download is the right installer', new RegExp(`github\\.com/.*/${off[0].id}-Mimi-Games-Setup\\.exe$`).test(pop.url()), pop.url());
    ok('and it says what to do next', /install it, then press Switch arcade again/.test(await note(p)));
  }
  await p.keyboard.press('Escape'); ok('Escape closes it', await shut(p));
  await press(p); await p.mouse.click(5, 5); ok('so does a click beside it', await shut(p));
  await press(p); await p.click('[data-act="close"]'); ok('and the cross', await shut(p));
  await press(p); await p.keyboard.press('Enter'); await p.waitForURL(/\?fs=1$/, { timeout: 8000 }).catch(() => {});
  ok('Enter takes the first one, in the same tab', /mimi-games-lg9l\.onrender\.com\/\?fs=1$/.test(p.url()), p.url());
  await p.context().close();
}
if (!only || only.includes('ipad')) { // an iPad
  const p = await open({ ua: IPAD, viewport: { width: 810, height: 1080 }, touch: true });
  await p.locator('.switch-btn').tap(); await p.waitForSelector('.arc-card'); await p.waitForTimeout(150);
  const c = await cards(p);
  ok('iPad: no Windows downloads offered', c.every((x) => !x.get && !x.find), JSON.stringify(c));
  const fits = await p.evaluate(() => { const r = document.querySelector('.acct-card').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && [...document.querySelectorAll('button.arc-card')].every((x) => x.getBoundingClientRect().height >= 60); });
  ok('iPad: it fits, with big buttons', fits);
  if (pictures) await p.screenshot({ path: `${pictures}/ipad.png` });
  const last = c.filter((x) => x.go).pop();
  await p.locator(`[data-go="${last.id}"]`).tap(); await p.waitForURL(/\?fs=1$/, { timeout: 8000 }).catch(() => {});
  ok(`iPad: one tap goes to ${last.id} Mimi Games`, /\?fs=1$/.test(p.url()) && !p.url().startsWith(BASE), p.url());
  await p.context().close();
}
if (!only || only.includes('phone')) { // a phone, lying down: the lowest window there is
  const p = await open({ viewport: { width: 740, height: 340 }, touch: true, ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36' });
  await p.locator('.switch-btn').tap(); await p.waitForSelector('.arc-card');
  const all = await p.evaluate(() => { const k = document.querySelector('.acct-card'); k.scrollTop = 9999; const l = [...document.querySelectorAll('.arc-card')].pop().getBoundingClientRect(); return l.bottom <= innerHeight; });
  ok('phone: the last one can be scrolled to', all);
  await p.context().close();
}
if (!only || only.includes('windows')) { // the Windows app
  const near = OTHERS.filter((i) => i !== '1000').pop(); const gone = OTHERS.filter((i) => i !== near);
  const p = await open({ app: [near] });
  await press(p); await p.waitForSelector(`[data-go="${near}"]`);
  const c = await cards(p);
  ok('Windows app: the one on this computer can be switched to', c.filter((x) => x.go).map((x) => x.id).join() === near, JSON.stringify(c));
  ok('Windows app: the others say they are not here, and how to get them', c.filter((x) => !x.go).every((x) => x.get && x.find && /Not on this computer yet/.test(x.why)));
  if (pictures) await p.screenshot({ path: `${pictures}/windows.png` });
  await p.click(`[data-go="${near}"]`); await p.waitForTimeout(150);
  ok('Windows app: it starts the right one and says so', (await p.evaluate(() => window.__calls.join())) === `launch ${near}` && (await note(p)).startsWith(`Opening ${near} Mimi Games`), await note(p));
  ok('Windows app: nothing else can be pressed meanwhile', await p.$$eval('.arc-list button', (x) => x.every((y) => y.disabled)));
  await p.context().close();

  const q = await open({ app: [near] });
  await press(q); await q.waitForSelector(`[data-find="${gone[0]}"]`);
  await q.click(`[data-find="${gone[0]}"]`); await q.waitForTimeout(100);
  ok('Windows app: closing the file picker changes nothing', (await q.evaluate(() => window.__calls.join())) === `choose ${gone[0]}` && !(await shut(q)));
  await q.evaluate(() => { window.__calls.length = 0; window.__pick = { ok: false, msg: 'That is this app.' }; }); await q.click(`[data-find="${gone[0]}"]`); await q.waitForTimeout(100);
  ok('Windows app: a wrong file is explained', (await note(q)) === 'That is this app.');
  await q.evaluate(() => { window.__calls.length = 0; window.__pick = { ok: true }; }); await q.click(`[data-find="${gone[0]}"]`); await q.waitForTimeout(150);
  ok('Windows app: picking the right file goes there at once', (await q.evaluate(() => window.__calls.join())) === `choose ${gone[0]},launch ${gone[0]}`);
  await q.context().close();

  const w = await open({ app: [near] });
  await press(w); await w.waitForSelector(`[data-go="${near}"]`); await w.evaluate(() => { window.__answer = { ok: false, missing: true }; window.__here.clear(); });
  await w.click(`[data-go="${near}"]`); await w.waitForFunction(() => !document.querySelector('.arc-list [data-go]')); await w.waitForTimeout(80);
  ok('Windows app: one that has just been removed is explained, not a dead button', /not where it was/.test(await note(w)), await note(w));
  await w.context().close();
}
if (!only || only.includes('pad')) { // a controller: the left stick's cursor and A
  const p = await open({ app: [OTHERS[1]], pad: true }); await p.evaluate(() => window.__plugIn());
  const point = async (sel) => {
    await p.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); const i = window.__mimiEngine.input; i.gpPointer.set(((r.left + r.width / 2) / innerWidth) * 2 - 1, 1 - ((r.top + r.height / 2) / innerHeight) * 2); i.usingGamepadPointer = true; }, sel);
    await p.waitForFunction((sel) => document.querySelector(sel)?.classList.contains('gp-hover'), sel, { timeout: 5000 });
  };
  const a = async () => { await p.evaluate(() => { window.__pad.buttons[0].pressed = true; }); await p.waitForTimeout(250); await p.evaluate(() => { window.__pad.buttons[0].pressed = false; }); await p.waitForTimeout(150); };
  await p.locator('.switch-btn').scrollIntoViewIfNeeded(); await point('.switch-btn'); await a();
  await p.waitForSelector(`[data-go="${OTHERS[1]}"]`, { timeout: 5000 });
  await point(`[data-go="${OTHERS[1]}"]`); ok('controller: the cursor lights up an arcade', true);
  await a(); ok('controller: A goes there', (await p.evaluate(() => window.__calls.join())) === `launch ${OTHERS[1]}`, await p.evaluate(() => window.__calls.join()));
  await p.context().close();
}
if (!only || only.includes('parental')) { // parental controls: "keep inside the arcade"
  const p = await open();
  await p.evaluate(() => { window.MimiParental = { ...window.MimiParental, keepInside: () => true, enabled: () => true, gameBlocked: () => false, status: () => ({ enabled: true, remaining: null }) }; document.querySelector('.switch-btn').click(); });
  await p.waitForTimeout(150); ok('parental controls: the window does not open', await shut(p));
  await p.context().close();
}
ok('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
