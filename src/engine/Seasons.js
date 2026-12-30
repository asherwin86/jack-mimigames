/**
 * School holidays and the menu colours that go with them.
 *
 * The menu's sky normally cycles through a rainbow. During the school holidays
 * it flashes through every colour in the arcade's palette, one flat colour at a time, in a new random order each time the menu opens.
 *
 * The dates are Victoria's (Australia). They are just a list of date ranges
 * below, so it is easy to add another year or change the state. To preview it
 * on any day, add ?season=holidays to the address (?season=off turns it off).
 */

/** [first day, last day] inclusive, as local YYYY-MM-DD. Victorian school holidays. */
export const SCHOOL_HOLIDAYS = [
  ['2025-12-20', '2026-01-26'],
  ['2026-04-03', '2026-04-19'],
  ['2026-06-27', '2026-07-12'],
  ['2026-09-19', '2026-10-04'],
  ['2026-12-19', '2027-01-26'],
  ['2027-04-02', '2027-04-18'],
  ['2027-06-26', '2027-07-11'],
  ['2027-09-18', '2027-10-03'],
  ['2027-12-18', '2028-01-26'],
];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const isSchoolHoliday = (date) => { const day = iso(date); return SCHOOL_HOLIDAYS.some(([a, b]) => day >= a && day <= b); };

/** Christmas runs from 1 December to 6 January: the tree, the snow and the red, green and gold sky (see ui/Christmas.js). */
export function isChristmas(date = new Date(), override = null) {
  if (override === 'off') return false;
  if (override === 'christmas') return true;
  return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 6);
}

/**
 * Are the holiday colours on? The "Holiday colours" switch decides, except at Christmas: then they cannot be turned off, because it
 * is Christmas. (Adding ?season=off to the address still shows the ordinary look; the checks use it.)
 */
export const holidayColoursOn = (setting, date = new Date(), override = seasonOverride()) => Boolean(setting) || isChristmas(date, override);

/** What anyone who tries to turn it off is told. */
export const CHRISTMAS_STAYS = 'It is Christmas! The Christmas look stays on until 6 January.';

/** Red, green, deep gold and pine, changing slowly rather than flashing. */
export const CHRISTMAS_COLOURS = ['#c8102e', '#0b7a3b', '#b8860b', '#0f5c4a'];

/** Days left of the school holidays, counting today (1 on the last day), or null when it is not the holidays. */
export function holidayDaysLeft(date = new Date()) {
  const day = iso(date);
  const range = SCHOOL_HOLIDAYS.find(([a, b]) => day >= a && day <= b);
  if (!range) return null;
  const [y, m, d] = range[1].split('-').map(Number);
  const end = Date.UTC(y, m - 1, d);
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((end - today) / 86400000) + 1;
}

/** Text for the counter next to the FPS number: "Holidays: 9 days left", "Holidays: last day!" ... or null. */
export function eventLabel(date = new Date(), override = null) {
  if (override === 'off') return null;
  const n = holidayDaysLeft(date);
  if (n === null) return override === 'holidays' ? 'Holidays (preview)' : null;
  return n === 1 ? 'Holidays: last day!' : `Holidays: ${n} days left`;
}

/** The arcade's own colours (the same ones as PALETTE in utils.js): cyan, pink, lime, amber, violet, blue, red. */
export const ARCADE_COLOURS = ['#6ee7ff', '#ff6ea9', '#7bffb0', '#ffc861', '#b08cff', '#5b8cff', '#ff5f6d'];

/** Every arcade colour, in a fresh random order (so each visit blends them differently). */
export function randomPalette(rng = Math.random) {
  const out = ARCADE_COLOURS.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (c) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

/**
 * The single colour on screen `time` seconds in: each palette colour holds for `step` seconds, fading in over `fade`
 * seconds. Two changes a second: quick and lively, but kept under three flashes a second, the usual limit for safe flashing.
 */
export function flashColour(palette, time, step = 0.5, fade = 0.15) {
  const n = palette.length;
  const k = Math.floor(time / step);
  const f = Math.min(1, Math.max(0, (time - k * step) / fade));
  const from = hexToRgb(palette[(((k - 1) % n) + n) % n]);
  const to = hexToRgb(palette[((k % n) + n) % n]);
  return rgbToHex(from.map((v, i) => v + (to[i] - v) * f));
}

/**
 * The theme for a date, or null on an ordinary day: { id, label, palette: ['#rrggbb', ...] }.
 * `override` (from ?season=) forces the holiday colours ('holidays'; at Christmas the trees stay) or Christmas ('christmas'), or switches them off ('off').
 */
export function themeFor(date = new Date(), override = null, rng = Math.random) {
  if (override === 'off') return null;
  if (override !== 'holidays' && isChristmas(date, override)) return { id: 'christmas', label: 'Merry Christmas!', palette: CHRISTMAS_COLOURS.slice(), step: 6, fade: 2 };
  if (override === 'holidays' || isSchoolHoliday(date)) return { id: 'holidays', label: 'School holidays: new colours every visit!', palette: randomPalette(rng) };
  return null;
}

/** The ?season= value in the page address, if any. */
export function seasonOverride() {
  try { return new URLSearchParams(globalThis.location?.search ?? '').get('season'); } catch { return null; }
}
