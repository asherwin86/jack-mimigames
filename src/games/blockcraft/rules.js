/**
 * Blockcraft's world settings: the game mode, the difficulty and the type of world, chosen when a world is made and saved with
 * it. Pure data and small functions (no THREE, no DOM), so they can be checked on their own (scripts/check-blockcraft-rules.mjs).
 *
 *   mode        survival  hearts, blocks come from digging and are used up, no flying
 *               creative  every block free, flying, instant breaking, no damage
 *               hardcore  survival on Hard with one life: when you die the world is over
 *   difficulty  peaceful  nothing hostile; hearts come back quickly
 *               easy / normal / hard  hostile fighters (the same AI bots the PvP arena uses) at three strengths
 *   type        normal | amplified (tall, steep mountains) | superflat | debug (every block laid out in a grid)
 */
export const GAME_MODES = [
  { id: 'survival', name: 'Survival', blurb: 'Dig for blocks and build with them. You have hearts, so watch the falls, the water and the fighters.' },
  { id: 'creative', name: 'Creative', blurb: 'Every block is free. Fly, break anything in one hit, take no damage.' },
  { id: 'hardcore', name: 'Hardcore', blurb: 'Survival on Hard with one life. When you die, the world is over.' },
];

export const DIFFICULTIES = [
  { id: 'peaceful', name: 'Peaceful', blurb: 'Nothing hostile. Hearts come back quickly.', bots: 0, level: null, regen: 3 },
  { id: 'easy', name: 'Easy', blurb: 'A couple of slow fighters wander the world.', bots: 2, level: 'easy', regen: 1 },
  { id: 'normal', name: 'Normal', blurb: 'More fighters, and they hit harder.', bots: 4, level: 'medium', regen: 1 },
  { id: 'hard', name: 'Hard', blurb: 'Many fighters that are quick and accurate.', bots: 6, level: 'hard', regen: 0.75 },
];

export const WORLD_TYPES = [
  { id: 'normal', name: 'Normal', blurb: 'Hills, sea, caves, ores and trees.' },
  { id: 'amplified', name: 'Amplified', blurb: 'The same world stretched tall: steep mountains up to ninety blocks.' },
  { id: 'superflat', name: 'Superflat', blurb: 'A flat plain with no trees or caves. Good for building.' },
  { id: 'debug', name: 'Debug', blurb: 'Every block in a grid floating in the void, so you can see them all.' },
];

export const DEFAULT_SETTINGS = Object.freeze({ mode: 'creative', difficulty: 'normal', type: 'normal' });   // what a world made before this screen existed is

const ids = (list) => list.map((x) => x.id);

/** Turns whatever was saved (or typed) into valid settings. Hardcore is always Hard. Anything unknown becomes the default. */
export function cleanSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const mode = ids(GAME_MODES).includes(r.mode) ? r.mode : DEFAULT_SETTINGS.mode;
  let difficulty = ids(DIFFICULTIES).includes(r.difficulty) ? r.difficulty : DEFAULT_SETTINGS.difficulty;
  const type = ids(WORLD_TYPES).includes(r.type) ? r.type : DEFAULT_SETTINGS.type;
  if (mode === 'hardcore') difficulty = 'hard';
  return { mode, difficulty, type };
}

/** How tall the world is: Amplified needs room for its mountains, everything else keeps the original height. */
export const WORLD_HEIGHT = Object.freeze({ normal: 40, amplified: 96, superflat: 40, debug: 40 });
export const heightOfType = (type) => WORLD_HEIGHT[type] ?? 40;

/** What the settings mean for how the world plays. */
export function rulesFor(settings) {
  const s = cleanSettings(settings);
  const d = DIFFICULTIES.find((x) => x.id === s.difficulty);
  const survival = s.mode !== 'creative';
  return {
    mode: s.mode,
    difficulty: s.difficulty,
    type: s.type,
    survival,
    creative: !survival,
    hardcore: s.mode === 'hardcore',
    infiniteBlocks: !survival,       // placing never uses anything up and every block is in the palette
    instantBreak: !survival,
    canFly: !survival,
    takesDamage: survival,
    breaksBedrock: !survival,
    hostileBots: survival ? d.bots : 0,
    botLevel: d.level,
    regenScale: d.regen,
    permadeath: s.mode === 'hardcore',
  };
}

/** A short line for the world list: "Survival · Hard · Amplified". */
export function describeSettings(settings) {
  const s = cleanSettings(settings);
  const name = (list, id) => list.find((x) => x.id === id).name;
  return [name(GAME_MODES, s.mode), s.mode === 'creative' ? null : name(DIFFICULTIES, s.difficulty), s.type === 'normal' ? null : name(WORLD_TYPES, s.type)].filter(Boolean).join(' · ');
}
