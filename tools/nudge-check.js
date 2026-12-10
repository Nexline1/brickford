// nudge-check.js (T-089): the 7 p.m. reminder's decision, run by a scheduled GitHub Actions
// workflow in Nexline1/brickford-private (.github/workflows/nudge.yml), which vendors a copy of
// this file. The owner, 10 Dec 2026: "if before 7 p.m. I did not do my tasks for the day in
// Brickford ... the app should send me a notification". He chose: done = ANY lecture watched
// today (or the day sealed), and delivery through the ntfy app.
//
// It reads the synced state (syncPayload() in platform/js/app.js: {v, updatedAt, device,
// state: {studyDays, lessons, ...}, ledgers}) and prints ONE line of JSON:
//   {"send": false, "why": "..."}                        nothing to say
//   {"send": true, "title": "...", "message": "..."}     the workflow posts it to ntfy
// Silence must never mean "unknown": a missing, oversized or malformed file sends.
// No dependencies, any current Node. Changing it means updating tools/nudge-check.sha256 and
// the vendored copy in brickford-private (verify-nudge checks this side).
//   node tools/nudge-check.js <state.json> [--now=ISO] [--force]
"use strict";
const fs = require("fs");

const START_DATE = "2026-10-16";   // DAR.START_DATE; verify-nudge holds the two equal
const REST_DOW = 6;                // Saturday, as REST_DOW in app.js
const TZ = "Asia/Bahrain";         // the owner's day (UTC+3, no daylight saving)
const MAX_BYTES = 20 * 1024 * 1024;
const LINK = "https://nexline1.github.io/brickford/platform/";

// The Bahrain calendar date and hour of an instant.
function bahrain(now) {
  const p = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" })
    .formatToParts(now).forEach(x => { p[x.type] = x.value; });
  return { iso: p.year + "-" + p.month + "-" + p.day, hour: +p.hour, sat: p.weekday === "Sat" };
}

const isISO = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

function decide(raw, now, force) {
  const t = bahrain(now);
  // A run GitHub started so late that it is past midnight in Bahrain would judge the wrong day.
  if (!force && t.hour < 12) return { send: false, why: "late run (Bahrain " + t.iso + " " + t.hour + ":00), skipped" };
  if (!force && t.iso < START_DATE) return { send: false, why: "before the start" };
  if (!force && t.sat) return { send: false, why: "Saturday, a rest day" };
  const fail = why => ({ send: true, title: "Brickford: today isn't done yet",
    message: "Couldn't read your progress (" + why + "), so this is a reminder to check today's lectures.", why });
  if (raw == null) return fail("no progress file");
  if (raw.length > MAX_BYTES) return fail("progress file too big");
  let doc;
  try { doc = JSON.parse(raw); } catch (e) { return fail("progress file is not valid JSON"); }
  const st = doc && doc.state;
  if (!st || !Array.isArray(st.studyDays) || !st.studyDays.every(isISO) || (st.lessons && typeof st.lessons !== "object"))
    return fail("progress file has an unexpected shape");
  const watched = Object.values(st.lessons || {}).filter(l => l && l.doneAt && String(l.doneAt).slice(0, 10) === t.iso).length;
  const sealed = st.studyDays.includes(t.iso);
  if (!force && (watched > 0 || sealed)) return { send: false, why: watched + " lecture(s) watched, sealed: " + sealed };
  const synced = typeof doc.updatedAt === "string" ? bahrain(new Date(doc.updatedAt)).iso : null;
  const stale = !synced || synced < t.iso;
  if (force) return { send: true, title: "Brickford: test reminder", click: LINK, why: "forced",
    message: "Reminders are working. Today so far: " + watched + " lecture" + (watched === 1 ? "" : "s") + " watched, day " + (sealed ? "" : "not ") + "sealed. Last synced " + (synced || "never") + "." };
  let message = "No lecture watched today yet. Open Brickford and start today's first lecture.";
  if (stale) message += " (If you already studied, open Brickford so it syncs: last synced " + (synced || "never") + ".)";
  return { send: true, title: "Brickford: today isn't done yet", message, click: LINK, why: "not done" };
}

module.exports = { decide, bahrain, START_DATE };

if (require.main === module) {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith("--"));
  const nowArg = (args.find(a => a.startsWith("--now=")) || "").slice(6);
  const force = args.includes("--force");
  let raw = null;
  try { raw = file && fs.statSync(file).size > MAX_BYTES ? { length: MAX_BYTES + 1 } : fs.readFileSync(file, "utf8"); } catch (e) { raw = null; }
  const out = decide(raw, nowArg ? new Date(nowArg) : new Date(), force);
  if (out.send && !out.click) out.click = LINK;
  process.stdout.write(JSON.stringify(out) + "\n");
}
