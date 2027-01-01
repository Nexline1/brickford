// plan-lock.js (T-093): the plan's dates are locked. The owner, 1 Jan 2027, after ten resets: "Block me from
// resetting ever again in the future because I need to complete the lectures." CLAUDE.md holds the rule (no reset,
// and no override); this holds the dates. tools/plan-lock.json keeps every constant that moves the plan and a
// fingerprint of every study day's lectures; tools/verify-logic.js fails when the app disagrees with it, and
// app/test/plan_v3_test.dart holds the phone app's constants to it (verify-app holds its days to the website's).
//
//   node tools/plan-lock.js                         compares and prints what differs (exit 1 if anything does)
//   node tools/plan-lock.js --write --reason="..."  rewrites the lock. ONLY for a real bug in the date arithmetic,
//                                                   or lectures added after the last one. Never to move the plan.
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const FILE = path.join(__dirname, "plan-lock.json");
const CLOCK = "2027-01-03T12:00:00Z";   // v1's old days read "today"; a fixed clock and empty progress pin them

// Runs in the page (the app's __test hook, empty state): everything that decides which lecture falls on which day.
function facts() {
  const T = window.__brickfordTest, D = window.DAR, days = [];
  for (let d = 0; d < T.planDays(); d++) {
    const iso = T.dateForStudy(d);
    days.push(iso + " " + T.scheduledFor(iso).map(i => i.pseudo ? "~" + i.short : i.cid + "." + i.ui + "." + i.li + (i.spanN > 1 ? "#" + i.dayN + "/" + i.spanN : "")).join(" "));
  }
  return { START_DATE: D.START_DATE, REST_DOW: T.REST_DOW, PLAN_V2_FROM: T.PLAN_V2_FROM, V3_MATH_FROM: T.V3_MATH_FROM, PLAN_V3_FROM: T.PLAN_V3_FROM, V3_START: T.V3_START,
    CARRIED: T.CARRIED.date + " " + T.CARRIED.key, GATE_MONTHS: D.GATES.map(g => g.months).join("/"), PLAN_DAYS: T.planDays(),
    FINAL_DAY: T.dateForStudy(T.planDays() - 1), LAST_LECTURE: T.dateForStudy(T.planV3Last()), LECTURES: T.planProgress().of, days };
}
const seal = f => { const o = Object.assign({}, f, { DAYS_SHA256: crypto.createHash("sha256").update(f.days.join("\n")).digest("hex") }); delete o.days; return o; };
// What differs from the lock: [] when nothing does.
function diff(now) {
  const lock = JSON.parse(fs.readFileSync(FILE, "utf8")).plan;
  return [...new Set(Object.keys(lock).concat(Object.keys(now)))].filter(k => lock[k] !== now[k]).map(k => k + ": locked " + lock[k] + ", now " + now[k]);
}
module.exports = { facts, seal, diff, CLOCK, FILE };

if (require.main === module) (async () => {
  const { chromium } = require("playwright");
  const b = await chromium.launch(), ctx = await b.newContext({ timezoneId: "UTC" });
  await ctx.route(/^https?:/, r => r.abort());
  await ctx.clock.setFixedTime(new Date(CLOCK));
  const page = await ctx.newPage();
  await page.goto("file://" + path.join(__dirname, "../platform/index.html") + "#/__test");
  await page.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 15000 });
  const now = seal(await page.evaluate(facts));
  await b.close();
  const reason = (process.argv.find(a => a.startsWith("--reason=")) || "").slice(9).trim();
  if (process.argv.includes("--write")) {
    if (reason.length < 20) { console.error("plan-lock: --write needs --reason=\"...\" (a real date bug, or lectures added at the end). Never to move the plan: CLAUDE.md."); process.exit(1); }
    const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")).history : [];
    fs.writeFileSync(FILE, JSON.stringify({ _note: "Locked by the owner, 1 Jan 2027. Resets are blocked: see CLAUDE.md and tools/plan-lock.js.", plan: now, history: old.concat(reason) }, null, 1) + "\n");
    console.log("plan-lock: written"); return;
  }
  const d = diff(now);
  console.log(d.length ? "plan-lock: FAIL\n  " + d.join("\n  ") : "plan-lock: the plan is as locked");
  process.exit(d.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
