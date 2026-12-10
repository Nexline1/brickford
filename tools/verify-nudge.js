// verify-nudge.js (T-089): the 7 p.m. reminder's decision (tools/nudge-check.js), on fixtures
// in the real synced shape, with fixed clocks. Also holds the script's start date equal to
// DAR.START_DATE, the payload shape equal to what syncPayload() in app.js writes, and the
// script's sha256 equal to tools/nudge-check.sha256 (the vendored copy in brickford-private
// carries the same hash; it is compared when the copy is deployed, not here).
//   node tools/verify-nudge.js
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
const { decide, START_DATE } = require("./nudge-check.js");

let fails = 0, n = 0;
const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? "  ok    " : "  FAIL  ") + name + (ok ? "" : " — " + info)); };

// The shape syncPayload() writes (platform/js/app.js): the fields the check reads live under state.
const app = fs.readFileSync(path.join(ROOT, "platform/js/app.js"), "utf8");
const sp = app.slice(app.indexOf("function syncPayload()"), app.indexOf("function syncPayload()") + 1800);
check("syncPayload() still puts studyDays and lessons under state, beside updatedAt",
  /\["lessons",[^\]]*"studyDays"/.test(sp) && /return \{ v: 1, updatedAt: [^}]*state: state/.test(sp), sp.slice(0, 200));

const ctx = { DAR: {} }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "platform/data/curriculum.js"), "utf8"), ctx);
check("nudge-check's START_DATE equals DAR.START_DATE (" + ctx.DAR.START_DATE + ")", START_DATE === ctx.DAR.START_DATE, START_DATE);

const hash = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "nudge-check.js"))).digest("hex");
const pinned = fs.readFileSync(path.join(__dirname, "nudge-check.sha256"), "utf8").trim();
check("nudge-check.js matches its pinned sha256 (update the pin and the brickford-private copy together)", hash === pinned, hash + " vs " + pinned);

const doc = (studyDays, lessons, updatedAt) => JSON.stringify({ v: 1, updatedAt: updatedAt || "2026-12-10T08:00:00.000Z", device: "d1",
  state: { lessons: lessons || {}, problems: {}, studyDays: studyDays || [], settings: { theme: "dark" } }, ledgers: {} });
const at = "2026-12-10T16:00:00Z";            // Thu 10 Dec, 19:00 in Bahrain
const D = (raw, now, force) => decide(raw, new Date(now || at), !!force);

check("nothing watched, not sealed: sends", D(doc([], { "a.0.1": { done: true, doneAt: "2026-12-09" } })).send === true, "");
check("one lecture watched today: silent", D(doc([], { "a.0.1": { done: true, doneAt: "2026-12-10" } })).send === false, "");
check("a doneAt with a time part still counts", D(doc([], { "a.0.1": { done: true, doneAt: "2026-12-10T09:12:00" } })).send === false, "");
check("day sealed, nothing watched: silent", D(doc(["2026-12-10"], {})).send === false, "");
check("Saturday: silent", D(doc([], {}), "2026-12-12T16:00:00Z").send === false, "");
check("before the start: silent", D(doc([], {}), "2026-10-15T16:00:00Z").send === false, "");
check("Bahrain's date, not UTC's: 22:30 UTC on Wed 9 Dec is Thu 10 Dec 01:30 there, a late run, skipped",
  /late run/.test(D(doc([], {}), "2026-12-09T22:30:00Z").why || ""), JSON.stringify(D(doc([], {}), "2026-12-09T22:30:00Z")));
check("15:59 UTC is 18:59 in Bahrain: judged", D(doc([], {}), "2026-12-10T15:59:00Z").send === true, "");
check("a lecture watched on the UTC date but not the Bahrain date does not count",
  D(doc([], { "a.0.1": { done: true, doneAt: "2026-12-09" } }), "2026-12-10T16:00:00Z").send === true, "");
check("missing file: sends (silence must not mean unknown)", D(null).send === true, "");
check("invalid JSON: sends", D("{not json").send === true, "");
check("studyDays at the top level only (the wrong shape): sends", D(JSON.stringify({ studyDays: ["2026-12-10"], lessons: {} })).send === true, "");
check("oversized file: sends", D({ length: 21 * 1024 * 1024 }).send === true, "");
const stale = D(doc([], {}, "2026-12-08T10:00:00.000Z"));
check("progress last synced before today: the message says to open Brickford so it syncs", stale.send && /last synced 2026-12-08/.test(stale.message), stale.message);
const fresh = D(doc([], {}, "2026-12-10T08:00:00.000Z"));
check("synced today: no sync hint", fresh.send && !/syncs/.test(fresh.message), fresh.message);
const forced = D(doc([], { "a.0.1": { done: true, doneAt: "2026-12-12" } }), "2026-12-12T16:00:00Z", true);
check("--force sends a test even on a Saturday with a lecture watched", forced.send && /test/.test(forced.title) && /1 lecture watched/.test(forced.message), JSON.stringify(forced));
check("every sent message is ASCII and under ntfy's 4096 bytes",
  [D(null), stale, fresh, forced].every(o => /^[\x20-\x7e]*$/.test(o.title + o.message) && Buffer.byteLength(o.message) < 4096), "");

console.log((fails ? "FAIL" : "PASS") + " — " + (n - fails) + " of " + n + " nudge checks");
process.exit(fails ? 1 : 0);
