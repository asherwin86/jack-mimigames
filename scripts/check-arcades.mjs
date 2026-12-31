/**
 * "Switch arcade" in the Windows apps (electron/arcades.cjs), tested with a pretend Windows registry, file dialog and app.
 *
 *   node scripts/check-arcades.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createArcades, ARCADES } = require('../electron/arcades.cjs');
const root = new URL('..', import.meta.url).pathname;

let failed = 0;
const ok = (c, m, d = '') => { if (!c) { failed++; console.log(`\x1b[31mFAIL\x1b[0m ${m} ${d}`); } else console.log(`\x1b[32mok\x1b[0m   ${m}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arcades-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;

/** Puts a pretend program in a folder and returns the folder. */
const install = (dir, name) => { const d = path.join(tmp, dir); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${name}.exe`), 'x'); return d; };

/** `registry`: { 'HKLM 200': folder, … }. `dialog`: what the file picker answers. */
function make({ here = '100', platform = 'win32', registry = {}, dialog = { canceled: true, filePaths: [] }, userDataDir = path.join(tmp, `data${++n}`), env = {}, broken = false, selfExe = path.join(tmp, 'self', '100 Mimi Games.exe') } = {}) {
  const calls = { reg: [], dialog: [], events: [] };
  const byNote = Object.fromEntries(Object.entries(ARCADES).map(([id, a]) => [a.note, id]));
  const api = createArcades({
    here, platform, userDataDir, selfExe, env: { SystemRoot: '/win', ...env }, fs,
    execFile: (file, args, opts, done) => {
      calls.reg.push([file, args, opts]);
      const [hive, , note] = args[1].split('\\');
      const dir = registry[`${hive} ${byNote[note]}`];
      setImmediate(() => (dir ? done(null, `\r\nHKEY_X\\Software\\${note}\r\n    InstallLocation    REG_SZ    ${dir}\r\n\r\n`) : done(new Error('exit 1'), '')));
    },
    showOpenDialog: async (o) => { calls.dialog.push(o); return dialog; },
    relaunch: (o) => { if (broken) throw new Error('no'); calls.events.push(['relaunch', o]); }, quit: () => calls.events.push(['quit']), chdir: (d) => calls.events.push(['chdir', d]),
  });
  return { api, calls, userDataDir };
}
const found = async (api) => (await api.list()).filter((a) => a.found).map((a) => a.id).join();

// ---- the notes the installers leave
{
  const uuid5 = (name) => { const h = crypto.createHash('sha1').update(Buffer.from('50e065bc313411e69bab38c9862bdaf3', 'hex')).update(name).digest().subarray(0, 16); h[6] = (h[6] & 15) | 80; h[8] = (h[8] & 63) | 128; const x = h.toString('hex'); return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join('-'); };
  const ids = { 51: 'com.mimigames.hub', 100: 'au.com.feesynergy.mimigames', 200: 'au.com.feesynergy.mimigames200', 1000: 'au.com.feesynergy.mimigames1000' };
  for (const [id, a] of Object.entries(ARCADES)) ok(a.note === uuid5(ids[id]), `${a.name}: the registry key is the one its installer uses`);
  const { build } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  ok(Object.values(ARCADES).some((a) => a.name === build.productName && a.note === uuid5(build.appId)), 'this app is in the list under its own name and id');
  const here = build.productName.split(' ')[0];
  ok(fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8').includes(`here: '${here}'`), 'and the app knows which one it is');
}
// ---- finding them
{
  const d200 = install('somewhere else/200 files', '200 Mimi Games'); const d1000 = install('mine/1000', '1000 Mimi Games');
  const { api, calls } = make({ registry: { 'HKLM 200': d200, 'HKCU 1000': d1000, 'HKLM 100': install('hundred', '100 Mimi Games') } });
  const list = await api.list();
  ok(list.map((a) => a.id).join() === '51,200,1000', 'lists the other arcades, smallest first, and never itself', JSON.stringify(list));
  ok(await found(api) === '200,1000', 'finds one installed for everybody and one installed for just you, in any folder', await found(api));
  ok(list.every((a) => Object.keys(a).sort().join() === 'found,id,name'), 'the page is told nothing about where they are');
  ok(calls.reg.every(([f, a, o]) => f === path.join('/win', 'System32', 'reg.exe') && a[0] === 'query' && o.windowsHide), 'only reads the registry, with Windows\' own program and no black window');
}
{
  const { api } = make({ registry: { 'HKLM 200': path.join(tmp, 'gone') } });
  ok(await found(api) === '', 'a note about an app that was deleted is not believed');
  install('Local/Programs/51 Mimi Games', '51 Mimi Games'); install('PF/1000 Mimi Games', '1000 Mimi Games');
  ok(await found(make({ env: { LOCALAPPDATA: path.join(tmp, 'Local'), ProgramFiles: path.join(tmp, 'PF') } }).api) === '51,1000', 'without a note, looks in the usual folders');
}
{
  const { api, calls } = make({ platform: 'linux', registry: { 'HKLM 200': install('x', '200 Mimi Games') } });
  ok(!api.supported && (await api.list()).length === 0 && !(await api.launch('200')).ok && !(await api.choose('200')).ok && calls.reg.length + calls.events.length === 0, 'does nothing at all outside Windows');
}
// ---- switching
{
  const dir = install('two hundred', '200 Mimi Games'); const { api, calls } = make({ registry: { 'HKLM 200': dir } });
  const r = await api.launch('200');
  ok(r.ok && calls.events.map((e) => e[0]).join() === 'chdir,relaunch', 'switching sets the other app up to start once this one is gone...', JSON.stringify(calls.events));
  ok(calls.events[1][1].execPath === path.join(dir, '200 Mimi Games.exe') && calls.events[1][1].args.length === 0 && calls.events[0][1] === dir, '...the right program, with nothing added');
  await api.launch('200'); await api.launch('1000'); await wait(450);
  ok(calls.events.filter((e) => e[0] === 'relaunch').length === 1 && calls.events.filter((e) => e[0] === 'quit').length === 1, 'then closes this app, once, however often it is pressed');
}
{
  const { api, calls } = make({ registry: { 'HKLM 200': install('two hundred', '200 Mimi Games') } });
  await Promise.all([api.launch('200'), api.launch('200')]); await wait(400);
  ok(calls.events.filter((e) => e[0] === 'relaunch').length === 1, 'a double click starts it once');
}
{
  const { api, calls } = make({ broken: true, registry: { 'HKLM 200': install('two hundred', '200 Mimi Games') } });
  const r = await api.launch('200'); const again = await api.launch('200'); await wait(400);
  ok(!r.ok && /Couldn't start 200 Mimi Games/.test(r.msg) && !again.ok && !calls.events.some((e) => e[0] === 'quit'), 'if it can not be started: says so, and this app stays open');
}
{
  const { api, calls } = make();
  const r = await api.launch('200'); await wait(400);
  ok(!r.ok && r.missing && calls.events.length === 0, 'an arcade that is not here: says so, and stays open');
  for (const bad of ['100', '300', '../../evil', 'C:\\evil.exe', '__proto__', '', undefined]) { const x = await api.launch(bad); const y = await api.choose(bad); if (x.ok || x.missing || y.ok || calls.dialog.length) ok(false, `refuses ${bad}`); }
  ok(calls.events.length === 0 && calls.dialog.length === 0, 'refuses itself, unknown numbers and file names');
}
// ---- pointing at one by hand
{
  const dir = install('moved', '200 Mimi Games'); const exe = path.join(dir, '200 Mimi Games.exe');
  const { api, calls, userDataDir } = make({ dialog: { canceled: false, filePaths: [exe] } });
  ok((await api.choose('200')).ok && await found(api) === '200', 'a program picked by hand is found from then on');
  ok(/200 Mimi Games/.test(calls.dialog[0].title) && calls.dialog[0].filters[0].extensions[0] === 'exe', 'the file picker says which one to look for');
  ok(await found(make({ userDataDir }).api) === '200', '...also after a restart');
  const other = install('second', '1000 Mimi Games'); const two = make({ userDataDir, dialog: { canceled: false, filePaths: [path.join(other, '1000 Mimi Games.exe')] } });
  ok((await two.api.choose('1000')).ok && await found(two.api) === '200,1000', 'each arcade is remembered on its own');
  ok(await found(make({ userDataDir, registry: { 'HKLM 200': install('installed', '200 Mimi Games') } }).api) === '200,1000', 'what you picked goes before what the installer noted');
  await two.api.launch('200'); ok(two.calls.events[1][1].execPath === exe, '...and that copy is the one it starts');
}
{
  const self = path.join(install('self', '100 Mimi Games'), '100 Mimi Games.exe'); fs.writeFileSync(path.join(tmp, 'readme.txt'), 'x'); fs.mkdirSync(path.join(tmp, 'folder.exe'), { recursive: true });
  const pick = (p) => make({ dialog: { canceled: false, filePaths: [p] } }).api.choose('200');
  ok(/this app/.test((await pick(self)).msg), 'refuses this app itself'); ok(/\.exe/.test((await pick(path.join(tmp, 'readme.txt'))).msg), 'refuses other kinds of files');
  ok(!(await pick(path.join(tmp, 'folder.exe'))).ok && !(await pick(path.join(tmp, 'nothing.exe'))).ok && !(await pick('200.exe')).ok, 'refuses folders, missing files and half a path');
  const c = await make().api.choose('200'); ok(!c.ok && c.canceled, 'closing the picker changes nothing');
}
{
  const dir = install('old51', '51 Mimi Games'); const userDataDir = path.join(tmp, 'oldpick'); fs.mkdirSync(userDataDir); fs.writeFileSync(path.join(userDataDir, 'other-app.json'), JSON.stringify({ path: path.join(dir, '51 Mimi Games.exe') }));
  ok(await found(make({ userDataDir }).api) === '51', 'the place you once picked for 51 still counts');
  fs.writeFileSync(path.join(userDataDir, 'arcades.json'), '{ broken'); fs.writeFileSync(path.join(userDataDir, 'other-app.json'), 'null');
  ok(await found(make({ userDataDir }).api) === '', 'a damaged file is ignored');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\x1b[31m${failed} check(s) failed.\x1b[0m` : '\x1b[32mAll switching checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
