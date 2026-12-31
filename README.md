# 100 Mimi Games

**Play now: [mimi-games-hzi0.onrender.com](https://mimi-games-hzi0.onrender.com/)**

A 3D mini-game arcade in the browser: one engine, one hub, and a catalogue that
grows toward 100 games. Built with [Three.js](https://threejs.org) and Vite.

**21 of 100 games are built**, including a voxel sandbox. The engine, hub, scoring and lazy-loading are
finished — remaining work is authoring games against the API below.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static bundle in dist/
npm run smoke    # headless logic test across every catalogued game
```

## How it fits together

```
src/
  main.js              hash router: #/<game-id> plays a game, no hash is the hub
  engine/
    Engine.js          renderer, render loop, mount/unmount, resize, pause
    Game.js            base class every mini-game extends
    Input.js           keyboard + pointer, edge-triggered, with raycast helpers
    Audio.js           WebAudio blip synth — no audio assets anywhere
    Hud.js             top stat bar, centre toast, bottom hint line
    Storage.js         per-game personal bests in localStorage
    utils.js           mesh/lighting/particle/maths helpers shared by all games
  ui/
    Menu.js            the hub grid, search and tag filters
    Results.js         end-of-run card
    Backdrop.js        ambient scene behind the menu
  games/
    catalog.js         metadata for every game — the menu reads only this
    index.js           lazy loader (Vite glob → one JS chunk per game)
    <game-id>.js       one file per game
    blockcraft.js      the voxel sandbox: chunked meshing, terrain, block editing
```

Each game is code-split into its own chunk, so the hub loads Three.js plus the
engine and nothing else. Adding the 100th game does not slow down the first.

## Adding a game

**1. Add an entry to `src/games/catalog.js`:**

```js
{
  id: 'ring-runner', n: 11, name: 'Ring Runner', tags: ['reflex'],
  blurb: 'One line the hub shows on the tile.',
  controls: 'Shown as a hint at the bottom of the screen',
  unit: 'pts',              // suffix on the score
  higherIsBetter: true,     // set false for time-attack games
}
```

**2. Create `src/games/ring-runner.js`** — the filename must match the `id`, and
the module must default-export a `Game` subclass:

```js
import { Game } from '../engine/Game.js';
import { box, lights, sky, PALETTE } from '../engine/utils.js';

export default class RingRunner extends Game {
  start() {                      // build the scene once
    sky(this.scene, '#1b2a52', '#080b14');
    lights(this.scene);
    this.player = this.add(box(1, 1, 1, PALETTE.cyan));
    this.camera.position.set(0, 5, 10);
  }

  update(dt) {                   // every frame; dt is seconds, clamped to 1/20
    this.player.position.x += this.input.axisX() * 8 * dt;
    this.hud.stat('Score', Math.floor(this.time));
    if (someLoseCondition) this.end(score, 'Optional one-line summary.');
  }
}
```

That is the whole contract. The engine builds the scene, camera, HUD and input,
tears everything down on exit, and records the score against the personal best.

### What you get on `this`

| | |
|---|---|
| `this.scene` `this.camera` `this.renderer` | Three.js objects, fresh per run |
| `this.add(obj)` | add to the scene and return it |
| `this.input` | `axisX()` `axisY()` `key()` `hit()` `clicked` `down` `pointer` `pick(camera, objs)` `pickPlane(camera)` |
| `this.hud` | `stat(label, value, warn)` `toast(text)` `hint(text)` |
| `this.audio` | `blip(semitone)` `pickup()` `good()` `bad()` `thud()` `boom()` `win()` `lose()` `tone(freq, dur, opts)` |
| `this.time` | seconds since the run started |
| `this.end(score, detail)` | finish the run and show the results card |
| `this.useCamera(cam)` / `this.orthoCamera(h)` | swap in your own camera |

`input` is edge-triggered: `hit('Space')` is true only on the frame the key goes
down, `key('Space')` is true while it is held. `clicked` works the same way.

`engine/utils.js` carries the shared toolkit — `box` `ball` `cyl` `torus`
`ground` `lights` `sky` `starfield` `glow` `mat`, the `Burst` particle pool,
`clamp` `lerp` `damp` `rand` `randInt` `pick` `shuffle` `seeded`, `overlaps`
`chase`, and the `PALETTE` / `COLORS` shared by every game so the arcade reads
as one product.

## Windows app (auto-updating)

**[Download 100-Mimi-Games-Setup.exe](https://github.com/asherwin86/jack-mimigames/releases/latest/download/100-Mimi-Games-Setup.exe)** — install once and it keeps itself up to date: it checks GitHub Releases on launch (and every few hours), downloads new versions in the background, and asks whether to restart into it. The installer isn't code-signed, so Windows SmartScreen may say "Windows protected your PC" — choose *More info → Run anyway*.

To ship an update, push a version tag; GitHub Actions builds the installer and publishes the release:

```bash
git tag v1.0.1 && git push origin v1.0.1
```

Or build and publish by hand with `npm run release:win` (needs `GH_TOKEN`), or just build locally with `npm run dist:win` (output in `release/`).

### Switching to 51, 200 and 1000 Mimi Games

**Switch arcade** in the menu (`src/ui/SwitchDialog.js`, addresses in `src/engine/Arcades.js`) goes to one of the other arcades. In the
Windows app, `electron/arcades.cjs` finds the other program through the note its installer leaves in the Windows registry, or lets you point
at its `.exe`, and starts it once this app has completely closed: only one of 100, 200 and 1000 can be open at a time, and 100 and 200 share
a save folder. In a browser it goes to the other arcade's website, if it has one. The files are the same in all three arcades.

`npm run check:arcades` tests finding and starting with a pretend registry, `scripts/check-switch-page.mjs` tests the window in a browser,
and `gh workflow run windows-switch.yml` installs all four arcades on a real Windows computer and switches between them with the mouse.

## Installing from the website

The menu has a **Get the app** button (website only — hidden inside the desktop app, the Android app and installed web apps).
It opens `src/ui/InstallDialog.js`: download links to the latest Windows installer and Android APK (GitHub release assets with fixed
names, so the links never change) and, where the browser allows it, its own "Install app" prompt. The site is also an installable
PWA: `public/manifest.webmanifest`, icons in `public/icons/`, and `public/sw.js`, which saves the whole arcade for offline use the
first time it is opened (the build writes `dist/precache.json` and stamps the worker with a build id — see `vite.config.js`). The
service worker is only registered on real http(s) origins, never in the dev server, the desktop app or the Android app.

## Android app (works offline)

`android/` is a Capacitor project that wraps the built arcade (`dist/`) inside an APK, so every game runs with no internet.
It is landscape and full-screen, shows up in the Android TV launcher too (banner + leanback), and on touch screens gets an
on-screen thumb-stick and buttons (`src/ui/TouchControls.js` — a per-game table; tap/drag games need no pad). A controller
or a TV remote works as on desktop. Only sign-in, cloud worlds, multiplayer and the daily online bits need a connection.

`.github/workflows/android.yml` builds a signed release APK for every version tag and attaches it to the GitHub release as
`100-Mimi-Games.apk` (it can also be run by hand from the Actions tab). The signing key lives in the repository secrets
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` — keep a backup, because an update only installs
over an existing copy if it is signed with the same key. The version code follows the tag (v1.0.29 → 10029). To build locally
you need JDK 21 and the Android SDK: `npm run build && npx cap sync android && cd android && ./gradlew assembleRelease`.

## Accounts, cloud worlds and Kart Circuit online

**Sign in** (top of the menu, or the ☁ strip in Blockcraft's World panel) with a name and password — no email needed. While signed in, every Blockcraft world you make or play is also saved to your account, so it shows up (with a ☁) on any device you sign in on; Load fetches it. Your account window lists the devices you're signed in on and lets you sign any of them (or all the others) out. An account holds 8 worlds; if two devices edit the same world, the older copy is refused rather than overwriting the newer. Kart Circuit's *Play with Friends* and *Play Online* modes run through the same server. The server is `hub-server/` (see [`deploy/`](deploy/README.md#the-account-server-sign-in-cloud-worlds-kart-circuit-online)); `npm run check:hub` and `npm run check:cloud` test it.

## Rocoins, powers and challenges

**Rocoins** are the arcade's currency. You earn them by beating **challenges** — three score targets per game (easy 5, medium 12, hard 30), three fresh **daily** challenges (10 each, new at midnight), and one-off "play a lot / play a variety" badges — and spend them on **powers** in an admin panel that opens in every game with the **`** key (or the coin button in the top bar and on the menu). Each power has a price; you can only use what you can afford. Powers never change a score, so they can't fake a challenge.

Every game gets slow-mo, wide view, wireframe, disco/retro screen and confetti; a game can add its own by defining `adminPowers()` (Blockcraft sells a full heal in your own PvP world; Kart Circuit sells a turbo and a free item, offline races only) and hide the generic set with `genericPowers = false`. The panel also takes typed commands (`slowmo`, `/heal`, `help`, `coins`). The pieces: `src/engine/Rocoins.js` (wallet), `challenges.js` (targets and pay-outs — tune `GOALS` there), `Powers.js` (prices and effects), `RocoinSync.js` (backup), `src/ui/AdminPanel.js`.

Signed in, your wallet is **backed up to your account** and follows you between devices. It is built to merge, never overwrite: challenges done are a union, and each browser keeps its own always-growing counters, so two devices that earn and spend while apart combine correctly (the account server runs the same merge — `/api/profiles/wallet`, `wallet-put`). A browser that held another account's coins switches to the new account's wallet instead of donating them. `npm run check:rocoins` tests the logic; `npm run check:hub` tests the server side.

## PvP worlds and bots

Tick **PvP mode** next to **New World** in Blockcraft and that world has hearts, fighting (sword, bow, knockback), respawns, loot and AI bots. The bots and combat run inside the game itself (`src/engine/PvpArena.js`, the same code the PvP server uses), so it works solo and offline; use **Host** in the Multiplayer panel to let friends join the same PvP world (each friend picks their own bots and AI level). Bots are set with the **Bots to fight** slider (0–50) and **AI level**. The public always-on PvP arena has no bots — it's for people.

## Public server list

Anyone can host a Blockcraft game straight from the desktop app or a browser tab (Multiplayer panel → **Host**) — no port forwarding, it runs peer-to-peer over WebRTC. Tick **List my hosted game publicly** and it shows up under **Public servers** for everyone playing on the website or the app; they click **Join**. The list itself lives on the always-on server (`GET/POST /servers`, see `server/blockcraft-server.mjs`) and only holds a join code, a name and a headcount — entries expire after a minute unless the host keeps announcing. The desktop app disables background throttling, so a game hosted from a minimised window keeps running. (Hosted games are co-op; PvP with hearts runs on the Node server — see [`deploy/`](deploy/README.md).)

## Testing

`npm run smoke` boots every catalogued game with stubbed input, audio and HUD,
runs it for 20 simulated seconds of random-but-legal play, and fails on thrown
errors, NaN transforms or non-finite scores. It needs no browser or GPU, so it
stays fast as the catalogue grows. Pass a duration to run longer:

```bash
npm run smoke -- 60
```

`npm run check:voxels` runs extra assertions specific to Blockcraft — terrain
composition, that every seed gets a sea, that caves are carved without breaching
the surface, that ore is layered by depth, that all 36 chunks mesh, that the
player lands on solid ground, that mining a buried pocket exposes the cavity
walls, and that holding to dig respects each block's hardness.

`npm run check:pvp` starts the real server in `--pvp` mode and checks hearts,
reach and cooldown, spawn protection, knockback, death/scoring/respawn, health
regeneration, that the world survives a restart, and the AI bots (each player picks 0–50; they start 40+ blocks away and only charge once found, shoot arrows from range, hit only their owner at the level chosen, can be killed by anyone, respect the server-wide cap, and leave with their player), and the loot bots drop (armour trimming damage, golden apples adding absorption hearts, pickup, and losing it all on death). To run a PvP server that
stays up, see [`deploy/`](deploy/README.md).

`npm run check:backdrop` covers the menu backdrop: that hovering a flying
creeper lights its fuse, that the fuse detonates it and it respawns, and that
bombs and Claude marks fall from the sky while the flock flies past. The flock
itself lives in `src/ui/flyers.js`: one builder per prop, each returning parts
that beat or turn, all sharing a geometry and material cache.

It does not exercise rendering — that is stock Three.js. Check visuals with
`npm run dev`.

## Conventions

- Desktop-first: mouse-driven games work on touch, keyboard-driven ones do not.
- No external assets. Every mesh is generated and every sound is synthesised,
  so the whole arcade is a single small bundle with no loading screens.
- Games must be readable in one sitting — roughly 100–200 lines each. Anything
  reusable belongs in `engine/utils.js`.
