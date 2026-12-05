/**
 * The remote-control relay for Corruption: a game opens a session, a controller on another device sends commands
 * to it and watches what it reports, with the safety rules (only known command kinds, wrong codes are limited, idle
 * sessions expire).
 *
 *   node scripts/check-corruption-relay.mjs
 */
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createCorruptRelay } = require('../hub-server/corruptRelay.js');

let failed = 0;
const ok = (c, m, d = '') => { if (!c) failed++; console.log((c ? '\x1b[32mok\x1b[0m   ' : '\x1b[31mFAIL\x1b[0m ') + m + (d ? ' ' + d : '')); };

let clock = 1_000_000;
const relay = createCorruptRelay({ now: () => clock });
const server = http.createServer((req, res) => {
  const m = req.url.match(/^\/api\/corrupt\/([a-z-]+)$/);
  if (m) relay.handle(req, res, m[1], req.headers['x-test-ip'] || '1.1.1.1');
  else { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/api/corrupt`;
const post = async (action, body, ip) => {
  const res = await fetch(`${base}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(ip ? { 'x-test-ip': ip } : {}) }, body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};

// open a session
const open = await post('open', {});
ok(open.ok && /^[A-HJ-NP-Z2-9]{6}$/.test(open.code) && open.token.length === 32, 'open gives a 6-letter code (no look-alike characters) and a private token', open.code);

// the controller sends commands, the game receives them in order
await post('down', { code: open.code, msg: { t: 'cmd', name: 'level', arg: 0.5 } });
await post('down', { code: open.code.toLowerCase(), msg: { t: 'eval', id: 'a1', code: '1+1' } });
const got = await post('host-poll', { code: open.code, token: open.token, since: 0, wait: 0 });
ok(got.msgs.length === 2 && got.msgs[0].msg.name === 'level' && got.msgs[1].msg.code === '1+1', 'the game receives the controller\'s commands in order (the code is not case sensitive)');
const again = await post('host-poll', { code: open.code, token: open.token, since: got.last, wait: 0 });
ok(again.msgs.length === 0, '...and only the new ones after that');

// a long poll wakes as soon as a command arrives
const waiting = post('host-poll', { code: open.code, token: open.token, since: got.last });
await new Promise((r) => setTimeout(r, 100));
await post('down', { code: open.code, msg: { t: 'ping' } });
const woke = await waiting;
ok(woke.msgs.length === 1 && woke.msgs[0].msg.t === 'ping', 'a waiting game is woken the moment a command arrives');

// the game reports back, the controller watches
await post('up', { code: open.code, token: open.token, msgs: [{ t: 'state', broken: 3 }, { t: 'log', line: 'hello' }] });
const seen = await post('watch', { code: open.code, since: 0, wait: 0 });
ok(seen.msgs.length === 2 && seen.msgs[0].msg.broken === 3 && seen.hostAlive === true, 'the controller sees what the game reported');
const waitingCtl = post('watch', { code: open.code, since: seen.last });
await new Promise((r) => setTimeout(r, 100));
await post('up', { code: open.code, token: open.token, msgs: [{ t: 'result', id: 'a1', ok: true, value: '2' }] });
const res = await waitingCtl;
ok(res.msgs.length === 1 && res.msgs[0].msg.value === '2', 'a waiting controller is woken when the game reports');

// the game's own reports must not make it miss the next command (a waiting poll stays waiting when something else happens)
const stay = post('host-poll', { code: open.code, token: open.token, since: woke.last });
await new Promise((r) => setTimeout(r, 80));
await post('up', { code: open.code, token: open.token, msgs: [{ t: 'state', broken: 9 }] });
await new Promise((r) => setTimeout(r, 80));
await post('down', { code: open.code, msg: { t: 'cmd', name: 'all' } });
const stayed = await Promise.race([stay, new Promise((r) => setTimeout(() => r(null), 1500))]);
ok(stayed && stayed.msgs.length === 1 && stayed.msgs[0].msg.name === 'all', 'a game that reports in while waiting still gets the next command');

// safety
const bad = await post('down', { code: open.code, msg: { t: 'steal-the-accounts' } });
ok(bad.status === 400, 'a command of an unknown kind is refused');
const noTok = await post('up', { code: open.code, token: 'nope', msgs: [{ t: 'state' }] });
ok(noTok.status === 403, 'only the game (with its token) can report or poll');
const huge = await post('down', { code: open.code, msg: { t: 'eval', code: 'x'.repeat(70000) } });
ok(huge.status === 413, 'a huge command is refused');
ok((await post('watch', { code: 'ZZZZZZ', since: 0, wait: 0 }, '9.9.9.9')).status === 404, 'a wrong code finds nothing');
let limited = 0;
for (let i = 0; i < 25; i++) if ((await post('down', { code: 'ABCDEF', msg: { t: 'ping' } }, '8.8.8.8')).status === 429) limited++;
ok(limited >= 3, 'guessing codes is rate limited', `${limited} refused`);
ok((await post('watch', { code: open.code, since: 0, wait: 0 }, '7.7.7.7')).ok, '...but a different device with the right code is not affected');

// sessions are capped, expire, and close
const extra = [];
for (let i = 0; i < 6; i++) extra.push(await post('open', {}));
ok(extra.some((e) => e.status === 503), 'the number of open sessions is capped');
clock += 120 * 1000;
relay.sweep();
ok(relay.sessions.size === 0, 'a game that stopped polling is dropped');
const gone = await post('down', { code: open.code, msg: { t: 'ping' } }, '6.6.6.6');
ok(gone.status === 404, '...and its code stops working');
const o2 = await post('open', {});
await post('close', { code: o2.code, token: o2.token });
ok((await post('down', { code: o2.code, msg: { t: 'ping' } }, '5.5.5.5')).status === 404, 'closing a session ends it');

server.close();
console.log(failed ? `\n\x1b[31m${failed} check(s) failed.\x1b[0m` : '\n\x1b[32mAll corruption relay checks passed.\x1b[0m');
process.exit(failed ? 1 : 0);
