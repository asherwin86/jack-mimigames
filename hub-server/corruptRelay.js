/* Remote control for the Corruption game.
 *
 * Corruption (a bonus game in the arcade) runs a sealed copy of the arcade inside itself. This relay lets a second device
 * (a phone, a laptop) open a control page and drive that copy: press the corruption buttons and type code that runs inside the
 * copy, live.
 *
 * The relay is deliberately dumb and plain HTTP (long polling), so it works through the same tunnels as the rest of this server:
 *
 *   POST /api/corrupt/open       {}                              -> { code, token }     the game opens a session
 *   POST /api/corrupt/host-poll  { code, token, since }          -> { msgs, last }      the game waits for what the controller sent
 *   POST /api/corrupt/up         { code, token, msgs }           -> { ok }              the game sends state, console lines, results
 *   POST /api/corrupt/down       { code, msg }                   -> { ok }              the controller sends a command
 *   POST /api/corrupt/watch      { code, since }                 -> { msgs, last }      the controller waits for what the game sent
 *   POST /api/corrupt/close      { code, token }                 -> { ok }
 *
 * The code is the only key a controller needs, so it is random, it only lives while the game is open, a session that stops polling
 * is dropped, and wrong guesses are rate limited. A command can only ever reach the sealed copy: the game forwards nothing else.
 */
"use strict";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const MAX_SESSIONS = 5;
const MAX_BODY = 128 * 1024;
const MAX_MSG = 64 * 1024;
const BACKLOG = 300;
const POLL_MS = 15000;
const IDLE_MS = 90 * 1000;          // a game that has not polled for this long is gone
const DOWN_KINDS = new Set(["cmd", "eval", "reload", "ping"]);

function createCorruptRelay({ now = () => Date.now(), random = Math.random } = {}) {
  const sessions = new Map();         // code -> session
  const misses = new Map();           // ip -> { n, since }

  const sendJson = (res, status, body) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify(body));
  };

  function readJson(req) {
    return new Promise((resolve) => {
      let size = 0;
      const chunks = [];
      req.on("data", (c) => {
        size += c.length;
        if (size > MAX_BODY) { resolve(null); req.destroy(); return; }
        chunks.push(c);
      });
      req.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch { resolve(null); }
      });
      req.on("error", () => resolve(null));
    });
  }

  function newCode() {
    let code;
    do { code = Array.from({ length: CODE_LENGTH }, () => ALPHABET[Math.floor(random() * ALPHABET.length)]).join(""); } while (sessions.has(code));
    return code;
  }

  function token() {
    return Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16)).join("");
  }

  function sweep() {
    const t = now();
    for (const [code, s] of sessions) {
      if (t - s.hostSeen > IDLE_MS) { s.closed = true; wake(s); sessions.delete(code); }
    }
    for (const [ip, m] of misses) if (t - m.since > 60000) misses.delete(ip);
  }

  /** Wakes everyone waiting on a session so they re-check it. A waiter that finds nothing new for it stays waiting (it removes itself only when it finishes). */
  function wake(s) {
    for (const w of [...s.waiters]) w();
  }

  function lookup(code, ip) {
    sweep();
    const key = String(code || "").toUpperCase();
    const s = sessions.get(key);
    if (s) return s;
    const m = misses.get(ip) || { n: 0, since: now() };
    m.n += 1;
    misses.set(ip, m);
    return null;
  }

  const limited = (ip) => (misses.get(ip)?.n || 0) > 20;

  function waitFor(s, check, ms) {
    return new Promise((resolve) => {
      const first = check();
      if (first) { resolve(first); return; }
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const i = s.waiters.indexOf(retry);
        if (i >= 0) s.waiters.splice(i, 1);
        resolve(check() || { msgs: [], last: s.upSeq });
      };
      const retry = () => { if (check()) finish(); else if (s.closed) finish(); };
      s.waiters.push(retry);
      timer = setTimeout(finish, ms);
    });
  }

  const since = (list, n) => list.filter((m) => m.n > n);

  /** Handles one request. Returns true if the path was one of ours. */
  async function handle(req, res, action, ipOverride) {
    const ip = ipOverride || (req.socket && req.socket.remoteAddress) || "?";
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" });
      res.end();
      return true;
    }
    if (req.method !== "POST") { sendJson(res, 405, { ok: false, msg: "POST only." }); return true; }
    if (limited(ip)) { sendJson(res, 429, { ok: false, msg: "Too many wrong codes. Wait a minute." }); return true; }
    const body = await readJson(req);
    if (!body || typeof body !== "object") { sendJson(res, 400, { ok: false, msg: "Bad request." }); return true; }

    if (action === "open") {
      sweep();
      if (sessions.size >= MAX_SESSIONS) { sendJson(res, 503, { ok: false, msg: "Too many open sessions." }); return true; }
      const code = newCode();
      const s = { code, token: token(), hostSeen: now(), upSeq: 0, downSeq: 0, up: [], down: [], waiters: [], closed: false };
      sessions.set(code, s);
      sendJson(res, 200, { ok: true, code, token: s.token });
      return true;
    }

    const s = lookup(body.code, ip);
    if (!s) { sendJson(res, 404, { ok: false, msg: "No session with that code." }); return true; }

    const hostOk = () => typeof body.token === "string" && body.token === s.token;

    if (action === "host-poll") {
      if (!hostOk()) { sendJson(res, 403, { ok: false, msg: "Wrong token." }); return true; }
      s.hostSeen = now();
      const from = Number(body.since) || 0;
      const out = await waitFor(s, () => {
        const msgs = since(s.down, from);
        return msgs.length ? { msgs, last: s.downSeq } : null;
      }, body.wait === 0 ? 0 : POLL_MS);
      s.hostSeen = now();
      sendJson(res, 200, { ok: true, msgs: out.msgs, last: out.last ?? s.downSeq });
      return true;
    }

    if (action === "up") {
      if (!hostOk()) { sendJson(res, 403, { ok: false, msg: "Wrong token." }); return true; }
      s.hostSeen = now();
      const msgs = Array.isArray(body.msgs) ? body.msgs.slice(0, 50) : [];
      for (const m of msgs) {
        if (!m || typeof m !== "object") continue;
        if (JSON.stringify(m).length > MAX_MSG) continue;
        s.up.push({ n: ++s.upSeq, msg: m });
      }
      if (s.up.length > BACKLOG) s.up.splice(0, s.up.length - BACKLOG);
      wake(s);
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (action === "down") {
      const m = body.msg;
      if (!m || typeof m !== "object" || !DOWN_KINDS.has(m.t)) { sendJson(res, 400, { ok: false, msg: "Not a command." }); return true; }
      if (JSON.stringify(m).length > MAX_MSG) { sendJson(res, 413, { ok: false, msg: "Too big." }); return true; }
      s.down.push({ n: ++s.downSeq, msg: m });
      if (s.down.length > BACKLOG) s.down.splice(0, s.down.length - BACKLOG);
      wake(s);
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (action === "watch") {
      const from = Number(body.since) || 0;
      // The very first call also hands back the recent past, so a controller that joins late sees where things stand.
      const out = await waitFor(s, () => {
        const msgs = since(s.up, from);
        return msgs.length ? { msgs, last: s.upSeq } : null;
      }, body.wait === 0 ? 0 : POLL_MS);
      sendJson(res, 200, { ok: true, msgs: out.msgs, last: out.last ?? s.upSeq, hostAlive: now() - s.hostSeen < IDLE_MS, closed: s.closed });
      return true;
    }

    if (action === "close") {
      if (!hostOk()) { sendJson(res, 403, { ok: false, msg: "Wrong token." }); return true; }
      s.closed = true;
      wake(s);
      sessions.delete(s.code);
      sendJson(res, 200, { ok: true });
      return true;
    }

    sendJson(res, 404, { ok: false, msg: "Unknown action." });
    return true;
  }

  return { handle, sessions, sweep };
}

module.exports = { createCorruptRelay, CODE_LENGTH, DOWN_KINDS };
