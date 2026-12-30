/**
 * Nyan Cat's Christmas tune. While the Christmas theme is showing, the cat's own eight quick notes (Audio.meow) are rung
 * on bells, ding ding ding ding ding ding ding ding, and run into the chorus of "Jingle Bells", with sleigh bells shaking
 * all the way through.
 *
 * "Jingle Bells" was written in 1857, so it belongs to everyone. The bells themselves are worked out here when they are
 * first needed: like every other sound in the arcade there is no sound file. The notes (`SCORE`) and the four little
 * sounds (`makeSounds`) are plain data, so scripts/check-christmas-tune.mjs can check them without a browser.
 */
export const STEP = 0.14;                                  // an eighth note, in seconds
const BAR = 8;                                             // eighth notes in a bar
export const CAT = [0, 2, 4, 7, 4, 9, 7, 12];              // semitones above C
export const CAT_PHRASE = CAT.length * STEP;               // how long the eight dings take

/** The chorus, bar by bar: [the eighth note it starts on, semitones above C]. */
const JINGLE = [[0, 4], [2, 4], [4, 4]];
const ALL_THE = [[0, 4], [2, 7], [4, 0], [7, 2]];
const WAY = [[0, 4]];
const WHAT_FUN = [[0, 5], [2, 5], [4, 5], [7, 5]];
const TO_RIDE = [[0, 5], [2, 4], [4, 4], [6, 4], [7, 4]];
export const CHORUS = [
  JINGLE, JINGLE, ALL_THE, WAY, WHAT_FUN, TO_RIDE, [[0, 4], [2, 2], [4, 2], [6, 4]], [[0, 2], [4, 7]],
  JINGLE, JINGLE, ALL_THE, WAY, WHAT_FUN, TO_RIDE, [[0, 7], [2, 7], [4, 5], [6, 2]], [[0, 0]],
];
const CHORUS_CHORDS = 'CCCCFCDGCCCCFCGC';
const THIRD_ABOVE = { 0: 4, 2: 5, 4: 7, 5: 9, 7: 11 };     // a second bell joins in the second time round

/** What the plucked strings play under each chord, in semitones from middle C: the two bass notes, then the two on top. */
const CHORDS = {
  C: { bass: [-12, -17], top: [4, 7] },
  D: { bass: [-10, -15], top: [0, 6] },
  F: { bass: [-7, -12], top: [5, 9] },
  G: { bass: [-5, -10], top: [-1, 5] },
};
const SHAKE = [1, 0.4, 0.7, 0.4, 0.9, 0.4, 0.7, 0.4];      // the sleigh bells: ching-a-ching-a

/** Every note of the tune: SCORE[step] is a list of { sound, note, gain }. Bells also have `ring`, how long they sound before
 *  they are damped, and `again`, whether the same bell is struck next. */
export const SCORE = (() => {
  const steps = [];
  const add = (step, sound, note, gain, ring = 0) => (steps[step] ??= []).push({ sound, note, gain, ring });
  const bars = [
    // The cat's eight notes, four times, winding up to the chorus.
    ...[['C', 0], ['C', 0], ['F', -7], ['G', -5]].map(([chord, up]) => ({ chord, tune: CAT.map((n, i) => [i, n + up]), cat: true })),
    ...CHORUS.map((tune, i) => ({ chord: CHORUS_CHORDS[i], tune, second: i >= 8 })),
  ];
  bars.forEach(({ chord, tune, cat, second }, b) => {
    const at = b * BAR;
    tune.forEach(([start, note], i) => {
      const ring = ((tune[i + 1]?.[0] ?? BAR) - start) * STEP;
      const strong = start % 4 === 0 ? 1 : 0.86;
      add(at + start, 'bell', note, (cat ? 0.85 : 1) * strong, ring);
      add(at + start, 'bell', note - 12, 0.4 * strong, ring);
      if (second) add(at + start, 'bell', THIRD_ABOVE[note], 0.36 * strong, ring);
    });
    // Where the tune holds one long note, the cat's notes twinkle softly over it.
    if (tune.length === 1) CAT.forEach((n, i) => { if (i) add(at + i, 'bell', n, 0.24, STEP); });
    SHAKE.forEach((g, i) => add(at + i, 'sleigh', i % 2 ? -1 : 0, 1.05 * g));
    const { bass, top } = CHORDS[chord];
    add(at, 'pluck', bass[0], 0.6); add(at + 4, 'pluck', bass[1], 0.5);
    for (const i of [2, 6]) for (const n of top) add(at + i, 'pluck', n, 0.2);
    add(at, 'thump', 0, 0.55); add(at + 4, 'thump', 0, 0.4);
  });
  const bellAt = (step, note) => steps[step % steps.length].some((e) => e.sound === 'bell' && e.note === note);
  steps.forEach((list, step) => { for (const e of list) if (e.sound === 'bell') e.again = bellAt(step + Math.round(e.ring / STEP), e.note); });
  return steps;
})();

/** Adds a note that dies away: a pure tone at `freq`, down to a thousandth of its strength after `t60` seconds. */
function ringing(out, rate, freq, amp, t60, from = 0) {
  if (freq > rate * 0.45) return;
  const w = (2 * Math.PI * freq) / rate;
  const r = 10 ** (-3 / (t60 * rate));
  const k = 2 * r * Math.cos(w);
  let now = 0;
  let before = (-amp * Math.sin(w)) / r;
  for (let i = from; i < out.length; i++) { out[i] += now; const next = k * now - r * r * before; before = now; now = next; }
}

/** Scales a sound so its loudest point is 1, and fades the very end so it never clicks. */
function finish(out) {
  let peak = 1e-9;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const tail = Math.floor(out.length * 0.08);
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, (out.length - 1 - i) / tail) / peak;
  return out;
}

export const BELL_PITCH = 1046.5;    // the bell is made at this pitch (C6), the plucked string at middle C, and both are sped up or slowed down for other notes
export const PLUCK_PITCH = 261.63;

/** The four sounds of the tune as raw samples: { bell, sleigh, pluck, thump }. */
export function makeSounds(rate) {
  const blank = (seconds) => new Float32Array(Math.ceil(seconds * rate));

  // A small bell: the note itself (twice, a hair apart, which gives the shimmer) and the higher, quicker tones a struck
  // metal bar really makes.
  const bell = blank(1.6);
  for (const [ratio, amp, t60] of [[1, 1, 1.6], [1.0025, 0.3, 1.5], [2, 0.16, 0.9], [2.756, 0.3, 0.6], [5.404, 0.16, 0.24], [8.933, 0.07, 0.09]]) ringing(bell, rate, BELL_PITCH * ratio, amp, t60);

  // A shake of sleigh bells: a handful of tiny bells that do not quite land together. The same shake every time (its own small random numbers).
  const sleigh = blank(0.2);
  let seed = 1857;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 28; i++) ringing(sleigh, rate, 3600 + random() * 6800, 0.35 + random() * 0.65, 0.05 + random() * 0.12, Math.floor(random() * 0.02 * rate));

  // A plucked string for the oom-pah underneath, and a soft thump on the beat.
  const pluck = blank(0.8);
  for (const [n, amp, t60] of [[1, 1, 0.8], [2, 0.5, 0.55], [3, 0.26, 0.36], [4, 0.12, 0.24], [5, 0.06, 0.16]]) ringing(pluck, rate, PLUCK_PITCH * n, amp, t60);
  const thump = blank(0.2);
  let phase = 0;
  for (let i = 0; i < thump.length; i++) { const t = i / rate; phase += (2 * Math.PI * (48 + 95 * Math.exp(-t / 0.03))) / rate; thump[i] = Math.sin(phase) * Math.exp(-t / 0.045); }

  return { bell: finish(bell), sleigh: finish(sleigh), pluck: finish(pluck), thump: finish(thump) };
}

const LOUDNESS = 0.072;               // matched by ear-meter to the cat's everyday jingle at the same level
const AHEAD = 0.25;                  // seconds of notes lined up in advance, so a slow frame never makes it stumble

export class ChristmasTune {
  constructor(audio) {
    this.audio = audio;
    this.nodes = null;
    this.timer = null;
    this.level = 0;
    this.lastTick = 0;
    this.i = 0;                      // the next step to line up
    this.next = 0;                   // and when it is due
  }

  get playing() { return !!this.nodes; }

  /** Call every frame while the tune should be heard: `level` is 0.45 as background music, 1 while the cat is held. Starts from the first ding. */
  tick(level) {
    this.lastTick = performance.now();
    if (!this.nodes) this._start();
    if (!this.nodes || level === this.level) return;
    const { ctx, master } = this.nodes;
    master.gain.setTargetAtTime(level * LOUDNESS, ctx.currentTime, this.level ? 0.03 : 0.002);   // straight in at the start, a quick swell after that
    this.level = level;
  }

  /** Fades out; the next tick() starts again from the first ding. */
  stop() {
    clearInterval(this.timer);
    const n = this.nodes;
    this.nodes = null; this.timer = null; this.level = 0;
    if (!n) return;
    n.master.gain.cancelScheduledValues(n.ctx.currentTime);
    n.master.gain.setTargetAtTime(0, n.ctx.currentTime, 0.07);
    setTimeout(() => { try { n.master.disconnect(); n.echo.disconnect(); } catch { /* already gone */ } }, 700);
  }

  _start() {
    if (!this.audio || this.audio.muted) return;
    const ctx = this.audio._ensure?.();
    if (!ctx || ctx.state !== 'running') return;   // the browser has not allowed sound yet: the next frame tries again
    this.nodes = this._open(ctx);
    this.i = 0;
    this.next = ctx.currentTime + 0.03;
    this.timer = setInterval(() => this._pump(), 60);
    this._pump();
  }

  /** The way out: everything goes through `master`, and the bells through a quiet echo as well. */
  _open(ctx) {
    const master = ctx.createGain();
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.connect(ctx.destination);
    const echo = ctx.createDelay(1);
    echo.delayTime.value = STEP * 3;
    const again = ctx.createGain(); again.gain.value = 0.22;
    const wet = ctx.createGain(); wet.gain.value = 0.16;
    echo.connect(again); again.connect(echo);
    echo.connect(wet); wet.connect(master);

    this.audio.christmasSounds ??= Object.fromEntries(Object.entries(makeSounds(ctx.sampleRate)).map(([name, samples]) => {
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      return [name, buffer];
    }));
    return { ctx, master, echo, sounds: this.audio.christmasSounds };
  }

  _pump() {
    const n = this.nodes;
    if (!n) return;
    // Muted, or the menu has stopped drawing (another window is in front): fade out.
    if (this.audio.muted || performance.now() - this.lastTick > 1500) { this.stop(); return; }
    while (this.next < n.ctx.currentTime + AHEAD) {
      this._step(n, this.i, this.next);
      this.i = (this.i + 1) % SCORE.length;
      this.next += STEP;
    }
  }

  /** Lines up everything that sounds on one step of the tune, at time `t`. */
  _step({ ctx, master, echo, sounds }, i, t) {
    for (const { sound, note, gain, ring, again } of SCORE[i]) {
      const src = ctx.createBufferSource();
      src.buffer = sounds[sound];
      src.playbackRate.value = 2 ** (note / 12);
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(gain, t);
      src.connect(amp);
      amp.connect(master);
      src.start(t);
      if (sound === 'bell') {
        amp.connect(echo);
        // Damped as the next bell is struck, so the tune stays clear, and quickly when it is the same bell again: two rings
        // of one note can cancel each other out, and every ding should be as strong as the last.
        amp.gain.setTargetAtTime(0, t + ring - 0.02, again ? 0.012 : 0.15);
        src.stop(t + ring + 1);
      }
    }
  }
}
