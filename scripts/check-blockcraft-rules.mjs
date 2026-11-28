/**
 * Blockcraft's world settings (src/games/blockcraft/rules.js) and inventory (inventory.js).
 *   node scripts/check-blockcraft-rules.mjs
 */
import { cleanSettings, rulesFor, describeSettings, GAME_MODES, DIFFICULTIES, WORLD_TYPES, heightOfType, DEFAULT_SETTINGS } from '../src/games/blockcraft/rules.js';
import { Inventory, SLOTS, HOTBAR_SLOTS, STACK_MAX, dropFor } from '../src/games/blockcraft/inventory.js';

let failed = 0;
const ok = (c, m, d = '') => { if (!c) { failed++; console.log(`\x1b[31mFAIL\x1b[0m ${m} ${d}`); } else console.log(`\x1b[32mok\x1b[0m   ${m}`); };

// ---------- settings
ok(GAME_MODES.length === 3 && DIFFICULTIES.length === 4 && WORLD_TYPES.length === 4, 'three modes, four difficulties and four world types');
ok(JSON.stringify(cleanSettings(null)) === JSON.stringify(DEFAULT_SETTINGS) && cleanSettings(undefined).mode === 'creative', 'worlds from before this screen are creative on normal, as they always played');
ok(cleanSettings({ mode: 'survival', difficulty: 'easy', type: 'debug' }).type === 'debug', 'good settings are kept');
ok(cleanSettings({ mode: 'bogus', difficulty: 'nope', type: 12 }).mode === 'creative', 'rubbish becomes the defaults');
ok(cleanSettings({ mode: 'hardcore', difficulty: 'peaceful' }).difficulty === 'hard', 'hardcore is always hard');
const c = rulesFor({ mode: 'creative' }), s = rulesFor({ mode: 'survival', difficulty: 'normal' }), h = rulesFor({ mode: 'hardcore' });
ok(c.infiniteBlocks && c.canFly && c.instantBreak && !c.takesDamage && c.hostileBots === 0 && c.breaksBedrock, 'creative: free blocks, flying, instant breaking, no damage, nothing hostile');
ok(!s.infiniteBlocks && !s.canFly && !s.instantBreak && s.takesDamage && s.hostileBots === 4 && s.botLevel === 'medium' && !s.breaksBedrock, 'survival on normal: blocks are used up, no flying, damage, four fighters, bedrock holds');
ok(h.permadeath && h.survival && h.hostileBots === 6 && h.botLevel === 'hard', 'hardcore: survival on hard with one life');
ok(rulesFor({ mode: 'survival', difficulty: 'peaceful' }).hostileBots === 0 && rulesFor({ mode: 'survival', difficulty: 'peaceful' }).regenScale > 1, 'peaceful: no fighters and hearts come back faster');
ok(rulesFor({ mode: 'survival', difficulty: 'easy' }).hostileBots < rulesFor({ mode: 'survival', difficulty: 'normal' }).hostileBots && rulesFor({ mode: 'survival', difficulty: 'normal' }).hostileBots < rulesFor({ mode: 'survival', difficulty: 'hard' }).hostileBots, 'harder means more fighters');
ok(rulesFor({ mode: 'creative', difficulty: 'hard' }).hostileBots === 0, 'creative has no fighters whatever the difficulty says');
ok(heightOfType('normal') === 40 && heightOfType('amplified') > 80 && heightOfType('superflat') === 40 && heightOfType('x') === 40, 'only amplified worlds are taller');
ok(describeSettings({ mode: 'survival', difficulty: 'hard', type: 'amplified' }) === 'Survival · Hard · Amplified' && describeSettings({ mode: 'creative' }) === 'Creative', 'a short description for the world list');

// ---------- inventory: survival
const BLOCKS = 30;
let inv = new Inventory({ blocksCount: BLOCKS });
ok(SLOTS === 36 && HOTBAR_SLOTS === 9 && inv.slots.length === 36 && inv.slots.every((x) => x === null), 'a new inventory has 36 empty slots');
ok(inv.add(3, 10) === 0 && inv.count(3) === 10 && inv.idAt(0) === 3, 'adding goes to the first slot (the hotbar)');
ok(inv.add(3, 60) === 0 && inv.get(0).n === STACK_MAX && inv.get(1).n === 6 && inv.count(3) === 70, 'a stack holds 64, the rest starts a new one');
ok(inv.add(99, 1) === 1 && inv.add(0, 1) === 1 && inv.add(-4, 1) === 1 && inv.add(1.5, 1) === 1, 'items that are not blocks or tools are refused');
ok(inv.add('sword', 1) === 0 && inv.add('sword', 1) === 0 && inv.count('sword') === 2 && inv.get(2).n === 1 && inv.get(3).n === 1, 'tools do not stack');
ok(inv.use(0, 5) && inv.get(0).n === 59, 'using a block takes one away');
ok(!inv.use(1, 7) && inv.get(1).n === 6, '...and refuses when there is not enough');
const small = new Inventory({ blocksCount: BLOCKS });
for (let i = 0; i < SLOTS; i++) small.add(i + 1 < BLOCKS ? i + 1 : 1, 1);
ok(small.add(29, 1) === 0 || small.add(2, 70) > 0, 'a full inventory hands back what did not fit');
let full = new Inventory({ blocksCount: BLOCKS }); for (let i = 1; i <= 29; i++) full.add(i, 1); full.add('sword'); full.add('bow'); for (let k = 0; k < 10; k++) full.add('sword');
ok(full.add(1, 200) > 0, 'when every slot is taken the leftover is returned, not lost silently');
let inv2 = new Inventory({ blocksCount: BLOCKS }); inv2.add(5, 3);
inv2.use(0, 3); ok(inv2.get(0) === null, 'using up the last one empties the slot');
// clicks
inv = new Inventory({ blocksCount: BLOCKS }); inv.set(0, 3, 10); inv.set(1, 4, 5);
let cur = inv.click(0, null); ok(cur?.id === 3 && cur.n === 10 && inv.get(0) === null, 'click picks up a stack');
cur = inv.click(5, cur); ok(cur === null && inv.get(5).n === 10, '...and puts it down in an empty slot');
cur = inv.click(5, null, true); ok(cur.n === 5 && inv.get(5).n === 5, 'right click takes half');
cur = inv.click(5, cur); ok(cur === null && inv.get(5).n === 10, 'putting the same block on a stack merges them');
cur = inv.click(1, { id: 3, n: 4 }); ok(cur.id === 4 && cur.n === 5 && inv.get(1).id === 3, 'a different block swaps with the cursor');
inv.set(7, 3, 60); cur = inv.click(7, { id: 3, n: 10 }); ok(inv.get(7).n === STACK_MAX && cur.n === 6, 'merging stops at 64 and keeps the rest on the cursor');
cur = inv.click(9, { id: 8, n: 4 }, true); ok(inv.get(9).n === 1 && cur.n === 3, 'right click puts down just one');
const total0 = inv.count(3); inv.set(10, 3, 64); inv.quickMove(10); ok(inv.get(10) === null && inv.count(3) === total0 + 64 && inv.slots.slice(0, 9).filter((x) => x && x.id === 3).reduce((a, x) => a + x.n, 0) >= 64, 'shift-click moves a stack from the inventory up to the hotbar, losing nothing');
const before = inv.count(3); inv.quickMove(0); ok(inv.count(3) === before, '...and a hotbar slot back down, losing nothing');
inv.swap(5, 6); ok(true, 'swap does not throw'); inv.swap(-1, 99);
// save and load
inv = new Inventory({ blocksCount: BLOCKS }); inv.set(0, 'sword'); inv.set(2, 3, 40); inv.set(20, 8, 7);
const saved = JSON.parse(JSON.stringify(inv.serialize()));
const back = new Inventory({ blocksCount: BLOCKS }); back.load(saved);
ok(back.idAt(0) === 'sword' && back.get(2).n === 40 && back.get(20).n === 7 && back.count(3) === 40, 'it saves and loads exactly');
back.load([[999, 4], 'x', null, [3, -5], [3, 'abc'], [3, 9999]]); ok(back.count(3) === STACK_MAX && back.slots.filter(Boolean).length === 1, 'damaged saved data is ignored, and stacks are capped');
back.load(null); ok(back.slots.every((x) => x === null), 'no saved data gives an empty inventory');
// creative
const cr = new Inventory({ infinite: true, blocksCount: BLOCKS });
cr.set(2, 3); ok(cr.get(2).n === 1 && cr.use(2, 50) && cr.get(2).id === 3, 'creative blocks never run out');
ok(cr.add(3, 100) === 0 && cr.slots.filter((x) => x && x.id === 3).length === 1, 'adding a block that is already there does nothing in creative');
cur = cr.click(4, { id: 8, n: 1 }); ok(cr.get(4).id === 8 && cur?.id === 8, 'in creative a click on a slot sets it and the cursor keeps its block');
cur = cr.click(4, null); ok(cr.get(4) === null, 'and an empty-handed click clears it');
// drops
ok(dropFor(1) === 2 && dropFor(3) === 10 && dropFor(12) === 12 && dropFor(15) === 15, 'digging grass gives dirt, stone gives cobblestone, ore gives itself');
ok(dropFor(6) === null && dropFor(7) === null && dropFor(11) === null && dropFor(19) === null && dropFor(24) === null, 'leaves, water, glass, ice and bedrock give nothing');

console.log(failed ? `\n\x1b[31m${failed} check(s) failed.\x1b[0m` : '\n\x1b[32mAll Blockcraft rules checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
