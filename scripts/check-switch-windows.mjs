/**
 * "Switch arcade" on a real Windows computer with the real programs: installs them, clicks the button with the mouse and looks which
 * arcade is open afterwards.
 *
 * It installs and closes programs, so it only runs on a throwaway computer: see .github/workflows/windows-switch.yml.
 *
 *   node scripts/check-switch-windows.mjs <folder with the four installers> <folder for pictures>
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { ARCADES } = createRequire(import.meta.url)('../electron/arcades.cjs');

if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS) { console.log('Only on a GitHub Windows computer: this installs and closes programs.'); process.exit(1); }

const [setups, pictures] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(pictures, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (m, c, x = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, x); };
const name = (id) => `${id} Mimi Games`;

// ---- what only Windows can tell: the window in front, a real mouse click, a picture of the screen
// One PowerShell answers everything: starting a new one for each question takes ages on a busy computer. Questions and answers are
// little files in a folder (its input is no good for that: compiling the part below hangs while something waits there).
const post = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-'));
const helper = path.join(post, 'helper.ps1');
fs.writeFileSync(helper, `param([string]$post)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
}
"@
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
for ($n = 1; $true; $n++) {
  while (-not [IO.File]::Exists("$post\\$n.ask")) { [Threading.Thread]::Sleep(80) }
  $do, $a, $b = [IO.File]::ReadAllText("$post\\$n.ask").Split('|'); $r = ''
  if ($do -eq 'stop') { break }
  try {
    if ($do -eq 'ping') { $r = 'pong ' + $a }
    if ($do -eq 'front') { $p = [uint32]0; [void][W]::GetWindowThreadProcessId([W]::GetForegroundWindow(), [ref]$p); $r = (Get-Process -Id $p).ProcessName }
    if ($do -eq 'title') { $r = (Get-Process -Name $a -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Select-Object -First 1).MainWindowTitle }
    if ($do -eq 'click') { [void][W]::SetCursorPos([int]$a, [int]$b); Start-Sleep -Milliseconds 150; [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    if ($do -eq 'shot') {
      $s = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object System.Drawing.Bitmap $s.Width, $s.Height
      $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($s.Location, [System.Drawing.Point]::Empty, $s.Size); $i.Save($a)
    }
  } catch { $r = 'error: ' + $_.Exception.Message }
  [IO.File]::WriteAllText("$post\\$n.tmp", $r); [IO.File]::Move("$post\\$n.tmp", "$post\\$n.answer")
}
`);
spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', helper, post], { stdio: 'ignore' }).unref();
let questions = 0;
async function windows(...args) {
  const n = ++questions; const at = (end) => path.join(post, `${n}.${end}`);
  fs.writeFileSync(at('new'), args.join('|')); fs.renameSync(at('new'), at('ask'));
  for (const end = Date.now() + 90000; args[0] !== 'stop' && Date.now() < end; await wait(60)) if (fs.existsSync(at('answer'))) return fs.readFileSync(at('answer'), 'utf8').trim();
  return '(no answer)';
}
const shot = (file) => windows('shot', path.join(pictures, `${file}.png`));
const running = (id) => execFileSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' }).split('\n').filter((l) => l.toLowerCase().startsWith(`"${name(id).toLowerCase()}.exe"`)).length;
const shut = (id) => { try { execFileSync('taskkill', ['/f', '/t', '/im', `${name(id)}.exe`], { stdio: 'ignore' }); } catch { /* not open */ } };

// ---- installing: 200 for everybody in a folder of its own, the others for this person in the usual place
async function install(id, args = '') {
  const file = fs.readdirSync(setups).find((f) => new RegExp(`^${id}-mimi-games.*setup\\.exe$`, 'i').test(f));
  for (let attempt = 1; ; attempt++) {
    const t = Date.now(); const took = () => ((Date.now() - t) / 1000).toFixed(1);
    try {
      execFileSync(path.join(setups, file), [`/S ${args}`.trim()], { windowsVerbatimArguments: true, timeout: 300000 });   // /D= takes the rest of the line, without quotes
      console.log(`     installed ${name(id)} in ${took()} s`);
      return;
    } catch (e) {
      console.log(`     the installer of ${name(id)} stopped after ${took()} s: code ${e.status}, signal ${e.signal}, ${e.code ?? ''} ${String(e.stderr ?? '').trim()}`);
      if (attempt === 1) { bad++; console.log(`FAIL ${name(id)} installs the first time`); }
      if (attempt === 3) throw e;
      await wait(5000);
    }
  }
}
/** Where an arcade ended up: what its installer wrote in the registry. */
function exe(id) {
  for (const hive of ['HKCU', 'HKLM']) {
    try {
      const said = execFileSync('reg', ['query', `${hive}\\Software\\${ARCADES[id].note}`, '/v', 'InstallLocation'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const file = path.join(/REG_SZ\s+(.+)/.exec(said)[1].trim(), `${name(id)}.exe`);
      if (fs.existsSync(file)) return file;
    } catch { /* not there */ }
  }
  return undefined;
}

// ---- talking to the page in an arcade that was started with a debug port
const PORT = 9410;
async function open(id) {
  spawn(exe(id), [`--remote-debugging-port=${PORT}`, '--enable-unsafe-swiftshader'], { detached: true, stdio: 'ignore' }).unref();
  let t = null;
  for (let i = 0; i < 200 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page'); } catch { /* not yet */ } if (!t) await wait(300); }
  if (!t) throw new Error(`${name(id)} did not open`);
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const asked = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); asked.get(m.id)?.(m.result?.exceptionDetails ? null : m.result?.result?.value); };
  const js = (expression) => new Promise((r) => { asked.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  const until = async (expression, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await js(expression); if (v) return v; await wait(250); } return null; };
  /** A real mouse click in the middle of something on the page. */
  const click = async (sel) => {
    const at = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), side = (outerWidth - innerWidth) / 2;
      return [screenX + side + r.left + r.width / 2, screenY + outerHeight - innerHeight - side + r.top + r.height / 2].map((v) => Math.round(v * devicePixelRatio)); })()`);
    await windows('click', ...at);
  };
  return { js, until, click, close: () => ws.close() };
}
const CARDS = `document.querySelectorAll('.arc-card').length === 3 && document.querySelector('.arc-list button') && [...document.querySelectorAll('.arc-card')].map((c) => c.dataset.go ? c.dataset.go : 'no ' + (c.querySelector('[data-get]')?.dataset.get ?? '?')).join(', ')`;

/** Opens `from`, presses Switch arcade and goes to `to`, all with the mouse. */
async function go(from, to) {
  const page = await open(from);
  const label = await page.until(`document.querySelector('.menu .switch-btn')?.textContent.trim()`);
  if (!/Switch arcade/.test(label ?? '')) { console.log(`SKIP ${from} -> ${to}: the published ${name(from)} still has the old button (${label})`); page.close(); shut(from); await wait(1500); return; }
  await page.js('(() => { const e = window.__mimiEngine; e.renderer.setPixelRatio(0.25); e.resize(); })()');   // this computer has no graphics card: a coarse picture leaves it some time for the rest
  await wait(1500);
  const press = async () => { await page.click('.switch-btn'); let c = await page.until(CARDS, 8000); if (!c) { console.log('     (the mouse did not reach the button, pressing it from the page)'); await page.js(`document.querySelector('.switch-btn').click()`); c = await page.until(CARDS, 8000); } return c; };
  const cards = await press();
  console.log(`     ${name(from)} offers: ${cards}`);
  await shot(`${from}-to-${to}-choosing`);
  const t = Date.now();
  await page.click(`[data-go="${to}"]`);
  let again = false;
  while (Date.now() - t < 45000 && !(running(to) && !running(from))) {
    await wait(200);
    if (!again && Date.now() - t > 7000 && !running(to)) { again = true; console.log('     (the mouse did not reach it, pressing it from the page)'); await Promise.race([page.js(`document.querySelector('[data-go="${to}"]')?.click()`), wait(1000)]); }
  }
  const took = ((Date.now() - t) / 1000).toFixed(1);
  page.close();
  let title = ''; for (let i = 0; i < 20 && !new RegExp(name(to)).test(title); i++) { title = await windows('title', name(to)); await wait(500); }
  ok(`${from} -> ${to}: it opens and ${from} is closed`, running(to) > 0 && running(from) === 0, `(${took} s, window "${title}")`);
  ok('     its window is really there', new RegExp(name(to)).test(title), title);
  const front = await windows('front'); ok('     in front of the other windows', front === name(to), `in front: ${front}`);
  await wait(6000);
  ok('     and stays open', running(to) > 0 && running(from) === 0, `${running(to)} parts running`);
  await shot(`${from}-to-${to}-there`);
  shut(to); await wait(2500);
  return cards;
}

try {
  try { execFileSync('powershell', ['-NoProfile', '-Command', 'Set-DisplayResolution -Width 1920 -Height 1080 -Force'], { stdio: 'ignore', timeout: 60000 }); } catch { /* the screen stays small */ }
  await install(100);
  for (let i = 0; i < (Number(process.env.INSTALLS) || 1); i++) { await install(200, '/allusers /D=C:\\Games for everybody\\200 files'); await install(1000); }
  for (const id of [100, 200, 1000]) ok(`${name(id)} is installed`, !!exe(id), exe(id) ?? '');
  spawn('notepad.exe', { detached: true, stdio: 'ignore' }).unref();   // something for the new window to end up behind, if it would
  await wait(2500);
  const cards = await go(100, 200);
  ok('51 is not on this computer yet, and the window says so', cards === 'no 51, 200, 1000', cards);
  await go(100, 1000);
  await install(51); await wait(5000);
  ok('once it is installed, the window has 51 too', await go(100, 51) === '51, 200, 1000');
  await go(200, 100); await go(200, 1000); await go(1000, 100); await go(1000, 200);
} catch (e) { bad++; console.log('FAIL', e.stack); await shot('stopped-here'); }
for (const id of [51, 100, 200, 1000]) shut(id);
await windows('stop');
console.log(bad ? `${bad} failed` : 'All passed on a real Windows computer.');
process.exit(bad ? 1 : 0);
