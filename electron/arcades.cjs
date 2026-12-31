/**
 * "Switch arcade" in the Windows apps. 51, 100, 200 and 1000 Mimi Games are separate programs: this starts another one and closes
 * this one. The same file is in 100, 200 and 1000.
 *
 * It finds the other program by itself, because every installer leaves a note in the Windows registry saying where it put the app.
 * With no note (a copy that was moved, or never installed) you point at its .exe once in the file picker, and that is remembered.
 *
 * The page only ever says which arcade it wants, by number. It never hands over a path and never sees one, so a web page can not use
 * this to run other programs.
 *
 * 100, 200 and 1000 can only be open one at a time, and 100 and 200 keep their saves in the same folder. So the other one must not
 * start before this one is completely gone. `relaunch` (Electron's app.relaunch) waits for exactly that.
 *
 * Everything from Electron and Node is passed in, so it can be tested without a window (scripts/check-arcades.mjs).
 */
const path = require('path');

// `note`: the registry key the installer writes to. electron-builder makes it from the app's id (appId in package.json), so it never changes.
const ARCADES = {
  51: { name: '51 Mimi Games', note: 'c591c810-e43e-561e-9121-8dd90cc3e54c' },
  100: { name: '100 Mimi Games', note: '51bf15a4-8dd2-5a16-a929-6b46792dc4ea' },
  200: { name: '200 Mimi Games', note: '7a088f6c-b78d-5da1-8dea-fd2044230574' },
  1000: { name: '1000 Mimi Games', note: '38a87448-f516-5f86-96ca-11238d81e1ee' },
};

function createArcades({ here, platform, userDataDir, selfExe, env, fs, execFile, showOpenDialog, relaunch, quit, chdir }) {
  const supported = platform === 'win32';
  const store = path.join(userDataDir, 'arcades.json');
  const others = Object.keys(ARCADES).filter((id) => id !== String(here));
  const known = (id) => supported && others.includes(String(id));
  let leaving = false;

  const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };
  /** The place that was picked by hand. (51 had a file of its own before there were more arcades to switch to.) */
  const picked = (id) => read(store)[id] ?? (id === '51' ? read(path.join(userDataDir, 'other-app.json')).path : null) ?? null;

  /** null if `p` is a program this app may switch to, else a sentence saying why not. */
  function problem(p, name) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) return 'That is not a file.';
    if (!/\.exe$/i.test(p)) return `Pick the ${name} program (a file ending in .exe).`;
    let st;
    try { st = fs.statSync(p); } catch { return `Couldn't find ${p}.`; }
    if (!st.isFile()) return 'That is not a file.';
    if (selfExe && path.resolve(p).toLowerCase() === path.resolve(selfExe).toLowerCase()) return `That is this app. Pick ${name}.`;
    return null;
  }

  /** The folder the installer wrote down, for this person (HKCU) or for everybody on the computer (HKLM). */
  const noted = (hive, note) => new Promise((done) => {
    const reg = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
    try {
      execFile(reg, ['query', `${hive}\\Software\\${note}`, '/v', 'InstallLocation'], { windowsHide: true, timeout: 5000 }, (err, out) => {
        done(err ? null : /InstallLocation\s+REG_SZ\s+(.+)/.exec(String(out))?.[1].trim() || null);
      });
    } catch { done(null); }
  });

  /** Where the program of an arcade is, or null. */
  async function find(id) {
    const { name, note } = ARCADES[id];
    const mine = picked(id);
    if (!problem(mine, name)) return mine;
    const folders = await Promise.all([noted('HKCU', note), noted('HKLM', note)]);
    if (env.LOCALAPPDATA) folders.push(path.join(env.LOCALAPPDATA, 'Programs', name));
    if (env.ProgramFiles) folders.push(path.join(env.ProgramFiles, name));
    return folders.filter(Boolean).map((dir) => path.join(dir, `${name}.exe`)).find((p) => !problem(p, name)) ?? null;
  }

  return {
    supported,

    /** The other arcades, and whether each is on this computer: [{ id, name, found }]. */
    list: () => (supported ? Promise.all(others.map(async (id) => ({ id, name: ARCADES[id].name, found: !!(await find(id)) }))) : Promise.resolve([])),

    /** Opens the file picker. Resolves { ok: true }, { ok: false, canceled: true } or { ok: false, msg }. */
    async choose(id) {
      if (!known(id)) return { ok: false, msg: `Couldn't find that one.` };
      const { name } = ARCADES[id];
      const r = await showOpenDialog({
        title: `Find ${name} (${name}.exe) to switch to it`,
        defaultPath: (await find(id)) ?? undefined,
        properties: ['openFile'],
        filters: [{ name: 'Windows program', extensions: ['exe'] }],
      });
      if (!r || r.canceled || !r.filePaths?.length) return { ok: false, canceled: true };
      const bad = problem(r.filePaths[0], name);
      if (bad) return { ok: false, msg: bad };
      fs.mkdirSync(userDataDir, { recursive: true });
      fs.writeFileSync(store, JSON.stringify({ ...read(store), [id]: r.filePaths[0] }));
      return { ok: true };
    },

    /** Closes this app and starts the other one. { ok: true } if that is on its way, { ok: false, missing: true } if it is not on this computer. */
    async launch(id) {
      if (!known(id)) return { ok: false, msg: `Couldn't start that one.` };
      if (leaving) return { ok: true };
      const exe = await find(id);
      if (!exe) return { ok: false, missing: true };
      if (leaving) return { ok: true };       // pressed twice while we were looking
      leaving = true;
      try { chdir(path.dirname(exe)); } catch { /* it starts in our folder instead: harmless */ }
      try { relaunch({ execPath: exe, args: [] }); } catch { leaving = false; return { ok: false, msg: `Couldn't start ${ARCADES[id].name}.` }; }
      setTimeout(quit, 300);                  // after the reply, so the page is not cut off mid-answer
      return { ok: true };
    },
  };
}

module.exports = { createArcades, ARCADES };
