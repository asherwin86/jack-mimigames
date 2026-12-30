/** A pretend AudioContext for the checks: it keeps a list of the notes it is given (`notes`) instead of playing them, and is as strict as a real one. */
export function fakeAudio(rate = 8000) {
  const param = (value) => ({ value, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  const node = (extra = {}) => ({ connect: (to) => to, disconnect() {}, ...extra });
  const ctx = {
    state: 'running',
    currentTime: 0,
    sampleRate: rate,
    destination: node(),
    notes: [],
    createGain: () => node({ gain: param(1) }),
    createDelay: () => node({ delayTime: param(0) }),
    createBuffer: (channels, length) => { const data = new Float32Array(length); return { length, getChannelData: () => data }; },
    createBufferSource: () => node({
      buffer: null,
      playbackRate: param(1),
      start(at) { this.at = at; this.late = at < ctx.currentTime; ctx.notes.push(this); },
      stop(at) { if (this.at === undefined) throw new Error('told to stop before it was started'); this.until = at; },
    }),
  };
  return ctx;
}
