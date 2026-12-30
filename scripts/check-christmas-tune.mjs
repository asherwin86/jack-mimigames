/** Nyan Cat's Christmas bells: the notes, the sounds and the timing.   node scripts/check-christmas-tune.mjs */
import { SCORE, STEP, CAT, CHORUS, BELL_PITCH, PLUCK_PITCH, makeSounds, ChristmasTune } from '../src/engine/ChristmasTune.js';
import { Audio } from '../src/engine/Audio.js';
import { fakeAudio } from './lib/fake-audio.mjs';

let failed = 0;
const check = (label, ok, note = '') => { if (!ok) failed++; console.log(`${ok ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  ${label}${note ? `  ${note}` : ''}`); };
const lead = (step) => SCORE[step]?.filter((e) => e.sound === 'bell').sort((a, b) => b.gain - a.gain)[0];

// --- the notes ---------------------------------------------------------------
const everyday = [];
const cat = new Audio();
cat.tone = (freq) => everyday.push(Math.round(12 * Math.log2(freq / 523.25)));
cat.noise = () => {};
cat.meow();
check('it starts with the cat\'s own eight notes', everyday.length === 8 && everyday.every((n, i) => CAT[i] === n && lead(i).note === n), CAT.join(' '));
const NAMES = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G' };
const LENGTHS = { 1: '.', 2: '', 3: '~', 4: '-', 8: '=' };   // eighth, quarter, dotted quarter, half, whole
const written = CHORUS.map((bar) => bar.map(([at, n], i) => NAMES[n] + LENGTHS[(bar[i + 1]?.[0] ?? 8) - at]).join('')).join(' ');
check('then the chorus of Jingle Bells, note for note', written === 'EEE- EEE- EGC~D. E= FFF~F. FEEE.E. EDDE D-G- EEE- EEE- EGC~D. E= FFF~F. FEEE.E. GGFD C=', written);
check('and those are the notes it rings', CHORUS.every((bar, b) => bar.every(([at, n]) => { const e = lead(32 + b * 8 + at); return e.note === n && e.gain > 0.8; })));
check('the whole tune is 20 bars with a sleigh bell shaking on every step', SCORE.length === 160 && SCORE.every((l) => l.filter((e) => e.sound === 'sleigh').length === 1), `${(SCORE.length * STEP).toFixed(1)} s`);
check('no note is out of a bell\'s reach', SCORE.flat().every((e) => Number.isFinite(e.note) && e.note >= -20 && e.note <= 14 && e.gain > 0 && e.gain <= 1.1));

// --- the sounds --------------------------------------------------------------
const strength = (data, rate, freq) => { let re = 0; let im = 0; const n = Math.floor(rate * 0.2); for (let i = 0; i < n; i++) { const w = (2 * Math.PI * freq * i) / rate; re += data[i] * Math.cos(w); im += data[i] * Math.sin(w); } return Math.hypot(re, im); };
for (const rate of [22050, 44100, 48000, 96000]) {
  const s = makeSounds(rate);
  const all = Object.values(s);
  check(`the four sounds are clean at ${rate} Hz`, all.every((d) => d.every(Number.isFinite) && Math.abs(d.reduce((m, v) => Math.max(m, Math.abs(v)), 0) - 1) < 1e-3 && Math.abs(d[d.length - 1]) < 1e-3));
  const inTune = (d, f) => { const right = strength(d, rate, f); return right > 3 * strength(d, rate, f * 2 ** (1 / 12)) && right > 3 * strength(d, rate, f / 2 ** (1 / 12)); };
  check(`  and in tune`, inTune(s.bell, BELL_PITCH) && inTune(s.pluck, PLUCK_PITCH));
}

// --- the timing --------------------------------------------------------------
const audio = { muted: false, _ensure: () => ctx };
let ctx = fakeAudio();
let tune = new ChristmasTune(audio);
tune.tick(0.45);
const from = tune.nodes.ctx.currentTime;
for (let i = 0; i < 520; i++) { ctx.currentTime += 0.06; tune.lastTick = performance.now(); tune._pump(); }   // about 31 seconds: once round and on into the second time
const times = [...new Set(ctx.notes.map((n) => n.at.toFixed(4)))].map(Number);
check('it keeps perfect time, round the loop and on', times.length > 200 && times.every((t, i) => !i || Math.abs(t - times[i - 1] - STEP) < 1e-3), `${times.length} steps`);
check('no note is ever late', ctx.notes.every((n) => !n.late) && times[0] >= from);
const inFirst = ctx.notes.filter((n) => n.at < times[160] - 1e-6).length;
check('every note of the tune is played', inFirst === SCORE.flat().length, `${inFirst} notes`);
check('every bell is told when to stop', ctx.notes.filter((n) => n.buffer === audio.christmasSounds.bell).every((n) => n.until > n.at));
const soft = tune.nodes.master.gain.value;
tune.tick(1);
check('holding the cat is louder than the background', tune.nodes.master.gain.value > soft * 2, `${soft.toFixed(3)} -> ${tune.nodes.master.gain.value.toFixed(3)}`);
const { master } = tune.nodes;
tune.stop();
check('stopping fades it out', !tune.playing && master.gain.value === 0);
ctx.notes.length = 0;
tune.tick(0.45);
check('it starts again from the first ding', Math.abs(ctx.notes.find((n) => n.buffer === audio.christmasSounds.bell).playbackRate.value - 1) < 1e-9);
audio.muted = true; tune._pump();
check('muting stops it', !tune.playing);
tune.tick(0.45);
check('it stays quiet while muted', !tune.playing);
audio.muted = false; tune.tick(0.45); tune.lastTick -= 2000; tune._pump();
check('it stops when the menu stops drawing', !tune.playing);
ctx.state = 'suspended'; tune.tick(0.45);
check('it waits until the browser allows sound', !tune.playing);
ctx.state = 'running'; tune.tick(0.45);
check('and then starts', tune.playing);
tune.stop();
tune = new ChristmasTune(undefined); tune.tick(1); tune.stop();
check('no sound at all is fine too', !tune.playing);

console.log(failed ? `\n\x1b[31m${failed} check(s) failed.\x1b[0m` : '\n\x1b[32mAll Christmas tune checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
