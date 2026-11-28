import * as THREE from 'three';
import { Game } from '../engine/Game.js';
import { sky, clamp, damp, seeded, lerp, invLerp, rand, Burst } from '../engine/utils.js';
import { H, SEA, hash2, calibrateHeight, heightAt } from '../engine/terrainHeight.js';
import { cleanSettings, rulesFor, describeSettings, heightOfType, DEFAULT_SETTINGS } from './blockcraft/rules.js';
import { Inventory, HOTBAR_SLOTS, dropFor } from './blockcraft/inventory.js';
import { inventoryHtml, createInventoryUi } from './blockcraft/inventoryUi.js';
import { newWorldHtml, bindNewWorld } from './blockcraft/newWorldUi.js';
import {
  generateFlatChunk, generateDebugChunk, debugLayout, spawnFor, shapeFor, linesFor, FLAT_TOP, VOID_Y,
} from './blockcraft/worldtypes.js';
import { createArena } from '../engine/PvpArena.js';
import { Account } from '../engine/Account.js';
import { pvpUrl, registryUrl } from '../engine/PvpAddress.js';
import { openAccountDialog } from '../ui/AccountDialog.js';
import {
  isValidSkinData, importSkinFile, skinToDataURL, skinFromDataURL, defaultSkinCanvas, buildSkinnedPlayer, drawSkinPreview,
} from '../engine/Skin.js';

/* ------------------------------------------------------------------ world */

const CHUNK = 16;
const REACH = 6;                  // how far you can break / place

// The world has no edge: chunks generate on demand as the player walks and
// unload behind them, exactly like real Minecraft. View distance controls
// how many chunks out (in every direction) stay loaded at once.
const VIEW_DISTANCES = [
  { chunks: 3, label: 'S' },
  { chunks: 5, label: 'M' },
  { chunks: 7, label: 'L' },
];
const DEFAULT_VIEW_DIST = 5;
const UNLOAD_MARGIN = 2;          // chunks of hysteresis so walking back and forth at the
                                   // edge of view distance doesn't load/unload the same chunk repeatedly
const VIEW_DIST_KEY = 'mg.blockcraft.viewDist';

// Every world gets its own storage slot, so a player can keep several going
// at once: WORLDS_KEY is a small index (name/seed, not the terrain) and
// ACTIVE_KEY says which one to continue automatically next time. Since
// terrain regenerates identically from its seed, only the chunks a player
// actually changed need to be saved — everything else regrows for free.
const WORLDS_KEY = 'mg.blockcraft.worlds.v1';
const ACTIVE_KEY = 'mg.blockcraft.active.v1';
const worldDataKey = (id) => `mg.blockcraft.world.${id}`;
const CLOUD_MAX_WORLD = 900000;    // characters of a world's JSON the account server accepts (it refuses more)
const CLOUD_SAVE_DELAY = 12;     // seconds after a local save before it's copied to the account
const SAVE_INTERVAL = 20;         // seconds between autosaves, only while something changed

// Multiplayer talks to a small self-hosted relay (see server/blockcraft-server.mjs)
// over a plain WebSocket, JSON messages. There's no matchmaking or accounts —
// whoever's hosting shares their address, everyone else types it in.
const MP_NAME_KEY = 'mg.blockcraft.playerName';
const MP_SERVER_KEY = 'mg.blockcraft.lastServer';
const MP_SKIN_KEY = 'mg.blockcraft.skin';   // the player's imported skin, as a small PNG data URL
const NET_MOVE_INTERVAL = 0.1;    // seconds between position updates sent to the server
// The always-on public PvP server (see deploy/). The Multiplayer panel gets a
// one-click "Join PvP Arena" button for it; a build can point elsewhere with
// VITE_PVP_SERVER=wss://… (an empty value hides the button).
// (src/engine/PvpAddress.js: this computer's own arena when the desktop app is hosting one, otherwise the public arena.)
// The public server list lives on the same always-on server (see server/blockcraft-server.mjs):
// hosts announce a join code there, everyone else reads the list back.
const MP_LIST_KEY = 'mg.blockcraft.listPublic';
const MP_LEVEL_KEY = 'mg.blockcraft.aiLevel';
const MP_BOTS_KEY = 'mg.blockcraft.botCount';
const DEFAULT_BOTS = 3;
const MAX_BOTS_CHOICE = 50;   // per player, 0 to 50 — the server also caps the total across everyone
// How hard the PvP arena's AI bots fight *you* — each player picks their own,
// and the server applies it to whichever bots are chasing that player.
const AI_LEVELS = [['supereasy', 'Super easy'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['extreme', 'Extreme']];
const ANNOUNCE_EVERY_MS = 25000;
const ATTACK_REACH = 3.6;         // how far a swing at another player reaches
const ATTACK_COOLDOWN = 0.45;     // seconds between swings (the server enforces its own)

// id -> { name, tiles: [top, side, bottom], solid, alpha }
const BLOCKS = [
  null,
  { name: 'Grass',    tiles: [0, 1, 2] },
  { name: 'Dirt',     tiles: [2, 2, 2] },
  { name: 'Stone',    tiles: [3, 3, 3] },
  { name: 'Sand',     tiles: [4, 4, 4] },
  { name: 'Log',      tiles: [6, 5, 6] },
  { name: 'Leaves',   tiles: [7, 7, 7] },
  { name: 'Water',    tiles: [12, 12, 12], solid: false, alpha: true },
  { name: 'Planks',   tiles: [8, 8, 8] },
  { name: 'Brick',    tiles: [9, 9, 9] },
  { name: 'Cobble',   tiles: [10, 10, 10] },
  { name: 'Glass',    tiles: [11, 11, 11], alpha: true },
  { name: 'Gold Ore', tiles: [13, 13, 13] },
  { name: 'Snow',     tiles: [14, 14, 14] },
  { name: 'Obsidian', tiles: [15, 15, 15] },
  { name: 'Coal Ore', tiles: [16, 16, 16] },
  { name: 'Iron Ore', tiles: [17, 17, 17] },
  { name: 'Glowstone', tiles: [18, 18, 18], glow: true },   // always at full brightness, whatever the face
  { name: 'Ice',       tiles: [19, 19, 19], alpha: true },
  { name: 'Red Wool',  tiles: [20, 20, 20] },
  { name: 'Blue Wool', tiles: [21, 21, 21] },
  { name: 'Yellow Wool', tiles: [22, 22, 22] },
  { name: 'Green Wool', tiles: [23, 23, 23] },
  { name: 'Bookshelf', tiles: [8, 24, 8] },
  { name: 'Bedrock',   tiles: [25, 25, 25], unbreakable: true },   // id 24: single-player worlds only (the multiplayer server stops at 23)
];
const BEDROCK_ID = 24;
const AIR_SECONDS = 15;     // how long you can stay under water before you start to drown (survival)
const FALL_SAFE = 3;        // blocks you can fall without being hurt; every block beyond is a half-heart
const MP_MAX_BLOCK = 23;   // the highest block id a multiplayer server accepts (server/blockcraft-server.mjs MAX_BLOCK_ID)
const AIR = 0;
const WATER = 7;
const SWORD = 'sword';   // the one non-block hotbar entry — see updateSword() and interact()
const BOW = 'bow';
// A creative world's starting hotbar (the nine slots at the bottom). In survival you start with the sword and the bow only.
const CREATIVE_HOTBAR = [SWORD, BOW, 1, 3, 10, 8, 9, 5, 11];
const HOTBAR_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];
const FIRST_BLOCK_SLOT = CREATIVE_HOTBAR.findIndex((h) => typeof h === 'number');   // where you start in creative, so digging works straight away
// Bow: hold to draw, release to loose. Speed and damage scale with the draw.
const BOW_DRAW_TIME = 0.9;        // seconds to a full draw
const BOW_MIN_DRAW = 0.2;         // less than this and the arrow just drops out — no shot
const ARROW_GRAVITY = 20;
const ARROW_LIFE = 14;            // seconds a stuck arrow stays before fading
const MAX_ARROWS = 40;

// Colours handed out to joining players — same palette server/blockcraft-server.mjs
// uses, so a player's dot/avatar colour doesn't depend on which kind of
// server they happened to join.
const HOST_COLORS = ['#ff5a50', '#5ad1ff', '#ffd83f', '#7fd94a', '#c77dff', '#ff9ecb', '#66ffcf', '#ffa64d'];

// Seconds of holding to break each block. Anything unlisted takes 0.6s.
const HARDNESS = {
  1: 0.45, 2: 0.4, 3: 1.1, 4: 0.35, 5: 0.8, 6: 0.12, 8: 0.7,
  9: 1.0, 10: 1.2, 11: 0.35, 12: 1.7, 13: 0.2, 14: 3.4, 15: 1.5, 16: 1.9,
  17: 0.5, 18: 0.4, 19: 0.3, 20: 0.3, 21: 0.3, 22: 0.3, 23: 0.6, 24: Infinity,
};
const hardnessOf = (id) => HARDNESS[id] ?? 0.6;

// Average colour of each block, for the debris thrown when one breaks.
const DEBRIS = {
  1: 0x6bbf3a, 2: 0x8b6239, 3: 0x8c8c96, 4: 0xecdfab, 5: 0x6e4a2a, 6: 0x3f9a2a,
  7: 0x2e72e6, 8: 0xbd8f56, 9: 0xa94a3a, 10: 0x87878f, 11: 0xcdeaf5,
  12: 0xffd83f, 13: 0xf6faff, 14: 0x1a1526, 15: 0x1c1c20, 16: 0xe3c19a,
  17: 0xffd35a, 18: 0xb8e6ff, 19: 0xd9352b, 20: 0x2f5fd8, 21: 0xf2c92b, 22: 0x3fae3a, 23: 0x8b6a3a, 24: 0x3a3a40,
};

const isSolid = (id) => id !== AIR && BLOCKS[id].solid !== false;
const isAlpha = (id) => id !== AIR && BLOCKS[id].alpha === true;

/* Cube faces, wound counter-clockwise as seen from outside. */
const FACES = [
  { dir: [-1, 0, 0], tile: 1, shade: 0.72, corners: [[0, 1, 0, 0, 1], [0, 0, 0, 0, 0], [0, 1, 1, 1, 1], [0, 0, 1, 1, 0]] },
  { dir: [1, 0, 0], tile: 1, shade: 0.72, corners: [[1, 1, 1, 0, 1], [1, 0, 1, 0, 0], [1, 1, 0, 1, 1], [1, 0, 0, 1, 0]] },
  { dir: [0, -1, 0], tile: 2, shade: 0.5, corners: [[1, 0, 1, 1, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 1], [0, 0, 0, 0, 1]] },
  { dir: [0, 1, 0], tile: 0, shade: 1.0, corners: [[0, 1, 1, 1, 1], [1, 1, 1, 0, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]] },
  { dir: [0, 0, -1], tile: 1, shade: 0.86, corners: [[1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]] },
  { dir: [0, 0, 1], tile: 1, shade: 0.86, corners: [[0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 1, 1, 1]] },
];

export default class Blockcraft extends Game {
  start() {
    sky(this.scene, '#7fb2f0', '#c8e0ff', 55, 130);
    this.scene.fog = new THREE.Fog(0xa8cdf5, 45, 125);

    // Every block face is unlit (MeshBasicMaterial, shaded by baked vertex
    // colour rather than a real light) — so the sun here is purely a bright
    // disc hanging in the sky, immune to fog, not an actual light source.
    this.sun = this.add(new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff6d2, fog: false }),
    ));
    this.sunGlow = this.add(new THREE.Mesh(
      new THREE.SphereGeometry(24, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xfff6d2, transparent: true, opacity: 0.22, fog: false, depthWrite: false,
      }),
    ));

    this.atlas = buildAtlas();
    try { this.atlasUrl = this.atlas.image?.toDataURL?.() || null; } catch { this.atlasUrl = null; }   // for the little block pictures in the hotbar and inventory
    this.opaqueMat = new THREE.MeshBasicMaterial({ map: this.atlas, vertexColors: true });
    this.alphaMat = new THREE.MeshBasicMaterial({
      map: this.atlas, vertexColors: true, transparent: true, opacity: 0.78, depthWrite: false,
    });

    // Highlight box around the targeted block.
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5 }),
    );
    this.highlight.visible = false;
    this.add(this.highlight);

    this.sword = this.buildSword();
    this.swingT = 0;   // 0 = at rest, else progress 0..1 through a swing
    this.bow = this.buildBow();
    this.bowCharge = 0;   // 0..1 while the draw button is held
    this.bowCool = 0;
    this.arrows = [];

    // Darkens over the block being mined, so a long dig shows its progress.
    this.crack = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 1.02, 1.02),
      new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.crack.visible = false;
    this.add(this.crack);
    this.debris = new Burst(this.scene, 90, 0.13);

    this.slot = FIRST_BLOCK_SLOT;
    this.cool = 0;
    this.lastJump = -1;
    this.mineKey = null;    // which block the current dig is against
    this.mineT = 0;         // seconds spent digging it
    this.chip = 0;          // next chipping sound
    this.stepT = 0;         // distance left before the next footstep
    this.wasWet = false;
    this.sprinting = false;
    this.grounded = false;

    this.viewDist = loadViewDist();

    // Multiplayer: off until the player hits Connect. this.multiplayer tracks
    // whether the *current world* is a shared one from a server (as opposed
    // to a solo save) — see connectMultiplayer().
    this.net = null;
    this.netStatus = 'offline';
    this.netPeers = new Map();
    this.netMoveTimer = 0;
    this.multiplayer = false;
    this.playerName = loadPlayerName();
    this.skinData = loadSkin();     // validated PNG data URL, or null for the default look
    this.skinCanvas = null;         // decoded 64x64 canvas of it (for the preview), filled in async
    this.chatLog = [];
    // PvP (only ever on when the server says so in its welcome — see resetPvp()).
    this.pvp = false;
    this.maxHp = 20;
    this.hp = 20;
    this.dead = false;
    this.kills = 0;
    this.deaths = 0;
    this.atkCool = 0;
    this.heartsShown = -1;
    // Browser hosting (see hostMultiplayer()): this tab acting as the server
    // itself, over WebRTC, rather than connecting out to one.
    this.hostPeer = null;
    this.hostConns = new Map();
    this.hostCode = null;
    this.arena = null;                  // the PvP/bots game logic, when this world is a PvP world
    // Cloud worlds: while signed in, every solo world is also kept on the account (see cloudSave()).
    this.cloudIndex = new Map();        // worlds on the account, by id -> { id, name, seed, pvp, savedAt }
    this.cloudAt = 0;                   // the account's savedAt for THIS world when we last synced it
    this.cloudTimer = 0;                // seconds until the next upload (0 = nothing pending)
    this.cloudBusy = false;
    this.cloudBlocked = new Set();      // world ids we've stopped uploading (newer copy elsewhere / too big / account full)
    this.unsubAccount = Account.onChange(() => this.onAccountChange());
    this.pvpWorld = false;              // was this world created in PvP mode?
    this.arenaMoveT = 0;
    this.armor = 0;                     // pieces of armour worn (0-4): each trims 10% off a hit
    this.absorb = 0;                    // absorption hp from golden apples (2 per golden heart)
    this.drops = new Map();             // loot lying in the world, by id
    this.aiLevel = loadAiLevel();       // 'supereasy' … 'extreme'
    this.hasBots = false;               // does the PvP server we're on run AI bots?
    this.botCount = loadBotCount();     // how many bots you want to fight (0-50)
    this.botsHave = null;               // how many the server actually gave you (it has a cap)
    this.listPublic = loadListPublic();   // announce a browser/desktop-hosted game on the public list?
    this.announceTimer = null;
    // 'client' / 'host' / null — set the instant Connect/Host is clicked,
    // before either async attempt has actually produced this.net/hostPeer,
    // so the two buttons can't race each other while one is still loading.
    this.netMode = null;

    // Continue whichever world was last active, if it and its data both still
    // exist; otherwise a fresh world with a random seed.
    const activeId = getActiveWorldId();
    const activeMeta = activeId ? loadWorldList().find((w) => w.id === activeId) : null;
    const activeData = activeMeta ? loadWorldData(activeId) : null;

    if (activeMeta && activeData) {
      this.buildWorld(activeMeta.seed, activeData.edits, activeMeta.name, activeMeta.id, !!activeMeta.pvp, activeData.settings ?? activeMeta.settings);
      this.applySavedState(activeData);
      this.dirty = false;
      this.touchActive();
    } else {
      this.buildWorld(randomSeed(), null, null, null);
      this.dirty = false;
      this.save();
    }
    this.saveTimer = SAVE_INTERVAL;
    this.musicTimer = rand(14, 24);   // first ambient phrase comes a little sooner than later ones
    const loaded = !!(activeMeta && activeData);

    this.camera.fov = 75;
    this.camera.near = 0.1;
    this.camera.far = 400;
    this.camera.updateProjectionMatrix();

    // Not playing yet: the world above is already built and streaming in
    // (so it's ready the moment Play is hit), but movement/mining/pointer
    // lock all stay off until the player has actually chosen a world or
    // server — see beginPlay() and update()'s `if (this.playing)` guard.
    this.playing = false;
    this.touch = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, mine: false, place: false, up: false };
    this.hud.panel(worldHtml() + multiplayerHtml() + landingHtml() + newWorldHtml());
    this.bindWorldPanel();
    this.bindMultiplayerPanel();
    this.hud.$panel?.querySelector('.bc-play-solo')?.addEventListener('click', () => this.beginPlay());

    this.hud.hint(loaded ? `Continuing ${this.worldName}, seed ${this.seed}`
      : `New world, seed ${this.seed}` + ' — pick a world or a server, then hit Play');
  }

  /** A controller gets a cursor (see main.js) while the start screen is up: pick a world, join a server, hit Play. */
  padCursorActive() { return !this.playing; }

  /** A on a controller with no cursor out: the same as pressing Play. */
  padPrimary() { if (!this.playing) this.beginPlay(); }

  /** Leaves the landing screen and actually starts playing: swaps to the
   *  full in-game HUD (hotbar, touch controls, plus the same world/
   *  multiplayer panels) and lets update() start processing input. Called
   *  once — from the landing Play button, from picking a world (New World /
   *  Load), or from a multiplayer server accepting the connection — after
   *  which those same New World/Load/Connect controls keep working exactly
   *  as they always have, just from inside the live HUD instead. */
  beginPlay() {
    if (this.playing) return;
    this.playing = true;
    this.hud.panel(hotbarHtml() + pvpHtml() + touchHtml() + worldHtml() + multiplayerHtml() + inventoryHtml() + newWorldHtml());
    this.invUi = createInventoryUi(this);
    this.refreshHotbar();
    this.bindTouch();
    this.bindOver();
    this.bindWorldPanel();
    this.bindMultiplayerPanel();
    this.hud.hint((this.multiplayer ? `Multiplayer, seed ${this.seed} · ` : `${this.worldName}, seed ${this.seed} · `) + this.controlsHint());
    this.refreshHearts(true);
    this.refreshGear();
    if (this.over && !this.spectating) this.showOver();   // opening a hardcore world that has already ended
  }

  /** The control scheme half of the hint text — shared by start() and the
   *  New World button, which both need to restate the current seed too. */
  controlsHint() {
    const touchDevice = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (this.pvp) {
      return touchDevice
        ? 'Left stick to move · drag the right side to look · MINE swings the sword / draws the bow · flying is off in PvP'
        : 'Click to capture the mouse · WASD + Space · left click swings the sword (1) · hold to draw the bow (2), release to shoot · E opens the inventory · flying is off here';
    }
    return touchDevice
      ? 'Left stick to move · drag the right side to look · MINE / PLACE / UP · tap FLY to toggle flying'
      : 'Click to capture the mouse · WASD + Space · hold left click to mine, right click places · middle click copies a block · E opens the inventory · 1-9 or scroll (sword, bow: hold to draw) · F to fly (creative) · or plug in a controller';
  }

  /**
   * (Re)builds the world: tears down any previously loaded/meshed chunks (a
   * "New World" or Load mid-session isn't the first call), restores any
   * previously edited chunks, calibrates this seed's height curve, and
   * resets the player to spawn. Terrain itself streams in afterward via
   * updateStreaming() — this doesn't generate anything yet except spawn's
   * own column. Called once from start(), and again from the World panel.
   */
  buildWorld(seed, savedEdits, name, id, pvp = false, settings = DEFAULT_SETTINGS) {
    this.teardownArena();   // a different world means a different arena (or none)
    this.pvpWorld = !!pvp;
    this.settings = cleanSettings(settings);
    this.rules = rulesFor(this.settings);
    this.H = heightOfType(this.settings.type);   // Amplified worlds are taller; everything else is the original 40
    this.over = false;                           // a hardcore world that has ended (see endHardcore())
    this.spectating = false;
    this.inv = new Inventory({ infinite: this.rules.infiniteBlocks, blocksCount: BLOCKS.length });
    this.fallPeak = null;
    this.air = AIR_SECONDS;
    this.airHurt = 0;
    this.mineCool = 0;
    for (const meshes of this.chunks?.values() ?? []) {
      for (const m of meshes) { this.scene.remove(m); m.geometry.dispose(); }
    }
    if (this.clouds) {
      this.scene.remove(this.clouds);
      for (const c of this.clouds.children) c.geometry.dispose();
      this.clouds.children[0]?.material.dispose();
    }

    this.seed = seed;
    this.worldId = id || String(seed);
    this.worldName = name || `World ${seed}`;
    this.cloudAt = loadWorldList().find((w) => w.id === this.worldId)?.cloudAt || 0;
    this.cloudTimer = 0;
    this.heightCal = calibrateHeight(seed);

    // `edits` persists for the whole session, keyed by chunk, and is the only
    // thing that gets saved — everything else regenerates from the seed.
    // `chunkData` holds just the currently-loaded chunks; `chunks` their meshes.
    this.edits = new Map();
    if (savedEdits) {
      for (const key of Object.keys(savedEdits)) {
        this.edits.set(key, rleDecode(savedEdits[key], CHUNK * this.H * CHUNK));
      }
    }
    this.chunkData = new Map();
    this.chunks = new Map();
    this.loadQueue = [];
    this.centerChunk = null;

    // Edits from other players that arrived for a chunk that wasn't loaded
    // yet — applied on top of that chunk the moment it does load. Keyed the
    // same way chunkData is; see updateStreaming() and applyRemoteEdit().
    this.remoteEdits = new Map();

    this.clouds = this.add(buildClouds(this.H));

    // Spawn at the origin's own surface height — cheap to compute directly,
    // no need for any chunk to actually be loaded first.
    const sy = heightAt(0, 0, this.seed, this.heightCal, shapeFor(this.settings.type)) + 1;
    const sp = spawnFor(this.settings.type, sy);
    this.spawnPos = new THREE.Vector3(sp.x, sp.y, sp.z);
    this.pos = this.spawnPos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.15;
    this.flying = this.rules.canFly && this.settings.type === 'debug';   // a debug world is a place to fly around
    this.mined = 0;
    this.placed = 0;
    this.grounded = false;
    this.mineKey = null;
    this.mineT = 0;
    this.chip = 0;
    if (this.highlight) this.highlight.visible = false;
    if (this.crack) this.crack.visible = false;

    this.giveStartingKit();
    this.updateStreaming(true);   // load what's around spawn immediately, not next frame
    if (this.pvpWorld || this.rules.survival) this.setupLocalArena();
    this.refreshHotbar();   // (nothing to draw yet if the panel does not exist, e.g. on the very first call)
    this.refreshHearts(true);
  }

  /** What you start a world holding: a creative world's block hotbar, or a survival world's sword and bow. */
  giveStartingKit() {
    if (this.rules.creative) CREATIVE_HOTBAR.forEach((id, i) => this.inv.set(i, id));
    else { this.inv.set(0, SWORD); this.inv.set(1, BOW); }
    this.slot = FIRST_BLOCK_SLOT;   // survival: an empty hand (digging works straight away; the sword is slot 1, the bow slot 2)
  }

  /** Puts back what a saved world remembers about the player (where they stand, what they carry, their hearts). */
  applySavedState(data) {
    this.pos.set(data.pos.x, data.pos.y, data.pos.z);
    this.yaw = data.yaw;
    this.pitch = data.pitch;
    this.flying = !!data.flying && this.rules.canFly;
    this.mined = data.mined || 0;
    this.placed = data.placed || 0;
    if (Array.isArray(data.inv)) this.inv.load(data.inv);
    this.slot = clamp(Number.isInteger(data.slot) ? data.slot : this.slot, 0, HOTBAR_SLOTS - 1);
    if (this.arena && Number.isFinite(data.hp) && data.hp > 0) this.setHp(data.hp);
    if (data.over && this.rules.permadeath) this.endHardcore(true);
    this.refreshHotbar();
  }

  /** Serializes only the edited chunks (run-length encoded) plus player
   *  state, keyed by this world's own slot, and updates the world list.
   *  Untouched terrain never needs saving — it regenerates identically from
   *  the seed — so this stays small no matter how far a world has been explored. */
  save() {
    writeWorldData(this.worldId, this.serializeWorld());
    this.touchActive();
    this.scheduleCloudSave();
  }

  /** The world as it's saved (locally and to the account): only the edited
   *  chunks, run-length encoded, plus where the player is. */
  serializeWorld() {
    const edits = {};
    for (const [key, data] of this.edits) edits[key] = rleEncode(data);
    return {
      edits,
      pos: { x: this.pos.x, y: this.pos.y, z: this.pos.z },
      yaw: this.yaw,
      pitch: this.pitch,
      flying: this.flying,
      mined: this.mined,
      placed: this.placed,
      settings: this.settings,
      inv: this.inv.serialize(),
      slot: this.slot,
      hp: this.arena ? this.hp : undefined,
      over: this.over || undefined,
    };
  }

  /** Updates this world's entry in the list (bumping it to "most recent")
   *  and marks it the one to auto-continue next time, without re-encoding
   *  the voxel data — used when nothing actually changed. */
  touchActive() {
    const list = loadWorldList().filter((w) => w.id !== this.worldId);
    list.unshift({ id: this.worldId, name: this.worldName, seed: this.seed, savedAt: Date.now(), settings: this.settings, ...(this.over ? { over: true } : {}), ...(this.pvpWorld ? { pvp: true } : {}), ...(this.cloudAt ? { cloudAt: this.cloudAt } : {}) });
    writeWorldList(list);
    setActiveWorldId(this.worldId);
  }

  /* -------------------------------------------------------- cloud worlds */

  /** Signing in or out: fetch what's on the account (or forget it) and, if this
   *  world isn't on the account yet, queue it for upload. */
  onAccountChange() {
    this.cloudBlocked.clear();
    if (!Account.isSignedIn()) {
      this.cloudIndex.clear();
      this.cloudTimer = 0;
      this.refreshWorldList();
      this.refreshAccountRow();
      return;
    }
    this.refreshAccountRow();
    this.cloudRefresh().then(() => {
      // put the world you're in on the account too, but not the untouched one a fresh start makes
      if (!this.cloudIndex.has(this.worldId) && (this.edits.size > 0 || this.mined || this.placed)) this.scheduleCloudSave(true);
    });
  }

  cloudActive() {
    return Account.isSignedIn() && !this.multiplayer && !!this.worldId && !this.worldId.startsWith('mp:');
  }

  /** Reads the account's world list and redraws the World panel. */
  async cloudRefresh() {
    if (!Account.isSignedIn()) return;
    const r = await Account.call('worlds', 'list');
    if (!r.ok) { if (!r.offline) this.hud.toast?.(r.msg, 2200); return; }
    this.cloudIndex = new Map(r.worlds.map((w) => [w.id, w]));
    this.refreshWorldList();
  }

  /** Queues this world for upload (the timer in update() fires it a few seconds
   *  later, so a burst of edits is one upload). `now` skips the wait. */
  scheduleCloudSave(now = false) {
    if (!this.cloudActive() || this.cloudBlocked.has(this.worldId)) return;
    if (now) { this.cloudTimer = 0.001; return; }
    // An untouched world is just its seed — the throwaway one a fresh start makes
    // shouldn't use up one of the account's few slots.
    if (this.edits.size === 0 && !this.mined && !this.placed && !this.cloudIndex.has(this.worldId)) return;
    if (this.cloudTimer <= 0) this.cloudTimer = CLOUD_SAVE_DELAY;
  }

  /** Uploads the current world to the account. Returns true if it's now up to date there. */
  async cloudSave() {
    if (!this.cloudActive() || this.cloudBusy || this.cloudBlocked.has(this.worldId)) return false;
    this.cloudTimer = 0;   // whatever was pending is being handled now
    this.cloudBusy = true;
    const id = this.worldId;
    try {
      const data = JSON.stringify(this.serializeWorld());
      if (data.length > CLOUD_MAX_WORLD) {   // no point sending what the server will refuse
        this.cloudBlocked.add(id);
        this.hud.toast?.("This world is too big for your account — it's saved on this device only", 4200);
        return false;
      }
      const r = await Account.call('worlds', 'put', {
        id, name: this.worldName, seed: this.seed, pvp: this.pvpWorld, data, expect: this.cloudAt,
      });
      if (id !== this.worldId) return false;   // switched worlds while uploading; the other world saves on its own turn
      if (r.ok) {
        this.cloudAt = r.meta.savedAt;
        this.cloudIndex.set(id, r.meta);
        this.touchActive();
        this.refreshWorldList();
        return true;
      }
      if (r.conflict) {
        this.cloudBlocked.add(id);
        this.hud.toast?.('This world was saved from another device — load it from your account to get that version', 4200);
      } else if (r.tooBig) {
        this.cloudBlocked.add(id);
        this.hud.toast?.("This world is too big for your account — it's saved on this device only", 4200);
      } else if (r.full) {
        this.cloudBlocked.add(id);
        this.hud.toast?.(r.msg, 4200);
      } else if (!r.offline && !r.signedOut) {
        this.hud.toast?.(r.msg || "Couldn't save to your account", 2600);
      } else {
        this.cloudTimer = CLOUD_SAVE_DELAY * 2;   // offline: try again later
      }
      return false;
    } finally {
      this.cloudBusy = false;
    }
  }

  /** Downloads a world from the account into local storage, then opens it. */
  async loadCloudWorld(id) {
    const r = await Account.call('worlds', 'get', { id });
    if (!r.ok) { this.hud.toast?.(r.msg || "Couldn't load that world", 2600); return false; }
    let data;
    try { data = JSON.parse(r.data); } catch { this.hud.toast?.("That world's data is damaged", 2600); return false; }
    if (!data || typeof data.edits !== 'object' || !data.pos) { this.hud.toast?.("That world's data is damaged", 2600); return false; }
    writeWorldData(id, data);
    const list = loadWorldList().filter((w) => w.id !== id);
    list.unshift({ id, name: r.meta.name, seed: r.meta.seed, savedAt: Date.now(), cloudAt: r.meta.savedAt, settings: cleanSettings(data.settings), ...(r.meta.pvp ? { pvp: true } : {}) });
    writeWorldList(list);
    this.cloudBlocked.delete(id);
    this.loadWorld(id, true);
    return true;
  }

  /** The Load button: if the account has a newer copy than this device's, take that one. */
  async openWorld(id) {
    const local = loadWorldList().find((w) => w.id === id);
    const remote = this.cloudIndex.get(id);
    if (Account.isSignedIn() && remote && (!local || remote.savedAt > (local.cloudAt || 0))) {
      await this.loadCloudWorld(id);
    } else {
      this.loadWorld(id);
    }
  }

  /** Removes a world here and, if it's on the account, there too. */
  async removeWorld(id) {
    deleteWorld(id);
    this.cloudBlocked.delete(id);
    if (Account.isSignedIn() && this.cloudIndex.has(id)) {
      this.cloudIndex.delete(id);
      await Account.call('worlds', 'delete', { id });
    }
    this.refreshWorldList();
  }

  /** The little "Account" strip at the top of the World panel. */
  refreshAccountRow() {
    const el = this.worldPanel?.querySelector('.bc-acct');
    if (!el) return;
    const who = Account.name();
    el.innerHTML = who
      ? `<span class="bc-acct-who">☁ ${escapeHtml(who)}</span><button class="bc-acct-btn" type="button">Account</button>`
      : `<span class="bc-acct-who dim">Sign in to keep worlds on your account</span><button class="bc-acct-btn" type="button">Sign in</button>`;
  }

  /** Wires the World panel: a seed field and New World button, a live view
   *  distance control, and the list of every saved world with Load/delete
   *  buttons. */
  bindWorldPanel() {
    const panel = this.hud.$panel;
    if (!panel) return;
    this.worldPanel = panel;

    const viewButtons = [...panel.querySelectorAll('.bc-view')];
    const newButton = panel.querySelector('.bc-new');
    const list = panel.querySelector('.bc-worlds-list');

    // None of this should reach Input's window-level listeners: a click here
    // must not try to pointer-lock the canvas, and Space in a typed seed
    // must not get eaten by the game's jump-key handling.
    newButton?.addEventListener('pointerdown', (e) => e.stopPropagation());
    list?.addEventListener('pointerdown', (e) => e.stopPropagation());
    for (const b of viewButtons) b.addEventListener('pointerdown', (e) => e.stopPropagation());

    const highlightView = () => {
      for (const b of viewButtons) b.classList.toggle('on', Number(b.dataset.chunks) === this.viewDist);
    };
    highlightView();
    for (const b of viewButtons) {
      // View distance is a live client setting, like in real Minecraft — it
      // applies to whatever world is open right now, not just new ones.
      b.addEventListener('click', () => {
        this.viewDist = Number(b.dataset.chunks);
        saveViewDist(this.viewDist);
        this.centerChunk = null;   // forces updateStreaming() to recompute even if standing still
        highlightView();
        this.audio.blip(0);
      });
    }

    // New World opens the Create New World screen (name, seed, mode, difficulty, type); that calls createWorld().
    this.newWorldUi = bindNewWorld(panel, (choices) => this.createWorld(choices));
    newButton?.addEventListener('click', () => { this.newWorldUi?.open(); this.audio.blip(3); });

    // Delegated: the list is re-rendered wholesale on every change, so a
    // listener on each row would just be thrown away each time.
    list?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-id]');
      if (!row) return;
      const id = row.dataset.id;
      if (e.target.closest('.bc-load')) { this.openWorld(id); this.audio.blip(4); }
      else if (e.target.closest('.bc-del')) { this.removeWorld(id); this.audio.bad(); }
    });

    // No backend here, so "back up across devices" means a file the player
    // moves themselves — export downloads one, import reads one back in.
    const exportBtn = panel.querySelector('.bc-export');
    const importBtn = panel.querySelector('.bc-import');
    const importFile = panel.querySelector('.bc-import-file');
    exportBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
    importBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());

    exportBtn?.addEventListener('click', () => {
      const json = this.exportWorlds();
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `mimi-blockcraft-worlds-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.audio.blip(4);
    });

    importBtn?.addEventListener('click', () => importFile?.click());
    importFile?.addEventListener('change', async () => {
      const file = importFile.files?.[0];
      importFile.value = '';
      if (!file) return;
      try {
        const count = this.importWorlds(await file.text());
        this.hud.toast(count ? `IMPORTED ${count} WORLD(S)` : 'NOTHING NEW TO IMPORT', 1400);
        this.audio.good();
      } catch {
        this.hud.toast('IMPORT FAILED — not a worlds backup file', 1800);
        this.audio.bad();
      }
    });

    panel.querySelector('.bc-acct')?.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.querySelector('.bc-acct')?.addEventListener('click', (e) => { if (e.target.closest('.bc-acct-btn')) openAccountDialog(); });
    this.refreshAccountRow();
    this.refreshWorldList();
    if (Account.isSignedIn()) this.cloudRefresh();
  }

  /** Builds and starts the world chosen in the Create New World screen. */
  createWorld({ name: typed, seedText, settings, pvp }) {
    // Note before disconnecting: it clears this.multiplayer, but not the
    // ephemeral "mp:" worldId, so this must be checked first or a shared
    // session's dirty edits would get saved as a junk solo world entry.
    const wasMultiplayer = this.multiplayer;
    this.disconnectMultiplayer();   // starting a solo world means leaving whatever shared one is open
    if (this.dirty && !wasMultiplayer) this.save();   // don't lose progress on the world being left
    const seed = seedText ? hashSeed(seedText) : randomSeed();
    const name = typed || seedText || `World ${seed}`;
    const id = `${seed}-${Date.now().toString(36)}`;   // two worlds can share a seed now (different modes), so the id is its own
    this.buildWorld(seed, null, name, id, pvp, settings);
    this.dirty = false;
    this.save();
    this.scheduleCloudSave(true);   // a world you chose to create belongs on your account straight away
    this.hud.toast(`NEW WORLD · ${name}`, 1400);
    this.hud.hint(`${describeSettings(this.settings)} · seed ${this.seed} · ` + this.controlsHint());
    this.refreshWorldList();
    this.audio.good();
    this.beginPlay();
    this.refreshHotbar();
    this.refreshHearts(true);
  }

  /** The hardcore game-over buttons: look around the finished world, or delete it. */
  bindOver() {
    const el = this.hud.$panel?.querySelector('.bc-over');
    if (!el) return;
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.querySelector('.bc-over-watch')?.addEventListener('click', () => {
      this.spectating = true; this.dead = false; this.flying = true;
      this.showOver();
      this.hud.toast('Watching. You cannot change this world any more.', 2200);
    });
    el.querySelector('.bc-over-delete')?.addEventListener('click', async () => {
      const id = this.worldId;
      await this.removeWorld(id);
      this.showOver();
      this.over = false; this.spectating = false;
      this.newWorldUi?.open();
    });
  }

  /** Switches to a different saved world, first saving whatever is currently
   *  in progress so hopping between worlds never loses anything. */
  loadWorld(id, force = false) {
    if (!force && id === this.worldId && !this.multiplayer) return;
    const wasMultiplayer = this.multiplayer;   // see the same note in bindWorldPanel's New World handler
    this.disconnectMultiplayer();   // loading a solo world means leaving whatever shared one is open
    if (this.dirty && !wasMultiplayer) this.save();
    const meta = loadWorldList().find((w) => w.id === id);
    const data = meta && loadWorldData(id);
    if (!meta || !data) return;
    this.buildWorld(meta.seed, data.edits, meta.name, meta.id, !!meta.pvp, data.settings ?? meta.settings);
    this.applySavedState(data);
    this.dirty = false;
    this.touchActive();
    this.hud.toast(`LOADED · ${meta.name}`, 1200);
    this.hud.hint(`Loaded ${meta.name}, seed ${this.seed} · ` + this.controlsHint());
    this.refreshWorldList();
    this.beginPlay();
  }

  /** Re-renders the "Your Worlds" list from storage — called after any
   *  change (new/load/delete) and once when the panel is first wired up. */
  refreshWorldList() {
    const list = this.worldPanel?.querySelector('.bc-worlds-list');
    if (!list) return;
    const local = loadWorldList();
    const localIds = new Set(local.map((w) => w.id));
    // Worlds that are only on the account (saved from another device) join the list too.
    const cloudOnly = Account.isSignedIn()
      ? [...this.cloudIndex.values()].filter((w) => !localIds.has(w.id)).map((w) => ({ ...w, cloudOnly: true }))
      : [];
    const worlds = [...local, ...cloudOnly];
    if (!worlds.length) {
      list.innerHTML = '<div class="bc-world-empty">No other saved worlds</div>';
      return;
    }
    list.innerHTML = worlds.map((w) => {
      const current = w.id === this.worldId;
      const onCloud = Account.isSignedIn() && (w.cloudOnly || this.cloudIndex.has(w.id));
      return `
        <div class="bc-world-row${current ? ' on' : ''}" data-id="${escapeHtml(w.id)}">
          <span class="bc-world-name" title="${escapeHtml(describeSettings(w.settings))}">${onCloud ? '<span class="bc-badge cloud" title="On your account">☁</span> ' : ''}${w.pvp ? '<span class="bc-badge">⚔</span> ' : ''}${w.over ? '<span class="bc-badge" title="Hardcore: this world is over">☠</span> ' : ''}${escapeHtml(w.name)}<small class="bc-world-sub">${escapeHtml(describeSettings(w.settings))}</small></span>
          ${current ? '' : `<button class="bc-load">Load</button><button class="bc-del" title="Delete${onCloud ? ' (also from your account)' : ''}">&times;</button>`}
        </div>`;
    }).join('');
  }

  /** Bundles every saved world (including whatever's unsaved right now) into
   *  one JSON string — there's no backend, so this file *is* the backup. */
  exportWorlds() {
    if (this.dirty) this.save();
    return exportAllWorlds();
  }

  /** Merges a previously-exported bundle back in and refreshes the list.
   *  Throws if `json` isn't a worlds backup — callers show that as an error. */
  importWorlds(json) {
    const count = importWorldsBundle(json);
    this.refreshWorldList();
    return count;
  }

  /** Wires the on-screen joystick, look pad and buttons that appear on touch
   *  devices (see touchHtml's @media (pointer: coarse) guard), plus tap-to-
   *  select on the hotbar for every device. Reads `this.hud.$panel` directly,
   *  the same way refreshHotbar does, rather than trusting panel()'s return
   *  value — the test harness's Hud mock always returns null from panel(). */
  bindTouch() {
    const panel = this.hud.$panel;
    if (!panel) return;

    panel.querySelectorAll('.bc-slot[data-i]').forEach((el, i) => {
      el.addEventListener('click', () => this.selectSlot(i));
    });

    const stickBase = panel.querySelector('.bc-stick-base');
    const stickKnob = panel.querySelector('.bc-stick-knob');
    if (stickBase && stickKnob) {
      bindStick(stickBase, stickKnob, (x, y) => { this.touch.move.x = x; this.touch.move.y = y; });
    }

    const look = panel.querySelector('.bc-look');
    if (look) bindLook(look, this.touch.look);

    const hold = (selector, key) => {
      const el = panel.querySelector(selector);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        this.touch[key] = true;
      });
      el.addEventListener('pointerup', (e) => { e.stopPropagation(); this.touch[key] = false; });
      el.addEventListener('pointercancel', (e) => { e.stopPropagation(); this.touch[key] = false; });
    };
    hold('.bc-btn-mine', 'mine');
    hold('.bc-btn-place', 'place');
    hold('.bc-btn-jump', 'up');

    const flyBtn = panel.querySelector('.bc-btn-fly');
    flyBtn?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.toggleFly();
    });
    if (flyBtn) flyBtn.style.display = this.pvp ? 'none' : '';
    const invBtn = panel.querySelector('.bc-btn-inv');
    invBtn?.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (!this.dead && !this.over) this.invUi?.toggle(); });
    panel.querySelector('.bc-invbar')?.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (!this.dead && !this.over) this.invUi?.toggle(); });
  }

  /* ----------------------------------------------------------- voxel access */

  /** Any (x,z) is valid — the world has no edge. A coordinate in a chunk
   *  that isn't currently loaded just reads as air, the same fallback the
   *  old fixed-size world used for anything out of bounds. */
  get(x, y, z) {
    x |= 0; y |= 0; z |= 0;
    if (y < 0 || y >= this.H) return AIR;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const data = this.chunkData.get(`${cx},${cz}`);
    if (!data) return AIR;
    const lx = x - cx * CHUNK;
    const lz = z - cz * CHUNK;
    return data[(y * CHUNK + lz) * CHUNK + lx];
  }

  /** The local player's own edit: mutates the world, marks it dirty for
   *  autosave, and — if a multiplayer server is connected — tells it, so
   *  everyone else's world updates too. */
  set(x, y, z, id) {
    if (!this.writeVoxel(x, y, z, id)) return;
    this.dirty = true;
    if (this.net && this.net.readyState === 1) {
      this.net.send(JSON.stringify({ t: 'edit', x: x | 0, y: y | 0, z: z | 0, b: id }));
    } else if (this.hostPeer) {
      this.hostBroadcast({ t: 'edit', x: x | 0, y: y | 0, z: z | 0, b: id });
    }
  }

  /** An edit that arrived from another player over the network: mutates the
   *  world the same way set() does, but never re-broadcasts it (that would
   *  echo forever) and doesn't count as "your" unsaved progress. Recorded in
   *  remoteEdits regardless of whether the chunk is loaded right now, so a
   *  chunk that streams in later still picks it up — see updateStreaming(). */
  applyRemoteEdit(x, y, z, id) {
    x |= 0; y |= 0; z |= 0;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const key = `${cx},${cz}`;
    let pending = this.remoteEdits.get(key);
    if (!pending) { pending = new Map(); this.remoteEdits.set(key, pending); }
    pending.set(`${x},${y},${z}`, id);
    this.writeVoxel(x, y, z, id);
  }

  /** The actual voxel mutation shared by set() and applyRemoteEdit(): writes
   *  into the loaded chunk (a no-op, returning false, if it isn't loaded),
   *  promotes the chunk into `edits` so it's remembered from here on, and
   *  queues affected chunks for remeshing. */
  writeVoxel(x, y, z, id) {
    x |= 0; y |= 0; z |= 0;
    if (y < 0 || y >= this.H) return false;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const key = `${cx},${cz}`;
    const data = this.chunkData.get(key);
    if (!data) return false;   // not currently loaded
    const lx = x - cx * CHUNK;
    const lz = z - cz * CHUNK;
    data[(y * CHUNK + lz) * CHUNK + lx] = id;
    // The very first edit "promotes" this chunk to persistent: edits and
    // chunkData share the same array from here on, so every later edit to
    // it is automatically visible to save() with no extra bookkeeping.
    this.edits.set(key, data);
    // Rebuild this chunk, plus any neighbour whose border faces just changed.
    // (lx/lz, not x/z % CHUNK — the world spans negative coordinates too, and
    // JS's % keeps the sign of its left operand, which breaks the boundary
    // check for e.g. x = -1.)
    this.dirtyChunk(cx, cz);
    if (lx === 0) this.dirtyChunk(cx - 1, cz);
    if (lx === CHUNK - 1) this.dirtyChunk(cx + 1, cz);
    if (lz === 0) this.dirtyChunk(cx, cz - 1);
    if (lz === CHUNK - 1) this.dirtyChunk(cx, cz + 1);
    return true;
  }

  /** Queues a chunk for remeshing — only meaningful for chunks that are
   *  actually loaded; an unloaded neighbour will just pick up the change
   *  whenever it next loads, since get() reads the edit directly. */
  dirtyChunk(cx, cz) {
    const key = `${cx},${cz}`;
    if (this.chunkData.has(key) && !this.loadQueue.includes(key)) this.loadQueue.push(key);
  }

  /* -------------------------------------------------------------- streaming */

  /**
   * Loads chunks newly within view distance of the player and unloads ones
   * now well outside it (a margin past view distance avoids reloading the
   * same chunk over and over while walking back and forth at the edge).
   * Cheap to call every frame: it does nothing once the player's current
   * chunk stops changing, unless `force` or a view-distance change asks it
   * to recompute anyway.
   */
  updateStreaming(force = false) {
    const cx0 = Math.floor(this.pos.x / CHUNK);
    const cz0 = Math.floor(this.pos.z / CHUNK);
    if (!force && this.centerChunk && cx0 === this.centerChunk.cx && cz0 === this.centerChunk.cz) return;
    this.centerChunk = { cx: cx0, cz: cz0 };

    for (let dz = -this.viewDist; dz <= this.viewDist; dz++) {
      for (let dx = -this.viewDist; dx <= this.viewDist; dx++) {
        const cx = cx0 + dx;
        const cz = cz0 + dz;
        const key = `${cx},${cz}`;
        if (this.chunkData.has(key)) continue;
        const data = this.edits.get(key) || generateChunk(cx, cz, this.seed, this.heightCal, this.settings.type);
        // This chunk — freshly generated, or one carrying its own earlier
        // local edits — may still be missing edits another player made while
        // it was unloaded here (writeVoxel() can't touch an unloaded chunk's
        // array, so those were only ever recorded in remoteEdits); stamp
        // them in now regardless of which case this is.
        const pending = this.remoteEdits.get(key);
        if (pending) {
          for (const [posKey, id] of pending) {
            const [wx, wy, wz] = posKey.split(',').map(Number);
            data[(wy * CHUNK + (wz - cz * CHUNK)) * CHUNK + (wx - cx * CHUNK)] = id;
          }
          this.edits.set(key, data);
        }
        this.chunkData.set(key, data);
        if (!this.loadQueue.includes(key)) this.loadQueue.push(key);
      }
    }

    const unloadDist = this.viewDist + UNLOAD_MARGIN;
    for (const key of [...this.chunkData.keys()]) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.max(Math.abs(cx - cx0), Math.abs(cz - cz0)) <= unloadDist) continue;
      const meshes = this.chunks.get(key);
      if (meshes) {
        for (const m of meshes) { this.scene.remove(m); m.geometry.dispose(); }
        this.chunks.delete(key);
      }
      this.chunkData.delete(key);
      const qi = this.loadQueue.indexOf(key);
      if (qi >= 0) this.loadQueue.splice(qi, 1);
    }

    this.loadQueue.sort((a, b) => this.chunkDist(a) - this.chunkDist(b));
  }

  chunkDist(key) {
    const [cx, cz] = key.split(',').map(Number);
    return (cx - this.centerChunk.cx) ** 2 + (cz - this.centerChunk.cz) ** 2;
  }

  /* -------------------------------------------------------------- meshing */

  buildChunk(key) {
    const [cx, cz] = key.split(',').map(Number);
    const old = this.chunks.get(key);
    if (old) {
      for (const m of old) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
    }

    const solid = { pos: [], uv: [], col: [], idx: [] };
    const alpha = { pos: [], uv: [], col: [], idx: [] };

    for (let y = 0; y < this.H; y++) {
      for (let z = 0; z < CHUNK; z++) {
        for (let x = 0; x < CHUNK; x++) {
          const wx = cx * CHUNK + x;
          const wz = cz * CHUNK + z;
          const id = this.get(wx, y, wz);
          if (id === AIR) continue;
          const target = isAlpha(id) ? alpha : solid;

          for (const face of FACES) {
            const nx = wx + face.dir[0];
            const ny = y + face.dir[1];
            const nz = wz + face.dir[2];
            const n = this.get(nx, ny, nz);
            // Draw a face only where it would actually be visible.
            if (n !== AIR && !(isAlpha(n) && n !== id)) continue;
            if (id === WATER && n === WATER) continue;

            const tile = BLOCKS[id].tiles[face.tile];
            const base = target.pos.length / 3;
            const s = BLOCKS[id].glow ? 1 : face.shade;
            for (const [ox, oy, oz, u, v] of face.corners) {
              target.pos.push(wx + ox, y + oy, wz + oz);
              target.uv.push(...tileUV(tile, u, v));
              target.col.push(s, s, s);
            }
            target.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
          }
        }
      }
    }

    const meshes = [];
    for (const [data, mat] of [[solid, this.opaqueMat], [alpha, this.alphaMat]]) {
      if (!data.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
      g.setIndex(data.idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = true;
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    this.chunks.set(key, meshes);
  }

  /* --------------------------------------------------------------- update */

  update(dt) {
    this.updateStreaming();
    // Amortise chunk meshing so the frame never stalls.
    for (let i = 0; i < 2 && this.loadQueue.length; i++) this.buildChunk(this.loadQueue.shift());

    // Chunks keep streaming in and the world stays visible behind the landing
    // screen, but nothing reads player input (and pointer lock never gets
    // requested) until the player has actually chosen a world or server.
    if (this.playing && (this.input.hit('KeyE') || this.input.gpHit(2)) && !this.dead && !this.over && !this.invOpen) this.invUi?.open();   // E (or X on a controller): the inventory
    if (this.playing && !this.dead && !this.invOpen) {
      this.look(dt);
      this.move(dt);
      if (!this.over) this.interact(dt);
    }

    this.debris.update(dt);
    this.driftClouds(dt);
    // Fixed offset from the player, not a fixed world position — reads as
    // infinitely far away no matter how far the player wanders, the same
    // trick driftClouds uses.
    this.sun.position.set(this.pos.x + 140, 220, this.pos.z - 90);
    this.sunGlow.position.copy(this.sun.position);

    // Autosave on a timer, but only when something actually changed — no
    // point writing an identical world to storage every 20 seconds. A
    // multiplayer session isn't "yours" to save as a solo world slot — it
    // lives on the server for as long as that stays running.
    if (this.cloudTimer > 0) {
      this.cloudTimer -= dt;
      if (this.cloudTimer <= 0) { this.cloudTimer = 0; this.cloudSave(); }
    }
    this.saveTimer -= dt;
    if (this.saveTimer <= 0) {
      this.saveTimer = SAVE_INTERVAL;
      if (this.dirty && !this.multiplayer) { this.save(); this.dirty = false; }
    }

    this.updateNet(dt);

    // A calm ambient phrase now and then — sparse, like Minecraft's own
    // soundtrack, not a tight background loop.
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) {
      this.musicTimer = rand(28, 46);
      this.audio.ambientChime(0.6);
    }

    this.camera.position.set(this.pos.x, this.pos.y + 1.62, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.updateSword(dt);
    this.updateBow(dt);
    this.updateArrows(dt);
    this.updateDrops(dt);

    // A little FOV kick while sprinting; the speed reads better than the number.
    const wantFov = this.sprinting ? 82 : 75;
    if (Math.abs(this.camera.fov - wantFov) > 0.05) {
      this.camera.fov = damp(this.camera.fov, wantFov, 8, dt);
      this.camera.updateProjectionMatrix();
    }

    const head = this.get(this.pos.x, this.pos.y + 1.6, this.pos.z);
    this.scene.fog.color.setHex(head === WATER ? 0x2a5f9e : 0xa8cdf5);

    this.updateSurvival(dt);
    this.hud.stat('Mined', this.mined);
    this.hud.stat('Placed', this.placed);
    this.hud.stat('XYZ', `${this.pos.x.toFixed(0)} ${this.pos.y.toFixed(0)} ${this.pos.z.toFixed(0)}`);
    this.hud.stat('Mode', this.flying ? 'flying' : 'walking');
    this.hud.stat('Seed', this.seed);
    if (this.loadQueue.length) {
      this.hud.stat('Chunks', `${this.chunks.size}/${this.chunkData.size}`);
    } else if (this.hud.stats.has('Chunks')) {
      this.hud.stats.get('Chunks').remove?.();
      this.hud.stats.delete('Chunks');
    }
    if (this.multiplayer) {
      this.hud.stat('Online', this.netPeers.size + 1);
    } else if (this.hud.stats.has('Online')) {
      this.hud.stats.get('Online').remove?.();
      this.hud.stats.delete('Online');
    }
  }

  /** Survival's slow dangers: running out of air under water. */
  updateSurvival(dt) {
    if (!this.rules.takesDamage || !this.arena || this.dead || !this.playing) return;
    if (this.get(this.pos.x, this.pos.y + 1.6, this.pos.z) === WATER) {
      this.air = Math.max(0, this.air - dt);
      if (this.air <= 0) {
        this.airHurt -= dt;
        if (this.airHurt <= 0) { this.airHurt = 1; this.arena.envDamage('host', 2, 'drowning'); }
      }
    } else {
      this.air = Math.min(AIR_SECONDS, this.air + dt * 4);
      this.airHurt = 0;
    }
    if (this.air < AIR_SECONDS - 0.01) this.hud.stat('Air', `${Math.ceil(this.air)}s`);
    else if (this.hud.stats.has('Air')) { this.hud.stats.get('Air').remove?.(); this.hud.stats.delete('Air'); }
  }

  look(dt) {
    if (this.input.clicked && !this.input.locked) this.input.requestLock();
    if (this.input.locked) {
      this.yaw -= this.input.delta.x * 0.0022;
      this.pitch = clamp(this.pitch - this.input.delta.y * 0.0022, -1.55, 1.55);
    }
    if (this.input.key('KeyQ')) this.yaw += 2 * dt;   // (E opens the inventory, so turning right is R)
    if (this.input.key('KeyR')) this.yaw -= 2 * dt;

    // A gamepad's right stick turns at a steady rate rather than by delta.
    const gx = this.input.gpAxis(2);
    const gy = this.input.gpAxis(3);
    if (gx || gy) {
      this.yaw -= gx * 2.4 * dt;
      this.pitch = clamp(this.pitch - gy * 2.4 * dt, -1.55, 1.55);
    }

    // The touch look pad reports accumulated finger movement since last read,
    // the same shape as a locked mouse's delta — consume and clear it.
    if (this.touch.look.x || this.touch.look.y) {
      this.yaw -= this.touch.look.x * 0.0026;
      this.pitch = clamp(this.pitch - this.touch.look.y * 0.0026, -1.55, 1.55);
      this.touch.look.x = 0;
      this.touch.look.y = 0;
    }
  }

  /** Flying is a creative-mode convenience, so it's switched off on PvP
   *  servers — otherwise nobody could ever be caught. (Movement is decided by
   *  each player's own game, so this is a rule of the client, not something
   *  the server can enforce.) */
  toggleFly() {
    if (this.spectating) { this.flying = true; return; }
    if (this.rules.survival && !this.pvp) { this.flying = false; return; }
    if (this.pvp) {
      this.flying = false;
      this.hud.toast(this.rules.survival ? 'You cannot fly in survival' : 'Flying is off in PvP', 900);
      return;
    }
    this.flying = !this.flying;
    this.vel.y = 0;
    this.hud.toast(this.flying ? 'FLYING' : 'WALKING', 700);
  }

  move(dt) {
    if (this.input.hit('KeyF') || this.input.gpHit(3)) this.toggleFly();
    if (this.spectating) this.flying = true;
    else if (this.pvp) this.flying = false;   // belt and braces: nothing may leave you flying in a PvP arena

    // Space/A/the jump button all mean "up"; shift/B all mean "down" — each
    // pair does the same double duty (jump vs. fly-up, sprint vs. fly-down).
    const jumpHeld = this.input.key('Space') || this.input.gpButton(0) || this.touch.up;
    const downHeld = this.input.key('ShiftLeft') || this.input.gpButton(1);

    const fwd = this.input.axisY() || this.touch.move.y;
    const strafe = this.input.axisX() || this.touch.move.x;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const sprint = downHeld && !this.flying ? 1.6 : 1;
    const speed = (this.flying ? 16 : 5.2) * sprint;
    this.sprinting = sprint > 1 && (fwd !== 0 || strafe !== 0);

    const wishX = (-sin * fwd + cos * strafe) * speed;
    const wishZ = (-cos * fwd - sin * strafe) * speed;
    const rate = this.grounded || this.flying ? 16 : 5;
    this.vel.x = damp(this.vel.x, wishX, rate, dt);
    this.vel.z = damp(this.vel.z, wishZ, rate, dt);

    const inWater = this.get(this.pos.x, this.pos.y + 0.4, this.pos.z) === WATER;

    if (this.flying) {
      const up = (jumpHeld ? 1 : 0) - (downHeld ? 1 : 0);
      this.vel.y = damp(this.vel.y, up * 12, 14, dt);
    } else if (inWater) {
      this.vel.y = damp(this.vel.y, jumpHeld ? 4 : -2.4, 6, dt);
    } else {
      this.vel.y -= 28 * dt;
      if (jumpHeld && this.grounded) {
        this.vel.y = 9;
        this.grounded = false;
        this.audio.tone([420, 560], 0.07, { type: 'triangle', gain: 0.08 });
      }
      this.vel.y = Math.max(this.vel.y, -55);
    }

    // Axis-separated sweep against the voxel grid.
    const falling = this.vel.y;
    this.grounded = false;
    this.sweep('x', this.vel.x * dt);
    this.sweep('z', this.vel.z * dt);
    this.sweep('y', this.vel.y * dt);

    if (this.grounded && falling < -7) this.audio.noise(0.09, { gain: 0.1, cutoff: 300 });
    // Survival: a fall of more than three blocks hurts, a half-heart for every block beyond.
    if (this.rules.takesDamage && this.arena && !this.flying && !this.dead) {
      if (inWater) this.fallPeak = null;
      else if (!this.grounded) this.fallPeak = this.fallPeak === null ? this.pos.y : Math.max(this.fallPeak, this.pos.y);
      else {
        if (this.fallPeak !== null && this.fallPeak - this.pos.y > FALL_SAFE) this.arena.envDamage('host', Math.ceil(this.fallPeak - this.pos.y - FALL_SAFE), 'a fall');
        this.fallPeak = null;
      }
    }
    if (inWater !== this.wasWet) {
      this.audio.noise(0.3, { gain: 0.12, cutoff: 900, sweep: 0.6 });
      this.wasWet = inWater;
    }
    // Footsteps are paced by distance covered, not by time, so they keep step
    // with the walk whether you are sprinting or crawling along.
    const pace = Math.hypot(this.vel.x, this.vel.z) * dt;
    if (this.grounded && !this.flying && pace > 0.001) {
      this.stepT -= pace;
      if (this.stepT <= 0) {
        this.stepT = 1.9;
        this.audio.noise(0.05, { gain: 0.05, cutoff: 520 });
      }
    }

    if (this.pos.y < VOID_Y - 8) {    // fell out of the world
      if (this.rules.takesDamage && this.arena && !this.dead) this.arena.envDamage('host', 6, 'the void');
      this.fallPeak = null;
      this.pos.copy(this.spawnPos);
      this.vel.set(0, 0, 0);
      this.updateStreaming(true);    // spawn's chunk may since have unloaded behind us
    }
  }

  /** Move one axis and stop at the first solid block the player body hits. */
  sweep(axis, delta) {
    if (!delta) return;
    const R = 0.3;
    const HEIGHT = 1.8;
    this.pos[axis] += delta;

    const minX = Math.floor(this.pos.x - R);
    const maxX = Math.floor(this.pos.x + R);
    const minY = Math.floor(this.pos.y);
    const maxY = Math.floor(this.pos.y + HEIGHT);
    const minZ = Math.floor(this.pos.z - R);
    const maxZ = Math.floor(this.pos.z + R);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (!isSolid(this.get(x, y, z))) continue;
          if (axis === 'x') {
            this.pos.x = delta > 0 ? x - R - 0.001 : x + 1 + R + 0.001;
            this.vel.x = 0;
          } else if (axis === 'z') {
            this.pos.z = delta > 0 ? z - R - 0.001 : z + 1 + R + 0.001;
            this.vel.z = 0;
          } else {
            if (delta > 0) { this.pos.y = y - HEIGHT - 0.001; }
            else { this.pos.y = y + 1.001; this.grounded = true; }
            this.vel.y = 0;
          }
          return;
        }
      }
    }
  }

  /* ------------------------------------------------------- block targeting */

  /** March the view ray a step at a time; returns the hit block and the empty
   *  cell in front of it (where a new block would go). */
  raycast() {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(
      new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'),
    );
    const p = new THREE.Vector3(this.pos.x, this.pos.y + 1.62, this.pos.z);
    let prev = null;
    for (let t = 0; t < REACH; t += 0.04) {
      const x = Math.floor(p.x + dir.x * t);
      const y = Math.floor(p.y + dir.y * t);
      const z = Math.floor(p.z + dir.z * t);
      const id = this.get(x, y, z);
      if (isSolid(id)) return { x, y, z, id, prev };
      prev = { x, y, z };
    }
    return null;
  }

  /** The first-person sword: a few flat-shaded boxes drawn on top of the world
   *  (no depth test, so it never sinks into a nearby wall) and posed relative
   *  to the camera each frame by updateSword(). */
  buildSword() {
    const mat = (color) => new THREE.MeshBasicMaterial({ color, depthTest: false, fog: false });
    const part = (w, h, d, x, y, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
      m.position.set(x, y, 0);
      m.renderOrder = 999;
      return m;
    };
    const model = new THREE.Group();   // blade points up its local +Y from the grip
    model.add(
      part(0.07, 0.62, 0.025, 0, 0.42, 0xdfe8f5),    // blade
      part(0.025, 0.6, 0.03, 0, 0.42, 0xffffff),     // bright edge down the middle
      part(0.07, 0.05, 0.03, 0, 0.74, 0xdfe8f5),     // tip
      part(0.26, 0.05, 0.07, 0, 0.07, 0xd4a72c),     // guard
      part(0.05, 0.22, 0.05, 0, -0.06, 0x6b4423),    // grip
      part(0.09, 0.05, 0.09, 0, -0.19, 0xd4a72c),    // pommel
    );
    const rig = new THREE.Group();     // placed on the camera; `model` swings inside it
    rig.add(model);
    rig.visible = false;
    rig.userData.model = model;
    this.add(rig);
    return rig;
  }

  /** Shows the sword only while it's the selected slot and you're alive and
   *  playing; carries it with the camera; and runs the swing (a quick
   *  down-and-across chop) plus a small walking sway. */
  updateSword(dt) {
    const show = this.playing && !this.dead && this.heldItem() === SWORD;
    this.sword.visible = show;
    if (!show) { this.swingT = 0; return; }
    if (this.swingT > 0) {
      this.swingT += dt / 0.3;
      if (this.swingT >= 1) this.swingT = 0;
    }
    const k = this.swingT > 0 ? Math.sin(this.swingT * Math.PI) : 0;
    this.swayT = (this.swayT || 0) + dt * 7 * Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 4);
    const sway = Math.sin(this.swayT) * 0.008;
    this.sword.position.copy(this.camera.position);
    this.sword.quaternion.copy(this.camera.quaternion);
    const model = this.sword.userData.model;
    model.position.set(0.36 - k * 0.2, -0.38 + sway + k * 0.06, -0.72 - k * 0.12);
    model.rotation.set(-0.3 - k * 1.5, -0.2, 0.45 - k * 0.5);
    model.scale.setScalar(0.8);
  }

  /** The first-person bow: a grip, two limbs, a string that runs to a nock
   *  point (pulled back as you draw), and an arrow that appears once drawn.
   *  Same overlay treatment as the sword — drawn on top, never inside a wall. */
  buildBow() {
    const mat = (color) => new THREE.MeshBasicMaterial({ color, depthTest: false, fog: false });
    const box = (w, h, d, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
      m.renderOrder = 999;
      return m;
    };
    const model = new THREE.Group();
    const grip = box(0.06, 0.16, 0.06, 0x5a3a1a);
    // Limbs sweep back from the grip toward the string tips, like a real recurve.
    const upper = box(0.045, 0.3, 0.05, 0x8b5a2b);
    upper.position.set(0, 0.2, 0.03); upper.rotation.x = 0.22;
    const lower = box(0.045, 0.3, 0.05, 0x8b5a2b);
    lower.position.set(0, -0.2, 0.03); lower.rotation.x = -0.22;
    const stringA = box(0.012, 1, 0.012, 0xf2efe4);   // unit-tall; posed by segment() each frame
    const stringB = box(0.012, 1, 0.012, 0xf2efe4);
    const shaft = box(0.02, 0.02, 0.55, 0xb08a52);
    const tip = box(0.05, 0.05, 0.08, 0xcfd6e4);
    const fletch = box(0.05, 0.05, 0.08, 0xe04a4a);
    shaft.visible = tip.visible = fletch.visible = false;
    model.add(grip, upper, lower, stringA, stringB, shaft, tip, fletch);
    const rig = new THREE.Group();
    rig.add(model);
    rig.visible = false;
    rig.userData = { model, stringA, stringB, shaft, tip, fletch };
    this.add(rig);
    return rig;
  }

  /** Shows the bow while it's selected; pulls the string and nocks an arrow
   *  in step with the draw; and keeps it carried with the camera. */
  updateBow(dt) {
    const show = this.playing && !this.dead && this.heldItem() === BOW;
    this.bow.visible = show;
    // The little draw meter under the crosshair (its element is rebuilt with the HUD, so re-find it if stale).
    if (!this.chargeEl?.isConnected) this.chargeEl = this.hud.$panel?.querySelector('.bc-charge') ?? null;
    if (this.chargeEl) {
      const showMeter = show && this.bowCharge > 0;
      if (this.chargeEl.hidden === showMeter) this.chargeEl.hidden = !showMeter;
      if (showMeter) this.chargeEl.firstElementChild.style.width = `${Math.round(this.bowCharge * 100)}%`;
    }
    if (!show) return;
    const { model, stringA, stringB, shaft, tip, fletch } = this.bow.userData;
    const k = this.bowCharge;
    this.bow.position.copy(this.camera.position);
    this.bow.quaternion.copy(this.camera.quaternion);
    // Held slightly right and low; when drawing it drifts toward the middle.
    model.position.set(0.3 - k * 0.1, -0.28 + k * 0.03, -0.6 - k * 0.02);
    model.rotation.set(0, 0.12 - k * 0.1, 0);
    model.scale.setScalar(0.8);
    // String: tip -> nock -> tip, the nock drawn back toward the eye.
    const nockZ = 0.05 + k * 0.3;
    const top = new THREE.Vector3(0, 0.33, 0.1);
    const bottom = new THREE.Vector3(0, -0.33, 0.1);
    const nock = new THREE.Vector3(0, 0, nockZ);
    const seg = (m, a, b) => {
      const d = b.clone().sub(a);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.scale.set(1, d.length(), 1);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    seg(stringA, top, nock);
    seg(stringB, nock, bottom);
    const loaded = k > 0.02;
    shaft.visible = tip.visible = fletch.visible = loaded;
    if (loaded) {
      shaft.position.set(0, 0, nockZ - 0.27);
      tip.position.set(0, 0, nockZ - 0.58);
      fletch.position.set(0, 0, nockZ - 0.02);
    }
  }

  /** Looses an arrow along the view direction. Speed grows with the draw;
   *  it flies, drops, and either sticks in a block or (PvP) hits a player. */
  fireArrow(charge) {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const speed = 20 + 40 * charge;
    const pos = new THREE.Vector3(this.pos.x, this.pos.y + 1.62, this.pos.z).addScaledVector(dir, 0.6);
    const vel = dir.multiplyScalar(speed);
    this.spawnArrow(pos, vel, true, charge);
    this.bowCool = 0.35;
    this.audio.tone(140 + 200 * charge, 0.09, { type: 'triangle', gain: 0.1 });
    const shot = { t: 'shoot', x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z };
    if (this.net || this.arena) this.sendPvp(shot);
    else if (this.hostPeer) this.hostBroadcast({ t: 'arrow', id: 'host', x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z });
  }

  /** An arrow someone else fired: just for show, it never hurts anyone. */
  spawnRemoteArrow(m) {
    const v = [m.x, m.y, m.z, m.vx, m.vy, m.vz].map(Number);
    if (!v.every(Number.isFinite) || Math.hypot(v[3], v[4], v[5]) > 70) return;
    this.spawnArrow(new THREE.Vector3(v[0], v[1], v[2]), new THREE.Vector3(v[3], v[4], v[5]), false, 0);
  }

  spawnArrow(pos, vel, own, charge) {
    const group = new THREE.Group();
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xb08a52 });
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.9), shaftMat);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.16), new THREE.MeshBasicMaterial({ color: 0xcfd6e4 }));
    tip.position.z = -0.5;
    const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.14), new THREE.MeshBasicMaterial({ color: 0xe04a4a }));
    fletch.position.z = 0.42;
    group.add(shaft, tip, fletch);
    group.position.copy(pos);
    this.orientArrow(group, vel);
    this.scene.add(group);
    this.arrows.push({ group, pos: pos.clone(), vel: vel.clone(), own, charge, stuck: false, life: ARROW_LIFE });
    while (this.arrows.length > MAX_ARROWS) this.removeArrow(this.arrows[0]);
  }

  orientArrow(group, vel) {
    if (vel.lengthSq() > 1e-6) group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), vel.clone().normalize());
  }

  removeArrow(a) {
    this.scene.remove(a.group);
    a.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    const i = this.arrows.indexOf(a);
    if (i >= 0) this.arrows.splice(i, 1);
  }

  /** Flies every arrow: gravity, then a swept check so a fast one can't
   *  tunnel through a wall or a player between two frames. Own arrows in PvP
   *  report a hit on a player to the server (which decides the damage). */
  updateArrows(dt) {
    for (const a of [...this.arrows]) {
      if (a.stuck) {
        a.life -= dt;
        if (a.life <= 0) this.removeArrow(a);
        continue;
      }
      a.life -= dt;
      if (a.life < ARROW_LIFE - 12) { this.removeArrow(a); continue; }   // 12s of flight at most
      a.vel.y -= ARROW_GRAVITY * dt;
      const dist = a.vel.length() * dt;
      const steps = Math.max(1, Math.ceil(dist / 0.3));
      const stepV = a.vel.clone().multiplyScalar(dt / steps);
      let done = false;
      for (let i = 0; i < steps && !done; i++) {
        const next = a.pos.clone().add(stepV);
        // Players first: the segment prev -> next against each body box.
        if (a.own && this.inPvp()) {
          const victim = this.arrowVictim(a.pos, next);
          if (victim) {
            this.sendPvp({ t: 'hit', target: victim, w: BOW, c: a.charge });
            this.audio.tone(520, 0.05, { type: 'square', gain: 0.1 });
            this.removeArrow(a);
            done = true;
            break;
          }
        }
        if (isSolid(this.get(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z)))) {
          a.stuck = true;   // buried in the block it hit
          a.life = ARROW_LIFE;
          a.pos.add(stepV.clone().multiplyScalar(0.5));
          a.group.position.copy(a.pos);
          done = true;
          break;
        }
        a.pos.copy(next);
        if (a.pos.y < -30) { this.removeArrow(a); done = true; }
      }
      if (done) continue;
      a.group.position.copy(a.pos);
      this.orientArrow(a.group, a.vel);
    }
  }

  /** Id of the nearest living player whose body box the segment a -> b passes through. */
  arrowVictim(a, b) {
    const d = b.clone().sub(a);
    const len = d.length();
    if (len < 1e-6) return null;
    d.divideScalar(len);
    let best = null;
    let bestT = len;
    for (const [id, peer] of this.netPeers) {
      if (peer.dead) continue;
      const lo = [peer.x - 0.4, peer.y - 0.05, peer.z - 0.4];   // a touch generous: arrows are small and fast
      const hi = [peer.x + 0.4, peer.y + 1.85, peer.z + 0.4];
      const o = [a.x, a.y, a.z];
      const dv = [d.x, d.y, d.z];
      let t0 = 0;
      let t1 = bestT;
      for (let i = 0; i < 3 && t0 <= t1; i++) {
        if (Math.abs(dv[i]) < 1e-9) {
          if (o[i] < lo[i] || o[i] > hi[i]) t1 = -1;
        } else {
          let n = (lo[i] - o[i]) / dv[i];
          let f = (hi[i] - o[i]) / dv[i];
          if (n > f) [n, f] = [f, n];
          t0 = Math.max(t0, n);
          t1 = Math.min(t1, f);
        }
      }
      if (t0 <= t1) { best = id; bestT = t0; }
    }
    return best;
  }

  /** The id of the nearest living player the view ray hits within reach and
   *  before any block in the way, or null. Each player is a 0.6 x 1.8 x 0.6
   *  box, tested with the standard slab method. */
  pickPlayer(blockHit) {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const ox = this.pos.x, oy = this.pos.y + 1.62, oz = this.pos.z;
    let maxT = ATTACK_REACH;
    if (blockHit) {
      const bt = Math.hypot(blockHit.x + 0.5 - ox, blockHit.y + 0.5 - oy, blockHit.z + 0.5 - oz) - 0.5;
      if (bt < maxT) maxT = bt;
    }
    let best = null;
    let bestT = maxT;
    for (const [id, peer] of this.netPeers) {
      if (peer.dead) continue;
      const lo = [peer.x - 0.3, peer.y, peer.z - 0.3];
      const hi = [peer.x + 0.3, peer.y + 1.8, peer.z + 0.3];
      const o = [ox, oy, oz];
      const d = [dir.x, dir.y, dir.z];
      let t0 = 0, t1 = bestT;
      for (let i = 0; i < 3 && t0 <= t1; i++) {
        if (Math.abs(d[i]) < 1e-9) {
          if (o[i] < lo[i] || o[i] > hi[i]) t1 = -1;
        } else {
          let a = (lo[i] - o[i]) / d[i];
          let b = (hi[i] - o[i]) / d[i];
          if (a > b) [a, b] = [b, a];
          t0 = Math.max(t0, a);
          t1 = Math.min(t1, b);
        }
      }
      if (t0 <= t1) { best = id; bestT = t0; }
    }
    return best;
  }

  interact(dt) {
    this.cool -= dt;

    // Block selection
    const N = HOTBAR_SLOTS;
    for (let i = 0; i < N; i++) {
      if (this.input.hit(HOTBAR_KEYS[i])) this.selectSlot(i);   // 1-9
    }
    if (this.input.wheel) this.selectSlot((this.slot + (this.input.wheel > 0 ? 1 : -1) + N) % N);
    if (this.input.gpHit(4)) this.selectSlot((this.slot + N - 1) % N);
    if (this.input.gpHit(5)) this.selectSlot((this.slot + 1) % N);

    const hit = this.raycast();
    this.highlight.visible = !!hit;
    if (hit) this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);

    // Middle click copies the block you are looking at: select it if it is on the bar, or (creative) put it in the slot you hold.
    if (hit && this.input.clickedButton(1)) {
      const slot = this.inv.slots.findIndex((it, i) => i < HOTBAR_SLOTS && it && it.id === hit.id);
      if (slot >= 0) this.selectSlot(slot);
      else if (this.rules.infiniteBlocks && hit.id !== AIR && !(this.multiplayer && hit.id > MP_MAX_BLOCK)) { this.inv.set(this.slot, hit.id); this.refreshHotbar(); }
    }

    // Holding the sword, the attack button swings it (and hits whoever is under
    // the crosshair); it never digs or places. Without it, a swing at a player
    // in PvP still lands, just as a weak punch, and otherwise digs as normal.
    const held = this.heldItem();
    const sword = held === SWORD;
    const bow = held === BOW;
    this.atkCool -= dt;
    if (bow) {
      // Hold to draw, let go to loose an arrow — never digs, places or melees.
      this.mine(dt, null);
      this.bowCool -= dt;
      const drawing = (this.input.button(0) && this.input.locked) || this.input.gpButton(7) || this.touch.mine;
      if (drawing && this.bowCool <= 0) {
        this.bowCharge = Math.min(1, this.bowCharge + dt / BOW_DRAW_TIME);
      } else if (this.bowCharge > 0) {
        if (this.bowCharge >= BOW_MIN_DRAW) this.fireArrow(this.bowCharge);
        this.bowCharge = 0;
      }
      return;
    }
    if (this.bowCharge > 0) this.bowCharge = 0;   // switched away mid-draw
    const target = this.inPvp() ? this.pickPlayer(hit) : null;
    if (target || sword) {
      this.mine(dt, null);
      const swinging = (this.input.button(0) && this.input.locked) || this.input.gpButton(7) || this.touch.mine;
      if (swinging && this.atkCool <= 0) {
        this.atkCool = ATTACK_COOLDOWN;
        if (sword) this.swingT = 0.001;
        if (target) this.sendPvp(sword ? { t: 'hit', target, w: SWORD } : { t: 'hit', target });
        this.audio.tone(sword ? 320 : 200, 0.06, { type: 'square', gain: 0.09 });
      }
    } else {
      this.mine(dt, hit);
    }
    if (sword) return;   // nothing to place with a sword in hand

    if (!hit || this.cool > 0) return;
    const placing = this.input.button(2) || this.input.gpButton(6) || this.touch.place;
    if (placing && hit.prev) {
      const { x, y, z } = hit.prev;
      // Only a block in your hand can be placed. A multiplayer server does not know the newer blocks, so they stay in single-player.
      if (typeof held !== 'number' || (this.multiplayer && held > MP_MAX_BLOCK)) return;
      if (this.get(x, y, z) === AIR && !this.intersectsPlayer(x, y, z) && this.inv.use(this.slot)) {
        this.set(x, y, z, held);
        this.placed++;
        this.cool = 0.18;
        this.audio.tone(280, 0.06, { type: 'square', gain: 0.09 });
        if (!this.rules.infiniteBlocks) this.refreshHotbar();
      }
    }
  }

  /**
   * Digging takes time now: every block has a hardness, and holding the button
   * works through it. Looking away resets the dig, so you cannot chip at four
   * blocks at once.
   */
  mine(dt, hit) {
    // A mouse click only counts once the pointer is actually locked — the
    // very click that requests lock must not also register as a mine. The
    // gamepad trigger and the touch mine button have no such lock to wait on.
    const digging = hit && ((this.input.button(0) && this.input.locked)
      || this.input.gpButton(7) || this.touch.mine);
    const key = digging ? `${hit.x},${hit.y},${hit.z}` : null;
    if (key !== this.mineKey) {
      this.mineKey = key;
      this.mineT = 0;
      this.chip = 0;
    }
    if (!digging) {
      this.crack.visible = false;
      return;
    }

    // Bedrock holds in survival. In creative everything breaks in one hit, but not faster than every fifth of a second.
    if (BLOCKS[hit.id].unbreakable && !this.rules.breaksBedrock) { this.crack.visible = false; return; }
    if (this.mineCool > 0) { this.mineCool -= dt; return; }
    const need = this.rules.instantBreak ? 0.0001 : hardnessOf(hit.id);
    this.mineT += dt;
    const progress = clamp(this.mineT / need, 0, 1);

    this.crack.visible = true;
    this.crack.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.crack.material.opacity = progress * 0.55;

    this.chip -= dt;
    if (this.chip <= 0) {
      this.chip = 0.16;
      this.audio.noise(0.05, { gain: 0.07, cutoff: 900 + progress * 900 });
    }

    if (progress < 1) return;

    const centre = new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.debris.burst(centre, DEBRIS[hit.id] ?? 0x9a9aa2, 10, 4.5);
    this.set(hit.x, hit.y, hit.z, AIR);
    this.mined++;
    this.mineKey = null;
    this.mineT = 0;
    this.mineCool = this.rules.instantBreak ? 0.2 : 0;
    this.crack.visible = false;
    if (!this.rules.infiniteBlocks) {   // survival: what you dig goes in your inventory (and is lost if it is full)
      const drop = dropFor(hit.id);
      if (drop !== null && this.inv.add(drop, 1) === 0) this.refreshHotbar();
    }
    this.audio.noise(0.13, { gain: 0.15, cutoff: 1200, sweep: 0.4 });
    if (hit.id === 12 || hit.id === 15 || hit.id === 16 || hit.id === 17) this.audio.good();   // a little reward for striking ore
  }

  driftClouds(dt) {
    // Wrapped relative to the player, not a fixed world footprint — there
    // is no fixed footprint any more, and clouds should still be overhead
    // no matter how far from spawn the player has wandered.
    for (const c of this.clouds.children) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x - this.pos.x > 110) c.position.x = this.pos.x - 110;
    }
  }

  /* ------------------------------------------------------------ multiplayer */

  /** Sends this player's own position on a throttled timer (never every
   *  frame — that's a lot of WebSocket traffic for no visible benefit), and
   *  eases every other connected player's avatar toward wherever their last
   *  update placed them, rather than snapping. */
  updateNet(dt) {
    if (this.arena) {   // tell the arena where you are, ten times a second (bots aim at this)
      this.arenaMoveT -= dt;
      if (this.arenaMoveT <= 0) {
        this.arenaMoveT = NET_MOVE_INTERVAL;
        this.arena.onMove('host', { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, pitch: this.pitch });
      }
    }
    if (this.net && this.net.readyState === 1) {
      this.netMoveTimer -= dt;
      if (this.netMoveTimer <= 0) {
        this.netMoveTimer = NET_MOVE_INTERVAL;
        this.net.send(JSON.stringify({
          t: 'move', x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, pitch: this.pitch,
        }));
      }
    } else if (this.hostPeer && this.hostConns.size) {
      this.netMoveTimer -= dt;
      if (this.netMoveTimer <= 0) {
        this.netMoveTimer = NET_MOVE_INTERVAL;
        this.hostBroadcast({
          t: 'move', id: 'host', x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, pitch: this.pitch,
        });
      }
    }
    for (const peer of this.netPeers.values()) {
      peer.x = damp(peer.x, peer.tx, 12, dt);
      peer.y = damp(peer.y, peer.ty, 12, dt);
      peer.z = damp(peer.z, peer.tz, 12, dt);
      peer.yaw = damp(peer.yaw, peer.tyaw, 12, dt);
      const moved = Math.hypot(peer.tx - peer.x, peer.tz - peer.z);
      peer.walk = damp(peer.walk, clamp(moved * 6, 0, 1), 10, dt);   // how hard they're walking right now (0..1), smoothed
      peer.phase += dt * 9 * peer.walk;
      const swing = Math.sin(peer.phase) * 0.9 * peer.walk;
      const { head, armL, armR, legL, legR } = peer.avatar.parts;
      armR.rotation.x = swing; armL.rotation.x = -swing;
      legR.rotation.x = -swing; legL.rotation.x = swing;
      peer.pitch = damp(peer.pitch, peer.tpitch, 12, dt);
      head.rotation.x = clamp(-peer.pitch, -1.2, 1.2);
      peer.avatar.group.position.set(peer.x, peer.y, peer.z);
      peer.avatar.group.rotation.y = peer.yaw;
      peer.tag.sprite.position.set(peer.x, peer.y + 2.2, peer.z);
    }
  }

  /** Opens a connection to either a self-hosted Node server (a ws:// or
   *  wss:// address — see server/blockcraft-server.mjs) or someone else's
   *  browser-hosted game (any other text is treated as their join code —
   *  see hostMultiplayer()), and once accepted, rebuilds the world to the
   *  shared seed so everyone on the same session stands on the same terrain.
   *  Either way `this.net` ends up holding something that looks enough like
   *  a WebSocket (readyState / send(jsonString) / addEventListener) that
   *  nothing past this point needs to know which transport is really in
   *  use — see dialPeerHost() for the PeerJS side of that. */
  async connectMultiplayer(address) {
    this.leaveMultiplayer();
    this.netMode = 'client';
    this.netStatus = 'connecting';
    this.chatLog = [];
    this.refreshMultiplayerPanel();

    let link;
    try {
      link = /^wss?:\/\//i.test(address) ? new WebSocket(address) : await this.dialPeerHost(address);
    } catch {
      this.netMode = null;
      this.netStatus = 'offline';
      this.hud.toast('MULTIPLAYER — could not reach that address', 1800);
      this.refreshMultiplayerPanel();
      return;
    }
    if (this.net || this.hostPeer) { try { link.close(); } catch { /* ignore */ } return; }   // superseded while dialling
    this.net = link;

    link.addEventListener('open', () => {
      link.send(JSON.stringify({ t: 'hello', name: this.playerName, skin: this.skinData, level: this.aiLevel, bots: this.botCount }));
    });
    link.addEventListener('message', (e) => this.handleNetMessage(e.data));
    link.addEventListener('close', () => this.handleNetClose());
    link.addEventListener('error', () => { /* the 'close' event still follows this */ });
  }

  /** Joins someone else's browser-hosted game over WebRTC (PeerJS), wrapped
   *  to look enough like a WebSocket that connectMultiplayer() (and every-
   *  thing downstream of it — set(), updateNet(), sendChat()) can treat it
   *  exactly the same as a real one. */
  async dialPeerHost(code) {
    const { Peer } = await import('peerjs');
    const peer = new Peer();
    await new Promise((resolve, reject) => {
      peer.on('open', resolve);
      peer.on('error', reject);
    });
    const conn = peer.connect(code, { reliable: true });
    // Wait for the connection itself to actually open (or fail) before
    // handing it back — otherwise a code that doesn't belong to anyone
    // would leave connectMultiplayer() stuck at "Connecting…" forever
    // instead of surfacing an error the way a bad ws:// address already does.
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timed out')), 15000);
        conn.on('open', () => { clearTimeout(timer); resolve(); });
        conn.on('error', (e) => { clearTimeout(timer); reject(e); });
        peer.on('error', (e) => { clearTimeout(timer); reject(e); });   // e.g. "peer-unavailable" for a bad code
      });
    } catch (err) {
      peer.destroy();   // a failed/timed-out join must not leave a live connection to the broker behind
      throw err;
    }
    return {
      get readyState() { return conn.open ? 1 : 0; },
      send: (raw) => conn.send(JSON.parse(raw)),
      close: () => { try { conn.close(); } finally { peer.destroy(); } },
      addEventListener(type, cb) {
        if (type === 'open') cb();   // already open by the time dialPeerHost() returns
        else if (type === 'message') conn.on('data', (data) => cb({ data: JSON.stringify(data) }));
        else if (type === 'close') { conn.on('close', cb); peer.on('disconnected', cb); peer.on('error', cb); }
      },
    };
  }

  /** The browser-hosting counterpart to connectMultiplayer(): instead of
   *  talking to a separate server process, this tab *is* the server — it
   *  opens a PeerJS peer (WebRTC, signalled through PeerJS's free public
   *  broker, so no port-forwarding is needed even across the open internet),
   *  shares a short join code, and relays moves/edits/chat between whoever
   *  connects exactly the way server/blockcraft-server.mjs does — see
   *  handleHostData() and hostBroadcast(). The host keeps playing on their
   *  own current world rather than switching to a fresh "Multiplayer" one;
   *  everyone who joins is handed that same seed and its edits so far. */
  async hostMultiplayer() {
    // Friends who join build the world from its seed alone, so only the ordinary world can be shared.
    if (this.settings.type !== 'normal') { this.hud.toast('Only a Normal world can be hosted for friends', 2400); return; }
    this.leaveMultiplayer();
    this.netMode = 'host';
    this.netStatus = 'connecting';
    this.chatLog = [];
    this.refreshMultiplayerPanel();

    let PeerCtor;
    try {
      ({ Peer: PeerCtor } = await import('peerjs'));
    } catch {
      this.netMode = null;
      this.netStatus = 'offline';
      this.hud.toast('HOSTING — could not load networking', 1800);
      this.refreshMultiplayerPanel();
      return;
    }
    if (this.hostPeer || this.net) return;   // a connect/disconnect raced this while it was loading

    const code = `bc-${Math.random().toString(36).slice(2, 8)}`;
    const peer = new PeerCtor(code);
    this.hostPeer = peer;
    this.hostConns = new Map();

    peer.on('open', () => {
      this.hostCode = code;
      this.netStatus = 'online';
      this.startAnnounce();
      this.hud.toast(`HOSTING · code ${code}`, 2200);
      this.beginPlay();
      this.refreshMultiplayerPanel();
    });
    peer.on('connection', (conn) => {
      conn.on('data', (msg) => this.handleHostData(conn, msg));
      conn.on('close', () => this.handleHostConnClose(conn.peer));
    });
    peer.on('error', (err) => {
      if (this.hostPeer !== peer) return;   // a stale error from a peer we've already torn down
      this.hud.toast(`HOSTING ERROR — ${err?.type || err?.message || 'could not host'}`, 2200);
      if (this.netStatus !== 'online') { this.stopHosting(); this.refreshMultiplayerPanel(); }
    });
  }

  /** One message arriving from a connected player, while this tab is the
   *  host — mirrors server/blockcraft-server.mjs's per-connection handling,
   *  just addressed by PeerJS connection instead of a WebSocket. */
  handleHostData(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    const pid = conn.peer;

    if (msg.t === 'hello') {
      if (this.hostConns.has(pid)) return;
      const color = HOST_COLORS[this.hostConns.size % HOST_COLORS.length];
      const name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
      const skin = isValidSkinData(msg.skin) ? msg.skin : null;
      this.hostConns.set(pid, { conn, name, color, skin });
      if (this.arena) {
        // A PvP world: the arena knows everyone (you, your friends, the bots) and their hearts.
        this.arena.addHuman(pid, { conn, name, color, skin, level: msg.level, bots: msg.bots });
        conn.send({
          t: 'welcome', id: pid, seed: this.seed, edits: this.flattenEditsForNet(),
          ...this.arena.welcomeFields(pid),
          players: this.arena.playersList(pid),
        });
      } else {
        conn.send({
          t: 'welcome', id: pid, seed: this.seed, edits: this.flattenEditsForNet(),
          players: [
            { id: 'host', name: this.playerName, color: '#ffffff', skin: this.skinData, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw },
            ...[...this.hostConns].filter(([k]) => k !== pid).map(([k, v]) => {
              const p = this.netPeers.get(k);
              return { id: k, name: v.name, color: v.color, skin: v.skin, x: p?.x ?? 0, y: p?.y ?? 0, z: p?.z ?? 0, yaw: p?.yaw ?? 0 };
            }),
          ],
        });
      }
      this.addNetPeer(pid, { name, color, skin, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw });
      this.hostBroadcast({ t: 'join', id: pid, name, color, skin }, pid);
      this.hud.toast(`${name} joined`, 1200);
      this.refreshMultiplayerPanel();
      this.announceNow();
      this.arena?.syncBots();
      return;
    }

    const entry = this.hostConns.get(pid);
    if (!entry) return;   // never said hello

    if (msg.t === 'move') {
      const peer = this.netPeers.get(pid);
      if (peer) { peer.tx = msg.x; peer.ty = msg.y; peer.tz = msg.z; peer.tyaw = msg.yaw; peer.tpitch = Number(msg.pitch) || 0; }
      this.arena?.onMove(pid, msg);
      this.hostBroadcast({ t: 'move', id: pid, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, pitch: msg.pitch }, pid);
    } else if (this.arena && (msg.t === 'hit' || msg.t === 'shoot' || msg.t === 'level' || msg.t === 'bots')) {
      if (msg.t === 'hit') this.arena.onHit(pid, msg);
      else if (msg.t === 'shoot') this.arena.onShoot(pid, msg);
      else if (msg.t === 'level') this.arena.onLevel(pid, msg);
      else this.arena.onBots(pid, msg);
    } else if (msg.t === 'shoot') {
      const v = [msg.vx, msg.vy, msg.vz].map(Number);
      if (![msg.x, msg.y, msg.z, ...v].every(Number.isFinite) || Math.hypot(...v) > 70) return;
      this.spawnRemoteArrow({ x: msg.x, y: msg.y, z: msg.z, vx: v[0], vy: v[1], vz: v[2] });
      this.hostBroadcast({ t: 'arrow', id: pid, x: msg.x, y: msg.y, z: msg.z, vx: v[0], vy: v[1], vz: v[2] }, pid);
    } else if (msg.t === 'skin') {
      const skin = isValidSkinData(msg.skin) ? msg.skin : null;
      entry.skin = skin;
      this.setPeerSkin(pid, skin);
      this.hostBroadcast({ t: 'skin', id: pid, skin }, pid);
    } else if (msg.t === 'edit') {
      const x = msg.x | 0, y = msg.y | 0, z = msg.z | 0, b = msg.b | 0;
      if (y < 0 || y >= this.H || b < 0 || b > MP_MAX_BLOCK) return;
      this.applyRemoteEdit(x, y, z, b);
      this.hostBroadcast({ t: 'edit', x, y, z, b }, pid);
    } else if (msg.t === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 140);
      if (!text) return;
      this.pushChat(entry.name, text, false);
      this.hostBroadcast({ t: 'chat', id: pid, name: entry.name, text }, pid);
    }
  }

  handleHostConnClose(pid) {
    const entry = this.hostConns.get(pid);
    if (!entry) return;
    this.hostConns.delete(pid);
    this.removeNetPeer(pid);
    this.hud.toast(`${entry.name} left`, 1200);
    this.hostBroadcast({ t: 'leave', id: pid }, pid);
    this.refreshMultiplayerPanel();
    this.announceNow();
    if (this.arena) { this.arena.removeHuman(pid); this.arena.syncBots(); }
  }

  /* --------------------------------------------------- public server list */

  /** Posts this hosted game to the public list (if the player opted in), and
   *  keeps re-posting so the entry doesn't expire. The listing is only a join
   *  code, a name and a headcount — the game itself still runs peer-to-peer
   *  between the host and each joiner. */
  startAnnounce() {
    this.stopAnnounce(false);
    if (!registryUrl() || !this.listPublic || !this.hostCode) return;
    this.announceNow();
    this.announceTimer = setInterval(() => this.announceNow(), ANNOUNCE_EVERY_MS);
  }

  announceNow() {
    if (!registryUrl() || !this.listPublic || !this.hostPeer || !this.hostCode || typeof fetch !== 'function') return;
    fetch(`${registryUrl()}/servers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: this.hostCode, name: `${this.playerName}'s world`, players: this.hostConns.size + 1, max: 8,
      }),
      keepalive: true,
    }).catch(() => { /* the list being unreachable must never affect the game itself */ });
  }

  /** Stops re-announcing and (unless told not to) takes the listing down now
   *  rather than waiting for it to expire. */
  stopAnnounce(remove = true) {
    if (this.announceTimer) { clearInterval(this.announceTimer); this.announceTimer = null; }
    if (remove && registryUrl() && this.hostCode && typeof fetch === 'function') {
      fetch(`${registryUrl()}/servers/remove`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: this.hostCode }), keepalive: true,
      }).catch(() => { /* it expires by itself in a minute anyway */ });
    }
  }

  /** Fills the "Public servers" list: the official always-on PvP arena first,
   *  then whatever games people are hosting right now. */
  async refreshServerList() {
    const box = this.mpPanel?.querySelector('.bc-srv-list');
    if (!box || !registryUrl()) return;
    box.innerHTML = '<div class="bc-srv-note">Loading…</div>';
    const get = async (path) => (await fetch(registryUrl() + path, { signal: AbortSignal.timeout(12000) })).json();
    const [arena, hosted] = await Promise.allSettled([get('/health'), get('/servers')]);
    if (!this.mpPanel?.querySelector('.bc-srv-list')) return;   // panel was rebuilt while we waited
    let html = '';
    if (pvpUrl()) {
      const a = arena.status === 'fulfilled' ? arena.value : null;
      html += `<div class="bc-srv"><span class="bc-srv-name">⚔ Arena (PvP)</span>`
        + `<span class="bc-srv-count">${a ? `${a.players | 0}/${a.maxPlayers | 0}` : 'waking…'}</span>`
        + `<button data-join="${escapeHtml(pvpUrl())}">Join</button></div>`;
    }
    if (hosted.status === 'fulfilled' && Array.isArray(hosted.value)) {
      for (const h of hosted.value) {
        if (h.code === this.hostCode || !/^bc-[a-z0-9]{3,12}$/.test(String(h.code))) continue;   // not our own, and only well-formed codes
        html += `<div class="bc-srv"><span class="bc-srv-name">${escapeHtml(String(h.name).slice(0, 28))}</span>`
          + `<span class="bc-srv-count">${h.players | 0}/${h.max | 0}</span>`
          + `<button data-join="${escapeHtml(h.code)}">Join</button></div>`;
      }
      if (!hosted.value.some((h) => h.code !== this.hostCode)) html += '<div class="bc-srv-note">No player-hosted games right now.</div>';
    } else {
      html += '<div class="bc-srv-note">Couldn\'t reach the server list.</div>';
    }
    box.innerHTML = html;
  }

  /** this.edits holds whole edited-chunk arrays — a chunk touched once looks
   *  identical to one touched a thousand times, since every edit reuses the
   *  same array. Hosting needs the sparse [[x,y,z,id],...] shape the network
   *  protocol actually uses instead (matching what a fresh join over
   *  server/blockcraft-server.mjs would send), so this diffs each edited
   *  chunk against a freshly regenerated one and keeps only what differs —
   *  otherwise a world with a long solo history would hand every joining
   *  player its entire edited terrain instead of just the real edits. */
  flattenEditsForNet() {
    const out = [];
    for (const [key, data] of this.edits) {
      const [cx, cz] = key.split(',').map(Number);
      const base = generateChunk(cx, cz, this.seed, this.heightCal, this.settings.type);
      const ox = cx * CHUNK;
      const oz = cz * CHUNK;
      for (let y = 0; y < this.H; y++) {
        for (let lz = 0; lz < CHUNK; lz++) {
          for (let lx = 0; lx < CHUNK; lx++) {
            const i = (y * CHUNK + lz) * CHUNK + lx;
            if (data[i] !== base[i]) out.push([ox + lx, y, oz + lz, data[i]]);
          }
        }
      }
    }
    return out;
  }

  /** Sends one message to every connected player except (optionally) one —
   *  e.g. the player whose own move/edit/chat this is being relayed from. */
  hostBroadcast(msg, exceptId = null) {
    for (const [pid, entry] of this.hostConns) {
      if (pid !== exceptId) { try { entry.conn.send(msg); } catch { /* their close handler will clean it up */ } }
    }
  }

  /** Stops hosting: closes every connection, tears down the peer, and clears
   *  every joined player's avatar — the mirror image of disconnectMultiplayer(). */
  stopHosting() {
    if (!this.hostPeer) return;
    this.stopAnnounce();
    for (const entry of this.hostConns.values()) { try { entry.conn.close(); } catch { /* already closed */ } }
    this.hostConns.clear();
    this.clearNetPeers();
    try { this.hostPeer.destroy(); } catch { /* already gone */ }
    this.hostPeer = null;
    this.hostCode = null;
    if (this.pvpWorld) this.setupLocalArena();   // friends are gone: a fresh arena for you alone
    this.netStatus = 'offline';
    this.netMode = null;
  }

  /** Leaves whatever multiplayer state is active, client or host — called
   *  before starting a new connection/hosting attempt, when the player
   *  explicitly disconnects, and when they start or load a solo world
   *  (which isn't a thing you can do mid-session and stay synced). */
  leaveMultiplayer() {
    if (this.net) {
      const ws = this.net;
      this.net = null;
      try { ws.close(); } catch { /* already closing */ }
    }
    this.stopHosting();
    this.multiplayer = false;
    this.netStatus = 'offline';
    this.netMode = null;
    if (!this.arena) {   // (a PvP world keeps its own bots and hearts; there's nothing to tear down)
      this.clearNetPeers();
      this.resetPvp();
    }
    this.refreshMultiplayerPanel();
  }

  /** Kept as the name the rest of the file (and the tests) already call —
   *  leaving is leaving, whichever side of it you were on. */
  disconnectMultiplayer() { this.leaveMultiplayer(); }

  /** The server closed the connection (host stopped it, network dropped,
   *  etc.) rather than us choosing to leave — clean up the same way, plus
   *  tell the player, since this one wasn't their doing. Guarded against
   *  firing again after an explicit disconnectMultiplayer() already ran. */
  handleNetClose() {
    if (!this.net) return;
    const wasOnline = this.multiplayer;
    this.leaveMultiplayer();
    if (wasOnline) this.hud.toast('DISCONNECTED from multiplayer server', 1800);
  }

  /** Handles one message from whatever this.net is connected to — a real
   *  server (server/blockcraft-server.mjs) or someone else's browser-hosted
   *  game (dialPeerHost() wraps that connection to hand back JSON text here
   *  too, so this side never needs to know which). The host's own symmetric
   *  handling of messages *from* its players is separate — see
   *  handleHostData(). */
  handleNetMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'welcome') {
      this.netId = msg.id;
      this.netStatus = 'online';
      if (this.dirty) this.save();   // don't lose the solo world being left behind
      this.buildWorld(msg.seed, null, 'Multiplayer', `mp:${Date.now()}`);
      this.multiplayer = true;
      this.dirty = false;
      for (const [x, y, z, id] of msg.edits) {
        if (y >= 0 && y < this.H && id >= 0 && id <= MP_MAX_BLOCK) this.applyRemoteEdit(x, y, z, id);
      }
      this.hasBots = !!msg.bots;
      this.botsHave = null;
      this.pvp = !!msg.pvp;   // before the players are added, so their name tags know whether to show health
      this.flying = false;    // no flying in the arena — you drop to the ground on joining
      this.setFlyButton();
      this.maxHp = Number(msg.maxHp) || 20;
      this.hp = clamp(Number(msg.hp) || this.maxHp, 0, this.maxHp);
      this.dead = false;
      this.kills = 0;
      this.deaths = 0;
      for (const p of msg.players) this.addNetPeer(p.id, p);
      this.armor = 0;
      this.absorb = 0;
      this.clearDrops();
      if (Array.isArray(msg.drops)) for (const d of msg.drops) this.addDrop(d);
      this.hud.toast(`CONNECTED · seed ${msg.seed}`, 1600);
      this.beginPlay();   // connecting successfully is enough to jump straight into playing
      this.hud.hint(`${this.pvp ? 'PvP arena' : 'Multiplayer'}, seed ${msg.seed} · ` + this.controlsHint());
      this.refreshHearts(true);
      this.refreshMultiplayerPanel();
    } else if (msg.t === 'join') {
      this.addNetPeer(msg.id, {
        name: msg.name, color: msg.color, skin: msg.skin, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw,
      });
      this.hud.toast(`${msg.name} joined`, 1200);
      this.refreshMultiplayerPanel();
    } else if (msg.t === 'leave') {
      const peer = this.netPeers.get(msg.id);
      if (peer) this.hud.toast(`${peer.name} left`, 1200);
      this.removeNetPeer(msg.id);
      this.refreshMultiplayerPanel();
    } else if (msg.t === 'move') {
      const peer = this.netPeers.get(msg.id);
      if (peer) {
        peer.tx = msg.x; peer.ty = msg.y; peer.tz = msg.z; peer.tyaw = msg.yaw; peer.tpitch = Number(msg.pitch) || 0;
        if (!peer.placed) { peer.x = peer.tx; peer.y = peer.ty; peer.z = peer.tz; peer.yaw = peer.tyaw; peer.placed = true; }   // first report: appear there, don't glide in from wherever they were created
      }
    } else if (msg.t === 'bots') {
      this.botsHave = Number(msg.have) | 0;
      this.refreshBotsRow();
    } else if (msg.t === 'arrow') {
      this.spawnRemoteArrow(msg);
    } else if (msg.t === 'skin') {
      this.setPeerSkin(msg.id, isValidSkinData(msg.skin) ? msg.skin : null);
    } else if (this.pvp && (msg.t === 'hurt' || msg.t === 'health' || msg.t === 'died' || msg.t === 'respawn' || msg.t === 'drop' || msg.t === 'pickup' || msg.t === 'gear')) {
      this.handlePvpMessage(msg);
    } else if (msg.t === 'edit') {
      const y = msg.y | 0;
      const b = msg.b | 0;
      if (y >= 0 && y < this.H && b >= 0 && b <= MP_MAX_BLOCK) this.applyRemoteEdit(msg.x, y, msg.z, b);
    } else if (msg.t === 'chat') {
      this.hud.toast(`${msg.name}: ${msg.text}`, 2200);
      this.pushChat(msg.name, msg.text, false);
    }
  }

  addNetPeer(id, info) {
    if (this.netPeers.has(id)) return;
    const avatar = buildSkinnedPlayer(defaultSkinCanvas(info.color));
    avatar.group.position.set(info.x, info.y, info.z);
    this.scene.add(avatar.group);
    const tag = makeNameTag();
    this.scene.add(tag.sprite);
    this.netPeers.set(id, {
      avatar, tag, name: info.name, color: info.color, skinToken: 0,
      hp: Number(info.hp) || this.maxHp, dead: !!info.dead, kills: info.kills | 0, deaths: info.deaths | 0,
      x: info.x, y: info.y, z: info.z, yaw: info.yaw || 0,
      tx: info.x, ty: info.y, tz: info.z, tyaw: info.yaw || 0,
      pitch: 0, tpitch: 0, walk: 0, phase: 0,
    });
    this.setPeerSkin(id, isValidSkinData(info.skin) ? info.skin : null);
    this.drawPeerTag(this.netPeers.get(id));
  }

  drawPeerTag(peer) {
    peer.tag.draw(peer.name, this.pvp ? peer.hp / this.maxHp : null);
    peer.tag.sprite.visible = !peer.dead;
    peer.avatar.group.visible = !peer.dead;
  }

  removeNetPeer(id) {
    const peer = this.netPeers.get(id);
    if (!peer) return;
    this.scene.remove(peer.avatar.group);
    peer.avatar.dispose();
    this.scene.remove(peer.tag.sprite);
    peer.tag.dispose();
    this.netPeers.delete(id);
  }

  clearNetPeers() {
    for (const id of [...this.netPeers.keys()]) this.removeNetPeer(id);
  }

  /** Dresses a connected player in their imported skin (or, with `null`, back
   *  in the plain default). Decoding is async, so a token guards against an
   *  older, slower decode landing after a newer skin — or after they've left. */
  async setPeerSkin(id, skinData) {
    const peer = this.netPeers.get(id);
    if (!peer) return;
    const token = ++peer.skinToken;
    let canvas;
    try {
      canvas = skinData ? await skinFromDataURL(skinData) : defaultSkinCanvas(peer.color);
    } catch {
      canvas = defaultSkinCanvas(peer.color);   // a bad image just means the default look, never a crash
    }
    const live = this.netPeers.get(id);
    if (live !== peer || peer.skinToken !== token) return;
    const next = buildSkinnedPlayer(canvas);
    next.group.position.copy(peer.avatar.group.position);
    next.group.rotation.y = peer.avatar.group.rotation.y;
    this.scene.remove(peer.avatar.group);
    peer.avatar.dispose();
    peer.avatar = next;
    next.group.visible = !peer.dead;
    this.scene.add(next.group);
  }

  /** Sets (or, with `null`, clears) this player's own skin: remembers it,
   *  refreshes the preview, and — if connected or hosting — tells everyone. */
  async setOwnSkin(canvas) {
    this.skinCanvas = canvas;
    this.skinData = canvas ? skinToDataURL(canvas) : null;
    if (this.skinData && !isValidSkinData(this.skinData)) {   // a wildly noisy skin that won't fit the wire limit
      this.skinData = null;
      this.skinCanvas = null;
      this.hud.toast('That skin is too detailed to send — try another', 2200);
    }
    saveSkin(this.skinData);
    this.refreshSkinPreview();
    const rec = this.arena?.players.get('host');
    if (rec) rec.skin = this.skinData;
    if (this.net && this.net.readyState === 1) {
      this.net.send(JSON.stringify({ t: 'skin', skin: this.skinData }));
    } else if (this.hostPeer) {
      this.hostBroadcast({ t: 'skin', id: 'host', skin: this.skinData });
    }
  }

  refreshSkinPreview() {
    const cv = this.mpPanel?.querySelector('.bc-skin-preview');
    if (!cv) return;
    drawSkinPreview(cv, this.skinCanvas || defaultSkinCanvas('#5ad1ff'));
  }

  /** Reads a picked/dropped skin file, applies it, and reports any problem. */
  async importSkin(file) {
    try {
      const canvas = await importSkinFile(file);
      await this.setOwnSkin(canvas);
      if (this.skinData) this.hud.toast('SKIN IMPORTED', 1400);
    } catch (err) {
      this.hud.toast(err?.message || 'Could not read that skin', 2600);
    }
  }

  /* ------------------------------------------------------------------ PvP */

  /* ------------------------------------------------------- PvP world arena */

  /** Starts the PvP game logic for this world: hearts, combat, loot and AI
   *  bots run right here (src/engine/PvpArena.js — the same code the PvP
   *  server uses), whether you're playing solo or hosting friends. You're
   *  the arena's 'host' player; everything the arena says to you comes back
   *  through the same message handler a network server's messages would. */
  setupLocalArena() {
    this.teardownArena();
    // A survival world's fighters come from its difficulty (nobody chooses a bot count there); a PvP world keeps the sliders.
    const surv = this.rules.survival;
    const level = surv ? (this.rules.botLevel || this.aiLevel) : this.aiLevel;
    const bots = surv ? (this.settings.type === 'debug' ? 0 : this.rules.hostileBots) : this.botCount;
    this.arena = createArena({
      seed: this.seed,
      pvp: true,
      botsDefault: bots,
      maxBots: 60,
      defaultLevel: level,
      regenScale: surv ? this.rules.regenScale : 1,
      permadeath: this.rules.permadeath,
      terrain: shapeFor(this.settings.type),
      ground: this.settings.type === 'superflat' ? () => FLAT_TOP + 1 : null,
      deliver: (id, msg) => this.arenaDeliver(id, msg),
    });
    this.arena.addHuman('host', { name: this.playerName, color: '#ffffff', skin: this.skinData, level, bots });
    this.arena.onMove('host', { x: this.spawnPos.x, y: this.spawnPos.y, z: this.spawnPos.z, yaw: 0, pitch: 0 });
    this.netId = 'host';
    this.pvp = true;
    this.hasBots = !surv;      // the bots slider belongs to PvP worlds; in survival the difficulty decides
    this.maxHp = 20;
    this.hp = 20;
    this.dead = false;
    this.kills = 0;
    this.deaths = 0;
    this.armor = 0;
    this.absorb = 0;
    this.botsHave = null;
    this.flying = false;
    this.arenaMoveT = 0;
    this.arena.start();
    this.arena.syncBots();
    this.refreshHearts(true);
    this.refreshGear();
    this.showDeath(null);
    this.setFlyButton();
    this.refreshMultiplayerPanel();
  }

  teardownArena() {
    if (!this.arena) return;
    this.arena.stop();
    this.arena = null;
    this.clearNetPeers();
    this.resetPvp();
    this.netId = undefined;
  }

  /** The arena talking to one human: you (the 'host') get it straight into
   *  the message handler; a joined friend gets it over their connection. */
  arenaDeliver(id, msg) {
    if (id === 'host') {
      this.handleNetMessage(JSON.stringify(msg));
    } else {
      try { this.hostConns.get(id)?.conn.send(msg); } catch { /* their close handler cleans up */ }
    }
  }

  /** True when fighting is on for you: connected to a PvP server, or in your own PvP world. */
  inPvp() {
    return this.pvp && !!(this.net || this.arena);
  }

  /** Sends one of your PvP actions (hit / shoot / level / bots) to wherever
   *  the fight is being run: the server you're connected to, or your own arena. */
  sendPvp(msg) {
    if (this.net) {
      if (this.net.readyState === 1) this.net.send(JSON.stringify(msg));
      return;
    }
    if (!this.arena) return;
    if (msg.t === 'hit') this.arena.onHit('host', msg);
    else if (msg.t === 'shoot') this.arena.onShoot('host', msg);
    else if (msg.t === 'level') this.arena.onLevel('host', msg);
    else if (msg.t === 'bots') this.arena.onBots('host', msg);
  }

  /** hurt / health / died / respawn from a PvP server. The server decides all
   *  of it; this just shows the result — hearts, knockback, the kill feed,
   *  the death screen and the scoreboard. */
  handlePvpMessage(msg) {
    const me = msg.id === this.netId;
    const peer = this.netPeers.get(msg.id);

    if (msg.t === 'drop') {
      this.addDrop(msg);
      return;
    }
    if (msg.t === 'pickup') {
      const d = this.drops.get(msg.id);
      this.removeDrop(msg.id);
      if (msg.by && msg.by === this.netId) {
        const what = msg.kind === 'armor' ? `Armour: ${String(msg.piece || 'piece').slice(0, 20)}`
          : msg.kind === 'enchanted' ? 'Enchanted golden apple' : 'Golden apple';
        this.hud.toast(`PICKED UP · ${what}`, 1800);
        this.audio.good();
      } else if (d && msg.by) {
        const who = this.netPeers.get(msg.by)?.name;
        if (who) this.pushChat('★', `${who} picked up ${msg.kind === 'armor' ? 'armour' : msg.kind === 'enchanted' ? 'an enchanted golden apple' : 'a golden apple'}`, false);
      }
      return;
    }
    if (msg.t === 'gear') {
      this.armor = clamp(msg.ar | 0, 0, 4);
      this.absorb = clamp(msg.ab | 0, 0, 20);
      this.setHp(msg.hp);
      this.refreshGear();
      return;
    }

    if (msg.t === 'hurt') {
      if (me) {
        this.armor = clamp(msg.ar | 0, 0, 4);
        this.absorb = clamp(msg.ab | 0, 0, 20);
        this.refreshGear();
        this.setHp(msg.hp);
        this.vel.x += Number(msg.kx) || 0;
        this.vel.z += Number(msg.kz) || 0;
        this.vel.y = Math.max(this.vel.y, 5);
        this.flashHurt();
        this.audio.tone(140, 0.12, { type: 'sawtooth', gain: 0.12 });
      } else if (peer) {
        peer.hp = msg.hp;
        this.drawPeerTag(peer);
      }
    } else if (msg.t === 'health') {
      if (me) this.setHp(msg.hp);
      else if (peer) { peer.hp = msg.hp; this.drawPeerTag(peer); }
    } else if (msg.t === 'died') {
      const killerIsMe = msg.by === this.netId;
      if (me) {
        this.dead = true;
        this.deaths = msg.deaths | 0;
        this.setHp(0);
        this.showDeath(msg.by ? `Killed by ${String(msg.byName).slice(0, 16)}` : `You died: ${String(msg.byName).slice(0, 24)}`);
        if (this.rules.permadeath) this.endHardcore();
      } else if (peer) {
        peer.dead = true;
        peer.deaths = msg.deaths | 0;
        peer.hp = 0;
        this.drawPeerTag(peer);
      }
      if (killerIsMe) { this.kills = msg.byKills | 0; this.audio.good(); }
      else if (this.netPeers.has(msg.by)) this.netPeers.get(msg.by).kills = msg.byKills | 0;
      const line = msg.by ? `${String(msg.byName).slice(0, 16)} killed ${String(msg.name).slice(0, 16)}` : `${String(msg.name).slice(0, 16)} died: ${String(msg.byName).slice(0, 24)}`;
      this.pushChat('⚔', line, false);
      this.hud.toast(killerIsMe ? `You killed ${String(msg.name).slice(0, 16)}` : line, 1800);
      this.refreshMultiplayerPanel();
    } else if (msg.t === 'respawn') {
      if (me) {
        this.armor = 0;
        this.absorb = 0;
        this.refreshGear();
        this.dead = false;
        this.pos.copy(this.spawnPos);
        this.vel.set(0, 0, 0);
        this.updateStreaming(true);
        this.setHp(msg.hp);
        this.showDeath(null);
      } else if (peer) {
        peer.dead = false;
        peer.hp = msg.hp;
        peer.x = peer.tx = this.spawnPos.x; peer.y = peer.ty = this.spawnPos.y; peer.z = peer.tz = this.spawnPos.z;
        this.drawPeerTag(peer);
      }
    }
  }

  /* ------------------------------------------------------------------ loot */

  /** Draws the armour pips and the golden (absorption) hearts above the hearts. */
  refreshGear() {
    const el = this.hud.$panel?.querySelector('.bc-gear');
    if (!el) return;
    const show = this.pvp && (this.armor > 0 || this.absorb > 0);
    el.hidden = !show;
    if (!show) return;
    let html = '<div class="bc-armor">';
    for (let i = 0; i < 4; i++) html += `<span class="bc-pip${i < this.armor ? ' on' : ''}"></span>`;
    html += '</div><div class="bc-gold">';
    for (let i = 0; i < Math.ceil(this.absorb / 2); i++) html += `<span class="bc-heart gold${this.absorb === 2 * i + 1 ? ' half' : ''}">♥</span>`;
    html += '</div>';
    el.innerHTML = html;
  }

  /** A pickup lying in the world: a bobbing, spinning item under a faint light
   *  beam so it can be spotted from a distance. Armour is a little chestplate,
   *  golden apples are gold spheres, and the enchanted ones glow purple. */
  addDrop(d) {
    if (!d || typeof d.id !== 'string' || this.drops.has(d.id)) return;
    const kind = d.kind === 'enchanted' || d.kind === 'golden' ? d.kind : 'armor';
    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
    if (![x, y, z].every(Number.isFinite)) return;
    const mat = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
    const item = new THREE.Group();
    const beamColor = kind === 'armor' ? 0x9fd0ff : kind === 'enchanted' ? 0xc27bff : 0xffe066;
    if (kind === 'armor') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.2), mat(0xb8c4d6));
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.22), mat(0x6f86a6));
      trim.position.y = 0.18;
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.2), mat(0xb8c4d6));
      armL.position.set(-0.3, 0.14, 0);
      const armR = armL.clone();
      armR.position.x = 0.3;
      item.add(body, trim, armL, armR);
    } else {
      const apple = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mat(0xffd83f));
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), mat(0xfff6b0));
      shine.position.set(-0.09, 0.09, 0.17);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.04), mat(0x6b4423));
      stem.position.y = 0.27;
      item.add(apple, shine, stem);
      if (kind === 'enchanted') {
        const aura = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat(0xb060ff, { transparent: true, opacity: 0.35, depthWrite: false }));
        item.add(aura);
        item.userData.aura = aura;
      }
    }
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 6, 6, 1, true),
      mat(beamColor, { transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 3;
    const group = new THREE.Group();
    group.position.set(x, y, z);
    item.position.y = 0.9;
    group.add(beam, item);
    this.scene.add(group);
    this.drops.set(d.id, { group, item, phase: Math.random() * 6.28 });
  }

  removeDrop(id) {
    const d = this.drops.get(id);
    if (!d) return;
    this.scene.remove(d.group);
    d.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    this.drops.delete(id);
  }

  clearDrops() {
    for (const id of [...this.drops.keys()]) this.removeDrop(id);
  }

  updateDrops(dt) {
    if (!this.drops.size) return;
    this.dropT = (this.dropT || 0) + dt;
    for (const d of this.drops.values()) {
      d.item.rotation.y += dt * 2;
      d.item.position.y = 0.9 + Math.sin(this.dropT * 2.4 + d.phase) * 0.12;
      const aura = d.item.userData.aura;
      if (aura) aura.material.opacity = 0.25 + Math.sin(this.dropT * 4 + d.phase) * 0.12;
    }
  }

  /** Powers sold in the admin panel. Hearts only exist in PvP worlds, and topping up is only
   *  fair when nobody else is playing — so not on a server, and not while hosting friends. */
  adminPowers() {
    return [{
      id: 'heal', name: 'Full heal', icon: '❤️', cost: 10,
      desc: 'Refill all your hearts. Only in your own PvP world, with nobody else connected.',
      available: () => {
        if (!this.pvp) return 'Hearts only exist in PvP worlds.';
        if (this.net || this.hostPeer || !this.arena) return 'Not while connected to a server or hosting friends.';
        return true;
      },
      run: () => { this.setHp(this.maxHp); return 'Hearts full.'; },
    }];
  }

  setHp(hp) {
    this.hp = clamp(Number(hp) || 0, 0, this.maxHp);
    this.refreshHearts();
  }

  /** Redraws the row of hearts (10 of them; each is 2 hp, so half hearts
   *  show) — only when the number actually changed, or when forced. */
  refreshHearts(force = false) {
    const el = this.hud.$panel?.querySelector('.bc-hearts');
    if (!el) return;
    el.hidden = !this.pvp;
    if (!this.pvp) { this.heartsShown = -1; return; }
    if (!force && this.heartsShown === this.hp) return;
    this.heartsShown = this.hp;
    const n = Math.ceil(this.maxHp / 2);
    let html = '';
    for (let i = 0; i < n; i++) {
      const cls = this.hp >= 2 * (i + 1) ? 'full' : this.hp === 2 * i + 1 ? 'half' : 'empty';
      html += `<span class="bc-heart ${cls}">♥</span>`;
    }
    el.innerHTML = html;
    el.classList.toggle('low', this.hp > 0 && this.hp <= 6);
  }

  flashHurt() {
    const el = this.hud.$panel?.querySelector('.bc-hurt');
    if (!el) return;
    el.style.transition = 'none';
    el.style.opacity = '0.55';
    void el.offsetWidth;   // restart the transition
    el.style.transition = 'opacity .5s ease-out';
    el.style.opacity = '0';
  }

  /**
   * A hardcore world ends the moment you die: it is saved as over, and you can watch the world fly-through or delete it.
   * `loaded` is true when a world that had already ended is being opened again.
   */
  endHardcore(loaded = false) {
    this.over = true;
    this.dead = true;
    this.arena?.stop();   // nothing more happens in a finished world (and no respawn)
    if (!loaded) { this.dirty = true; this.save(); this.scheduleCloudSave(true); }
    this.showOver();
  }

  showOver() {
    const el = this.hud.$panel?.querySelector('.bc-over');
    if (el) el.hidden = !(this.over && !this.spectating);
    this.showDeath(this.over && !this.spectating ? 'Hardcore: this world is over' : null);
  }

  showDeath(text) {
    const el = this.hud.$panel?.querySelector('.bc-death');
    if (!el) return;
    el.hidden = !text;
    if (text) el.querySelector('.bc-death-by').textContent = text;
  }

  /** Back to ordinary (non-PvP) play: no hearts, no death screen. */
  /** The touch FLY button is hidden while PvP is on. */
  setFlyButton() {
    const btn = this.hud.$panel?.querySelector('.bc-btn-fly');
    if (btn) btn.style.display = this.pvp ? 'none' : '';
  }

  resetPvp() {
    this.pvp = false;
    this.armor = 0;
    this.absorb = 0;
    this.clearDrops();
    this.hasBots = false;
    this.botsHave = null;
    this.setFlyButton();
    this.dead = false;
    this.hp = this.maxHp = 20;
    this.kills = 0;
    this.deaths = 0;
    this.refreshHearts(true);
    this.refreshGear();
    this.showDeath(null);
  }

  /** Wires the Multiplayer panel: name field, server address field, and the
   *  Connect/Disconnect toggle, plus renders its own status/player list. */
  bindMultiplayerPanel() {
    const panel = this.hud.$panel;
    if (!panel) return;
    this.mpPanel = panel;

    const nameInput = panel.querySelector('.bc-name-input');
    const serverInput = panel.querySelector('.bc-server-input');
    const connectBtn = panel.querySelector('.bc-connect');
    const hostBtn = panel.querySelector('.bc-host');
    const copyBtn = panel.querySelector('.bc-copy-code');
    nameInput?.addEventListener('pointerdown', (e) => e.stopPropagation());
    nameInput?.addEventListener('keydown', (e) => e.stopPropagation());
    serverInput?.addEventListener('pointerdown', (e) => e.stopPropagation());
    serverInput?.addEventListener('keydown', (e) => e.stopPropagation());
    connectBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
    hostBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
    copyBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());

    if (nameInput) nameInput.value = this.playerName;

    const skinFile = panel.querySelector('.bc-skin-file');
    const skinImport = panel.querySelector('.bc-skin-import');
    const skinReset = panel.querySelector('.bc-skin-reset');
    for (const el of [skinImport, skinReset, skinFile]) el?.addEventListener('pointerdown', (e) => e.stopPropagation());
    skinImport?.addEventListener('click', () => skinFile?.click());
    skinFile?.addEventListener('change', () => {
      const f = skinFile.files?.[0];
      skinFile.value = '';   // so picking the same file again still fires 'change'
      if (f) this.importSkin(f);
    });
    skinReset?.addEventListener('click', () => { this.setOwnSkin(null); this.hud.toast('SKIN RESET', 1000); });
    panel.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
    panel.addEventListener('drop', (e) => {
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      e.preventDefault();
      this.importSkin(f);
    });
    if (this.skinData && !this.skinCanvas) {   // restore last session's skin
      skinFromDataURL(this.skinData).then((c) => { this.skinCanvas = c; this.refreshSkinPreview(); }, () => {});
    }
    this.refreshSkinPreview();
    if (serverInput) serverInput.value = loadLastServer();

    nameInput?.addEventListener('change', () => {
      this.playerName = nameInput.value.trim().slice(0, 16) || 'Player';
      savePlayerName(this.playerName);
      const rec = this.arena?.players.get('host');
      if (rec) rec.name = this.playerName;
    });

    connectBtn?.addEventListener('click', () => {
      if (this.net) {
        this.disconnectMultiplayer();
        this.hud.toast('DISCONNECTED', 1000);
        return;
      }
      if (this.hostPeer) return;   // Host is the active mode; Connect is disabled, but guard anyway
      const url = serverInput?.value.trim();
      if (!url) { this.hud.toast('Enter a server address or host code first', 1600); return; }
      saveLastServer(url);
      this.connectMultiplayer(url);
    });

    hostBtn?.addEventListener('click', () => {
      if (this.hostPeer) {
        this.stopHosting();
        this.refreshMultiplayerPanel();
        this.hud.toast('STOPPED HOSTING', 1000);
        return;
      }
      if (this.net) return;   // Connect is the active mode; Host is disabled, but guard anyway
      this.hostMultiplayer();
    });

    const pvpBtn = panel.querySelector('.bc-pvp-join');
    pvpBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
    pvpBtn?.addEventListener('click', () => {
      if (this.hostPeer) return;   // hosting your own game is the active mode
      if (serverInput) serverInput.value = pvpUrl();
      saveLastServer(pvpUrl());
      this.connectMultiplayer(pvpUrl());
    });

    const listBox = panel.querySelector('.bc-list-public');
    const srvRefresh = panel.querySelector('.bc-srv-refresh');
    const srvList = panel.querySelector('.bc-srv-list');
    for (const el of [listBox, srvRefresh, srvList]) el?.addEventListener('pointerdown', (e) => e.stopPropagation());
    if (listBox) {
      listBox.checked = this.listPublic;
      listBox.addEventListener('change', () => {
        this.listPublic = listBox.checked;
        saveListPublic(this.listPublic);
        if (this.hostPeer) {
          if (this.listPublic) this.startAnnounce();
          else { this.stopAnnounce(); }
        }
      });
    }
    const levelSel = panel.querySelector('.bc-level');
    levelSel?.addEventListener('pointerdown', (e) => e.stopPropagation());
    levelSel?.addEventListener('keydown', (e) => e.stopPropagation());
    if (levelSel) {
      levelSel.value = this.aiLevel;
      levelSel.addEventListener('change', () => {
        this.aiLevel = levelSel.value;
        saveAiLevel(this.aiLevel);
        this.sendPvp({ t: 'level', level: this.aiLevel });
        this.hud.toast(`AI level: ${AI_LEVELS.find(([v]) => v === this.aiLevel)?.[1] ?? this.aiLevel}`, 1200);
      });
    }
    const botsRange = panel.querySelector('.bc-bots');
    const botsOut = panel.querySelector('.bc-bots-out');
    botsRange?.addEventListener('pointerdown', (e) => e.stopPropagation());
    botsRange?.addEventListener('keydown', (e) => e.stopPropagation());
    if (botsRange) {
      botsRange.value = String(this.botCount);
      if (botsOut) botsOut.textContent = String(this.botCount);
      botsRange.addEventListener('input', () => { if (botsOut) botsOut.textContent = botsRange.value; });
      botsRange.addEventListener('change', () => {
        this.botCount = Math.max(0, Math.min(MAX_BOTS_CHOICE, Number(botsRange.value) | 0));
        saveBotCount(this.botCount);
        this.sendPvp({ t: 'bots', n: this.botCount });
        this.refreshBotsRow();
      });
    }
    srvRefresh?.addEventListener('click', () => this.refreshServerList());
    srvList?.addEventListener('click', (e) => {
      const target = e.target.closest?.('button[data-join]');
      if (!target) return;
      if (this.hostPeer) { this.hud.toast('Stop hosting before joining another game', 1800); return; }
      const addr = target.dataset.join;
      if (serverInput) serverInput.value = addr;
      saveLastServer(addr);
      this.connectMultiplayer(addr);
    });
    this.refreshServerList();

    copyBtn?.addEventListener('click', () => {
      if (!this.hostCode) return;
      navigator.clipboard?.writeText?.(this.hostCode).then(
        () => this.hud.toast('CODE COPIED', 1000),
        () => this.hud.toast(this.hostCode, 2400),   // clipboard blocked — at least show it long enough to read
      );
    });

    const chatInput = panel.querySelector('.bc-chat-input');
    const chatSend = panel.querySelector('.bc-chat-send');
    chatInput?.addEventListener('pointerdown', (e) => e.stopPropagation());
    chatInput?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.sendChat();
    });
    chatSend?.addEventListener('pointerdown', (e) => e.stopPropagation());
    chatSend?.addEventListener('click', () => this.sendChat());

    this.refreshMultiplayerPanel();
    this.renderChatLog();
  }

  /** Sends whatever's typed in the chat box (if there's a server to send it
   *  to and anything to send), echoing it into the local log immediately —
   *  the server only relays a chat message to *other* players, not back to
   *  whoever sent it. */
  sendChat() {
    const input = this.mpPanel?.querySelector('.bc-chat-input');
    const text = input?.value.trim();
    if (!text) return;
    if (this.net && this.net.readyState === 1) {
      this.net.send(JSON.stringify({ t: 'chat', text }));
    } else if (this.hostPeer) {
      this.hostBroadcast({ t: 'chat', id: 'host', name: this.playerName, text });
    } else {
      return;   // not connected to (or hosting) anything
    }
    this.pushChat(this.playerName, text, true);
    if (input) input.value = '';
  }

  /** Appends one line to the chat scrollback (capped so it can't grow
   *  forever across a long session) and re-renders it. */
  pushChat(name, text, self = false) {
    this.chatLog.push({ name, text, self });
    if (this.chatLog.length > 30) this.chatLog.shift();
    this.renderChatLog();
  }

  renderChatLog() {
    const log = this.mpPanel?.querySelector('.bc-mp-chat');
    if (!log) return;
    log.innerHTML = this.chatLog.map((m) => (
      `<div class="bc-mp-msg${m.self ? ' self' : ''}"><b>${escapeHtml(m.name)}:</b> ${escapeHtml(m.text)}</div>`
    )).join('');
    log.scrollTop = log.scrollHeight;
  }

  /** Re-renders the connect button label, status line, and connected-player
   *  list — called on every state change (connecting/online/offline, peers
   *  joining or leaving). */
  /** The bots slider's note: says so when the server couldn't give you every
   *  bot you asked for (it caps the total across everyone playing). */
  refreshBotsRow() {
    const note = this.mpPanel?.querySelector('.bc-bots-note');
    if (!note) return;
    note.textContent = this.botsHave !== null && this.botsHave < this.botCount
      ? `Server is full of bots — you have ${this.botsHave} of ${this.botCount}`
      : '';
  }

  refreshMultiplayerPanel() {
    const panel = this.mpPanel;
    if (!panel) return;
    const connectBtn = panel.querySelector('.bc-connect');
    const hostBtn = panel.querySelector('.bc-host');
    const hostCode = panel.querySelector('.bc-host-code');
    const status = panel.querySelector('.bc-mp-status');
    const list = panel.querySelector('.bc-mp-players');
    const levelRow = panel.querySelector('.bc-level-row');
    if (levelRow) levelRow.hidden = !(this.pvp && this.hasBots && (this.net || this.arena));
    const botsRow = panel.querySelector('.bc-bots-row');
    if (botsRow) { botsRow.hidden = !(this.pvp && this.hasBots && (this.net || this.arena)); this.refreshBotsRow(); }
    if (connectBtn) {
      connectBtn.textContent = this.net ? 'Disconnect' : 'Connect';
      connectBtn.classList.toggle('on', !!this.net);
      connectBtn.disabled = this.netMode === 'host';
    }
    if (hostBtn) {
      hostBtn.textContent = this.hostPeer ? 'Stop Hosting' : 'Host';
      hostBtn.classList.toggle('on', !!this.hostPeer);
      hostBtn.disabled = this.netMode === 'client';
    }
    if (hostCode) {
      hostCode.hidden = !this.hostCode;
      const code = hostCode.querySelector('code');
      if (code) code.textContent = this.hostCode || '';
    }
    if (status) {
      status.textContent = this.netStatus === 'online' && this.netMode === 'host' ? `Hosting · ${this.netPeers.size + 1} playing`
        : this.netStatus === 'online' ? `Online · ${this.netPeers.size + 1} playing`
          : this.netStatus === 'connecting' ? (this.netMode === 'host' ? 'Starting up…' : 'Connecting…')
            : 'Offline — playing solo';
    }
    if (list) {
      const score = (k, d) => (this.pvp ? `<span class="bc-mp-score">⚔${k} ☠${d}</span>` : '');
      const me = this.inPvp()
        ? `<div class="bc-mp-player"><span class="bc-mp-dot" style="background:#fff"></span>You${score(this.kills, this.deaths)}</div>` : '';
      // Bots (there can be dozens) collapse into one line; people are listed individually.
      const all = [...this.netPeers].map(([id, p]) => ({ id, p }));
      const people = all.filter(({ id }) => !String(id).startsWith('bot'));
      const botCount = all.length - people.length;
      list.innerHTML = me + people.map(({ p }) => (
        `<div class="bc-mp-player"><span class="bc-mp-dot" style="background:${escapeHtml(p.color)}"></span>${escapeHtml(p.name)}${score(p.kills, p.deaths)}</div>`
      )).join('') + (botCount
        ? `<div class="bc-mp-player"><span class="bc-mp-dot" style="background:#888"></span>${botCount} bot${botCount === 1 ? '' : 's'}</div>` : '');
    }
  }

  intersectsPlayer(x, y, z) {
    const R = 0.3;
    return x + 1 > this.pos.x - R && x < this.pos.x + R
      && z + 1 > this.pos.z - R && z < this.pos.z + R
      && y + 1 > this.pos.y && y < this.pos.y + 1.8;
  }

  /** Everything the creative palette offers: the tools, then every block (a multiplayer world only knows the original ones). */
  paletteItems() {
    const out = [SWORD, BOW];
    for (let id = 1; id < BLOCKS.length; id++) if (!(this.multiplayer && id > MP_MAX_BLOCK)) out.push(id);
    return out;
  }

  /** What is in your hand: a block id, 'sword', 'bow', or null for an empty hand. */
  heldItem() { return this.inv.idAt(this.slot); }

  selectSlot(i) {
    this.slot = clamp(i | 0, 0, HOTBAR_SLOTS - 1);
    this.refreshHotbar();
    this.audio.blip(2);
  }

  /** The name of a block or tool. */
  itemName(id) { return id === SWORD ? 'Sword' : id === BOW ? 'Bow' : BLOCKS[id]?.name ?? ''; }

  /** A small picture of a block (a piece of the texture atlas) or tool, as HTML. */
  iconHtml(id) {
    if (id === SWORD) return SWORD_ICON;
    if (id === BOW) return BOW_ICON;
    const b = BLOCKS[id];
    if (!b) return '';
    if (this.atlasUrl) {
      const tile = b.tiles[1] ?? b.tiles[0];
      const col = tile % ATLAS_N;
      const row = Math.floor(tile / ATLAS_N);
      const size = 28;
      return `<span class="bc-ico" style="width:${size}px;height:${size}px;background-image:url(${this.atlasUrl});background-size:${size * ATLAS_N}px ${size * ATLAS_N}px;background-position:-${col * size}px -${row * size}px"></span>`;
    }
    return `<span class="bc-swatch" style="background:${SWATCH[id] ?? '#888'}"></span>`;
  }

  refreshHotbar() {
    const el = this.hud.$panel?.querySelector('.bc-hotbar');
    if (!el) return;
    el.querySelectorAll('.bc-slot[data-i]').forEach((s, i) => {
      s.classList.toggle('on', i === this.slot);
      const it = this.inv.get(i);
      const key = `${it ? it.id : ''}:${this.rules.infiniteBlocks ? '' : it ? it.n : ''}`;
      if (s.dataset.k !== key) {   // only touch the slots that changed
        s.dataset.k = key;
        s.querySelector('.bc-slot-item').innerHTML = it ? this.iconHtml(it.id) : '';
        const n = s.querySelector('.bc-count');
        if (n) n.textContent = it && !this.rules.infiniteBlocks && it.n > 1 ? it.n : '';
      }
    });
    const label = this.hud.$panel.querySelector('.bc-name');
    if (label) label.textContent = this.itemName(this.heldItem());
    this.invUi?.refresh?.();
  }

  dispose() {
    this.input.exitLock();
    if (this.net) { const ws = this.net; this.net = null; try { ws.close(); } catch { /* ignore */ } }
    this.stopHosting();
    this.arena?.stop();
    this.unsubAccount?.();
    if (this.dirty && !this.multiplayer) { this.save(); this.dirty = false; }
    if (this.cloudTimer > 0) { this.cloudTimer = 0; this.cloudSave(); }   // don't lose the last few edits' upload when leaving
  }
}

/** A handful of flat slabs drifting overhead, well above the build height.
 *  Spawns near the origin — driftClouds() re-centers them on the player
 *  every frame, so this starting spread only matters for the first moment. */
function buildClouds(height = H) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false,
  });
  const rng = seeded(4242);
  for (let i = 0; i < 16; i++) {
    const w = 10 + rng() * 22;
    const d = 8 + rng() * 16;
    const span = 110;
    const cloud = new THREE.Mesh(new THREE.BoxGeometry(w, 2 + rng() * 2, d), mat);
    cloud.position.set(rng() * span * 2 - span, height + 14 + rng() * 10, rng() * span * 2 - span);
    cloud.userData.speed = 0.7 + rng() * 1.1;
    group.add(cloud);
  }
  return group;
}

/** A floating name (and, in PvP, health bar) above another player — a sprite
 *  that always faces the camera. draw(name, frac) repaints it; frac is 0..1
 *  health, or null to leave the bar off. */
function makeNameTag() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.6, 0.4, 1);
  return {
    sprite,
    draw(name, frac) {
      if (typeof ctx.fillText !== 'function') return;   // a stub 2D context (tests) can't draw text
      ctx.clearRect(0, 0, 256, 64);
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,.75)';
      ctx.strokeText(name, 128, 28);
      ctx.fillStyle = '#fff';
      ctx.fillText(name, 128, 28);
      if (frac !== null) {
        ctx.fillStyle = 'rgba(0,0,0,.65)';
        ctx.fillRect(48, 40, 160, 14);
        ctx.fillStyle = frac > 0.3 ? '#ff4d5e' : '#ffb020';
        ctx.fillRect(50, 42, 156 * Math.max(0, Math.min(1, frac)), 10);
      }
      texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); material.dispose(); },
  };
}

/** PvP overlays: the row of hearts, the red damage flash, and the "you died"
 *  screen. All hidden until a PvP server's welcome turns them on. */
function pvpHtml() {
  return `
    <style>
      .bc-hearts { position:absolute; left:50%; bottom:132px; transform:translateX(-50%);
        display:flex; gap:2px; pointer-events:none; }
      .bc-hearts[hidden] { display:none; }
      .bc-gear { position:absolute; left:50%; bottom:162px; transform:translateX(-50%);
        display:flex; gap:14px; align-items:center; pointer-events:none; }
      .bc-gear[hidden] { display:none; }
      .bc-armor, .bc-gold { display:flex; gap:2px; }
      .bc-pip { width:16px; height:18px; background:rgba(255,255,255,.25);
        clip-path:polygon(50% 100%, 0 62%, 0 0, 100% 0, 100% 62%); }
      .bc-pip.on { background:linear-gradient(#cfe6ff,#7fb2e8); }
      .bc-heart.gold { color:#ffd83f; font-size:20px; }
      .bc-heart.gold.half { background:linear-gradient(90deg,#ffd83f 50%,rgba(255,255,255,.28) 50%);
        -webkit-background-clip:text; background-clip:text; color:transparent; text-shadow:none; }
      .bc-heart { font:400 24px/1 system-ui; color:#ff4d5e; text-shadow:0 2px 4px rgba(0,0,0,.7); }
      .bc-heart.empty { color:rgba(255,255,255,.28); }
      .bc-heart.half { background:linear-gradient(90deg,#ff4d5e 50%,rgba(255,255,255,.28) 50%);
        -webkit-background-clip:text; background-clip:text; color:transparent; text-shadow:none; }
      .bc-hearts.low .bc-heart.full, .bc-hearts.low .bc-heart.half { animation:bc-pulse .7s ease-in-out infinite alternate; }
      @keyframes bc-pulse { to { transform:scale(1.18); } }
      .bc-hurt { position:absolute; inset:0; pointer-events:none; opacity:0;
        background:radial-gradient(ellipse at center, rgba(255,0,0,0) 35%, rgba(200,0,0,.85) 100%); }
      .bc-death { position:absolute; inset:0; display:grid; place-content:center; text-align:center;
        background:rgba(120,0,0,.5); pointer-events:none; color:#fff; }
      .bc-death[hidden] { display:none; }
      .bc-over { position:absolute; inset:0; display:grid; place-items:end center; padding-bottom:90px; pointer-events:none; z-index:4; }
      .bc-over[hidden] { display:none; }
      .bc-over-card { pointer-events:auto; background:rgba(20,0,0,.82); border:1px solid rgba(255,120,110,.5); border-radius:12px; padding:14px 20px; text-align:center; color:#fff; }
      .bc-over-card h2 { margin:0 0 4px; font:800 22px system-ui; }
      .bc-over-card p { margin:0 0 10px; font:600 13px system-ui; opacity:.85; }
      .bc-over-card button { margin:0 4px; padding:8px 14px; border-radius:8px; border:1px solid rgba(255,255,255,.3); background:rgba(255,255,255,.12); color:#fff; font:800 12px system-ui; cursor:pointer; }
      .bc-over-delete { background:rgba(255,90,80,.4) !important; }
      .bc-death h2 { margin:0 0 6px; font:800 44px system-ui; text-shadow:0 4px 14px rgba(0,0,0,.6); }
      .bc-death p { margin:0; font:600 16px system-ui; opacity:.9; }
    </style>
    <div class="bc-hurt"></div>
    <div class="bc-gear" hidden></div>
    <div class="bc-hearts" hidden></div>
    <div class="bc-death" hidden><h2>You died</h2><p class="bc-death-by"></p><p>Respawning…</p></div>
    <div class="bc-over" hidden><div class="bc-over-card"><h2>Game over</h2><p>You died in a hardcore world, so it is over for good.</p>
      <div><button type="button" class="bc-over-watch">Watch the world</button><button type="button" class="bc-over-delete">Delete this world</button></div></div></div>`;
}

/* ------------------------------------------------------------- generation */

/** Whether world column (x,z) roots a tree, and if so its trunk height — a
 *  pure function of the column, so it comes out the same regardless of
 *  which chunk asks (needed since a canopy can cross into a neighbour). */
function treeAt(x, z, seed, cal, type = 'normal') {
  const h = heightAt(x, z, seed, cal, shapeFor(type));
  if (h < SEA + 2 || h > linesFor(type).treeLine) return null;               // underwater/beach or above the treeline
  if (hash2(x, z, seed ^ 0x5eed) > 0.012) return null;   // ~1.2% of eligible columns
  return { y: h, trunk: 4 + Math.floor(hash2(x, z, seed ^ 0x7a11) * 3) };
}

/** Generates one CHUNK x H x CHUNK slice of terrain in world coordinates
 *  (cx, cz are chunk indices, so world x/z run from cx*CHUNK for CHUNK
 *  blocks). Deterministic from (cx, cz, seed) alone — regenerating the same
 *  chunk always reproduces the same terrain, which is what lets an infinite
 *  world be saved as "just the edits" instead of the whole thing. */
function generateChunk(cx, cz, seed, cal, type = 'normal') {
  const Hw = heightOfType(type);                 // Amplified worlds are taller
  if (type === 'superflat') return generateFlatChunk(CHUNK, Hw);
  if (type === 'debug') return generateDebugChunk(cx, cz, CHUNK, Hw, debugLayout(BLOCKS.length));
  const shape = shapeFor(type);
  const lines = linesFor(type);
  const data = new Uint8Array(CHUNK * Hw * CHUNK);
  const idx = (lx, y, lz) => (y * CHUNK + lz) * CHUNK + lx;
  const ox = cx * CHUNK;
  const oz = cz * CHUNK;

  const heights = new Int16Array(CHUNK * CHUNK);
  for (let lz = 0; lz < CHUNK; lz++) {
    for (let lx = 0; lx < CHUNK; lx++) {
      const h = heightAt(ox + lx, oz + lz, seed, cal, shape);
      heights[lz * CHUNK + lx] = h;
      const beach = h <= SEA + 1;

      for (let y = 0; y <= Math.max(h, SEA); y++) {
        let id = AIR;
        if (y <= h) {
          if (y === h) id = beach ? 4 : 1;
          else if (y > h - 4) id = beach ? 4 : 2;
          else id = 3;
        } else if (y <= SEA) {
          id = WATER;
        }
        if (id !== AIR) data[idx(lx, y, lz)] = id;
      }

      // Snow caps
      if (h > lines.snowLine) data[idx(lx, h, lz)] = 13;
    }
  }

  // Caves. Carved from 3D noise, but never within three blocks of the surface:
  // that crust is what stops the sea draining into them and the hills going hollow.
  for (let y = 2; y < Hw - 6; y++) {
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const i = idx(lx, y, lz);
        const id = data[i];
        if (id !== 3 && id !== 2) continue;
        if (y > heights[lz * CHUNK + lx] - 3) continue;
        if (noise3((ox + lx) * 0.085, y * 0.13, (oz + lz) * 0.085, seed + 313) > 0.655) data[i] = AIR;
      }
    }
  }

  // Ore veins: coal near the surface, iron below it, gold only in the deep.
  const VEINS = [
    { id: 15, top: 26, freq: 0.34, cut: 0.845 },
    { id: 16, top: 17, freq: 0.4, cut: 0.86 },
    { id: 12, top: 10, freq: 0.46, cut: 0.885 },
    { id: 17, top: 8, freq: 0.5, cut: 0.955 },    // glowstone: small pockets right at the bottom
  ];
  for (let y = 1; y < 27; y++) {
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const i = idx(lx, y, lz);
        if (data[i] !== 3) continue;
        const wx = ox + lx;
        const wz = oz + lz;
        for (const v of VEINS) {
          if (y > v.top) continue;
          if (noise3(wx * v.freq, y * v.freq, wz * v.freq, seed + v.id * 77) > v.cut) {
            data[i] = v.id;
            break;
          }
        }
      }
    }
  }

  // Trees on grass, away from the shoreline. Scanned over a margin beyond
  // this chunk's own footprint so a tree rooted in a neighbouring chunk can
  // still paint canopy in here — and this chunk's own trees paint into the
  // neighbour the same way when it's that one's turn to generate.
  const MARGIN = 3;
  for (let wz = oz - MARGIN; wz < oz + CHUNK + MARGIN; wz++) {
    for (let wx = ox - MARGIN; wx < ox + CHUNK + MARGIN; wx++) {
      const tree = treeAt(wx, wz, seed, cal, type);
      if (!tree) continue;
      const { y, trunk } = tree;
      for (let i = 1; i <= trunk; i++) {
        const lx = wx - ox;
        const lz = wz - oz;
        const yy = y + i;
        if (lx >= 0 && lx < CHUNK && lz >= 0 && lz < CHUNK && yy < Hw) data[idx(lx, yy, lz)] = 5;
      }
      const top = y + trunk;
      for (let dy = -2; dy <= 1; dy++) {
        const r = dy >= 1 ? 1 : 2;
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const leafX = wx + dx;
            const leafZ = wz + dz;
            if (Math.abs(dx) === r && Math.abs(dz) === r
              && hash3(leafX, top + dy, leafZ, seed ^ 0x9a1e) < 0.6) continue;
            const lx = leafX - ox;
            const lz = leafZ - oz;
            const yy = top + dy;
            if (lx < 0 || lx >= CHUNK || lz < 0 || lz >= CHUNK || yy >= Hw) continue;
            const i = idx(lx, yy, lz);
            if (data[i] === AIR) data[i] = 6;
          }
        }
      }
    }
  }

  return data;
}

function hash3(x, y, z, seed) {
  let n = (Math.imul(x | 0, 1619) + Math.imul(y | 0, 6971)
    + Math.imul(z | 0, 31337) + Math.imul(seed | 0, 1013)) | 0;
  n = (n << 13) ^ n;
  const m = (Math.imul(Math.imul(n, n), 15731) + 789221) | 0;
  n = (Math.imul(n, m) + 1376312589) | 0;
  return (n & 0x7fffffff) / 0x7fffffff;
}

/** Trilinear value noise — the cave and vein shapes come out of this. */
function noise3(x, y, z, seed) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const xf = x - xi; const yf = y - yi; const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, seed);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u);
  const x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u);
  const x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/* ------------------------------------------------------------------- save */

const randomSeed = () => (Math.random() * 0x7fffffff) | 0;

/** Lets a player type any word as a seed, not just digits. */
function hashSeed(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  return h >>> 0;
}

/** Run-length encodes one chunk's voxel data: real terrain is mostly long
 *  runs of the same block, so an edited chunk still saves small. */
function rleEncode(voxels) {
  const out = [];
  const n = voxels.length;
  let i = 0;
  while (i < n) {
    const v = voxels[i];
    let run = 1;
    while (i + run < n && voxels[i + run] === v && run < 0xffff) run++;
    out.push(v, run);
    i += run;
  }
  return out;
}

function rleDecode(pairs, total) {
  const out = new Uint8Array(total);
  let i = 0;
  for (let p = 0; p < pairs.length; p += 2) {
    out.fill(pairs[p], i, i + pairs[p + 1]);
    i += pairs[p + 1];
  }
  return out;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// Every localStorage touch below is try/catched: private-mode/full-storage
// browsers can throw on read or write, and the Node test harness has no
// `localStorage` global at all, which throws a ReferenceError just as easily.

function loadViewDist() {
  try {
    const v = Number(localStorage.getItem(VIEW_DIST_KEY));
    return VIEW_DISTANCES.some((d) => d.chunks === v) ? v : DEFAULT_VIEW_DIST;
  } catch {
    return DEFAULT_VIEW_DIST;
  }
}

function saveViewDist(chunks) {
  try { localStorage.setItem(VIEW_DIST_KEY, String(chunks)); } catch { /* ignore */ }
}

function loadPlayerName() {
  try { return localStorage.getItem(MP_NAME_KEY) || `Player${((Math.random() * 9000) | 0) + 1000}`; }
  catch { return 'Player'; }
}

function savePlayerName(name) {
  try { localStorage.setItem(MP_NAME_KEY, name); } catch { /* ignore */ }
}

function loadSkin() {
  try {
    const s = localStorage.getItem(MP_SKIN_KEY);
    return isValidSkinData(s) ? s : null;
  } catch { return null; }
}

function saveSkin(data) {
  try {
    if (data) localStorage.setItem(MP_SKIN_KEY, data);
    else localStorage.removeItem(MP_SKIN_KEY);
  } catch { /* ignore */ }
}

function loadBotCount() {
  try {
    const n = Number(localStorage.getItem(MP_BOTS_KEY));
    return localStorage.getItem(MP_BOTS_KEY) !== null && Number.isFinite(n) ? Math.max(0, Math.min(MAX_BOTS_CHOICE, Math.floor(n))) : DEFAULT_BOTS;
  } catch { return DEFAULT_BOTS; }
}

function saveBotCount(n) {
  try { localStorage.setItem(MP_BOTS_KEY, String(n)); } catch { /* ignore */ }
}

function loadAiLevel() {
  try {
    const v = localStorage.getItem(MP_LEVEL_KEY);
    return AI_LEVELS.some(([k]) => k === v) ? v : 'medium';
  } catch { return 'medium'; }
}

function saveAiLevel(v) {
  try { localStorage.setItem(MP_LEVEL_KEY, v); } catch { /* ignore */ }
}

function loadListPublic() {
  try { return localStorage.getItem(MP_LIST_KEY) === '1'; } catch { return false; }
}

function saveListPublic(on) {
  try { localStorage.setItem(MP_LIST_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

function loadLastServer() {
  try { return localStorage.getItem(MP_SERVER_KEY) || ''; } catch { return ''; }
}

function saveLastServer(url) {
  try { localStorage.setItem(MP_SERVER_KEY, url); } catch { /* ignore */ }
}

/** The world index: name/seed/last-saved-at for every world, newest first.
 *  Small and cheap to read/write on its own — the (potentially large) per-
 *  chunk edit data lives separately, one key per world. */
function loadWorldList() {
  try {
    const raw = localStorage.getItem(WORLDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeWorldList(list) {
  try { localStorage.setItem(WORLDS_KEY, JSON.stringify(list)); } catch { /* full, or private mode */ }
}

function loadWorldData(id) {
  try {
    const raw = localStorage.getItem(worldDataKey(id));
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.edits !== 'object' || !data.pos) return null;
    return data;
  } catch {
    return null;
  }
}

function writeWorldData(id, data) {
  try { localStorage.setItem(worldDataKey(id), JSON.stringify(data)); } catch { /* full, or private mode */ }
}

function deleteWorld(id) {
  try {
    localStorage.removeItem(worldDataKey(id));
    writeWorldList(loadWorldList().filter((w) => w.id !== id));
  } catch { /* ignore */ }
}

function getActiveWorldId() {
  try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; }
}

function setActiveWorldId(id) {
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* ignore */ }
}

/**
 * There's no backend here, so "backup across devices" means a file the
 * player moves themselves: export bundles every saved world (metadata +
 * its edits) into one JSON blob; import merges one back in.
 */
function exportAllWorlds() {
  const worlds = loadWorldList()
    .map((meta) => ({ meta, data: loadWorldData(meta.id) }))
    .filter((w) => w.data);
  return JSON.stringify({ version: 1, exportedAt: Date.now(), worlds });
}

/** Merges an exported bundle into local storage. A world already present
 *  keeps whichever copy was saved more recently, so exporting from one
 *  device and importing on another is safe to do in either direction —
 *  it can't clobber newer progress with an older backup. Returns how many
 *  worlds were actually added or updated. */
function importWorldsBundle(json) {
  const bundle = JSON.parse(json);
  if (!bundle || !Array.isArray(bundle.worlds)) throw new Error('not a worlds backup file');
  const byId = new Map(loadWorldList().map((w) => [w.id, w]));
  let changed = 0;
  for (const entry of bundle.worlds) {
    const { meta, data } = entry ?? {};
    if (!meta?.id || !data) continue;
    const existing = byId.get(meta.id);
    if (existing && (existing.savedAt || 0) >= (meta.savedAt || 0)) continue;
    byId.set(meta.id, meta);
    writeWorldData(meta.id, data);
    changed++;
  }
  writeWorldList([...byId.values()].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)));
  return changed;
}

/* ------------------------------------------------------------------ atlas */

const ATLAS_N = 6;      // 6 x 6 tiles
const TILE = 16;        // pixels per tile

function tileUV(tile, u, v) {
  const col = tile % ATLAS_N;
  const row = Math.floor(tile / ATLAS_N);
  return [(col + u) / ATLAS_N, ((ATLAS_N - 1 - row) + v) / ATLAS_N];
}

/** Paints the block texture atlas procedurally — no image files anywhere. */
function buildAtlas() {
  const c = document.createElement('canvas');
  c.width = ATLAS_N * TILE;
  c.height = ATLAS_N * TILE;
  const g = c.getContext('2d');
  const rng = seeded(7);

  const px = (t, x, y, colour) => {
    g.fillStyle = colour;
    g.fillRect((t % ATLAS_N) * TILE + x, Math.floor(t / ATLAS_N) * TILE + y, 1, 1);
  };
  const fill = (t, colour) => {
    g.fillStyle = colour;
    g.fillRect((t % ATLAS_N) * TILE, Math.floor(t / ATLAS_N) * TILE, TILE, TILE);
  };
  const speckle = (t, base, shades) => {
    fill(t, base);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        if (rng() < 0.42) px(t, x, y, shades[(rng() * shades.length) | 0]);
      }
    }
  };

  // A punchier, more saturated palette — closer to Minecraft's own vivid,
  // high-contrast block textures than a naturalistic one would be.
  speckle(0, '#6bbf3a', ['#7fd94a', '#59a52c', '#8ee35c']);                 // grass top
  speckle(2, '#8b6239', ['#7a5029', '#a1774a', '#6e4a29']);                 // dirt
  speckle(1, '#8b6239', ['#7a5029', '#a1774a']);                            // grass side (dirt base)
  for (let x = 0; x < TILE; x++) {
    const lip = 3 + ((rng() * 2) | 0);
    for (let y = 0; y < lip; y++) px(1, x, y, rng() < 0.5 ? '#6bbf3a' : '#7fd94a');
  }
  speckle(3, '#8c8c96', ['#a0a0aa', '#787882', '#6c6c76']);                 // stone
  speckle(4, '#ecdfab', ['#f6ecc1', '#ddca92', '#f0e2b8']);                 // sand
  speckle(5, '#6e4a2a', ['#4f3319', '#835730']);                           // log side
  for (let y = 0; y < TILE; y++) {
    for (const x of [2, 3, 8, 9, 13]) px(5, x, y, rng() < 0.7 ? '#4f3319' : '#6e4a2a');
  }
  speckle(6, '#c9a869', ['#b7935a', '#dab97a']);                           // log end
  for (let r = 2; r < 8; r += 2) {
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      px(6, (8 + Math.cos(t) * r) | 0, (8 + Math.sin(t) * r) | 0, '#8f6d3f');
    }
  }
  speckle(7, '#3f9a2a', ['#4fb436', '#2f7a1e', '#63cc48']);                 // leaves
  fill(8, '#bd8f56');                                                       // planks
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if (y % 4 === 3) px(8, x, y, '#8f6a3a');
      else if (rng() < 0.25) px(8, x, y, '#d5a86b');
    }
  }
  fill(9, '#a94a3a');                                                       // brick
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const row = Math.floor(y / 4);
      if (y % 4 === 0 || (x + (row % 2) * 4) % 8 === 0) px(9, x, y, '#ded4c6');
      else if (rng() < 0.18) px(9, x, y, '#c65e4c');
    }
  }
  speckle(10, '#87878f', ['#68686f', '#a3a3ab', '#57575e']);               // cobble
  fill(11, '#cdeaf5');                                                      // glass
  for (let i = 0; i < TILE; i++) {
    px(11, i, 0, '#ffffff'); px(11, i, TILE - 1, '#ffffff');
    px(11, 0, i, '#ffffff'); px(11, TILE - 1, i, '#ffffff');
  }
  fill(12, '#2e72e6');                                                      // water
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if ((x + y * 2 + ((rng() * 2) | 0)) % 7 === 0) px(12, x, y, '#5ea3f7');
    }
  }
  speckle(13, '#8c8c96', ['#a0a0aa', '#787882']);                          // gold ore
  for (let i = 0; i < 16; i++) px(13, (rng() * TILE) | 0, (rng() * TILE) | 0, '#ffd83f');
  speckle(14, '#f6faff', ['#ffffff', '#e6effc']);                          // snow
  speckle(15, '#1a1526', ['#251d3a', '#0e0c18']);                          // obsidian
  speckle(16, '#8c8c96', ['#a0a0aa', '#787882']);                          // coal ore
  for (let i = 0; i < 22; i++) {
    const x = (rng() * (TILE - 2)) | 0;
    const y = (rng() * (TILE - 2)) | 0;
    px(16, x, y, '#1c1c20'); px(16, x + 1, y, '#101013'); px(16, x, y + 1, '#28282e');
  }
  speckle(17, '#8c8c96', ['#a0a0aa', '#787882']);                          // iron ore
  for (let i = 0; i < 20; i++) {
    const x = (rng() * (TILE - 2)) | 0;
    const y = (rng() * (TILE - 2)) | 0;
    px(17, x, y, '#e3c19a'); px(17, x + 1, y, '#d0a87e'); px(17, x, y + 1, '#f2d6b2');
  }

  // --- newer blocks ---
  speckle(18, '#f5c542', ['#ffe27a', '#e8a91f', '#fff0a8']);                // glowstone
  for (let i = 0; i < 14; i++) px(18, (rng() * TILE) | 0, (rng() * TILE) | 0, '#fffbe0');
  fill(19, '#a9dcf5');                                                      // ice
  for (let i = 0; i < 40; i++) px(19, (rng() * TILE) | 0, (rng() * TILE) | 0, rng() < 0.5 ? '#d5f1ff' : '#8fc8e8');
  for (let i = 0; i < 6; i++) { const x = (rng() * 10) | 0; const y = (rng() * 12) | 0; for (let k = 0; k < 4; k++) px(19, x + k, y + k, '#ffffff'); }
  const wool = (t, base, shades) => {                                       // wool: soft speckle in one colour
    fill(t, base);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if (rng() < 0.3) px(t, x, y, shades[(rng() * shades.length) | 0]);
  };
  wool(20, '#d9352b', ['#e85a4f', '#b52a22']);                              // red wool
  wool(21, '#2f5fd8', ['#4a7cf0', '#234aa8']);                              // blue wool
  wool(22, '#f2c92b', ['#ffe066', '#d1a91a']);                              // yellow wool
  wool(23, '#3fae3a', ['#5cc956', '#2e8a2a']);                              // green wool
  fill(24, '#bd8f56');                                                      // bookshelf side: planks with rows of books
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if (y % 8 === 0 || y % 8 === 7) px(24, x, y, '#8f6a3a');
  const spines = ['#c0392b', '#2980b9', '#27ae60', '#f1c40f', '#8e44ad', '#ecf0f1'];
  for (const y0 of [1, 9]) for (let x = 0; x < TILE; x++) { const col = spines[((rng() * spines.length) | 0)]; for (let y = y0; y < y0 + 6; y++) px(24, x, y, x % 3 === 2 ? '#3b2a17' : col); }

  speckle(25, '#3b3b42', ['#55555e', '#26262c', '#6b6b74', '#1b1b20']);        // bedrock: dark, rough, with pale flecks
  for (let i = 0; i < 18; i++) { const x = (rng() * (TILE - 2)) | 0; const y = (rng() * (TILE - 2)) | 0; px(25, x, y, '#85858f'); px(25, x + 1, y + 1, '#16161a'); }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------------------------------------- hotbar UI */

const BOW_ICON = `<svg class="bc-bow-icon" viewBox="0 0 32 32" width="30" height="30" aria-label="Bow">
  <path d="M9 3 Q29 16 9 29" fill="none" stroke="#8b5a2b" stroke-width="3" stroke-linecap="round"/>
  <path d="M9 3 L9 29" stroke="#e8e8f0" stroke-width="1" />
  <path d="M6 16 L27 16" stroke="#c9b27a" stroke-width="1.6"/>
  <path d="M27 16 L23 13 M27 16 L23 19" stroke="#cfd6e4" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;

const SWORD_ICON = `<svg class="bc-sword-icon" viewBox="0 0 32 32" width="30" height="30" aria-label="Sword">
  <path d="M27 3 L29 5 L14 20 L12 18 Z" fill="#dfe8f5" stroke="#8ea0b8" stroke-width="1"/>
  <path d="M8 16 L16 24 L14 26 L6 18 Z" fill="#d4a72c" stroke="#8a6a12" stroke-width="1"/>
  <path d="M9 19 L13 23 L5 29 L3 27 Z" fill="#6b4423" stroke="#3d2610" stroke-width="1"/>
</svg>`;

function hotbarHtml() {
  const slots = Array.from({ length: HOTBAR_SLOTS }, (_, i) => `
    <div class="bc-slot" data-i="${i}">
      <span class="bc-key">${i + 1}</span>
      <span class="bc-slot-item"></span>
      <span class="bc-count"></span>
    </div>`).join('');
  return `
    <style>
      .bc-cross { position:absolute; left:50%; top:50%; width:18px; height:18px;
        margin:-9px 0 0 -9px; }
      .bc-cross:before, .bc-cross:after { content:''; position:absolute; background:rgba(255,255,255,.75);
        box-shadow:0 0 2px rgba(0,0,0,.8); }
      .bc-cross:before { left:8px; top:0; width:2px; height:18px; }
      .bc-cross:after { top:8px; left:0; height:2px; width:18px; }
      .bc-hotbar { position:absolute; left:50%; bottom:56px; transform:translateX(-50%);
        display:flex; gap:4px; padding:4px; background:rgba(10,14,24,.55); max-width:96vw; justify-content:center;
        border:1px solid rgba(255,255,255,.15); border-radius:8px; }
      .bc-slot { position:relative; width:44px; height:44px; border-radius:5px;
        border:2px solid rgba(255,255,255,.12); display:grid; place-items:center;
        pointer-events:auto; cursor:pointer; }
      .bc-slot.on { border-color:#fff; background:rgba(255,255,255,.12); }
      .bc-key { position:absolute; top:1px; left:4px; font:700 9px system-ui; color:rgba(255,255,255,.6); }
      .bc-swatch { width:26px; height:26px; border-radius:3px; box-shadow:inset 0 -8px 10px rgba(0,0,0,.35); }
      .bc-ico { display:block; image-rendering:pixelated; border-radius:2px; box-shadow:inset 0 -6px 8px rgba(0,0,0,.28), 0 0 0 1px rgba(0,0,0,.35); }
      .bc-slot-item { display:grid; place-items:center; pointer-events:none; }
      .bc-count { position:absolute; right:3px; bottom:1px; font:800 12px system-ui; color:#fff; text-shadow:0 1px 3px #000, 0 0 2px #000; pointer-events:none; }
      .bc-charge { position:absolute; left:50%; top:calc(50% + 26px); width:70px; height:6px; transform:translateX(-50%);
        background:rgba(0,0,0,.45); border:1px solid rgba(255,255,255,.4); border-radius:4px; overflow:hidden; pointer-events:none; }
      .bc-charge-fill { height:100%; width:0; background:#ffd83f; }
      .bc-name { position:absolute; left:50%; bottom:108px; transform:translateX(-50%);
        font:700 13px system-ui; color:#fff; text-shadow:0 2px 6px rgba(0,0,0,.8); }
    </style>
    <div class="bc-cross"></div>
    <div class="bc-name">Grass</div>
    <div class="bc-charge" hidden><div class="bc-charge-fill"></div></div>
    <div class="bc-hotbar">${slots}<div class="bc-slot bc-invbar" title="Inventory (E)"><span class="bc-key">E</span><span class="bc-slot-item" style="font:800 11px system-ui;color:#fff">INV</span></div></div>`;
}

/** Joystick, look pad and action buttons — hidden by default, shown only when
 *  the device's primary pointer is touch (a mouse-and-touchscreen laptop
 *  keeps the desktop controls). bindTouch() wires the elements this returns. */
function touchHtml() {
  return `
    <style>
      .bc-touch { display:none; }
      @media (pointer: coarse) {
        .bc-touch { display:block; }
      }
      .bc-look { position:absolute; right:0; top:0; bottom:0; width:58%;
        pointer-events:auto; touch-action:none; }
      .bc-stick-base { position:absolute; z-index:2; left:22px;
        bottom:calc(22px + env(safe-area-inset-bottom,0px)); width:108px; height:108px;
        border-radius:50%; background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.25);
        pointer-events:auto; touch-action:none; }
      .bc-stick-knob { position:absolute; left:50%; top:50%; width:48px; height:48px;
        margin:-24px 0 0 -24px; border-radius:50%;
        background:rgba(255,255,255,.28); border:1px solid rgba(255,255,255,.5); }
      .bc-btn { position:absolute; z-index:2; width:62px; height:62px; border-radius:50%;
        display:grid; place-items:center; font:800 11px system-ui; color:#fff;
        background:rgba(255,255,255,.12); border:1px solid rgba(255,255,255,.3);
        pointer-events:auto; touch-action:none; user-select:none; }
      .bc-btn:active { background:rgba(255,255,255,.3); }
      .bc-btn-mine { right:22px; bottom:calc(96px + env(safe-area-inset-bottom,0px));
        background:rgba(255,90,80,.25); }
      .bc-btn-place { right:92px; bottom:calc(150px + env(safe-area-inset-bottom,0px)); }
      .bc-btn-jump { right:22px; bottom:calc(174px + env(safe-area-inset-bottom,0px)); }
      .bc-btn-fly { right:92px; bottom:calc(228px + env(safe-area-inset-bottom,0px));
        width:50px; height:50px; font-size:9px; }
      .bc-btn-inv { right:162px; bottom:calc(96px + env(safe-area-inset-bottom,0px)); width:50px; height:50px; font-size:10px; }
    </style>
    <div class="bc-touch">
      <div class="bc-look"></div>
      <div class="bc-stick-base"><div class="bc-stick-knob"></div></div>
      <div class="bc-btn bc-btn-mine">MINE</div>
      <div class="bc-btn bc-btn-place">PLACE</div>
      <div class="bc-btn bc-btn-jump">UP</div>
      <div class="bc-btn bc-btn-fly">FLY</div>
      <div class="bc-btn bc-btn-inv">INV</div>
    </div>`;
}

/** A small floating panel — top-left, clear of the stats bar and the touch
 *  controls — for the seed, the live view-distance setting, and the list of
 *  saved worlds. bindWorldPanel() wires it up. */
function worldHtml() {
  const views = VIEW_DISTANCES.map(({ chunks, label }) => `
    <button class="bc-view" data-chunks="${chunks}">${label}</button>`).join('');
  return `
    <style>
      .bc-world { position:absolute; left:16px; top:64px; pointer-events:auto;
        background:rgba(10,14,24,.6); border:1px solid rgba(255,255,255,.15);
        border-radius:8px; padding:8px; display:flex; flex-direction:column; gap:6px;
        font:600 12px system-ui; color:#fff; width:180px; }
      .bc-world .bc-label { color:rgba(255,255,255,.6); font-size:10px;
        text-transform:uppercase; letter-spacing:.5px; margin-top:2px; }
      .bc-world .bc-label:first-child { margin-top:0; }
      .bc-world input { width:100%; box-sizing:border-box; background:rgba(255,255,255,.08);
        border:1px solid rgba(255,255,255,.2); border-radius:5px; color:#fff;
        padding:4px 6px; font:inherit; }
      .bc-world .bc-views { display:flex; gap:4px; }
      .bc-world .bc-view { flex:1; padding:4px 0; border-radius:5px; border:1px solid rgba(255,255,255,.2);
        background:rgba(255,255,255,.06); color:#fff; cursor:pointer; font:inherit; }
      .bc-world .bc-view.on { border-color:#fff; background:rgba(255,255,255,.22); }
      .bc-world .bc-pvp-row { display:flex; align-items:center; gap:6px; font-size:11px; color:rgba(255,255,255,.85); cursor:pointer; }
      .bc-world .bc-pvp-row input { width:auto; margin:0; }
      .bc-world .bc-badge { font-size:10px; color:#ffb0a8; }
      .bc-world .bc-badge.cloud { color:#9be7ff; }
      .bc-world .bc-acct { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:11px; }
      .bc-world .bc-acct-who { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#9be7ff; font-weight:700; }
      .bc-world .bc-acct-who.dim { color:rgba(255,255,255,.55); font-weight:600; white-space:normal; }
      .bc-world .bc-acct-btn { flex:none; border:1px solid rgba(255,255,255,.25); background:rgba(110,231,255,.2); color:#fff;
        border-radius:5px; cursor:pointer; font:700 10px inherit; padding:3px 8px; }
      .bc-world .bc-new { padding:5px 0; border-radius:5px; border:1px solid rgba(255,255,255,.25);
        background:rgba(255,90,80,.25); color:#fff; cursor:pointer; font:700 12px inherit; }
      .bc-world .bc-worlds-list { display:flex; flex-direction:column; gap:3px;
        max-height:150px; overflow-y:auto; }
      .bc-world .bc-world-row { display:flex; align-items:center; gap:4px;
        border-radius:5px; padding:3px 5px; background:rgba(255,255,255,.05); font-size:11px; }
      .bc-world .bc-world-row.on { background:rgba(110,231,255,.16); }
      .bc-world .bc-world-name { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .bc-world .bc-world-sub { display:block; color:rgba(255,255,255,.5); font-size:9px; overflow:hidden; text-overflow:ellipsis; }
      .bc-world .bc-load, .bc-world .bc-del { border:none; border-radius:4px; cursor:pointer;
        font:700 10px inherit; padding:2px 6px; color:#fff; background:rgba(255,255,255,.14); }
      .bc-world .bc-del { padding:2px 7px; background:rgba(255,90,80,.3); }
      .bc-world .bc-world-empty { color:rgba(255,255,255,.45); font-size:11px; }
      .bc-world .bc-backup { display:flex; gap:4px; }
      .bc-world .bc-backup button { flex:1; padding:4px 0; border-radius:5px;
        border:1px solid rgba(255,255,255,.2); background:rgba(255,255,255,.06);
        color:#fff; cursor:pointer; font:inherit; }
    </style>
    <div class="bc-world">
      <div class="bc-acct"></div>
      <button class="bc-new">New World…</button>
      <div class="bc-label">View distance</div>
      <div class="bc-views">${views}</div>
      <div class="bc-label">Your worlds</div>
      <div class="bc-worlds-list"></div>
      <div class="bc-backup">
        <button class="bc-export">Export</button>
        <button class="bc-import">Import</button>
      </div>
      <input class="bc-import-file" type="file" accept="application/json" hidden />
    </div>`;
}

/** A small panel — top-right, clear of everything else — for playing with
 *  other people: a display name, a server address (from someone running
 *  server/blockcraft-server.mjs), a Connect/Disconnect toggle, and the list
 *  of who else is currently on. bindMultiplayerPanel() wires it up. */
function multiplayerHtml() {
  return `
    <style>
      .bc-mp { position:absolute; right:16px; top:64px; pointer-events:auto; max-height:calc(100vh - 80px); overflow-y:auto;
        background:rgba(10,14,24,.6); border:1px solid rgba(255,255,255,.15);
        border-radius:8px; padding:8px; display:flex; flex-direction:column; gap:6px;
        font:600 12px system-ui; color:#fff; width:180px; }
      .bc-mp .bc-label { color:rgba(255,255,255,.6); font-size:10px;
        text-transform:uppercase; letter-spacing:.5px; margin-top:2px; }
      .bc-mp .bc-label:first-child { margin-top:0; }
      .bc-mp input { width:100%; box-sizing:border-box; background:rgba(255,255,255,.08);
        border:1px solid rgba(255,255,255,.2); border-radius:5px; color:#fff;
        padding:4px 6px; font:inherit; }
      .bc-mp .bc-skin-row { display:flex; gap:8px; align-items:flex-start; }
      .bc-mp .bc-skin-preview { width:32px; height:64px; flex:none; image-rendering:pixelated;
        background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.15); border-radius:4px; }
      .bc-mp .bc-skin-btns { display:flex; flex-direction:column; gap:4px; flex:1; min-width:0; }
      .bc-mp .bc-skin-btns button { padding:4px 0; border-radius:5px; border:1px solid rgba(255,255,255,.25);
        background:rgba(255,255,255,.1); color:#fff; cursor:pointer; font:700 11px inherit; }
      .bc-mp .bc-skin-hint { font-size:10px; line-height:1.3; color:rgba(255,255,255,.5); }
      .bc-mp .bc-pvp-join { padding:6px 0; border-radius:5px; border:1px solid rgba(255,120,110,.6);
        background:rgba(255,90,80,.28); color:#fff; cursor:pointer; font:800 12px inherit; }
      .bc-mp .bc-net-row { display:flex; gap:4px; }
      .bc-mp .bc-bots-row { display:flex; flex-direction:column; gap:3px; font-size:11px; }
      .bc-mp .bc-bots-row[hidden], .bc-mp .bc-level-row[hidden] { display:none; }
      .bc-mp .bc-bots-top { display:flex; justify-content:space-between; color:rgba(255,255,255,.8); }
      .bc-mp .bc-bots-out { font-weight:800; color:#ffd83f; }
      .bc-mp .bc-bots { width:100%; accent-color:#ffd83f; margin:0; }
      .bc-mp .bc-bots-note { font-size:10px; color:rgba(255,180,90,.9); min-height:0; }
      .bc-mp .bc-level-row { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:11px; }
      .bc-mp .bc-level-row label { color:rgba(255,255,255,.8); }
      .bc-mp .bc-level { background:rgba(255,255,255,.1); color:#fff; border:1px solid rgba(255,255,255,.25);
        border-radius:5px; padding:3px 6px; font:600 11px inherit; }
      .bc-mp .bc-level option { color:#000; }
      .bc-mp .bc-list-row { display:flex; align-items:center; gap:6px; font-size:11px; color:rgba(255,255,255,.8); cursor:pointer; }
      .bc-mp .bc-list-row input { width:auto; margin:0; }
      .bc-mp .bc-srv-head { display:flex; align-items:center; justify-content:space-between; }
      .bc-mp .bc-srv-refresh { border:none; background:rgba(255,255,255,.14); color:#fff; border-radius:4px;
        cursor:pointer; font:700 12px inherit; padding:0 6px; }
      .bc-mp .bc-srv-list { display:flex; flex-direction:column; gap:3px; max-height:104px; overflow-y:auto; }
      .bc-mp .bc-srv { display:flex; align-items:center; gap:6px; font-size:11px; padding:3px 4px;
        background:rgba(255,255,255,.06); border-radius:5px; }
      .bc-mp .bc-srv-name { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .bc-mp .bc-srv-count { color:rgba(255,255,255,.6); font-size:10px; }
      .bc-mp .bc-srv button { border:1px solid rgba(255,255,255,.25); background:rgba(110,231,255,.22); color:#fff;
        border-radius:4px; cursor:pointer; font:700 10px inherit; padding:2px 7px; }
      .bc-mp .bc-srv-note { font-size:10px; color:rgba(255,255,255,.5); }
      .bc-mp .bc-net-row button { flex:1; padding:5px 0; border-radius:5px; border:1px solid rgba(255,255,255,.25);
        background:rgba(110,231,255,.22); color:#fff; cursor:pointer; font:700 12px inherit; }
      .bc-mp .bc-connect.on, .bc-mp .bc-host.on { background:rgba(255,90,80,.25); }
      .bc-mp button:disabled { opacity:.35; cursor:default; }
      .bc-mp .bc-host-code { display:flex; align-items:center; gap:6px; font-size:11px;
        background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.15); border-radius:5px; padding:5px 7px; }
      .bc-mp .bc-host-code code { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#6ee7ff; }
      .bc-mp .bc-copy-code { border:none; border-radius:4px; padding:2px 7px; font:700 10px inherit;
        color:#fff; background:rgba(255,255,255,.14); cursor:pointer; }
      .bc-mp .bc-mp-status { font-size:11px; color:rgba(255,255,255,.7); }
      .bc-mp .bc-mp-players { display:flex; flex-direction:column; gap:3px; max-height:110px; overflow-y:auto; }
      .bc-mp-player { display:flex; align-items:center; gap:5px; font-size:11px;
        overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .bc-mp-dot { width:8px; height:8px; border-radius:50%; flex:none; }
      .bc-mp-score { margin-left:auto; color:rgba(255,255,255,.65); font-size:10px; }
      .bc-mp .bc-mp-chat { display:flex; flex-direction:column; gap:2px; max-height:96px;
        overflow-y:auto; font-size:11px; line-height:1.35; }
      .bc-mp-msg { overflow-wrap:anywhere; }
      .bc-mp-msg b { color:rgba(255,255,255,.85); }
      .bc-mp-msg.self b { color:#6ee7ff; }
      .bc-mp .bc-chat-row { display:flex; gap:4px; }
      .bc-mp .bc-chat-row input { flex:1; min-width:0; }
      .bc-mp .bc-chat-send { padding:4px 10px; border-radius:5px; border:1px solid rgba(255,255,255,.2);
        background:rgba(255,255,255,.08); color:#fff; cursor:pointer; font:inherit; }
    </style>
    <div class="bc-mp">
      <div class="bc-label">Your name</div>
      <input class="bc-name-input" type="text" placeholder="Player" maxlength="16" />
      <div class="bc-label">Skin</div>
      <div class="bc-skin-row">
        <canvas class="bc-skin-preview" width="48" height="96"></canvas>
        <div class="bc-skin-btns">
          <button class="bc-skin-import">Import skin…</button>
          <button class="bc-skin-reset">Reset</button>
          <span class="bc-skin-hint">A 64×64 Minecraft skin PNG. Drop one here too.</span>
        </div>
      </div>
      <input class="bc-skin-file" type="file" accept="image/png" hidden />
      <div class="bc-label">Server address or host code</div>
      <input class="bc-server-input" type="text" placeholder="ws://host:7443 or a code" maxlength="80" />
      ${pvpUrl() ? '<button class="bc-pvp-join">⚔ Join PvP Arena</button>' : ''}
      <div class="bc-net-row">
        <button class="bc-connect">Connect</button>
        <button class="bc-host">Host</button>
      </div>
      ${registryUrl() ? '<label class="bc-list-row"><input type="checkbox" class="bc-list-public" /> List my hosted game publicly</label>' : ''}
      <div class="bc-bots-row" hidden>
        <div class="bc-bots-top"><label>Bots to fight</label><output class="bc-bots-out">3</output></div>
        <input type="range" class="bc-bots" min="0" max="${MAX_BOTS_CHOICE}" step="1" value="3" />
        <div class="bc-bots-note"></div>
      </div>
      <div class="bc-level-row" hidden>
        <label>AI level</label>
        <select class="bc-level">${AI_LEVELS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      </div>
      <div class="bc-host-code" hidden><code></code><button class="bc-copy-code">Copy</button></div>
      ${registryUrl() ? '<div class="bc-label bc-srv-head">Public servers <button class="bc-srv-refresh" title="Refresh">↻</button></div><div class="bc-srv-list"></div>' : ''}
      <div class="bc-mp-status">Offline — playing solo</div>
      <div class="bc-mp-players"></div>
      <div class="bc-label">Chat</div>
      <div class="bc-mp-chat"></div>
      <div class="bc-chat-row">
        <input class="bc-chat-input" type="text" placeholder="Say something…" maxlength="140" />
        <button class="bc-chat-send">Send</button>
      </div>
    </div>`;
}

/** The centre prompt shown before the player has actually committed to a
 *  world or a server — sits between the World panel (left) and Multiplayer
 *  panel (right) without covering either, so picking a world/server and
 *  hitting Play all happen on the one screen. Removed by beginPlay(). */
function landingHtml() {
  return `
    <style>
      .bc-landing { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
        pointer-events:auto; background:rgba(10,14,24,.74); border:1px solid rgba(255,255,255,.18);
        border-radius:14px; padding:22px 28px; text-align:center; width:min(320px, 80vw);
        box-shadow:0 20px 60px rgba(0,0,0,.5); }
      .bc-landing h2 { margin:0 0 6px; font:800 22px system-ui; color:#fff; letter-spacing:-.5px; }
      .bc-landing p { margin:0 0 16px; font:600 13px system-ui; color:rgba(255,255,255,.7); line-height:1.5; }
      .bc-landing .bc-play-solo { padding:11px 30px; border-radius:9px; border:1px solid rgba(255,255,255,.3);
        background:#6ee7ff; color:#04121a; cursor:pointer; font:800 14px system-ui; }
      .bc-landing .bc-play-solo:hover { filter:brightness(1.08); }
    </style>
    <div class="bc-landing">
      <h2>Blockcraft</h2>
      <p>Pick or start a world on the left, or connect to a server on the right — or just hit Play to jump straight into your last world.</p>
      <button class="bc-play-solo">&#9654; Play</button>
    </div>`;
}

/** A drag-to-move virtual joystick: the knob follows the finger, clamped to
 *  a fixed radius, reporting -1..1 on each axis (+y is "forward", matching
 *  Input's axisY convention) via `onChange`. */
function bindStick(base, knob, onChange) {
  let id = null;
  const R = 34;
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    onChange(dx / R, -dy / R);
  };
  const end = () => { id = null; knob.style.transform = ''; onChange(0, 0); };
  base.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (id !== null) return;   // a second finger landing here while one is tracked is ignored, not passed through
    id = e.pointerId;
    base.setPointerCapture(id);
    move(e);
  });
  base.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    e.stopPropagation();
    move(e);
  });
  base.addEventListener('pointerup', (e) => { if (e.pointerId === id) { e.stopPropagation(); end(); } });
  base.addEventListener('pointercancel', (e) => { if (e.pointerId === id) { e.stopPropagation(); end(); } });
}

/** A drag-anywhere look pad: accumulates the finger's frame-to-frame movement
 *  into `look.x`/`look.y`, the same shape as a locked mouse's delta — the
 *  game consumes and zeroes it each frame in look(). */
function bindLook(zone, look) {
  let id = null;
  let lx = 0;
  let ly = 0;
  zone.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (id !== null) return;   // a second finger landing here while one is tracked is ignored, not passed through
    id = e.pointerId;
    lx = e.clientX; ly = e.clientY;
    zone.setPointerCapture(id);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    look.x += e.clientX - lx;
    look.y += e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    e.stopPropagation();
  });
  const end = (e) => { if (e.pointerId === id) { id = null; e.stopPropagation(); } };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}

const SWATCH = {
  1: '#6bbf3a', 3: '#8c8c96', 4: '#ecdfab', 5: '#6e4a2a', 6: '#3f9a2a',
  8: '#bd8f56', 9: '#a94a3a', 10: '#87878f', 11: '#cdeaf5',
  17: '#ffd35a', 18: '#b8e6ff', 19: '#d9352b', 20: '#2f5fd8', 21: '#f2c92b', 22: '#3fae3a', 23: '#8b6a3a', 24: '#3b3b42',
  2: '#8b6239', 7: '#2e72e6', 12: '#ffd83f', 13: '#f6faff', 14: '#1a1526', 15: '#2a2a30', 16: '#8c8c96',
};
