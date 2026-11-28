/**
 * The player's inventory: 36 slots, the first nine are the hotbar. A slot is { id, n } or null. `id` is a block id (a number)
 * or a tool ('sword', 'bow'). In creative the inventory is "infinite": slots name what is there but never run out and show no
 * count; in survival blocks are stacked (up to 64) and used up. Pure logic, no DOM (scripts/check-blockcraft-rules.mjs).
 */
export const SLOTS = 36;
export const HOTBAR_SLOTS = 9;
export const STACK_MAX = 64;
const TOOLS = new Set(['sword', 'bow']);
const stackMax = (id) => (TOOLS.has(id) ? 1 : STACK_MAX);

const clone = (s) => (s ? { id: s.id, n: s.n } : null);
const validItem = (id, blocksCount) => TOOLS.has(id) || (Number.isInteger(id) && id > 0 && id < blocksCount);

export class Inventory {
  /** @param {{ infinite?: boolean, blocksCount?: number }} opts  blocksCount: how many block ids exist (anything outside is refused). */
  constructor({ infinite = false, blocksCount = 64 } = {}) {
    this.infinite = infinite;
    this.blocksCount = blocksCount;
    this.slots = Array.from({ length: SLOTS }, () => null);
  }

  get(i) { return this.slots[i] ?? null; }
  hotbar(i) { return this.slots[i] ?? null; }

  /** The item id in a slot, or null. */
  idAt(i) { return this.slots[i]?.id ?? null; }

  /** How many of a block (or tool) there are in total. */
  count(id) { return this.slots.reduce((a, s) => a + (s && s.id === id ? s.n : 0), 0); }

  /** Puts one specific item in a slot (creative: the palette; survival: starting kit). */
  set(i, id, n = 1) {
    if (i < 0 || i >= SLOTS) return false;
    if (id === null) { this.slots[i] = null; return true; }
    if (!validItem(id, this.blocksCount)) return false;
    this.slots[i] = { id, n: this.infinite ? 1 : Math.max(1, Math.min(stackMax(id), Math.floor(n))) };
    return true;
  }

  /** Adds items, filling stacks and then empty slots (hotbar first). Returns how many did not fit. */
  add(id, n = 1) {
    if (!validItem(id, this.blocksCount)) return n;
    let left = Math.floor(n);
    if (left <= 0) return 0;
    if (this.infinite) {   // already somewhere? fine. Otherwise the first free slot
      if (this.slots.some((s) => s && s.id === id)) return 0;
      const free = this.slots.findIndex((s) => !s);
      if (free >= 0) { this.slots[free] = { id, n: 1 }; return 0; }
      return left;
    }
    const max = stackMax(id);
    for (const s of this.slots) {
      if (left <= 0) break;
      if (s && s.id === id && s.n < max) { const put = Math.min(max - s.n, left); s.n += put; left -= put; }
    }
    for (let i = 0; i < SLOTS && left > 0; i++) {
      if (!this.slots[i]) { const put = Math.min(max, left); this.slots[i] = { id, n: put }; left -= put; }
    }
    return left;
  }

  /** Uses up `n` from a slot (survival). Returns false if there was not enough. Creative never runs out. */
  use(i, n = 1) {
    const s = this.slots[i];
    if (!s) return false;
    if (this.infinite) return true;
    if (s.n < n) return false;
    s.n -= n;
    if (s.n <= 0) this.slots[i] = null;
    return true;
  }

  /** Swaps two slots (a drag in the inventory screen). */
  swap(a, b) {
    if (a === b || a < 0 || b < 0 || a >= SLOTS || b >= SLOTS) return;
    [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]];
  }

  /**
   * A click on a slot while holding something on the cursor. `cursor` is { id, n } or null; returns the new cursor.
   * Left click: pick up, put down, merge, or swap. Right click: take half, or put down one.
   */
  click(i, cursor, right = false) {
    const s = this.slots[i];
    cursor = clone(cursor);
    if (this.infinite) {   // creative slots are labels: the cursor just sets or clears them
      if (cursor) { this.slots[i] = { id: cursor.id, n: 1 }; return cursor; }   // the cursor keeps its block, so several slots can be set in a row
      if (s) { this.slots[i] = null; return null; }
      return null;
    }
    if (!cursor) {
      if (!s) return null;
      if (right && s.n > 1) { const take = Math.ceil(s.n / 2); s.n -= take; return { id: s.id, n: take }; }
      this.slots[i] = null;
      return clone(s);
    }
    if (!s) {
      if (right && cursor.n > 1) { this.slots[i] = { id: cursor.id, n: 1 }; cursor.n -= 1; return cursor; }
      this.slots[i] = clone(cursor);
      return null;
    }
    if (s.id === cursor.id) {
      const max = stackMax(s.id);
      const put = right ? Math.min(1, max - s.n) : Math.min(cursor.n, max - s.n);
      s.n += put; cursor.n -= put;
      return cursor.n > 0 ? cursor : null;
    }
    this.slots[i] = clone(cursor);   // different items swap
    return s;
  }

  /** Shift-click: moves a slot's contents between the hotbar and the rest. */
  quickMove(i) {
    const s = this.slots[i];
    if (!s) return;
    const toHotbar = i >= HOTBAR_SLOTS;
    const [from, to] = toHotbar ? [HOTBAR_SLOTS, 0] : [0, HOTBAR_SLOTS];
    const range = (start, end) => Array.from({ length: end - start }, (_, k) => start + k);
    const targets = toHotbar ? range(0, HOTBAR_SLOTS) : range(HOTBAR_SLOTS, SLOTS);
    void from; void to;
    const max = stackMax(s.id);
    for (const t of targets) { const o = this.slots[t]; if (!this.infinite && o && o.id === s.id && o.n < max) { const put = Math.min(max - o.n, s.n); o.n += put; s.n -= put; if (s.n <= 0) break; } }
    if (s.n > 0) { const free = targets.find((t) => !this.slots[t]); if (free !== undefined) { this.slots[free] = { id: s.id, n: s.n }; s.n = 0; } }
    if (s.n <= 0) this.slots[i] = null;
  }

  /** Empties everything (a hardcore world's end, or a fresh start). */
  clear() { this.slots.fill(null); }

  serialize() { return this.slots.map((s) => (s ? [s.id, s.n] : 0)); }

  /** Loads what serialize() made, ignoring anything that is not a valid item. */
  load(data) {
    this.clear();
    if (!Array.isArray(data)) return;
    for (let i = 0; i < Math.min(SLOTS, data.length); i++) {
      const e = data[i];
      if (!Array.isArray(e) || !validItem(e[0], this.blocksCount)) continue;
      const n = Number(e[1]);
      if (Number.isFinite(n) && n >= 1) this.slots[i] = { id: e[0], n: this.infinite ? 1 : Math.min(stackMax(e[0]), Math.floor(n)) };
    }
  }
}

/**
 * What digging a block gives. Most blocks give themselves. Grass gives dirt, stone gives cobblestone, and some give nothing
 * (leaves, glass, ice, water and anything that cannot be broken). Ids are Blockcraft's block ids.
 */
export function dropFor(id) {
  switch (id) {
    case 1: return 2;            // grass -> dirt
    case 3: return 10;           // stone -> cobblestone
    case 6: case 7: case 11: case 19: return null;   // leaves, water, glass, ice
    case 24: return null;        // bedrock
    default: return id;
  }
}
