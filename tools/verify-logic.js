// verify-logic.js — the date and streak arithmetic, asserted.
//
// Why this exists: everything the learner sees about "today" — which lectures
// are due, whether the streak held, how much is owed, whether a Saturday is
// painted red — comes out of eight small functions in platform/js/app.js, and
// until T-000 nothing tested any of them. CLAUDE.md lists the invariants they
// must keep; this gate checks each one and names it when it breaks.
//
// app.js is one IIFE, so nothing is exported. The page publishes a frozen,
// read-only `window.__brickfordTest` only when the hash contains "__test"
// (spec T-000 names and approves that one hook). Every scenario runs in a
// FRESH browser context with a fixed clock and its own seeded state, so no
// real progress is read and no token exists to sync with.
//
// Expected values are computed here, in Node, from the calendar itself — a
// Saturday is `getUTCDay() === 6`, not whatever REST_DOW says — so a planted
// REST_DOW or an off-by-one in dateForStudy cannot agree with itself.
"use strict";
const { plainText } = require("./plain-text.js");   // T-092: numbers drawn in Roman are read plain
const path = require("path");
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const URL = "file://" + path.join(path.resolve(__dirname, ".."), "platform/index.html") + "#";

// The facts CLAUDE.md states. If the owner resets the plan, CLAUDE.md changes
// and so does this block — on purpose, in the same commit. Reset six (2026-10-06)
// moved the start to 2026-10-05, and every dated fixture below moved forward two
// weeks with it, weekdays unchanged, so each still sits inside the plan.
// Reset seven (T-056, 2026-10-23) moved it to Friday 2026-10-16. A Monday start
// becoming a Friday one cannot keep both a fixture's plan day and its weekday,
// so every study-day fixture moved 10 study days (dateForStudy(studyIndex) under
// the old start, replicated, not counted by hand) and keeps its plan day; each
// Saturday fixture was re-picked as the Saturday its scenario needs.
const START = "2026-10-16";
// T-084 (owner, 29 Nov 2026): the gates shrank from 36 to 24 study-months, so the plan is
// round(24 x 30.4) = 730 study days and its last day is day 730, not day 1094 (2030-04-14; the
// baseline was 2030-04-15). Both dates replicated from studyIndex/dateForStudy, not counted by hand.
const PLAN_DAYS = 730;
const DAY_LAST = "2029-02-13";           // dateForStudy(PLAN_DAYS - 1)
const BASELINE = "2029-02-14";           // addStudyDays(START, PLAN_DAYS)
const WALK_TO = "2030-04-27";            // past the finish, so the whole plan is walked
// T-065: the Monk start is S.monkStart (written once, by the Start button), no longer a constant
// in app.js. Every fixture below that pinned the old 2026-11-01 start now carries it in its state.
const MONK_START = "2026-11-01", STARTED = { monkStart: MONK_START };

// ---------- calendar arithmetic, independent of the app ----------
const addDays = (iso, n) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const isSat = iso => new Date(iso + "T00:00:00Z").getUTCDay() === 6;
function range(from, to) {                // inclusive
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

let fails = 0, checks = 0;
function check(name, ok, detail) {
  checks++;
  if (!ok) fails++;
  console.log((ok ? "  ok    " : "  FAIL  ") + name + (detail ? " — " + detail : ""));
}

// Every GitHub request any scenario makes is counted and refused. There is no
// token in a fresh context, so the count must stay at zero.
let githubHits = 0;

async function scenario(browser, now, state, tz) {
  const ctx = await browser.newContext({ timezoneId: tz || "UTC", reducedMotion: "reduce" });
  await ctx.route("https://api.github.com/**", r => { githubHits++; return r.abort(); });
  // Noon, so no timezone edge can move the date the app computes as "today".
  // `now` is a date (noon UTC that day) or, for T-038's local-date checks, a full instant.
  await ctx.clock.setFixedTime(new Date(/T/.test(now) ? now : now + "T12:00:00Z"));
  if (state) await ctx.addInitScript(s => { if (window.top === window) localStorage.setItem("darhikmah_v1", s); }, JSON.stringify(state));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(URL + "/__test", { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
  return { ctx, page, errors };
}

(async () => {
  const browser = plainText(await chromium.launch());
  const days = range("2025-12-31", WALK_TO);
  const planDays = days.filter(d => d >= START);
  const saturdays = planDays.filter(isSat);

  // ---- pure date functions: one scenario, empty state, plan day 14 (Sun 1 Nov) ----
  {
    const { ctx, page, errors } = await scenario(browser, "2026-11-01", null);
    const r = await page.evaluate(({ days, saturdays, nDays }) => {
      const T = window.__brickfordTest;
      const idx = {};
      days.forEach(d => { idx[d] = T.studyIndex(d); });
      const back = {};
      days.forEach(d => { if (idx[d] >= 0) back[d] = T.dateForStudy(idx[d]); });
      const satSched = {}, satStatus = {};
      saturdays.forEach(d => { satSched[d] = T.scheduledFor(d).length; satStatus[d] = T.dayStatus(d); });
      return {
        start: window.DAR.START_DATE,
        d0: T.dateForStudy(0),
        dLast: T.dateForStudy(nDays - 1),
        base: T.addStudyDays(window.DAR.START_DATE, nDays),
        idx, back, satSched, satStatus,
        day1Sched: T.scheduledFor(window.DAR.START_DATE).length,
        missedTue: T.dayStatus("2026-10-25"),     // a past study day (plan day 8), nothing done
      };
    }, { days, saturdays, nDays: PLAN_DAYS });

    check("day 1 = START_DATE", r.start === START && r.idx[START] === 0 && r.d0 === START,
      "DAR.START_DATE " + r.start + ", studyIndex(START) " + r.idx[START] + ", dateForStudy(0) " + r.d0);
    check("day " + PLAN_DAYS + " (the last) = dateForStudy(" + (PLAN_DAYS - 1) + ") = " + DAY_LAST, r.dLast === DAY_LAST, "got " + r.dLast);
    check("gate baseline addStudyDays(START, " + PLAN_DAYS + ") = " + BASELINE, r.base === BASELINE, "got " + r.base);

    const satBad = saturdays.filter(d => r.idx[d] !== -1);
    check("studyIndex is -1 on a Saturday", satBad.length === 0,
      satBad.length ? satBad.length + " Saturday(s) indexed, first " + satBad[0] + " -> " + r.idx[satBad[0]]
                    : saturdays.length + " Saturdays from " + START + " to " + WALK_TO);
    const pre = days.filter(d => d < START);
    const preBad = pre.filter(d => r.idx[d] !== -1);
    check("studyIndex is -1 before the start", preBad.length === 0,
      preBad.length ? "first " + preBad[0] + " -> " + r.idx[preBad[0]] : pre.length + " days before " + START);

    // Independent count: every non-Saturday from the start is the next index.
    let expect = 0, seqBad = null;
    planDays.forEach(d => {
      if (isSat(d)) return;
      if (!seqBad && r.idx[d] !== expect) seqBad = d + " -> " + r.idx[d] + ", expected " + expect;
      expect++;
    });
    check("studyIndex counts every non-Saturday once, in order", !seqBad,
      seqBad || expect + " study days, the last index " + (expect - 1));

    const rtBad = Object.keys(r.back).filter(d => r.back[d] !== d);
    check("dateForStudy(studyIndex(d)) = d for study days", rtBad.length === 0,
      rtBad.length ? rtBad.length + " mismatch(es), first " + rtBad[0] + " -> " + r.back[rtBad[0]]
                   : Object.keys(r.back).length + " study days round-tripped");

    const schBad = saturdays.filter(d => r.satSched[d] !== 0);
    check("scheduledFor(Saturday) = []", schBad.length === 0 && r.day1Sched > 0,
      schBad.length ? schBad.length + " Saturday(s) schedule work, first " + schBad[0] + " (" + r.satSched[schBad[0]] + " items)"
                    : "every Saturday empty; day 1 schedules " + r.day1Sched + " (not vacuous)");

    const stBad = saturdays.filter(d => r.satStatus[d] !== "rest");
    check('dayStatus(Saturday) = "rest"', stBad.length === 0 && r.missedTue === "missed",
      stBad.length ? stBad.length + " Saturday(s) not rest, first " + stBad[0] + " -> " + r.satStatus[stBad[0]]
                   : "every Saturday rest; an untouched past study day is \"" + r.missedTue + "\" (not vacuous)");
    check("no page errors (date scenario)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- the streak ----
  // Today is Sunday 1 Nov (plan day 14). Sealed: Fri 16 – Mon 19 Oct, plan days
  // 1-3 (an old run of 3), then Fri 23 – Fri 30 Oct and Sun 1 Nov, plan days
  // 7-14. Saturdays 24 and 31 Oct are not sealed and must be stepped over: the
  // current run is 8, not 1.
  const sealed = ["2026-10-16", "2026-10-18", "2026-10-19",
    "2026-10-23", "2026-10-25", "2026-10-26", "2026-10-27", "2026-10-28",
    "2026-10-29", "2026-10-30", "2026-11-01"];
  {
    const { ctx, page, errors } = await scenario(browser, "2026-11-01", { studyDays: sealed });
    const r = await page.evaluate(() => ({ s: window.__brickfordTest.streak(), b: window.__brickfordTest.bestStreak() }));
    check("streak steps over an unsealed Saturday", r.s === 8,
      "run Fri 23 Oct – Sun 1 Nov across unsealed Sats 24 and 31 Oct: expected 8, got " + r.s);
    // Known app bug: bestStreak counts a sealed Saturday (app.js:572-587). Owned
    // by a follow-up item; its fix must add the assertion bestStreak() === 8 for
    // the sealed-Saturday fixture below. Until then no check here claims that
    // bestStreak never counts a rest day — these fixtures leave Saturday unsealed.
    check("bestStreak steps over unsealed rest-day gaps", r.b === 8, "expected 8, got " + r.b);
    check("no page errors (streak scenario)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // The same run with Saturday 31 Oct SEALED as well: a rest day is never
  // counted, even when there is a seal on it, so the run is still 8, not 9.
  // bestStreak is deliberately not asserted on this fixture (known app bug above).
  {
    const withSat = sealed.concat(["2026-10-31"]).sort();
    const { ctx, page, errors } = await scenario(browser, "2026-11-01", { studyDays: withSat });
    const s = await page.evaluate(() => window.__brickfordTest.streak());
    check("streak does not count a sealed Saturday", s === 8,
      "run Fri 23 Oct – Sun 1 Nov with Sat 31 Oct sealed: expected 8, got " + s);
    check("no page errors (sealed-Saturday scenario)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await scenario(browser, "2026-11-01",
      { studyDays: sealed, settings: { streakFrom: "2026-10-30" } });
    const r = await page.evaluate(() => ({ s: window.__brickfordTest.streak(), b: window.__brickfordTest.bestStreak() }));
    check("streak stops at streakFrom", r.s === 2, "streakFrom 30 Oct: expected 2, got " + r.s);
    // Known app bug: bestStreak counts a sealed Saturday (app.js:572-587). Owned
    // by a follow-up item; its fix must add the assertion bestStreak() === 8 for
    // the sealed-Saturday fixture above.
    check("bestStreak ignores streakFrom", r.b === 8, "streakFrom 30 Oct: expected 8, got " + r.b);
    check("no page errors (streakFrom scenario)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- the backlog ----
  // What these two checks do NOT test: backlogCount's own rest-day skip
  // (app.js, `if (isRestDay(iso)) continue;`) is redundant with scheduledFor's
  // -1 index — scheduledFor already returns [] on a Saturday — so removing the
  // skip changes no result and nothing here can catch it. The skip is not
  // independently tested; the check names below claim only the outcome.
  //
  // (1) The only day between the first activity and today is a Saturday, so
  //     nothing can be owed.
  {
    const { ctx, page, errors } = await scenario(browser, "2026-11-01", { studyDays: ["2026-10-31"] });
    const n = await page.evaluate(() => window.__brickfordTest.backlogCount());
    check("a rest day owes no lessons (backlogCount)", n === 0, "expected 0, got " + n);
    check("no page errors (backlog scenario 1)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // (2) Fri 23 to Fri 30 Oct, nothing watched: the backlog is exactly the
  //     lectures scheduled on the seven non-Saturdays (Saturday is left out by
  //     the calendar here, not by the app; see the note above on the skip).
  {
    const from = "2026-10-23", today = "2026-11-01";
    const owedDays = range(from, addDays(today, -1)).filter(d => !isSat(d));
    const { ctx, page, errors } = await scenario(browser, today, { studyDays: [from] });
    const r = await page.evaluate(owedDays => {
      const T = window.__brickfordTest;
      const keys = new Set();
      owedDays.forEach(d => T.scheduledFor(d).filter(it => !it.pseudo)
        .forEach(it => keys.add(it.cid + "." + it.ui + "." + it.li)));
      return { n: T.backlogCount(), expect: keys.size };
    }, owedDays);
    check("backlogCount = the unwatched lectures scheduled since the first activity", r.n === r.expect && r.expect > 0,
      owedDays.length + " study days " + from + " .. " + addDays(today, -1) + ": expected " + r.expect + ", got " + r.n);
    check("no page errors (backlog scenario 2)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- storytelling is isolated (T-037) ----
  // SPCH 100 runs only in the Publish block, so lengthening it may lengthen
  // only that track. Two loads, empty state, the same fixed clock: one as
  // shipped, one with data/storytelling.js served empty. Every Theory and Build
  // item — lessons and pseudo blocks, with their day-N-of-M spans — must land
  // on the same date in both, across the whole plan. The second load is a fresh
  // page, so nothing app.js caches can hide a dependency on the storytelling
  // data. (The before/after date map in loop/specs/T-037-* is the one-off proof
  // for that change; this is the standing version of its central claim.)
  {
    const walkPlan = async withoutSpch => {
      const ctx = await browser.newContext({ timezoneId: "UTC", reducedMotion: "reduce" });
      await ctx.route("https://api.github.com/**", r => { githubHits++; return r.abort(); });
      if (withoutSpch) await ctx.route(/\/data\/storytelling\.js/, r => r.fulfill({ status: 200,
        contentType: "application/javascript", body: "/* storytelling removed for the isolation check */" }));
      await ctx.clock.setFixedTime(new Date("2026-11-01T12:00:00Z"));
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(URL + "/__test", { waitUntil: "load" });
      await page.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
      const r = await page.evaluate(planDays => {
        const T = window.__brickfordTest;
        const other = {}, seq = { Theory: [], Build: [] };
        let spch = 0, spchOff = 0, pubOther = 0;
        planDays.forEach(iso => {
          const row = [];
          T.scheduledFor(iso).forEach(it => {
            const isSpch = !it.pseudo && /^spch/.test(it.cid);
            if (isSpch) { spch++; if (it.track !== "Publish") spchOff++; }
            if (it.track === "Publish") { if (!isSpch) pubOther++; return; }
            const k = it.pseudo ? it.short : it.cid + "." + it.ui + "." + it.li;
            if (iso >= T.PLAN_V3_FROM) { if (!it.pseudo && seq[it.track] && seq[it.track].indexOf(k) < 0) seq[it.track].push(k); return; }
            row.push(it.track + ":" + k + (it.spanN > 1 ? "#" + it.dayN + "/" + it.spanN : ""));
          });
          if (row.length) other[iso] = row.join(" | ");
        });
        return { other, seq, spch, spchOff, pubOther, v3: T.PLAN_V3_FROM };
      }, planDays);
      await ctx.close();
      return { r, errors };
    };
    const a = await walkPlan(false), b = await walkPlan(true);
    check("storytelling runs only in the Publish block", a.r.spch > 0 && a.r.spchOff === 0 && a.r.pubOther === 0,
      a.r.spch + " SPCH item-days, " + a.r.spchOff + " outside Publish, " + a.r.pubOther + " non-SPCH item(s) in Publish");
    const keys = [...new Set(Object.keys(a.r.other).concat(Object.keys(b.r.other)))].sort();
    const moved = keys.filter(d => a.r.other[d] !== b.r.other[d]);
    // T-084: from Plan v3 (PLAN_V3_FROM) Storytelling's minutes count toward the day's 150-minute
    // floor (the owner's day is all lecture video), so without SPCH the other lines fill those
    // minutes and their DATES move by design. What must still hold there is that they keep their
    // order: the same Theory and Build lectures, in the same sequence, with and without the course.
    check("removing storytelling moves no other lesson or block (every date before Plan v3, " + a.r.v3 + ")", moved.length === 0 && b.r.spch === 0 && keys.length > 0,
      moved.length ? moved.length + " day(s) differ, first " + moved[0] + ": " + (a.r.other[moved[0]] || "nothing") +
                     "  vs without SPCH: " + (b.r.other[moved[0]] || "nothing")
                   : keys.length + " days of Theory and Build identical with and without the course");
    const seqSame = t => JSON.stringify(a.r.seq[t]) === JSON.stringify(b.r.seq[t]);
    check("T-084: from Plan v3, removing storytelling keeps every other line's order (Theory and Build lectures in the same sequence)",
      seqSame("Theory") && seqSame("Build") && a.r.seq.Theory.length > 200 && a.r.seq.Build.length > 100,
      ["Theory", "Build"].map(t => t + " " + a.r.seq[t].length + (seqSame(t) ? " identical" : " DIFFER at " + a.r.seq[t].findIndex((k, i) => k !== b.r.seq[t][i]))).join(", "));
    check("no page errors (isolation scenario)", a.errors.length === 0 && b.errors.length === 0,
      a.errors.concat(b.errors).join(" | "));
  }

  // ---- the gates (T-038) ----
  // loop/specs/T-038-gates-honest/spec.md. The owner's device had Gates 1-3
  // passed by accident, and an unmark could never stick. Each check below
  // drives the app's own functions through the test hook (gatePlan, setGate —
  // the one function the Transcript's confirm sheet calls — and mergeState),
  // and every expected date is walked here, Saturday by Saturday, from the
  // gate lengths in curriculum.js (data), never read back from gatePlan.
  {
    const addStudy = (iso, n) => {          // n study days on from iso (from the next study day on a Saturday)
      let cur = iso < START ? START : iso;
      while (isSat(cur)) cur = addDays(cur, 1);
      for (let k = 0; k < n; ) { cur = addDays(cur, 1); if (!isSat(cur)) k++; }
      return cur;
    };
    let MONTHS = null;
    // T-084: a gate's length is its share of the cumulative months rounded at each boundary,
    // round(cum x 30.4) - round(previous cum x 30.4), so a plan with no gate passed lands its last
    // target on the baseline (2/4/5/4/9 rounded gate by gate is 731 study days, against 730).
    const expectPlan = done => {            // done: { n: "YYYY-MM-DD" } of the passed gates
      let base = START, cum = 0;
      return MONTHS.map((m, i) => {
        const len = Math.round((cum + m) * 30.4) - Math.round(cum * 30.4);
        cum += m;
        const target = addStudy(base, len);
        const d = done[i + 1] || null;
        base = d || target;
        return { n: i + 1, target, done: d };
      });
    };
    const readPlan = page => page.evaluate(() => window.__brickfordTest.gatePlan().map(g => ({ n: g.n, target: g.target, done: g.doneDate })));
    const stored = page => page.evaluate(() => { const s = JSON.parse(localStorage.getItem("darhikmah_v1") || "{}");
      return { gates: s.gates || {}, events: (s.ledger || []).filter(e => e.type === "gate").map(e => ({ ref: e.ref, data: e.data })) }; });
    const show = plan => plan.map(g => g.n + ":" + (g.done ? "passed " + g.done : "open") + "->" + g.target).join(" ");
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // An event as logEvent() writes one. Its hash is not the point here: the
    // date of a legacy `true` comes from its ts, whether or not the chain verifies.
    const gateEvent = (i, ts, n, passed) => ({ i, ts, type: "gate", ref: "gate" + n, data: { passed }, prev: "x", hash: "y" + i });

    // (1) A legacy `true` is passed on a date that does not move: START_DATE
    //     with no gate event, and the LOCAL date of its last passing gate event
    //     when there is one. Two different days (Sun 1 Nov and Sun 15 Nov) must
    //     give the same plan. Read as "today", every later target slides daily.
    const DAY_A = "2026-11-01", DAY_B = "2026-11-15";
    {
      const plans = [];
      for (const day of [DAY_A, DAY_B]) {
        const { ctx, page, errors } = await scenario(browser, day, { gates: { 1: true } });
        if (!MONTHS) MONTHS = await page.evaluate(() => window.DAR.GATES.map(g => g.months));
        plans.push({ plan: await readPlan(page), errors });
        await ctx.close();
      }
      const want = expectPlan({ 1: START });
      check("a legacy true gives the same targets on two different days (no gate event: passed on START_DATE)",
        same(plans[0].plan, plans[1].plan) && same(plans[0].plan, want),
        DAY_A + ": " + show(plans[0].plan) + " | " + DAY_B + ": " + show(plans[1].plan) + " | want " + show(want));
      check("no page errors (legacy true scenarios)", plans.every(p => p.errors.length === 0), plans.map(p => p.errors.join(" | ")).join(" "));
    }
    {
      // In Bahrain (UTC+3) 22:30Z on 19 Oct is 01:30 on the 20th. The last
      // PASSING event wins: passed on the 18th, passed again late on the 19th
      // (UTC), then an unmark on the 21st that the old merge undid (which is
      // how a `true` outlives its unmark) — so 20 Oct, local. The first event
      // would say the 18th, the last of any kind the 21st, a UTC reading the 19th.
      const ledger = [gateEvent(0, "2026-10-18T10:00:00.000Z", 1, true), gateEvent(1, "2026-10-19T22:30:00.000Z", 1, true),
                      gateEvent(2, "2026-10-21T09:00:00.000Z", 1, false)];
      const plans = [];
      for (const day of [DAY_A, DAY_B]) {
        const { ctx, page, errors } = await scenario(browser, day, { gates: { 1: true }, ledger }, "Asia/Bahrain");
        plans.push({ plan: await readPlan(page), errors });
        await ctx.close();
      }
      const want = expectPlan({ 1: "2026-10-20" });
      check("a legacy true takes the local date of its last PASSING gate event (Asia/Bahrain: 19 Oct 22:30Z is 20 Oct; a later unmark event is not it), the same on two days",
        same(plans[0].plan, plans[1].plan) && same(plans[0].plan, want),
        DAY_A + ": " + show(plans[0].plan) + " | " + DAY_B + ": " + show(plans[1].plan) + " | want " + show(want));
      check("no page errors (legacy true with a gate event)", plans.every(p => p.errors.length === 0), plans.map(p => p.errors.join(" | ")).join(" "));
    }

    // (2) Old date strings read exactly as before — passed on that date, the
    //     next target counted from it (a Saturday pass counts from the next
    //     study day, a Sunday) — in UTC and eight hours west of it. A `false` is open.
    //     Loading and drawing /atlas, /transcript and / rewrites none of it (a
    //     render is a read); the next ordinary save — a DSA problem ticked —
    //     stores every gate in the new shape, on the same dates.
    {
      const old = { 1: "2026-11-20", 2: "2027-03-13", 3: false };
      const want = expectPlan({ 1: "2026-11-20", 2: "2027-03-13" });
      const runs = [];
      for (const tz of ["UTC", "America/Los_Angeles"]) {
        const { ctx, page, errors } = await scenario(browser, DAY_A, { gates: old }, tz);
        const plan = await readPlan(page);
        const drawn = [];
        for (const r of ["/atlas", "/transcript", "/"]) {
          await page.evaluate(() => { const c = document.querySelector("#view > *"); if (c) c.setAttribute("data-logic-stale", "1"); });
          await page.evaluate(r => { location.hash = "#" + r; }, r);
          await page.waitForFunction(() => document.querySelector("#view > *") && !document.querySelector("#view [data-logic-stale]"), null, { timeout: 8000 });
          drawn.push(same((await stored(page)).gates, old));
        }
        await page.evaluate(() => { location.hash = "#/course/cs150"; });
        await page.waitForSelector("#view input[data-prob]", { state: "attached", timeout: 8000 });
        await page.evaluate(() => { const cb = document.querySelector("#view input[data-prob]"); cb.checked = true; cb.dispatchEvent(new Event("change")); });
        const after = (await stored(page)).gates;
        const replan = await readPlan(page);
        runs.push({ tz, plan, drawn, after, replan, errors });
        await ctx.close();
      }
      check("old date strings read the same as before (passed on that date; a Saturday pass counts from the next study day), in UTC and America/Los_Angeles",
        runs.every(r => same(r.plan, want)), runs.map(r => r.tz + ": " + show(r.plan)).join(" | ") + " | want " + show(want));
      check("render is a read: loading and drawing /atlas, /transcript and / leaves the old shapes as stored",
        runs.every(r => r.drawn.length === 3 && r.drawn.every(Boolean)), runs.map(r => r.tz + " " + r.drawn.join(",")).join("; "));
      // Local midnight: 00:00Z in UTC, 08:00Z in Los Angeles (both dates are
      // in standard time there: PST ends 1 Nov 2026 and starts again 14 Mar 2027).
      const midnightZ = { "UTC": "T00:00:00.000Z", "America/Los_Angeles": "T08:00:00.000Z" };
      const shapeOk = r => { const a = r.after || {}, z = midnightZ[r.tz];
        return !!a[1] && a[1].passed === true && a[1].date === "2026-11-20" && a[1].at === "2026-11-20" + z &&
          !!a[2] && a[2].passed === true && a[2].date === "2027-03-13" && a[2].at === "2027-03-13" + z &&
          !!a[3] && a[3].passed === false && same(r.replan, want); };
      check("the next ordinary save stores { date, at, passed } (at = the date's LOCAL midnight, UTC and Los Angeles), and the plan does not move",
        runs.every(shapeOk), runs.map(r => r.tz + " " + JSON.stringify(r.after) + " | " + show(r.replan || [])).join(" || "));
      check("no page errors (old date strings)", runs.every(r => r.errors.length === 0), runs.map(r => r.errors.join(" | ")).join(" "));
    }

    // (3) Only the next gate can be passed, only the last passed one unmarked.
    //     A refused call stores nothing and logs nothing. Run in Bahrain at
    //     22:30Z on 1 Nov, which is 01:30 on the 2nd there: a pass is dated
    //     by the local calendar, as everything else here is.
    const DAY_LOCAL = "2026-11-02";
    {
      const { ctx, page, errors } = await scenario(browser, DAY_A + "T22:30:00Z", null, "Asia/Bahrain");
      const r = await page.evaluate(() => {
        const T = window.__brickfordTest;
        const st = () => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}");
        const evs = () => (st().ledger || []).filter(e => e.type === "gate").length;
        const out = {};
        out.early = [T.setGate(3, true), T.setGate(2, true), T.setGate(5, true)];
        out.earlyGates = JSON.stringify(st().gates || {}); out.earlyEvents = evs();
        out.earlyOpen = T.gatePlan().every(g => !g.doneDate);
        out.first = T.setGate(1, true);
        out.firstRec = (st().gates || {})[1] || null;
        out.skip = T.setGate(3, true);
        out.second = T.setGate(2, true);
        out.unFirst = T.setGate(1, false);
        out.unSecond = T.setGate(2, false);
        out.rec2 = (st().gates || {})[2] || null;
        out.plan = T.gatePlan().map(g => g.doneDate);
        out.events = (st().ledger || []).filter(e => e.type === "gate").map(e => e.ref + ":" + e.data.passed).join(",");
        return out;
      });
      check("an out-of-order pass is impossible: Gate 3, 2 or 5 before Gate 1 is refused, stores nothing and logs nothing",
        r.early.every(x => x === false) && r.earlyGates === "{}" && r.earlyEvents === 0 && r.earlyOpen,
        "returned " + r.early.join(",") + ", stored " + r.earlyGates + ", " + r.earlyEvents + " gate event(s)");
      check("the next gate can be passed: stored as { date: today (local: 2 Nov in Bahrain), at, passed: true }, and Gate 3 is still refused after it",
        r.first === true && !!r.firstRec && r.firstRec.date === DAY_LOCAL && r.firstRec.passed === true && /^\d{4}-\d\d-\d\dT/.test(r.firstRec.at || "") &&
          r.skip === false && r.second === true,
        "pass 1 " + r.first + " " + JSON.stringify(r.firstRec) + "; pass 3 " + r.skip + "; pass 2 " + r.second);
      check("only the last passed gate can be unmarked (Gate 1 refused while Gate 2 is passed; Gate 2 then stored { passed: false })",
        r.unFirst === false && r.unSecond === true && !!r.rec2 && r.rec2.passed === false && same(r.plan, [DAY_LOCAL, null, null, null, null]) &&
          r.events === "gate1:true,gate2:true,gate2:false",
        "unmark 1 " + r.unFirst + ", unmark 2 " + r.unSecond + ", plan " + JSON.stringify(r.plan) + ", events " + r.events);
      check("no page errors (gate order)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }

    // (4) Last writer wins on `at`, per gate. A pass at t1 on one device, an
    //     unmark at t2 on another: whichever of them pulls, the gate is open.
    //     Then the mixed devices — a legacy date string or `false` on one side
    //     — and the other direction (a later pass beats an earlier unmark), so
    //     "the unmark always wins" cannot pass for last-writer-wins.
    {
      const T1 = "2026-10-30T08:00:00.000Z", T2 = "2026-10-30T20:00:00.000Z";
      const P1 = { date: "2026-10-30", at: T1, passed: true }, U2 = { date: null, at: T2, passed: false };
      const U1 = { date: null, at: T1, passed: false }, P2 = { date: "2026-10-30", at: T2, passed: true };
      const cases = [
        ["the device that passed (t1) pulls the unmark (t2): open", { 1: P1 }, { 1: U2 }, null],
        ["the device that unmarked (t2) pulls the pass (t1): still open", { 1: U2 }, { 1: P1 }, null],
        ["an unmark (t2) pulls a legacy date string for that day (00:00): still open", { 1: U2 }, { 1: "2026-10-30" }, null],
        ["a legacy date string here pulls a newer unmark: open", { 1: "2026-10-23" }, { 1: U2 }, null],
        ["an unmark (t1) pulls a later pass (t2): passed", { 1: U1 }, { 1: P2 }, "2026-10-30"],
        ["a legacy false (no time) pulls a timed pass: passed", { 1: false }, { 1: P1 }, "2026-10-30"],
        // The remote's own ledger carries the event, so it has to be merged
        // before the gates are: otherwise this reads START_DATE (16 Oct).
        ["nothing here pulls a legacy true whose gate event is in the remote's ledger: passed that day", {}, { 1: true }, "2026-10-19",
          { phone: [gateEvent(0, "2026-10-19T09:00:00.000Z", 1, true)] }],
      ];
      const got = [];
      for (const [name, local, remote, want, ledgers] of cases) {
        const { ctx, page, errors } = await scenario(browser, DAY_A, { gates: local });
        const r = await page.evaluate(([remote, ledgers]) => {
          const T = window.__brickfordTest;
          const changed = T.mergeState({ v: 1, device: "other", state: { gates: remote }, ledgers: ledgers || {} }).changed;
          return { done: T.gatePlan()[0].doneDate, changed };
        }, [remote, ledgers || null]);
        got.push({ name, want, r, errors });
        await ctx.close();
      }
      const line = c => c.name + " -> " + (c.r.done ? "passed " + c.r.done : "open") + (c.r.done === c.want ? "" : " (want " + (c.want ? "passed " + c.want : "open") + ")");
      check("LWW merge: a pass at t1, then an unmark at t2 on another device, gives an unmark after a pull either way round",
        got.slice(0, 2).every(c => c.r.done === c.want), got.slice(0, 2).map(line).join("; "));
      check("LWW merge, mixed devices: an unmark beats an older legacy date string, either side",
        got.slice(2, 4).every(c => c.r.done === c.want), got.slice(2, 4).map(line).join("; "));
      check("LWW merge is last-writer-wins, not unmark-wins: a later pass beats an earlier unmark, and a timed pass beats a legacy false",
        got.slice(4, 6).every(c => c.r.done === c.want), got.slice(4, 6).map(line).join("; "));
      check("a remote legacy true is dated by its gate event in the remote's own ledger (19 Oct, not START_DATE)",
        got[6].r.done === got[6].want, line(got[6]));
      {
        const { ctx, page, errors } = await scenario(browser, DAY_A, { gates: { 1: P1, 2: U2 } });
        const n = await page.evaluate(g => window.__brickfordTest.mergeState({ v: 1, device: "other", state: { gates: g }, ledgers: {} }).changed, { 1: P1, 2: U2 });
        check("a pull of the same gates changes nothing", n === 0, n + " change(s)");
        got.push({ errors });
        await ctx.close();
      }
      check("no page errors (gate merge)", got.every(c => c.errors.length === 0), got.map(c => c.errors.join(" | ")).join(" "));
    }
  }

  // ---- the lecture quiz gate (T-043) ----
  // loop/specs/T-043-lecture-quiz-gate/spec.md. "Done" is watched AND
  // cleared: the quiz passed, no quiz at all, or first watched before the
  // gate shipped (grandfathered). Sun 18 Oct (plan day 2) schedules three MATH 120 lectures
  // and one SPCH 100 lecture that have quizzes, and two AI 200 lectures that
  // have none. Every expectation is worked out here from the fixture and the
  // summaries' checks (the data), never from schedDone. Every date is derived
  // from the app's QUIZ_GATE_FROM (review r1): grandfathered = gate - 1,
  // gated = gate + 1, the clock at gate + 5 — so any ship date works.
  {
    const P = "2026-10-18";
    const probe = await scenario(browser, "2026-11-01", null);
    const GATE = await probe.page.evaluate(() => window.__brickfordTest.QUIZ_GATE_FROM);
    await probe.ctx.close();
    const BEFORE = addDays(GATE, -1), AFTER = addDays(GATE, 1), TODAY = addDays(GATE, 5);
    // The plan's own date for every lecture, walked here: an empty state
    // with the clock the day before the start, when no day is re-anchored by
    // progress, so every date is the fixed plan's. Then a chain that crosses
    // the gate (owner, 2026-10-15: "lock from go-live only"): in a course,
    // lecture X is the last planned before QUIZ_GATE_FROM and Y1, Y2, Y3 the
    // three after it, all four with quizzes.
    const planCtx = await scenario(browser, addDays(START, -1), null);
    const plan = await planCtx.page.evaluate(n => {
      const T = window.__brickfordTest, out = {};
      const d = new Date(window.DAR.START_DATE + "T00:00:00Z");
      for (let i = 0; i < n; i++, d.setUTCDate(d.getUTCDate() + 1)) {
        const iso = d.toISOString().slice(0, 10);
        T.scheduledFor(iso).forEach(it => { if (!it.pseudo) { const k = it.cid + "." + it.ui + "." + it.li; if (!out[k]) out[k] = iso; } });
      }
      const sums = window.DAR.SUMMARIES || {}, q = k => !!((sums[k] || {}).checks || []).length;
      const flat = {};
      window.DAR.COURSES.forEach(c => { flat[c.id] = []; (c.units || []).forEach((u, ui) => u.lessons.forEach((_, li) => flat[c.id].push(c.id + "." + ui + "." + li))); });
      return { dates: out, flat, quiz: Object.keys(sums).filter(q) };
    }, 500);
    await planCtx.ctx.close();
    const hasQ = new Set(plan.quiz);
    const CH = (() => {
      for (const cid of ["math120", "math110", "math130", "spch100"]) {
        const f = plan.flat[cid], j = f.findIndex(k => (plan.dates[k] || "9999") >= GATE);
        if (j >= 1 && j + 2 < f.length && [j - 1, j, j + 1, j + 2].every(i => hasQ.has(f[i]))) return { cid, X: f[j - 1], Y1: f[j], Y2: f[j + 1], Y3: f[j + 2] };
      }
      return null;
    })();
    const part = k => k.split(".").slice(1).map(Number);
    const PASS = { passedAt: AFTER, at: AFTER + "T10:00:00.000Z", firstTry: 2, total: 3, attempts: 4 };
    const run = async (name, lessonsFor, extra) => {
      const { ctx, page, errors } = await scenario(browser, TODAY, null);
      const meta = await page.evaluate(P => ({
        gate: window.__brickfordTest.QUIZ_GATE_FROM,
        items: window.__brickfordTest.scheduledFor(P).filter(it => !it.pseudo).map(it => {
          const k = it.cid + "." + it.ui + "." + it.li, sm = (window.DAR.SUMMARIES || {})[k];
          return { k, quiz: !!(sm && sm.checks && sm.checks.length) };
        }),
      }), P);
      await ctx.close();
      const state = Object.assign({ lessons: lessonsFor(meta), studyDays: [P] }, extra ? extra(meta) : {});
      const sc = await scenario(browser, TODAY, state);
      const r = await sc.page.evaluate(([P, TODAY, lessons]) => {
        const T = window.__brickfordTest, gate = T.QUIZ_GATE_FROM;
        const sums = window.DAR.SUMMARIES || {};
        const mine = k => { const st = lessons[k]; if (!st || !st.done) return false;
          const sm = sums[k]; return !(sm && sm.checks && sm.checks.length) || !!(st.quiz && st.quiz.passedAt) || (st.doneAt && st.doneAt < gate); };
        const owed = new Set();
        for (let d = new Date(P + "T00:00:00Z"); d.toISOString().slice(0, 10) < TODAY; d.setUTCDate(d.getUTCDate() + 1))
          T.scheduledFor(d.toISOString().slice(0, 10)).filter(it => !it.pseudo).forEach(it => {
            const k = it.cid + "." + it.ui + "." + it.li; if (!mine(k)) owed.add(k); });
        const items = T.scheduledFor(P).filter(it => !it.pseudo);
        return {
          sched: items.map(it => ({ k: it.cid + "." + it.ui + "." + it.li, got: T.schedDone(it), want: mine(it.cid + "." + it.ui + "." + it.li) })),
          status: T.dayStatus(P), backlog: T.backlogCount(), owed: owed.size,
          lockQuizless: T.lockedBy("ai200", 0, 1) || T.lockedBy("ai200", 1, 0), lockFirst: T.lockedBy("math120", 0, 0),
          catchUp: T.catchUpQuizzes().map(x => x.k), streak: T.streak(), best: T.bestStreak(),
        };
      }, [P, TODAY, state.lessons]);
      await sc.ctx.close();
      return { name, meta, r, errors: errors.concat(sc.errors) };
    };
    const watched = doneAt => meta => { const L = {}; meta.items.forEach(i => { L[i.k] = { done: true, doneAt, notes: "", checks: [] }; }); return L; };
    const passed = doneAt => meta => { const L = watched(doneAt)(meta);
      meta.items.forEach(i => { if (i.quiz) L[i.k].quiz = Object.assign({}, PASS); }); return L; };
    // The ten study days up to TODAY, sealed: the streak with every quiz open
    // must equal the streak with no lectures at all.
    const run10 = []; for (let d = TODAY; run10.length < 10; d = addDays(d, -1)) if (!isSat(d)) run10.push(d);
    const gated = await run("gated", watched(AFTER));
    const pass = await run("passed", passed(AFTER));
    const gf = await run("grandfathered", watched(BEFORE));
    // Review r2, finding 4: the owner's own day. Lectures watched on 23 Oct
    // (the expected merge day) are grandfathered; one watched ON the gate day
    // needs its quiz (the comparison is a strict <).
    const on23 = await run("watched 23 Oct", watched("2026-10-23"));
    const onGate = await run("watched on the gate day", watched(GATE));
    const sealedRun = await run("gated, with ten sealed days", watched(AFTER), () => ({ studyDays: run10.slice().sort() }));
    const sealedBare = await run("no lectures, the same ten sealed days", () => ({}), () => ({ studyDays: run10.slice().sort() }));
    const nQ = gated.meta.items.filter(i => i.quiz).length, nNo = gated.meta.items.length - nQ;
    const schedLine = x => x.r.sched.map(s => s.k + "=" + s.got + (s.got === s.want ? "" : "(want " + s.want + ")")).join(" ");
    check("the fixture day has gated and quiz-less lectures; dates from QUIZ_GATE_FROM " + GATE + " (grandfathered " + BEFORE + ", gated " + AFTER + ", today " + TODAY + ")",
      nQ > 0 && nNo > 0 && gated.meta.gate === GATE && BEFORE >= P, nQ + " with a quiz, " + nNo + " without");
    check("schedDone: watched after the gate with the quiz not passed is NOT done; a quiz-less watched lecture is",
      gated.r.sched.every(s => s.got === s.want) && gated.r.sched.some(s => !s.got) && gated.r.sched.some(s => s.got), schedLine(gated));
    check("schedDone: a passed quiz makes a watched lecture done", pass.r.sched.every(s => s.got === s.want && s.got), schedLine(pass));
    check("schedDone: watched before the gate is done without a quiz (grandfathered)", gf.r.sched.every(s => s.got === s.want && s.got), schedLine(gf));
    check("T-056 r3: QUIZ_GATE_FROM is 2026-10-24, so lectures watched on Fri 23 Oct count as done with no quiz (grandfathered) and the day paints completed",
      GATE === "2026-10-24" && on23.r.sched.every(s => s.got === s.want && s.got) && on23.r.status === "completed", schedLine(on23) + "; " + on23.r.status);
    check("T-056 r3: a lecture watched ON the gate day (" + GATE + ") still needs its quiz (strict <): not done, the day partial",
      onGate.r.sched.every(s => s.got === s.want) && onGate.r.sched.some(s => !s.got) && onGate.r.status === "partial", schedLine(onGate) + "; " + onGate.r.status);
    check("no page errors (T-056 r3 gate-day fixtures)", on23.errors.length === 0 && onGate.errors.length === 0, on23.errors.concat(onGate.errors).join(" | "));
    check("dayStatus follows: partial while a quiz is open, completed once passed or grandfathered",
      gated.r.status === "partial" && pass.r.status === "completed" && gf.r.status === "completed",
      "gated " + gated.r.status + ", passed " + pass.r.status + ", grandfathered " + gf.r.status);
    check("backlogCount follows: an unpassed quiz is still owed, a pass or a grandfathered watch is not",
      [gated, pass, gf].every(x => x.r.backlog === x.r.owed) && gated.r.backlog - pass.r.backlog === nQ,
      [gated, pass, gf].map(x => x.name + " " + x.r.backlog + " (want " + x.r.owed + ")").join(", "));
    check("the lock: the first lecture of a course never; a lecture after a quiz-less one never (watched or not)",
      gated.r.lockFirst === false && gated.r.lockQuizless === false,
      "math120 lecture 1 " + gated.r.lockFirst + "; ai200 0.1 and 1.0, each after a quiz-less lecture (one unwatched), " + gated.r.lockQuizless);

    // ---- lock from go-live only (owner, 2026-10-15) ----
    // X is planned before the gate, Y1..Y3 on or after it (dates walked above).
    {
      check("the fixture chain crosses the gate (not vacuous)", !!CH && plan.dates[CH.X] < GATE && plan.dates[CH.Y1] >= GATE,
        CH ? CH.X + " " + plan.dates[CH.X] + " | " + CH.Y1 + " " + plan.dates[CH.Y1] + " | " + CH.Y2 + " | " + CH.Y3 + " (gate " + GATE + ")" : "no course has one");
      const lockState = async lessons => {
        const sc = await scenario(browser, TODAY, { lessons });
        const r = await sc.page.evaluate(([CH, cid]) => { const T = window.__brickfordTest, pt = k => k.split(".").slice(1).map(Number);
          return { y1: T.lockedBy(cid, ...pt(CH.Y1)), y2: T.lockedBy(cid, ...pt(CH.Y2)), y3: T.lockedBy(cid, ...pt(CH.Y3)), root3: T.lockRoot(cid, ...pt(CH.Y3)) }; }, [CH, CH && CH.cid]);
        await sc.ctx.close();
        return { r, errors: sc.errors };
      };
      if (CH) {
        const none = await lockState({});
        check("a lecture planned before the gate, not watched, does not lock its successor", none.r.y1 === false, CH.Y1 + " locked " + none.r.y1);
        check("a lecture planned on or after the gate, not watched, locks its successor", none.r.y2 === true, CH.Y2 + " locked " + none.r.y2);
        check("a chain across the gate locks only from the gate on: the root of " + CH.Y3 + " is " + CH.Y1 + ", not " + CH.X,
          none.r.y3 === true && none.r.root3 === CH.Y1, "root " + none.r.root3);
        const W = (d, more) => Object.assign({ done: true, doneAt: d, notes: "", checks: [] }, more || {});
        const gatedY1 = await lockState({ [CH.Y1]: W(AFTER) });
        const passY1 = await lockState({ [CH.Y1]: W(AFTER, { quiz: Object.assign({}, PASS) }) });
        const gfY1 = await lockState({ [CH.Y1]: W(BEFORE) });
        check("after the gate: watched with the quiz not passed still locks the next; a pass or a watch before the gate opens it",
          gatedY1.r.y2 === true && passY1.r.y2 === false && gfY1.r.y2 === false,
          "watched " + gatedY1.r.y2 + ", passed " + passY1.r.y2 + ", watched before the gate " + gfY1.r.y2);
        check("no page errors (lock from go-live)", [none, gatedY1, passY1, gfY1].every(x => x.errors.length === 0), [none, gatedY1, passY1, gfY1].map(x => x.errors.join(" | ")).join(" "));
      }
    }
    const wantCU = gf.meta.items.filter(i => i.quiz).map(i => i.k);
    check("catchUpQuizzes lists the grandfathered lectures with a quiz not passed, in course order, and nothing gated or passed",
      JSON.stringify(gf.r.catchUp.slice().sort()) === JSON.stringify(wantCU.slice().sort()) && gated.r.catchUp.length === 0 && pass.r.catchUp.length === 0 &&
        gf.r.catchUp.indexOf("math120.0.0") < gf.r.catchUp.indexOf("math120.0.2"),
      "grandfathered " + gf.r.catchUp.join(",") + "; gated " + gated.r.catchUp.length + "; passed " + pass.r.catchUp.length);
    check("the streak is unchanged by the gate: open quizzes do not touch sealed days",
      sealedRun.r.streak === sealedBare.r.streak && sealedRun.r.best === sealedBare.r.best && sealedBare.r.streak >= 8,
      "with open quizzes " + sealedRun.r.streak + " (best " + sealedRun.r.best + "), without lectures " + sealedBare.r.streak + " (best " + sealedBare.r.best + ")");
    check("no page errors (quiz gate)", [gated, pass, gf, sealedRun, sealedBare].every(x => x.errors.length === 0),
      [gated, pass, gf, sealedRun, sealedBare].map(x => x.errors.join(" | ")).join(" "));

    // Review r1: unmark, then mark watched again, through the page. A lecture
    // first watched before the gate stays grandfathered: cleared, on the
    // catch-up list, and not holding the next lecture.
    {
      // CH.Y1, planned after the gate, watched ahead of its day before it.
      const k = CH ? CH.Y1 : "math120.0.0", nx = CH ? CH.Y2 : "math120.0.1";
      const { ctx, page, errors } = await scenario(browser, TODAY, { lessons: { [k]: { done: true, doneAt: BEFORE, notes: "", checks: [] } } });
      const at = () => page.evaluate(([k, nx]) => { const T = window.__brickfordTest, st = (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").lessons || {})[k] || null;
        const p = nx.split("."); return { cleared: T.lessonCleared(k), lock: T.lockedBy(p[0], +p[1], +p[2]), cu: T.catchUpQuizzes().some(x => x.k === k), st }; }, [k, nx]);
      const before = await at();
      const press = async want => {
        await page.evaluate(() => { const c = document.querySelector("#view > *"); if (c) c.setAttribute("data-logic-stale", "1"); });
        await page.click("#view [data-act=toggleDone]");
        await page.waitForFunction(w => !document.querySelector("#view [data-logic-stale]") &&
          ((document.querySelector("#view [data-act=toggleDone]") || {}).textContent || "").trim() === w, want, { timeout: 8000 });
      };
      let off = {}, again = {}, harness = "";
      try {
        await page.evaluate(k => { location.hash = "#/lesson/" + k.split(".").join("/"); }, k);
        await page.waitForSelector("#view [data-act=toggleDone]", { timeout: 8000 });
        await press("Mark watched");
        off = await at();
        await press("Unmark watched");
        again = await at();
      } catch (e) { harness = "harness: " + e.message.split("\n")[0] + " (the lecture page lost its watched control — locked?) "; }
      check("unmark then re-mark keeps a lecture first watched before the gate grandfathered (cleared, on catch-up, the next lecture open)",
        !harness && !!CH && before.cleared && !before.lock && off.st && !off.st.done && off.st.firstDoneAt === BEFORE && off.lock === true &&
          again.cleared && !again.lock && again.cu && again.st.done && again.st.doneAt === TODAY && again.st.firstDoneAt === BEFORE,
        harness + JSON.stringify({ before, off: off.st, again }));
      check("no page errors (re-mark)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  }

  // ---- T-056: reset seven keeps what was watched, and nothing goes half done ----
  // loop/specs/T-056-reset-seven. The owner watched the lectures of the OLD
  // plan's days 1-8 (START 2026-10-05) between 16 and 22 Oct, no quizzes, and
  // asked for 16 Oct to be day 1 without rewatching anything. Nothing about a
  // lecture is keyed by date, so those lectures are the new plan's days 1-8
  // too. Under the gate T-043 shipped (16 Oct) every one of them would need its
  // quiz and days 1-7 would paint "Part" — the half-done bug. With the gate at
  // this change's ship date they are grandfathered: the days paint done, the
  // quizzes wait on the catch-up list, and on Sun 25 Oct (day 8, its lectures
  // already watched) the next action is the first lecture not yet watched,
  // read from the work-ahead plan, never a watched one. The old plan is read
  // from the app itself, curriculum.js served with the old START_DATE.
  {
    const GATE = await (async () => { const p = await scenario(browser, "2026-11-01", null);
      const g = await p.page.evaluate(() => window.__brickfordTest.QUIZ_GATE_FROM); await p.ctx.close(); return g; })();
    const oldCtx = await browser.newContext({ timezoneId: "UTC", reducedMotion: "reduce" });
    await oldCtx.route("https://api.github.com/**", r => { githubHits++; return r.abort(); });
    const curSrc = require("fs").readFileSync(path.join(path.resolve(__dirname, ".."), "platform/data/curriculum.js"), "utf8");
    const oldSrc = curSrc.replace(/DAR\.START_DATE = "[0-9-]+";/, 'DAR.START_DATE = "2026-10-05";');
    await oldCtx.route(/\/data\/curriculum\.js/, r => r.fulfill({ status: 200, contentType: "application/javascript", body: oldSrc }));
    await oldCtx.clock.setFixedTime(new Date("2026-10-04T12:00:00Z"));
    const oldPage = await oldCtx.newPage();
    await oldPage.goto(URL + "/__test", { waitUntil: "load" });
    await oldPage.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
    const oldPlan = await oldPage.evaluate(() => { const T = window.__brickfordTest, keys = [];
      for (let i = 0; i < 8; i++) T.scheduledFor(T.dateForStudy(i)).forEach(it => { if (!it.pseudo) { const k = it.cid + "." + it.ui + "." + it.li; if (keys.indexOf(k) < 0) keys.push(k); } });
      return { start: window.DAR.START_DATE, keys }; });
    await oldCtx.close();
    const WATCH_ON = ["2026-10-16", "2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22"];
    const lessons = {};
    oldPlan.keys.forEach((k, i) => { lessons[k] = { done: true, doneAt: WATCH_ON[i % WATCH_ON.length], notes: "", checks: [] }; });
    const NOW = "2026-10-25";
    const DAYS7 = ["2026-10-16", "2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"];
    const { ctx, page, errors } = await scenario(browser, NOW, { lessons });
    const r = await page.evaluate(([DAYS7, NOW]) => {
      const T = window.__brickfordTest, sums = window.DAR.SUMMARIES || {};
      return { start: window.DAR.START_DATE, idx: DAYS7.map(d => T.studyIndex(d)), nowIdx: T.studyIndex(NOW),
        status: DAYS7.map(d => T.dayStatus(d)), sat17: T.dayStatus("2026-10-17"),
        sched: DAYS7.concat([NOW]).map(d => T.scheduledFor(d).filter(it => !it.pseudo).map(it => [it.cid + "." + it.ui + "." + it.li, T.schedDone(it)])),
        cu: T.catchUpQuizzes().map(x => x.k), quizK: Object.keys(sums).filter(k => ((sums[k] || {}).checks || []).length) };
    }, [DAYS7, NOW]);
    const watchedK = new Set(oldPlan.keys);
    const withQuiz = oldPlan.keys.filter(k => r.quizK.indexOf(k) >= 0);
    check("T-056 fixture: the old plan's days 1-8 read from START 2026-10-05 (" + oldPlan.keys.length + " lectures), watched 16-22 Oct, no quiz passed; " + withQuiz.length + " of them have a quiz; gate " + GATE,
      oldPlan.start === "2026-10-05" && oldPlan.keys.length > 20 && withQuiz.length > 5 && r.start === "2026-10-16" &&
        r.idx.join() === "0,1,2,3,4,5,6" && r.nowIdx === 7 && r.sat17 === "rest",
      "new indices " + r.idx.join() + ", 25 Oct index " + r.nowIdx + ", Sat 17 Oct " + r.sat17);
    const notDone = r.sched.flat().filter(([k, d]) => !d).map(([k]) => k);
    check("T-056: every lecture the new plan puts on days 1-8 was watched and counts as done (grandfathered, no quiz needed)",
      r.sched.every(day => day.length > 0) && r.sched.flat().every(([k, d]) => watchedK.has(k) && d),
      notDone.length ? "not done: " + notDone.join(",") : r.sched.map(d => d.length).join("+") + " lectures");
    check("T-056: days 1-7 (16-23 Oct, Sat 17 Oct rest) paint completed, none partial",
      r.status.every(s => s === "completed"), DAYS7.map((d, i) => d.slice(5) + " " + r.status[i]).join(", "));
    const cuMissing = withQuiz.filter(k => r.cu.indexOf(k) < 0);
    check("T-056: their quizzes stay on the catch-up list", cuMissing.length === 0, cuMissing.length ? "missing " + cuMissing.join(",") : r.cu.length + " on the list");
    // The calendar, as drawn: no "Part" dot on those days, and no lock on the day view.
    await page.evaluate(() => { location.hash = "#/calendar"; });
    await page.waitForSelector("#view [data-cal-day='2026-10-16']", { state: "attached", timeout: 8000 });
    const cal = await page.evaluate(DAYS7 => DAYS7.map(d => { const c = document.querySelector("#view [data-cal-day='" + d + "'] .cmark");
      return c ? c.className.replace("cmark ", "") : "none"; }), DAYS7);
    check("T-056: the calendar draws days 1-7 done (dfull), no Part (dhalf)", cal.every(c => c === "dfull"), DAYS7.map((d, i) => d.slice(5) + " " + cal[i]).join(", "));
    // The dashboard on Sun 25 Oct: the next action and the rail.
    await page.evaluate(() => { const c = document.querySelector("#view > *"); if (c) c.setAttribute("data-logic-stale", "1"); location.hash = "#/"; });
    await page.waitForFunction(() => !document.querySelector("#view [data-logic-stale]") && document.querySelector("#view .card.one.lead .one-go"), null, { timeout: 8000 });
    const dash = await page.evaluate(() => { const lead = document.querySelector("#view .card.one.lead"), rail = document.querySelector("#rail a.btn");
      return { href: lead.querySelector(".one-go").getAttribute("href"), kind: lead.querySelector(".one-kind").textContent,
        hint: lead.querySelector(".one-hint").textContent, backlog: window.__brickfordTest.backlogCount(), rail: rail ? rail.getAttribute("href") : null,
        lessonLinks: [...document.querySelectorAll("#view a[href^='#/lesson/']")].filter(a => !a.classList.contains("done-row")).map(a => a.getAttribute("href")),
        doneRows: document.querySelectorAll("#view a.done-row[href^='#/lesson/']").length }; });
    const keyOf = h => { const m = /^#\/lesson\/([^/]+)\/(\d+)\/(\d+)$/.exec(h || ""); return m ? m[1] + "." + m[2] + "." + m[3] : null; };
    const nk = keyOf(dash.href);
    const firstUnwatched = nk ? await page.evaluate(nk => { const cid = nk.split(".")[0], c = window.DAR.COURSES.find(x => x.id === cid), flat = [];
      c.units.forEach((u, ui) => u.lessons.forEach((_, li) => flat.push(cid + "." + ui + "." + li))); return flat; }, nk) : [];
    const prevK = firstUnwatched[firstUnwatched.indexOf(nk) - 1];
    check("T-056: on Sun 25 Oct (day 8, its lectures already watched) the next action opens the first lecture not yet watched",
      !!nk && !watchedK.has(nk) && !!prevK && watchedK.has(prevK) && !/^(Quiz|Watch): /.test(dash.kind) && keyOf(dash.rail) === nk,
      JSON.stringify({ next: nk, title: dash.kind, prev: prevK, rail: dash.rail }));
    const rewatch = dash.lessonLinks.map(keyOf).filter(k => k && watchedK.has(k) && k !== nk);
    check("T-056: nothing on the dashboard asks to re-watch a watched lecture (a watched one shows only as a ticked done row)",
      !watchedK.has(nk) && rewatch.length === 0 && dash.doneRows > 0, rewatch.length ? "open links to watched: " + rewatch.join(",")
        : dash.lessonLinks.length + " open lesson link(s), none watched; " + dash.doneRows + " ticked done row(s)");
    check("T-056: nothing is owed, so the work-ahead card says \"ahead of plan\"", dash.backlog === 0 && /today is done · ahead of plan$/.test(dash.hint),
      "backlog " + dash.backlog + ", hint \"" + dash.hint + "\"");
    check("no page errors (T-056 watched days)", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // Review r1, finding 4: the same, with one earlier lecture (MATH 130's
    // first, plan day 3) never watched. Today is still cleared, so the card
    // works ahead, but it must not claim "ahead of plan": it says what is
    // owed, as the dashboard's "owed from earlier days" row counts it.
    const owedK = "math130.0.0";
    const less = Object.assign({}, lessons); delete less[owedK];
    const o = await scenario(browser, NOW, { lessons: less });
    await o.page.evaluate(() => { location.hash = "#/"; });
    await o.page.waitForSelector("#view .card.one.lead .one-go", { timeout: 8000 });
    const od = await o.page.evaluate(() => ({ today: window.__brickfordTest.scheduledFor(window.__brickfordTest.dateForStudy(7)).filter(it => !it.pseudo).every(it => window.__brickfordTest.schedDone(it)),
      backlog: window.__brickfordTest.backlogCount(), hint: document.querySelector("#view .card.one.lead .one-hint").textContent,
      href: document.querySelector("#view .card.one.lead .one-go").getAttribute("href") }));
    check("T-056: today cleared with a lecture owed (" + owedK + "): the card says \"today is done · 1 owed\", never \"ahead of plan\"",
      od.today && od.backlog === 1 && /today is done · 1 owed$/.test(od.hint) && !/ahead of plan/.test(od.hint) && !less[keyOf(od.href)],
      JSON.stringify(od));
    // Review r2, finding 2: and the card opens THAT lecture — the earliest
    // owed, in plan order — not the next study day's first uncleared one.
    check("T-056: with " + owedK + " owed, the work-ahead card opens it (the first lecture not watched, in plan order)",
      keyOf(od.href) === owedK,
      JSON.stringify(od));
    check("no page errors (T-056 owed)", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  }

  // ---- T-056 r2: Sunday stays the seal-and-revision day (owner, "Keep Sunday") ----
  // With a Friday start, plan weeks run Fri-Thu, so "Seal the week · Week N"
  // on a Sunday named a plan week two days in. The owner kept Sunday: each
  // Sunday seals and revises the six study days before it, Sun-Fri, and the
  // first, Sun 25 Oct, takes the start to Fri 23 Oct (days 1-7). Revision
  // weeks are not plan weeks. The ranges below are the owner's, written out;
  // the week a date answers to is worked out here from the Sundays alone (the
  // first revision Sunday on or after it), never from the app's arithmetic.
  {
    const OWNER = [["2026-10-16", "2026-10-23", "2026-10-25"], ["2026-10-25", "2026-10-30", "2026-11-01"], ["2026-11-01", "2026-11-06", "2026-11-08"],
      ["2026-11-08", "2026-11-13", "2026-11-15"], ["2026-11-15", "2026-11-20", "2026-11-22"], ["2026-11-22", "2026-11-27", "2026-11-29"]];
    const isSun = iso => new Date(iso + "T00:00:00Z").getUTCDay() === 0;
    const revSundays = days.filter(d => isSun(d) && d >= "2026-10-25");
    const revOf = d => 1 + revSundays.findIndex(s => s >= d);
    const span = planDays.filter(d => d <= "2028-10-15");
    const p = await scenario(browser, "2026-11-01", null);
    const r = await p.page.evaluate(span => { const T = window.__brickfordTest;
      const weeks = []; for (let n = 1; T.revisionWeek(n).sun <= span[span.length - 1]; n++) weeks.push(T.revisionWeek(n));
      return { weeks, of: span.map(d => T.revisionWeekOf(d)), ics: T.buildICS(),
        study: span.filter(d => T.studyIndex(d) >= 0) }; }, span);
    const got6 = r.weeks.slice(0, 6).map(w => [w.from, w.to, w.sun]);
    check("T-056 r2: revision weeks 1-6 are the owner's: 16-23 Oct (revised Sun 25 Oct), then 25-30 Oct, 1-6 Nov, 8-13 Nov, 15-20 Nov, 22-27 Nov, each revised the Sunday after",
      JSON.stringify(got6) === JSON.stringify(OWNER) && r.weeks.slice(0, 6).every((w, i) => w.r === i + 1), JSON.stringify(got6));
    const ofBad = span.map((d, i) => [d, r.of[i], revOf(d)]).filter(x => x[1] !== x[2]);
    check("T-056 r2: every date to Oct 2028 answers to the revision week of the first revision Sunday on or after it (" + span.length + " dates)",
      ofBad.length === 0, ofBad.length ? ofBad.length + " wrong, first " + ofBad[0].join(" -> ") : "first " + span[0] + " -> " + r.of[0]);
    const cover = {}; let shapeBad = null;
    r.weeks.forEach(w => {
      const inW = r.study.filter(d => d >= w.from && d <= w.to);
      inW.forEach(d => { cover[d] = (cover[d] || 0) + 1; });
      const want = w.r === 1 ? 7 : 6;
      if (!shapeBad && (inW.length !== want || !isSun(w.sun) || new Date(w.to + "T00:00:00Z").getUTCDay() !== 5 || w.to !== addDays(w.sun, -2) ||
        (w.r > 1 && w.from !== addDays(w.sun, -7)))) shapeBad = JSON.stringify(w) + " holds " + inW.length + " study days";
    });
    const last = r.weeks[r.weeks.length - 1].to;
    const coverBad = r.study.filter(d => d <= last && cover[d] !== 1);
    check("T-056 r2: the revision weeks partition the study days: week 1 holds 7, every other 6, each ends on a Friday and is revised two days later, a Sunday",
      !shapeBad && coverBad.length === 0 && r.weeks.length > 100, shapeBad || (coverBad.length ? coverBad.length + " study day(s) not in exactly one week, first " + coverBad[0] : r.weeks.length + " weeks to " + last));
    const ev = (r.ics.split("BEGIN:VEVENT").find(e => /UID:brickford-review@/.test(e)) || "");
    check("T-056 r2: the exported calendar's weekly review starts Sun 25 Oct 18:00, weekly on Sundays (BYDAY=SU)",
      /DTSTART:20261025T180000/.test(ev) && /RRULE:FREQ=WEEKLY;BYDAY=SU\r\n/.test(ev), ev.replace(/\r\n/g, " | ").slice(0, 200));
    check("no page errors (T-056 r2 arithmetic)", p.errors.length === 0, p.errors.join(" | "));
    await p.ctx.close();

    // The calendar's day view offers the seal only on a revision Sunday, and
    // names the week it seals; the Week page seals that week, never the plan
    // week in progress. One clock per day.
    const short = iso => Number(iso.slice(8)) + " " + new Date(iso + "T00:00:00Z").toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    const label = n => { const [a, b] = OWNER[n - 1]; return "Week " + n + " · " + (a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) + "–" + short(b) : short(a) + "–" + short(b)); };
    const DAYS = [["2026-10-18", null, 1, "Opens Sunday 25 Oct · 7 days"], ["2026-10-23", null, 1, "Opens Sunday 25 Oct · 2 days"],
      ["2026-10-24", null, 1, "Opens Sunday 25 Oct · 1 day"], ["2026-10-25", 1, 1, "Ready to seal"], ["2026-10-26", null, 2, "Opens Sunday 1 Nov · 6 days"],
      ["2026-10-30", null, 2, "Opens Sunday 1 Nov · 2 days"], ["2026-11-01", 2, 2, "Ready to seal"], ["2026-11-05", null, 3, "Opens Sunday 8 Nov · 3 days"],
      ["2026-11-08", 3, 3, "Ready to seal"]];
    for (const [d, sealN, weekN, state] of DAYS) {
      const s = await scenario(browser, d, null);
      await s.page.evaluate(() => { location.hash = "#/calendar"; });
      await s.page.waitForSelector("#view .cd-hb", { timeout: 8000 });
      const tiles = await s.page.evaluate(() => [...document.querySelectorAll("#view .cd-hb")].map(a =>
        [a.querySelector(".tl-t").textContent, a.querySelector(".tl-m").textContent.replace(/ /g, " ")]));
      const seal = tiles.filter(t => t[0] === "Seal the week");
      check("T-056 r2: " + d + " (" + new Date(d + "T00:00:00Z").toLocaleString("en-US", { weekday: "short", timeZone: "UTC" }) + ") " +
          (sealN ? "offers the seal, \"30 min · " + label(sealN) + "\"" : "offers no seal"),
        sealN ? seal.length === 1 && seal[0][1] === "30 min · " + label(sealN) : seal.length === 0, JSON.stringify(seal));
      await s.page.evaluate(() => { const c = document.querySelector("#view > *"); if (c) c.setAttribute("data-logic-stale", "1"); location.hash = "#/review"; });
      await s.page.waitForFunction(() => !document.querySelector("#view [data-logic-stale]") && document.querySelector("#view .wk-state"), null, { timeout: 8000 });
      const wk = await s.page.evaluate(() => ({ h1: __plain(document.querySelector("#view h1")), state: document.querySelector("#view .wk-state").textContent }));
      check("T-056 r2: " + d + " the Week page is \"Week " + weekN + "\" and reads \"" + state + "\"", wk.h1 === "Week " + weekN && wk.state === state, JSON.stringify(wk));
      if (d === "2026-11-01") {
        await s.page.fill("#rvShipped", "a repo");
        await s.page.click("#view [data-act=logWeek]");
        await s.page.waitForFunction(() => /Sealed/.test((document.querySelector("#view .wk-state") || {}).textContent || ""), null, { timeout: 8000 });
        const st = await s.page.evaluate(() => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}"));
        const e = (st.ledger || [])[(st.ledger || []).length - 1];
        check("T-056 r2: sealing on Sun 1 Nov (plan day 14, plan week 3 running) stores revision week 2 (25-30 Oct), and the chain says week2",
          (st.weeks || []).length === 1 && st.weeks[0].week === 2 && st.weeks[0].date === d && !!e && e.type === "week" && e.ref === "week2",
          JSON.stringify({ weeks: st.weeks, ev: e && { type: e.type, ref: e.ref } }));
      }
      check("no page errors (T-056 r2 " + d + ")", s.errors.length === 0, s.errors.join(" | "));
      await s.ctx.close();
    }

    // Review r2, finding 3: a week sealed under an earlier start (Week 1 on
    // 11 Oct, reset six's plan) carries the same number as revision week 1.
    // On Sun 25 Oct it must not read as this week's seal, and sealing must
    // keep it and append the new one. (Review r3: across a sync too, below.)
    {
      const OLD = { week: 1, date: "2026-10-11", shipped: "an old-plan repo", dsa: 1, posts: 0, revenue: 0, notes: "before reset seven" };
      const o = await scenario(browser, "2026-10-25", { weeks: [OLD] });
      await o.page.evaluate(() => { location.hash = "#/review"; });
      await o.page.waitForSelector("#view .wk-state", { timeout: 8000 });
      const st0 = await o.page.evaluate(() => document.querySelector("#view .wk-state").textContent);
      check("T-056 r3: Sun 25 Oct with a pre-reset Week 1 sealed 11 Oct: the Week page reads \"Ready to seal\", not \"Sealed 11 Oct\"", st0 === "Ready to seal", "\"" + st0 + "\"");
      await o.page.fill("#rvShipped", "flashcards-cli");
      await o.page.click("#view [data-act=logWeek]");
      await o.page.waitForFunction(() => /Sealed/.test((document.querySelector("#view .wk-state") || {}).textContent || ""), null, { timeout: 8000 }).catch(() => {});
      const after = await o.page.evaluate(() => ({ state: document.querySelector("#view .wk-state").textContent,
        weeks: (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").weeks || []) }));
      check("T-056 r3: sealing it keeps the pre-reset entry exactly and appends this week's (week 1, 25 Oct); the page reads \"Sealed 25 Oct\"",
        after.state === "Sealed 25 Oct" && after.weeks.length === 2 && JSON.stringify(after.weeks[0]) === JSON.stringify(OLD) &&
          after.weeks[1].week === 1 && after.weeks[1].date === "2026-10-25" && after.weeks[1].shipped === "flashcards-cli", JSON.stringify(after));
      check("no page errors (T-056 r3 pre-reset week)", o.errors.length === 0, o.errors.join(" | "));
      await o.ctx.close();
    }

    // Review r3: and across a sync. mergeState matched weeks by number alone,
    // so a pulled new Week 1 replaced the local old one. Remote [old, new] is
    // pulled into local [old, new], [old] and [new]; each time exactly one old
    // and one new Week 1 remain (read off the Week page's past list), and the
    // same pull again changes nothing.
    {
      const OLD = { week: 1, date: "2026-10-11", shipped: "an old-plan repo", dsa: 1, posts: 0, revenue: 0, notes: "before reset seven" };
      const NEW = { week: 1, date: "2026-10-25", shipped: "flashcards-cli", dsa: 0, posts: 0, revenue: 0, notes: "" };
      for (const [name, local] of [["[old, new]", [OLD, NEW]], ["[old]", [OLD]], ["[new]", [NEW]]]) {
        const m = await scenario(browser, "2026-11-01", { weeks: local });
        await m.page.evaluate(() => { location.hash = "#/review"; });
        await m.page.waitForSelector("#view .wk-weeks", { timeout: 8000 });
        const r = await m.page.evaluate(remote => {
          const T = window.__brickfordTest, pull = () => T.mergeState({ v: 1, device: "other", state: { weeks: JSON.parse(JSON.stringify(remote)) }, ledgers: {} }).changed;
          const first = pull(), second = pull();
          T.render();
          const cards = [...document.querySelectorAll("#view .wk-weeks > details .wk-h")].map(h => __plain(h).replace(/\u00a0/g, " "));
          return { first, second, cards };
        }, [OLD, NEW]);
        const old1 = r.cards.filter(c => c === "Week 111 Oct").length, new1 = r.cards.filter(c => c === "Week 125 Oct").length;
        check("T-056 r4: remote [old, new] pulled into local " + name + ": exactly one pre-reset Week 1 (11 Oct) and one new Week 1 (25 Oct), and a second pull changes 0",
          old1 === 1 && new1 === 1 && r.cards.length === 2 && r.second === 0, JSON.stringify(r));
        check("no page errors (T-056 r4 merge " + name + ")", m.errors.length === 0, m.errors.join(" | "));
        await m.ctx.close();
      }
    }

    // The Library's Sunday revision tiles: one per PDF, each its revision
    // week's range and the lectures the plan as drawn puts in it (counted
    // here from scheduledFor on an empty state, distinct lectures, pseudo
    // blocks left out, exactly as tools/revision-pdf.js counts them).
    const l = await scenario(browser, "2026-11-01", null);
    const lib = await l.page.evaluate(OWNER => { const T = window.__brickfordTest;
      const counts = OWNER.map(([a, b]) => { const k = new Set();
        for (let d = new Date(a + "T00:00:00Z"); d.toISOString().slice(0, 10) <= b; d.setUTCDate(d.getUTCDate() + 1))
          T.scheduledFor(d.toISOString().slice(0, 10)).forEach(it => { if (!it.pseudo) k.add(it.cid + "." + it.ui + "." + it.li); });
        return k.size; });
      location.hash = "#/library";
      return counts; }, OWNER);
    await l.page.waitForSelector("#view .lb-rev a", { timeout: 8000 });
    const tiles = await l.page.evaluate(() => [...document.querySelectorAll("#view .lb-rev a")].map(a =>
      [a.getAttribute("href"), __plain(a.querySelector(".pb-t")), a.querySelector(".pb-d").textContent]));
    const wantT = OWNER.map((_, i) => ["../revision/week-0" + (i + 1) + ".pdf", "Week " + (i + 1), label(i + 1).replace(/^Week \d+ · /, "") + " · " + lib[i] + " lectures"]);
    check("T-056 r2: the Library's six Sunday revision tiles are the revision weeks, each its range and its lecture count (" + lib.join(", ") + ")",
      JSON.stringify(tiles) === JSON.stringify(wantT) && lib.every(n => n > 0), JSON.stringify(tiles));
    check("no page errors (T-056 r2 Library)", l.errors.length === 0, l.errors.join(" | "));
    await l.ctx.close();
  }

  // T-062 moved day 1 to Sun 1 Nov (day 21 Sat 21 Nov). T-052: the monk-mode row. Day 1 was Fri 30 Oct 2026 and day 21 is Thu 19 Nov 2026 (T-061:
  // the owner reset the start to 30 Oct; T-057 had 21 days from 28 Oct, before it 90 from 24 Oct),
  // counted in calendar days (a Saturday counts); the dashboard shows the row only inside those
  // 21 days, linking to #/monk.
  for (const [now, want] of [["2026-10-31", null], ["2026-11-01", 1], ["2026-11-03", 3], ["2026-11-21", 21], ["2026-11-22", null]]) {
    const probe = await scenario(browser, now, STARTED);
    await probe.page.evaluate(() => { location.hash = "#/"; });
    await probe.page.waitForSelector("#view .dash-title", { state: "attached" });
    const r = await probe.page.evaluate(() => {
      const T = window.__brickfordTest;
      const a = document.querySelector("#view a.monk-row");
      return { url: T.MONK.url, row: !!a,
        href: a ? a.getAttribute("href") : null, blank: a ? a.target === "_blank" : null,
        // T-080 PR 2: Monk Mode is a row in the dashboard's one "Needs you" strip, so its title and day
        // are the row's own text, not a section header above it.
        head: a ? __plain(a.querySelector(".g-main")) : null,
        h: a ? Math.round(a.getBoundingClientRect().height) : null };
    });
    const day = await probe.page.evaluate(d => window.__brickfordTest.monkDay(d), now);
    // T-054 changed where the row goes: #/monk in the same window (it was
    // MONK.url in a new tab). The day, the head and the 44px are as they were.
    const ok = day === want && (want === null
      ? !r.row
      : r.row && r.href === "#/monk" && r.blank === false && new RegExp("^Monk ModeDay " + want + " of 21 \u00b7 ").test(r.head || "") && r.h >= 44);
    check("monk mode on " + now + ": " + (want === null ? "no row" : "day " + want + " of 21, a 44px row opening #/monk in the same window"), ok, JSON.stringify({ day, ...r }));
    check("no page errors (monk mode " + now + ")", probe.errors.length === 0, probe.errors.join(" | "));
    await probe.ctx.close();
  }

  // T-054: the Monk Mode page's arithmetic (loop/specs/T-054-monk-page/spec.md,
  // with the owner's amendment of 2026-10-23: Ja'fari Tehran, prayers combined
  // into 3). Expected values are stated here or worked out here in Node, never
  // read from the app.
  //
  // The prayer table is ONE line: the method the app must ship and the Manama
  // times it must give, within a minute. When the owner settles a method, this
  // line and PRAYER_METHOD in app.js are the whole change.
  const PRAYER_TABLE = { method: { fajr: 17.7, maghrib: 4.5, isha: 14, combine: true }, days: { "2026-10-22": { fajr: "04:24", dhuhr: "11:22", maghrib: "17:20" }, "2026-12-06": { fajr: "04:51", dhuhr: "11:29", maghrib: "17:04" }, "2027-01-15": { fajr: "05:07", dhuhr: "11:47", maghrib: "17:25" } } };
  {
    const probe = await scenario(browser, "2026-10-28", STARTED);
    const toMin = hm => +hm.slice(0, 2) * 60 + +hm.slice(3);
    const r = await probe.page.evaluate(days => {
      const T = window.__brickfordTest;
      const out = { method: T.PRAYER_METHOD, syncs: T.MONK_SYNCS, times: {} };
      for (const d of days) out.times[d] = T.monkPrayerTimes(d);
      return out;
    }, Object.keys(PRAYER_TABLE.days));
    check("PRAYER_METHOD is the table's method (" + JSON.stringify(PRAYER_TABLE.method) + ")",
      JSON.stringify(r.method) === JSON.stringify(PRAYER_TABLE.method), JSON.stringify(r.method));
    check("MONK_SYNCS ships false until T-053", r.syncs === false, String(r.syncs));
    for (const [d, want] of Object.entries(PRAYER_TABLE.days)) {
      const got = r.times[d] || {};
      const off = Object.keys(want).map(k => [k, typeof got[k] === "number" ? Math.abs(got[k] - toMin(want[k])) : Infinity]);
      check("prayer times, Manama, " + d + ": " + Object.entries(want).map(([k, v]) => k + " " + v).join(", ") + " within 1 minute",
        off.every(([, m]) => m <= 1), off.map(([k, m]) => k + " off by " + (isFinite(m) ? m.toFixed(2) : "missing")).join(", "));
    }

    // The port is the reference's: loop/design/monk-mode.html's own
    // prayerTimes, read from the file and run here, against the app's on all
    // 90 days, to 0.01 minute. The table above allows a minute, which a date
    // one day out stays inside (the times move under a minute a day); this
    // does not.
    {
      const html = require("fs").readFileSync(path.join(path.resolve(__dirname, ".."), "loop/design/monk-mode.html"), "utf8");
      const a = html.indexOf("  const d2r"), b = html.indexOf("  // ---------- the routine");
      const geo = /const LAT = ([\d.]+), LNG = ([\d.]+), TZH = (\d+)/.exec(html);
      let ref = null;
      try { ref = a > 0 && b > a && geo ? new Function("LAT", "LNG", "TZH", html.slice(a, b) + "\nreturn prayerTimes;")(+geo[1], +geo[2], +geo[3]) : null; } catch (e) { ref = null; }
      const span90 = range("2026-10-24", "2027-01-21");
      const app = await probe.page.evaluate(ds => ds.map(d => window.__brickfordTest.monkPrayerTimes(d)), span90);
      const KEYS = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
      const worst = ref ? span90.map((d, i) => { const r0 = ref(d); return KEYS.map(k => [d + " " + k, Math.abs(app[i][k] - r0[k])]); }).flat().sort((x, y) => y[1] - x[1])[0] : null;
      check("prayer times equal the reference's prayerTimes (loop/design/monk-mode.html) on all " + span90.length + " days, to 0.01 minute",
        !!worst && span90.length === 90 && worst[1] < 0.01, worst ? "worst " + worst[0] + " off by " + worst[1].toFixed(4) + " min" : "could not read the reference's prayerTimes");
    }

    // Combined and separate: the slots, and the prayer blocks in the routine.
    // 23 Oct 2026 is a Friday: no Jumu'ah, the grave visit stays.
    const FRI = "2026-10-23";
    const c = await probe.page.evaluate(d => {
      const T = window.__brickfordTest, on = T.PRAYER_METHOD, off = Object.assign({}, on, { combine: false });
      const pick = m => ({ slots: T.monkSlots(m).map(s => s.label), pt: T.monkPrayerTimes(d, m),
        blocks: T.monkPlanFor(d, m).filter(e => e.kind === "prayer").map(e => [e.title, e.start, e.end - e.start]),
        titles: T.monkPlanFor(d, m).map(e => e.title) });
      return { on: pick(on), off: pick(off) };
    }, FRI);
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    check("combine on: 3 chips, Fajr, Dhuhr & Asr, Maghrib & Isha", c.on.slots.join("|") === "Fajr|Dhuhr & Asr|Maghrib & Isha", c.on.slots.join("|"));
    check("combine on: 3 prayer blocks, Fajr 15 min at Fajr, Dhuhr & Asr 25 min at Dhuhr, Maghrib & Isha 25 min at Maghrib",
      c.on.blocks.length === 3 && c.on.blocks[0][0] === "Fajr" && near(c.on.blocks[0][1], c.on.pt.fajr) && c.on.blocks[0][2] === 15 &&
      c.on.blocks[1][0] === "Dhuhr & Asr" && near(c.on.blocks[1][1], c.on.pt.dhuhr) && c.on.blocks[1][2] === 25 &&
      c.on.blocks[2][0] === "Maghrib & Isha" && near(c.on.blocks[2][1], c.on.pt.maghrib) && c.on.blocks[2][2] === 25, JSON.stringify(c.on.blocks));
    check("combine off: 5 chips and 5 prayer blocks, each at its own time",
      c.off.slots.join("|") === "Fajr|Dhuhr|Asr|Maghrib|Isha" && c.off.blocks.length === 5 &&
      ["fajr", "dhuhr", "asr", "maghrib", "isha"].every((k, i) => near(c.off.blocks[i][1], c.off.pt[k])), JSON.stringify(c.off.blocks));
    // The owner's routine (amendment 2026-10-23, second message), every
    // block but the prayers, by weekday, stated here as the table was given.
    const BASE = [[330, 10, "Journaling"], [340, 20, "Meditation"], [360, 90, "Gym"], [360, 45, "German \u2014 Easy German podcast"],
      [450, 180, "Brickford \u2014 Deep Track"], [630, 45, "Scripting"], [720, 120, "Working \u2014 business"], [830, 10, "Post short-form"], [840, 90, "Nap"],
      [930, 10, "German \u2014 speaking"], [940, 10, "German \u2014 writing"], [950, 70, "Working \u2014 business"], [1080, 25, "German \u2014 reading"],
      [1105, 155, "Working \u2014 business"], [1260, 55, "Reading"], [1315, 5, "Plan tomorrow"]];
    const ROUTINE = dw => {
      let b = BASE.map(x => x.slice());
      if (dw === 0 || dw === 3) b[6][2] = "Editing \u2014 stream \u2192 clips";
      if (dw === 2 || dw === 6) b = b.filter(x => x[0] !== 1105).concat([[1140, 120, "Stream (English)"]]);
      if (dw === 5) b.push([480, 60, "Grandmother \u2014 grave visit"]);
      if (dw === 0) b.push([1080, 30, "Weekly review"]);
      return b.map(x => x.join(" ")).sort();
    };
    const WEEK = range("2026-10-25", "2026-10-31");
    const rt = await probe.page.evaluate(ds => ds.map(d => window.__brickfordTest.monkPlanFor(d).filter(e => e.kind !== "prayer").map(e => [e.start, e.end - e.start, e.title].join(" ")).sort()), WEEK);
    WEEK.forEach((d, i) => {
      const want = ROUTINE(new Date(d + "T00:00:00Z").getUTCDay());
      const miss = want.filter(x => !rt[i].includes(x)), extra = rt[i].filter(x => !want.includes(x));
      check("the routine on " + d + " (" + ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d + "T00:00:00Z").getUTCDay()] + "): " + want.length + " blocks as the owner gave them",
        miss.length === 0 && extra.length === 0, "missing " + JSON.stringify(miss) + ", extra " + JSON.stringify(extra));
    });
    check("Friday " + FRI + ": no Jumu'ah block, the grave visit stays",
      !c.on.titles.some(t => /jumu/i.test(t)) && !c.off.titles.some(t => /jumu/i.test(t)) && c.on.titles.includes("Grandmother — grave visit"), c.on.titles.join(", "));

    // The day score (T-057): the owner's five priorities and nothing else —
    // prayer on time (all 3 blocks), no sin (nosin === true), work >= 10 h,
    // Brickford >= 3 h (the NEW key bfh; an old boolean `brickford` is not
    // hours), German (all 4 chips). n is 5 whatever the prayer method.
    // Each fixture says what it gets, by hand.
    const ALL3 = { fajr: true, dhuhrAsr: true, maghribIsha: true };
    const GER = { podcast: true, speak: true, write: true, read: true };
    const PRI = { prayers: ALL3, nosin: true, work: 10, bfh: 3, german: GER };
    const ALSO = { meditate: true, read: true, clean: true, plan: true, phone: 1, gym: 1, shorts: 2, video: 1, scripts: 1, stream: 1, clips: 4, book: 1, brickford: true };
    const without = k => { const o = Object.assign({}, PRI); delete o[k]; return o; };
    const SCORE = [
      ["nothing logged", {}, 0],
      ["all five priorities, every Also item undone", PRI, 5],
      ["every Also item done, no priorities", ALSO, 0],
      ["all five and every Also item", Object.assign({}, ALSO, PRI), 5],
      ["brickford: true alone does not satisfy Brickford", { brickford: true }, 0],
      ["four priorities + brickford: true instead of bfh", Object.assign(without("bfh"), { brickford: true }), 4],
      ["bfh 3 counts", { bfh: 3 }, 1],
      ["bfh 2.5 does not", { bfh: 2.5 }, 0],
      ["work 10 counts", { work: 10 }, 1],
      ["work 9.5 does not", { work: 9.5 }, 0],
      ["nosin required: the other four, nosin missing", without("nosin"), 4],
      ["nosin required: the other four, nosin false", Object.assign({}, PRI, { nosin: false }), 4],
      ["nosin true alone", { nosin: true }, 1],
      ["Fajr only is not prayer on time", { prayers: { fajr: true } }, 0],
      ["German 3 of 4 does not count", { german: { podcast: true, speak: true, write: true } }, 0],
      ["German as a bare true (the old shape) does not count", { german: true }, 0],
      ["a separate-prayer key does not count when combined", { prayers: { dhuhr: true, asr: true } }, 0],
    ];
    const sc = await probe.page.evaluate(F => F.map(([, rec]) => window.__brickfordTest.monkScore(rec)), SCORE);
    SCORE.forEach(([name, , done], i) => {
      const want = { done, n: 5, pct: Math.round(100 * done / 5) };
      check("score: " + name + " = " + done + " of 5 (" + want.pct + "%)", JSON.stringify(sc[i]) === JSON.stringify(want), JSON.stringify(sc[i]));
    });
    const sc5 = await probe.page.evaluate(() => { const T = window.__brickfordTest, off = Object.assign({}, T.PRAYER_METHOD, { combine: false });
      return [T.monkScore({ prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, work: 10 }, off),
        T.monkScore({ prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true }, work: 10 }, off)]; });
    check("score, combine off: all 5 prayers + work = 2 of 5; 4 of 5 prayers + work = 1 of 5",
      JSON.stringify(sc5) === JSON.stringify([{ done: 2, n: 5, pct: 40 }, { done: 1, n: 5, pct: 20 }]), JSON.stringify(sc5));
    const md = await probe.page.evaluate(() => ({ from: window.__brickfordTest.MONK.from, days: window.__brickfordTest.MONK.days }));
    check("MONK is 21 days from Sun 1 Nov 2026 (T-062; T-061 had Fri 30 Oct)", md.from === "2026-11-01" && md.days === 21, JSON.stringify(md));

    // Weeks run Sunday to Saturday: every day from the Sunday before day 1 to
    // the Saturday after day 90, against getUTCDay() here.
    const span = range("2026-10-18", "2027-01-23");
    const ws = await probe.page.evaluate(ds => ds.map(d => window.__brickfordTest.monkWeekStart(d)), span);
    const wsBad = span.filter((d, i) => ws[i] !== addDays(d, -new Date(d + "T00:00:00Z").getUTCDay()) || new Date(ws[i] + "T00:00:00Z").getUTCDay() !== 0);
    check("weeks start on Sunday: " + span.length + " days, each in the week of the Sunday on or before it", wsBad.length === 0, wsBad.slice(0, 3).map(d => d + " -> " + ws[span.indexOf(d)]).join(", "));

    // The weekly and monthly sums on a fixture. Wednesday 28 Oct 2026: its
    // week is Sun 25 Oct to Sat 31 Oct, so Sat 24 Oct and Sun 1 Nov are out.
    const DAYS = {
      "2026-10-24": { shorts: 5, stream: 1, work: 12, gym: 1, clips: 3 },
      "2026-10-25": { shorts: 2, work: 8.5, gym: 1, clips: 5, scripts: 1 },
      "2026-10-28": { shorts: 1, stream: 1, work: 10, video: 1 },
      "2026-10-31": { shorts: 3, stream: 1, book: 1, work: 11.5, gym: 1, scripts: 2 },
      "2026-11-01": { shorts: 9, work: 9, clips: 4, stream: 1 },
    };
    const sums = await probe.page.evaluate(D => { const T = window.__brickfordTest;
      return { wk: T.monkWeekSums(D, "2026-10-28"), wkSun: T.monkWeekSums(D, "2026-10-25"), wkSat: T.monkWeekSums(D, "2026-10-31"),
        oct: T.monkMonthSums(D, "2026-10-28"), nov: T.monkMonthSums(D, "2026-11-01") }; }, DAYS);
    const WK = { shorts: 6, stream: 2, video: 1, scripts: 3, gym: 2, book: 1, work: 30 };
    const same = (a, b) => Object.keys(b).every(k => a && a[k] === b[k]);
    check("this week (Sun 25 - Sat 31 Oct) from Wed 28 Oct: " + JSON.stringify(WK), same(sums.wk, WK), JSON.stringify(sums.wk));
    check("the same week from its Sunday and from its Saturday", same(sums.wkSun, WK) && same(sums.wkSat, WK), JSON.stringify([sums.wkSun, sums.wkSat]));
    check("this month: October streams 3, clips 8; November streams 1, clips 4",
      same(sums.oct, { stream: 3, clips: 8 }) && same(sums.nov, { stream: 1, clips: 4 }), JSON.stringify([sums.oct, sums.nov]));

    // Focus this week (T-057): the weakest of the five priorities over the 7
    // days before today, with its fix. Today Fri 6 Nov (day 8; T-061 moved it
    // from Wed 4 Nov with day 1): the window is 30 Oct - 5 Nov, all 7 monk days
    // (day 1 is 30 Oct). Every Also item is undone
    // on every day, so a gate that ranked them would pick one of those (0%).
    // Prayers all 3 on 5 of them (71%), German on 1 (14%), the rest on all 7:
    // German is the weakest. On the other 6 days German is 3 of its 4 chips.
    const WIN = range("2026-11-01", "2026-11-07");  // T-062: today Sun 8 Nov, day 8
    const FOCUS = {};
    WIN.forEach((d, i) => {
      FOCUS[d] = Object.assign({}, PRI, { prayers: i < 5 ? ALL3 : { fajr: true }, german: i === 0 ? GER : { podcast: true, speak: true, read: true } });
    });
    FOCUS["2026-10-31"] = { german: false };           // before day 1: not counted
    const f = await probe.page.evaluate(D => window.__brickfordTest.monkFocus(D, "2026-11-08"), FOCUS);
    check("focus this week: German 1.5 h at 14% over 7 days, with its fix (Also items, all 0%, are not candidates)",
      !!f && f.days === 7 && f.key === "german" && f.label === "German 1.5 h" && f.rate === 14 && /German listening/.test(f.fix || ""), JSON.stringify(f));
    // The same week with No sin on 2 of 7 days and German on all: No sin is the weakest.
    const FOCUS2 = {};
    WIN.forEach((d, i) => { FOCUS2[d] = Object.assign({}, PRI, { nosin: i < 2 }); });
    const f2 = await probe.page.evaluate(D => window.__brickfordTest.monkFocus(D, "2026-11-08"), FOCUS2);
    check("focus this week: No sin today at 29% over 7 days, with a one-line fix",
      !!f2 && f2.days === 7 && f2.key === "nosin" && f2.label === "No sin today" && f2.rate === 29 && typeof f2.fix === "string" && f2.fix.length > 10 && !/\n/.test(f2.fix), JSON.stringify(f2));
    // Brickford ticked as the old boolean every day, bfh never: Brickford 3 h is the weakest, at 0%.
    const FOCUS3 = {};
    WIN.forEach(d => { FOCUS3[d] = Object.assign(without("bfh"), { brickford: true, bfh: d === WIN[0] ? 2.5 : undefined }); });
    const f3 = await probe.page.evaluate(D => window.__brickfordTest.monkFocus(D, "2026-11-08"), FOCUS3);
    check("focus this week: Brickford 3 h at 0% when only the old boolean (and 2.5 h once) was logged",
      !!f3 && f3.key === "bfh" && f3.label === "Brickford 3 h" && f3.rate === 0 && /Deep Track/.test(f3.fix || ""), JSON.stringify(f3));
    // The pre-start filter (T-057 review; T-061 moved today from Sat 31 Oct with day 1): today
    // Mon 2 Nov, the window is 26 Oct - 1 Nov and only 30 Oct - 1 Nov are monk days. 26-29 Oct
    // have every priority but German (so counted, German would be the weakest at 3 of 7, 43%);
    // 30 Oct - 1 Nov have every priority but No sin.
    // Counting only the monk days, German is 100% and No sin 0%.
    const PRE = {};
    range("2026-10-28", "2026-10-31").forEach(d => { PRE[d] = without("german"); });  // T-062: today Wed 4 Nov, window 28 Oct - 3 Nov
    range("2026-11-01", "2026-11-03").forEach(d => { PRE[d] = without("nosin"); });
    const f4 = await probe.page.evaluate(D => window.__brickfordTest.monkFocus(D, "2026-11-04"), PRE);
    check("focus on Wed 4 Nov: 3 monk days (1-3 Nov), the days before day 1 not counted: No sin at 0%",
      !!f4 && f4.days === 3 && f4.key === "nosin" && f4.rate === 0, JSON.stringify(f4));
    // Phone under 2 h: not in the score, but it drives the Also count and the stepper's green.
    const PH = [["phone 0", { phone: 0 }, true], ["phone 1.5", { phone: 1.5 }, true], ["phone exactly 2", { phone: 2 }, false],
      ["phone missing", {}, false], ["phone null", { phone: null }, false]];
    const ph = await probe.page.evaluate(F => F.map(([, rec]) => window.__brickfordTest.mkPhoneOk(rec)), PH);
    PH.forEach(([name, , want], i) => check("phone under 2 h: " + name + " -> " + want, ph[i] === want, String(ph[i])));
    check("no page errors (monk arithmetic)", probe.errors.length === 0, probe.errors.join(" | "));
    await probe.ctx.close();
  }

  // T-057 review: the Also count on #/monk reads the phone rule. Wed 4 Nov
  // (day 6 since T-061; it was day 8): {phone: 0} is 1 of 5, nothing logged is 0 of 5.
  for (const [rec, want] of [[{ phone: 0, at: "2026-11-04T09:00:00.000Z" }, "1 of 5"], [null, "0 of 5"]]) {
    const probe = await scenario(browser, "2026-11-04", rec ? { studyDays: [], monkStart: MONK_START, monk: { days: { "2026-11-04": rec } } } : STARTED);
    await probe.page.evaluate(() => { location.hash = "#/monk"; });
    await probe.page.waitForSelector("#view #mkAlso", { state: "attached" });
    const got = await probe.page.evaluate(() => { const g = document.querySelector("#view #mkAlso").previousElementSibling;
      return [g.firstChild.textContent, (g.querySelector(".gh-meta") || {}).textContent]; });
    check("the Also count with " + (rec ? "{phone: 0}" : "nothing logged") + " reads " + want, got[0] === "Also" && got[1] === want, JSON.stringify(got));
    check("no page errors (Also count, " + want + ")", probe.errors.length === 0, probe.errors.join(" | "));
    await probe.ctx.close();
  }

  // T-065: Monk Mode starts when the owner presses Start, and that date is the one thing of
  // Monk that syncs. Expected values are stated here, never read from the app.
  //
  // Not started: no day on any date, and the page and the dashboard offer Start in place of a
  // day number, a score or a plan. Opening them starts nothing.
  {
    const probe = await scenario(browser, "2026-11-06", null);
    const r = await probe.page.evaluate(() => { const T = window.__brickfordTest;
      return { from: T.MONK.from, days: ["2025-01-01", "2026-10-31", "2026-11-01", "2026-11-06", "2026-11-26", "2026-11-27", "2030-01-01"].map(d => T.monkDay(d)),
        focus: T.monkFocus({ "2026-11-05": { prayers: {} } }, "2026-11-06") }; });
    check("T-065 not started: MONK.from is null, monkDay is null on every date, and there is no focus to compute",
      r.from === null && r.days.every(d => d === null) && r.focus === null, JSON.stringify(r));
    await probe.page.evaluate(() => { location.hash = "#/monk"; });
    await probe.page.waitForSelector("#view .mk-start", { state: "attached" });
    const m = await probe.page.evaluate(() => ({ btn: [...document.querySelectorAll("#view [data-monk-start]")].map(b => b.textContent.trim()),
      text: __plain(document.querySelector("#view")), extra: document.querySelectorAll("#view .mk-head, #view #mkPri, #view #mkMap, #view [data-mk-pray], #view [data-mk-save]").length }));
    check("T-065 not started: the Monk page is one Start Monk Mode button, with no day number, no score and no plan",
      m.btn.length === 1 && m.btn[0] === "Start Monk Mode" && !/Day \d+ of \d+|Starts \d|days done/.test(m.text) && m.extra === 0, JSON.stringify({ btn: m.btn, extra: m.extra }));
    await probe.page.evaluate(() => { location.hash = "#/"; });
    await probe.page.waitForSelector("#view .dash-title", { state: "attached" });
    const d = await probe.page.evaluate(() => { const b = [...document.querySelectorAll("#view [data-monk-start]")];
      return { btn: b.map(x => [x.tagName, x.textContent.replace(/◐/, "").trim(), Math.round(x.getBoundingClientRect().height)]), link: !!document.querySelector("#view a.monk-row"),
        text: __plain(document.querySelector("#view")) };
    });
    check("T-065 not started: the dashboard's Monk row is one 44px Start Monk Mode button, no day number",
      d.btn.length === 1 && d.btn[0][0] === "BUTTON" && d.btn[0][1] === "Start Monk Mode" && d.btn[0][2] >= 44 && !d.link && !/Day \d+ of 21/.test(d.text), JSON.stringify(d.btn));
    const stored = await probe.page.evaluate(() => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}"));
    check("T-065 not started: opening the page and the dashboard starts nothing (no monkStart stored)", !("monkStart" in stored), Object.keys(stored).join(","));
    check("no page errors (T-065 not started)", probe.errors.length === 0, probe.errors.join(" | "));
    await probe.ctx.close();
  }

  // Days logged before the start never count: the store keeps them, the page does not read them.
  // Started Fri 6 Nov, with 9 short-form and 30 work hours logged on Tue 3 Nov (the old store) and 2
  // short-form on the 6th: this week (Sun 1 - Sat 7 Nov) reads 2 / 8 and 0 / 70, not 11 and 30.
  {
    const probe = await scenario(browser, "2026-11-06", { monkStart: "2026-11-06", monk: { days: {
      "2026-11-03": { shorts: 9, work: 30, at: "2026-11-03T20:00:00.000Z" }, "2026-11-06": { shorts: 2, at: "2026-11-06T09:00:00.000Z" } } } });
    await probe.page.evaluate(() => { location.hash = "#/monk"; });
    await probe.page.waitForSelector("#view .mk-head", { state: "attached" });
    const r = await probe.page.evaluate(() => { const v = {};
      for (const row of document.querySelectorAll("#view .mk-static")) { const t = row.querySelector(".g-t"), g = row.querySelector(".g-v");
        if (t && g && /^(Short-form|Work hours)$/.test(t.textContent.trim())) v[t.textContent.trim()] = g.textContent.trim(); }
      return { v, stored: JSON.parse(localStorage.getItem("darhikmah_v1")).monk.days["2026-11-03"] }; });
    check("T-065 days logged before the start never count: this week reads Short-form 2 / 8 and Work hours 0 / 70, and the old day is still stored",
      r.v["Short-form"] === "2 / 8" && r.v["Work hours"] === "0 / 70" && !!r.stored && r.stored.shorts === 9, JSON.stringify(r));
    check("no page errors (T-065 old days)", probe.errors.length === 0, probe.errors.join(" | "));
    await probe.ctx.close();
  }

  // startMonk() writes today's date, once. The clock then moves three days: a second call changes
  // nothing and says so, and the days count from the first date (day 21 is the 26th, the 27th is past).
  {
    const probe = await scenario(browser, "2026-11-06", null);
    const read = () => probe.page.evaluate(() => { const T = window.__brickfordTest;
      return { from: T.MONK.from, stored: JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").monkStart || null }; });
    const a = await probe.page.evaluate(() => window.__brickfordTest.startMonk());
    const afterFirst = await read();
    await probe.ctx.clock.setFixedTime(new Date("2026-11-09T12:00:00Z"));
    const b = await probe.page.evaluate(() => window.__brickfordTest.startMonk());
    const afterSecond = await read();
    const days = await probe.page.evaluate(() => ["2026-11-05", "2026-11-06", "2026-11-09", "2026-11-26", "2026-11-27"].map(d => window.__brickfordTest.monkDay(d)));
    check("T-065 startMonk(): writes today's date, 2026-11-06, in memory and in storage, and returns true",
      a === true && afterFirst.from === "2026-11-06" && afterFirst.stored === "2026-11-06", JSON.stringify({ a, ...afterFirst }));
    check("T-065 startMonk(): a second call, three days later, changes nothing and returns false",
      b === false && afterSecond.from === "2026-11-06" && afterSecond.stored === "2026-11-06", JSON.stringify({ b, ...afterSecond }));
    check("T-065 the 21 days count from the start: the 5th null, the 6th day 1, the 9th day 4, the 26th day 21, the 27th null",
      JSON.stringify(days) === JSON.stringify([null, 1, 4, 21, null]), JSON.stringify(days));
    check("no page errors (T-065 startMonk)", probe.errors.length === 0, probe.errors.join(" | "));
    await probe.ctx.close();
  }

  // mergeState: first write wins. One side only is taken; with both, the EARLIER date stands, in
  // either direction; an absent, empty or non-date remote value can never clear what this device has.
  {
    const MS = [
      ["both sides, this device's is earlier: kept", "2026-11-03", { monkStart: "2026-11-06" }, "2026-11-03", 0],
      ["both sides, the remote's is earlier: taken", "2026-11-06", { monkStart: "2026-11-03" }, "2026-11-03", 1],
      ["both sides, the same date: unchanged", "2026-11-04", { monkStart: "2026-11-04" }, "2026-11-04", 0],
      ["remote only: taken", null, { monkStart: "2026-11-04" }, "2026-11-04", 1],
      ["local only, the remote has no monkStart (an older device): kept", "2026-11-04", {}, "2026-11-04", 0],
      ["local only, the remote's is empty: kept", "2026-11-04", { monkStart: "" }, "2026-11-04", 0],
      ["local only, the remote's is null: kept", "2026-11-04", { monkStart: null }, "2026-11-04", 0],
      ["local only, the remote's is not a date: kept", "2026-11-04", { monkStart: "soon" }, "2026-11-04", 0],
      ["neither has one: still none", null, {}, null, 0],
      ["remote only, and not a date: not taken", null, { monkStart: "soon" }, null, 0],
    ];
    for (const [name, local, rs, want, changed] of MS) {
      const probe = await scenario(browser, "2026-11-06", local ? { monkStart: local } : null);
      const r = await probe.page.evaluate(rs => { const T = window.__brickfordTest; const m = T.mergeState({ v: 1, state: rs }); return { from: T.MONK.from, changed: m.changed }; }, rs);
      check("T-065 mergeState, " + name + " (" + (want || "none") + ")", r.from === want && r.changed === changed, JSON.stringify(r));
      check("no page errors (T-065 mergeState)", probe.errors.length === 0, probe.errors.join(" | "));
      await probe.ctx.close();
    }
  }

  // importBackup (through the Restore control, as the owner would): a backup can add a start where
  // there is none, and can never replace or clear one.
  {
    const IMP = [
      ["this device has a start, the backup has none: kept", "2026-11-03", undefined, "2026-11-03"],
      ["this device has a start, the backup's is later: kept", "2026-11-03", "2026-11-09", "2026-11-03"],
      ["this device has a start, the backup's is earlier: kept, never replaced", "2026-11-03", "2026-10-01", "2026-11-03"],
      ["this device has none, the backup has one: added", null, "2026-11-02", "2026-11-02"],
      ["neither has one: still none", null, undefined, null],
      ["this device has none, the backup's is not a date: still none", null, "soon", null],
    ];
    for (const [name, local, backup, want] of IMP) {
      const probe = await scenario(browser, "2026-11-06", local ? { monkStart: local } : null);
      const file = { lessons: {}, studyDays: ["2026-10-20"] };
      if (backup !== undefined) file.monkStart = backup;
      await probe.page.setInputFiles("#importFile", { name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
      // T-083 #5: Restore asks first now (a confirm setting the backup beside this device); the owner's press is its Restore.
      await probe.page.click("dialog.ask-sheet [data-sheet-go]");
      await probe.page.waitForFunction(() => (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").studyDays || []).includes("2026-10-20"), null, { timeout: 5000 });
      const r = await probe.page.evaluate(() => ({ stored: JSON.parse(localStorage.getItem("darhikmah_v1")).monkStart || null, from: window.__brickfordTest.MONK.from }));
      check("T-065 importBackup, " + name + " (" + (want || "none") + ")", r.stored === want && r.from === want, JSON.stringify(r));
      check("no page errors (T-065 importBackup)", probe.errors.length === 0, probe.errors.join(" | "));
      await probe.ctx.close();
    }
  }

  // T-063: on a rest day the past must stay frozen. studyToday() is -1 on a Saturday,
  // and windowFor re-anchored every past day to the first unfinished lesson.
  {
    const FRI = "2026-10-30", SAT = "2026-10-31";     // 15 plan days in, then the rest day
    const probe = await scenario(browser, FRI, null);
    const first = await probe.page.evaluate(([S, F]) => {
      const T = window.__brickfordTest, out = {};
      for (let d = new Date(S + "T00:00:00Z"); d.toISOString().slice(0, 10) <= F; d.setUTCDate(d.getUTCDate() + 1))
        T.scheduledFor(d.toISOString().slice(0, 10)).forEach(it => { if (!it.pseudo) out[it.cid + "." + it.ui + "." + it.li] = 1; });
      return Object.keys(out).slice(0, 8);
    }, [START, "2026-10-19"]);
    await probe.ctx.close();
    const lessons = {};
    first.forEach(k => { lessons[k] = { done: true, doneAt: "2026-10-17T10:00:00.000Z", firstDoneAt: "2026-10-17T10:00:00.000Z" }; });
    const state = { lessons, studyDays: ["2026-10-16", "2026-10-17", "2026-10-19"] };
    const past = range(START, FRI).filter(d => !isSat(d));
    const read = async now => { const sc = await scenario(browser, now, state);
      const r = await sc.page.evaluate(([days, sat]) => { const T = window.__brickfordTest; return { days: days.map(d => T.scheduledFor(d).map(it => it.pseudo ? "p:" + it.short : it.cid + "." + it.ui + "." + it.li)), sat: T.scheduledFor(sat).length }; }, [past, SAT]);
      await sc.ctx.close(); return r; };
    const onFri = await read(FRI), onSat = await read(SAT);
    const diff = past.filter((d, i) => JSON.stringify(onFri.days[i]) !== JSON.stringify(onSat.days[i]));
    check("rest day: every past day's plan equals the Friday's (past stays frozen)", diff.length === 0 && first.length > 0, diff.length + " day(s) differ, first " + diff[0]);
    check("rest day: its own schedule is still empty", onSat.sat === 0, String(onSat.sat));
    const pre = await scenario(browser, "2026-10-10", null), fri0 = await scenario(browser, FRI, null);
    const a = await pre.page.evaluate(d => window.__brickfordTest.scheduledFor(d).map(it => it.cid + "." + it.ui + "." + it.li), START);
    const b = await fri0.page.evaluate(d => window.__brickfordTest.scheduledFor(d).map(it => it.cid + "." + it.ui + "." + it.li), START);
    await pre.ctx.close(); await fri0.ctx.close();
    check("before the start: day 1 is the fixed plan, unchanged", a.length > 0 && JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a));
  }

  // T-066: the Publish track had T-063's fault on a Friday and a Saturday. Storytelling rests on
  // Friday (the weekly rep) and Saturday, so speechSlot(today) is -1 on both, and windowFor
  // re-anchored every past Publish day to the first UNWATCHED SPCH lecture: a day whose Storytelling
  // was watched listed other lectures and read "partial". The past must be the same on Thu, Fri, Sat.
  {
    const THU = "2026-11-05", FRI2 = "2026-11-06", SAT2 = "2026-11-07", LAST_WATCHED = "2026-10-27", AHEAD_TO = "2026-11-12";
    const isPub = k => k.startsWith("Publish:"), lessonOf = k => k.split(":")[1];
    const read = async (now, state, dates) => {
      const sc = await scenario(browser, now, state);
      const r = await sc.page.evaluate(ds => { const T = window.__brickfordTest, sched = {}, status = {};
        ds.forEach(d => { sched[d] = T.scheduledFor(d).map(it => it.pseudo ? "p:" + it.short : it.track + ":" + it.cid + "." + it.ui + "." + it.li); status[d] = T.dayStatus(d); });
        return { sched, status }; }, dates);
      await sc.ctx.close(); return r;
    };
    // The fixed plan, read before the start with nothing watched: nothing re-anchors.
    const plan = (await read("2026-10-10", null, range(START, "2026-12-31"))).sched;
    const watchedDays = range(START, LAST_WATCHED).filter(d => !isSat(d));
    const speechWatched = watchedDays.filter(d => plan[d].some(isPub));
    // Watched before the quiz gate (grandfathered), every track, on the first plan days: 8 speech days.
    const lessons = {};
    watchedDays.forEach(d => plan[d].filter(k => !k.startsWith("p:")).forEach(k => { lessons[lessonOf(k)] = { done: true, doneAt: "2026-10-17T10:00:00.000Z", firstDoneAt: "2026-10-17T10:00:00.000Z" }; }));
    const state = { lessons, studyDays: [] };
    const past = range(START, THU);
    const [onThu, onFri, onSat] = [await read(THU, state, past), await read(FRI2, state, range(START, FRI2)), await read(SAT2, state, range(START, SAT2))];
    const sameAs = (a, b, ds, what) => ds.filter(d => JSON.stringify(a[what][d]) !== JSON.stringify(b[what][d]));
    const planDiff = [...sameAs(onThu, onFri, past, "sched"), ...sameAs(onThu, onSat, past, "sched")];
    check("Publish anchor: every past day's plan (Publish items included) is the same on a Thursday, Friday and Saturday clock",
      planDiff.length === 0 && speechWatched.length === 8 && past.reduce((n, d) => n + onSat.sched[d].filter(isPub).length, 0) > 0,
      planDiff.length ? planDiff.length + " day(s) differ, first " + planDiff[0] + ": Thu " + JSON.stringify(onThu.sched[planDiff[0]].filter(isPub)) + ", Fri/Sat " +
        JSON.stringify((onFri.sched[planDiff[0]] || []).filter(isPub)) + " / " + JSON.stringify((onSat.sched[planDiff[0]] || []).filter(isPub)) : speechWatched.length + " watched speech days");
    const pastBefore = past.filter(d => d < THU);                   // on the Thursday itself dayStatus is "today"
    const statusDiff = [...sameAs(onThu, onFri, pastBefore, "status"), ...sameAs(onThu, onSat, pastBefore, "status")];
    check("Publish anchor: every past day's status is the same on a Thursday, Friday and Saturday clock", statusDiff.length === 0,
      statusDiff.length ? statusDiff.length + " day(s) differ, first " + statusDiff[0] + ": Thu " + onThu.status[statusDiff[0]] + ", Fri " + onFri.status[statusDiff[0]] + ", Sat " + onSat.status[statusDiff[0]] : pastBefore.length + " days");
    const pubBad = speechWatched.filter(d => JSON.stringify(onSat.sched[d].filter(isPub)) !== JSON.stringify(plan[d].filter(isPub)) || onSat.status[d] !== "completed");
    check("Publish anchor: on a Saturday each watched Storytelling day lists its own lectures from the fixed plan and is completed, not part",
      pubBad.length === 0 && speechWatched.length > 0,
      pubBad.length ? pubBad.length + " day(s), first " + pubBad[0] + " lists " + JSON.stringify(onSat.sched[pubBad[0]].filter(isPub)) + " (plan " + JSON.stringify(plan[pubBad[0]].filter(isPub)) + "), status " + onSat.status[pubBad[0]] : speechWatched.length + " speech days");
    const fridays = range(START, SAT2).filter(d => new Date(d + "T00:00:00Z").getUTCDay() === 5);
    check("Publish anchor: a Friday schedules no Publish item (its rep is the work), and a Saturday schedules nothing",
      fridays.length >= 3 && fridays.every(d => !onSat.sched[d].some(isPub) && !onFri.sched[d].some(isPub) && onFri.sched[d].length > 0) && onSat.sched[SAT2].length === 0,
      fridays.length + " Fridays; Saturday " + onSat.sched[SAT2].length + " items");
    // Unchanged where it already worked: on a Sunday or Monday clock, past days are the fixed plan, and with the SPCH
    // lectures watched ahead the days after today re-anchor to the first unwatched one (the work-ahead mechanism).
    const aheadKeys = range(START, AHEAD_TO).flatMap(d => plan[d].filter(isPub));
    const order = [...new Set(range(START, "2026-12-31").flatMap(d => plan[d].filter(isPub)))];
    const doneUpTo = [...new Set(aheadKeys)];
    const aheadState = { lessons: Object.fromEntries(doneUpTo.map(k => [lessonOf(k), { done: true, doneAt: "2026-10-17T10:00:00.000Z", firstDoneAt: "2026-10-17T10:00:00.000Z" }])), studyDays: [] };
    for (const clock of ["2026-11-08", "2026-11-09"]) {
      const dates = range(START, "2026-11-14"), r = await read(clock, aheadState, dates);
      const pastOk = dates.filter(d => d <= clock).every(d => JSON.stringify(r.sched[d].filter(isPub)) === JSON.stringify(plan[d].filter(isPub)));
      const later = [...new Set(dates.filter(d => d > clock).flatMap(d => r.sched[d].filter(isPub)))];
      check("Publish anchor: on a " + (clock === "2026-11-08" ? "Sunday" : "Monday") + " clock the past is the fixed plan and the work-ahead still re-anchors after today",
        pastOk && later.length > 0 && JSON.stringify(later) === JSON.stringify(order.slice(doneUpTo.length, doneUpTo.length + later.length)),
        "after " + clock + ": " + JSON.stringify(later) + ", expected from " + order[doneUpTo.length]);
    }
  }

  // ---- T-067: Plan v2 (loop/specs/T-067-plan-v2) ----
  // From PLAN_V2_FROM the day's lectures come from the prerequisite map. Five things
  // must hold, each with a planted bug in loop/specs/T-067-plan-v2/verification/plants.sh:
  //  (a) every date before the cutover schedules exactly what main scheduled (the
  //      snapshot tools/plan-v1-snapshot.js took from origin/main 183cff5, replayed
  //      with its own fixtures and Thursday/Friday/Saturday/Sunday clocks);
  //  (b) every v2 day equals tools/plan-dates.js's simulation (lesson keys per track,
  //      with part n of m), from the cutover to the last lecture;
  //  (c) no v2 day schedules a lecture before one of its `needs`, and no track jumps
  //      more than one level between consecutive lectures;
  //  (d) no v2 day is over its budget, and an optional or video-less lecture is never
  //      scheduled;
  //  (e) a v1 lecture that v2 schedules again later is not owed on its v1 day, which
  //      still lists it.
  {
    const fs = require("fs");
    const SNAP = JSON.parse(fs.readFileSync(path.join(__dirname, "verify-logic.v1-snapshot.json"), "utf8"));
    const { schedKey } = require("./plan-v1-snapshot.js");
    // (a)
    let diffs = [], dates = 0;
    // T-084 (owner, 29 Nov 2026): the maths of 5-29 Nov is dropped from those days (Plan v3 schedules
    // it again from 30 Nov), so on those dates main's snapshot is read without its Theory items. Every
    // other item on those dates, and everything before 5 Nov, must still be byte-identical.
    const T084_DROP_FROM = "2026-11-05", T084_V3 = "2026-11-30";
    const t084 = (d, key) => d >= T084_DROP_FROM && d < T084_V3 ? key.split(" ").filter(x => x && !/^Theory:/.test(x)).join(" ") : key;
    let t084Dropped = 0;
    for (const f of SNAP.fixtures) for (const clock of SNAP.clocks) {
      const want = Object.fromEntries(Object.entries(SNAP.sched[f.name + " @ " + clock]).map(([d, k]) => { const w = t084(d, k); if (w !== k) t084Dropped++; return [d, w]; }));
      const { ctx, page, errors } = await scenario(browser, clock, f.state);
      const got = await page.evaluate(({ ds, src }) => { const T = window.__brickfordTest, key = eval(src), o = {}; ds.forEach(d => { o[d] = key(T.scheduledFor(d)); }); return o; },
        { ds: Object.keys(want), src: schedKey.toString() });
      Object.keys(want).forEach(d => { dates++; if (got[d] !== want[d]) diffs.push(f.name + " @ " + clock + " " + d + ": main " + (want[d] || "-") + " | now " + (got[d] || "-")); });
      if (errors.length) diffs.push("page errors: " + errors.join(" | "));
      await ctx.close();
    }
    check("v2: every date before " + SNAP.cutover + " schedules exactly what main scheduled (" + SNAP.fixtures.length + " states x " + SNAP.clocks.length + " clocks; T-084: no maths from " + T084_DROP_FROM + ")",
      diffs.length === 0 && dates > 100 && t084Dropped > 0, diffs.length ? diffs.length + " differ, first: " + diffs.slice(0, 2).join("; ") : dates + " date readings identical (" + t084Dropped + " with their maths dropped)");

    // The plan, read once on an empty state.
    const PD = require("./plan-dates.js");
    const { ctx, page, errors } = await scenario(browser, "2026-11-12", null);
    const app = await page.evaluate(() => {
      const T = window.__brickfordTest, D = window.DAR;
      const cutIdx = T.studyIndex(T.PLAN_V2_FROM), days = [], dates = [], v2 = [], v1Keys = [];
      for (let d = 0; d < 1300; d++) dates.push(T.dateForStudy(d));
      for (let d = 0; d < cutIdx; d++) days.push({ d, iso: dates[d], items: T.scheduledV1(dates[d]).filter(i => !i.pseudo && i.cid).map(i => ({ key: i.cid + "." + i.ui + "." + i.li, track: i.track })) });
      for (let d = cutIdx; d < 1094; d++) v2.push({ d, iso: dates[d], items: T.scheduledFor(dates[d]).filter(i => !i.pseudo).map(i => ({ key: i.cid + "." + i.ui + "." + i.li, track: i.track, dayN: i.dayN, spanN: i.spanN,
        min: i.l.min || 0, optional: !!i.l.optional, media: !!(i.l.v || i.l.read || i.l.paper) })) });
      return { cutIdx, cut: T.PLAN_V2_FROM, days, dates, v2, PREREQ: D.PREREQ,
        v3Idx: T.studyIndex(T.PLAN_V3_FROM), mathIdx: T.studyIndex(T.V3_MATH_FROM), V3: T.V3, v3: T.PLAN_V3_FROM, mathFrom: T.V3_MATH_FROM };
    });
    await ctx.close();
    check("no page errors (plan v2 scenario)", errors.length === 0, errors.join(" | "));
    const sim = PD.simulate({ days: app.days, dates: app.dates, cutIdx: app.cutIdx }, true);
    const part = i => i.key + (i.spanN > 1 ? "#" + i.dayN + "/" + i.spanN : "");
    const lastSim = sim.schedule[sim.schedule.length - 1].d;
    // (b)
    const byDay = {};
    app.v2.forEach(r => { byDay[r.d] = r; });
    // T-084: v2 governs the days from its cutover up to Plan v3's (and drops its maths there, as
    // scheduledFor does); from PLAN_V3_FROM the days are v3's, held to plan-dates' v3 simulation below.
    const simDiff = [];
    const v2End = Math.min(lastSim, app.v3Idx - 1);
    for (let d = app.cutIdx; d <= v2End; d++) {
      const row = sim.schedule.find(x => x.d === d) || { math: [], ai: [] }, a = byDay[d];
      const fmt = xs => xs.map(i => i.x.key + (i.n > 1 ? "#" + i.k + "/" + i.n : "")).join(" ");
      const mine = tr => a.items.filter(i => i.track === tr).map(part).join(" ");
      const wantMath = app.dates[d] >= app.mathFrom ? "" : fmt(row.math);
      if (wantMath !== mine("Theory") || fmt(row.ai) !== mine("Build"))
        simDiff.push(app.dates[d] + ": plan-dates " + wantMath + " | " + fmt(row.ai) + "; app " + mine("Theory") + " | " + mine("Build"));
    }
    const lectures = new Set([].concat(...app.v2.map(r => r.items.filter(i => i.track !== "Publish").map(i => i.key))));
    check("v2: every day from " + app.cut + " to Plan v3 (" + app.dates[v2End] + ") equals tools/plan-dates.js's simulation, track by track (T-084: no maths from " + app.mathFrom + ")",
      simDiff.length === 0 && lectures.size > 300 && v2End >= app.cutIdx, simDiff.length ? simDiff.length + " day(s) differ, first: " + simDiff.slice(0, 2).join("; ")
        : (v2End - app.cutIdx + 1) + " study days, " + lectures.size + " lectures in the whole plan");
    // (c) prerequisites first. A lecture's position is (day, place in the day); a need is met by
    // its LAST part strictly before, or earlier the same day. Before the cutover: what v1 put
    // there (all but the re-scheduled Build) and the first pass the owner watched.
    const doneAt = {}, firstAt = {};
    app.days.forEach(r => r.items.forEach(i => { if (i.track !== "Build" || /^ai200\.(0\.\d+|1\.[0-4])$/.test(i.key)) doneAt[i.key] = [-1, 0]; }));
    ["ai200.0.0", "ai200.0.1", "ai200.0.2", "ai200.0.3", "ai200.1.0", "ai200.1.1", "ai200.1.2", "ai200.1.3", "ai200.1.4"].forEach(k => { doneAt[k] = [-1, 0]; });
    // T-093: cs100.0.5 was watched on 8 Dec and is not packed again, so it is met on the last day before the restart
    // (Fri 1 Jan), not before: a lecture needing it that landed earlier would still fail. Only part 1/2 is on a v2 day.
    doneAt["cs100.0.5"] = [app.dates.indexOf("2027-01-01"), 0];
    const order = { Theory: [], Build: [] };
    app.v2.forEach(r => r.items.filter(i => i.track !== "Publish").forEach((i, pos) => {
      if (!(i.spanN > 1) || i.dayN === 1) { firstAt[i.key] = [r.d, pos]; order[i.track].push(i.key); }
      if (!(i.spanN > 1) || i.dayN === i.spanN) doneAt[i.key] = [r.d, pos];
    }));
    const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    const early = [];
    Object.keys(firstAt).forEach(k => ((app.PREREQ[k] || {}).needs || []).forEach(n => {
      if (!doneAt[n] || !before(doneAt[n], firstAt[k])) early.push(k + " on " + app.dates[firstAt[k][0]] + " needs " + n + (doneAt[n] ? " (done " + (doneAt[n][0] < 0 ? "before" : app.dates[doneAt[n][0]]) + ")" : " (never scheduled)"));
    }));
    check("v2: no lecture is scheduled before one of its needs", early.length === 0 && Object.keys(firstAt).length > 300,
      early.length ? early.length + ", first: " + early.slice(0, 3).join("; ") : Object.keys(firstAt).length + " lectures, every need met first");
    const jumps = [];
    Object.keys(order).forEach(t => order[t].forEach((k, i) => {
      if (!i) return;
      const a = (app.PREREQ[order[t][i - 1]] || {}).level, b = (app.PREREQ[k] || {}).level;
      if (!(a >= 1 && b >= 1) || Math.abs(a - b) > 1) jumps.push(t + " " + order[t][i - 1] + " (" + a + ") -> " + k + " (" + b + ")");
    }));
    check("v2: no track jumps more than one level between consecutive lectures", jumps.length === 0 && order.Theory.length > 100 && order.Build.length > 100,
      jumps.length ? jumps.length + ", first: " + jumps.slice(0, 3).join("; ") : "Math & Physics " + order.Theory.length + ", AI / Python " + order.Build.length + " lectures in order");
    // (d) budgets: 90 for Math & Physics, 60 for AI / Python (150 once the math line is done).
    // A day packs to 1.05 x the budget; one lecture alone may reach 1.15 x; a longer one spans
    // days, each part at most the budget. Effort as app.js: min x 1.8 + 4.
    const EFF = m => (m || 50) * 1.8 + 4;
    let lastTheory = 0;
    app.v2.forEach(r => { if (r.items.some(i => i.track === "Theory")) lastTheory = r.d; });
    const over = [], never = [];
    // T-084: these are v2's budgets, so they bind v2's days (before PLAN_V3_FROM); v3's day is held
    // to its own floor and cap in the T-084 block. The video check below still walks every day.
    app.v2.forEach(r => {
      if (r.d < app.v3Idx) [["Theory", 90], ["Build", r.d >= lastTheory ? 150 : 60]].forEach(([t, B]) => {
        const xs = r.items.filter(i => i.track === t);
        if (!xs.length) return;
        if (xs.length === 1 && xs[0].spanN > 1) { if (EFF(xs[0].min) / xs[0].spanN > B) over.push(app.dates[r.d] + " " + t + " " + part(xs[0])); return; }
        const e = xs.reduce((a, i) => a + EFF(i.min), 0);
        if (xs.some(i => i.spanN > 1) || e > B * (xs.length === 1 ? 1.15 : 1.05)) over.push(app.dates[r.d] + " " + t + " " + Math.round(e) + " of " + B);
      });
      r.items.forEach(i => { if (i.optional || !i.media) never.push(app.dates[r.d] + " " + i.key + (i.optional ? " (optional)" : " (no video)")); });
    });
    check("v2: no day is over its budget (Math & Physics 90, AI / Python 60, 150 once the math line ends; v2's days, before " + app.v3 + ")", over.length === 0,
      over.length ? over.length + ", first: " + over.slice(0, 3).join("; ") : (app.v3Idx - app.cutIdx) + " study days");
    check("v2: an optional or video-less lecture is never scheduled", never.length === 0,
      never.length ? never.length + ", first: " + never.slice(0, 3).join("; ") : "none on " + app.v2.length + " study days");
    // (e) the backlog on the Saturday before the cutover, nothing watched since the start:
    // exactly the lectures v1 put on those days, less the ones v2 schedules again.
    {
      const today = "2026-11-21";
      const owedDays = range(START, addDays(today, -1)).filter(d => !isSat(d));
      const { ctx, page, errors } = await scenario(browser, today, { studyDays: [START] });
      const r = await page.evaluate(owedDays => {
        // Storytelling is not re-planned: a SPCH lecture spanning the cutover is the same lecture continuing.
        const T = window.__brickfordTest, all = new Set(), later = new Set();
        for (let d = T.studyIndex(T.PLAN_V2_FROM); d < 1094; d++) T.scheduledFor(T.dateForStudy(d)).forEach(it => { if (!it.pseudo && it.track !== "Publish") later.add(it.cid + "." + it.ui + "." + it.li); });
        const onDay = {};
        owedDays.forEach(d => T.scheduledFor(d).filter(it => !it.pseudo).forEach(it => { const k = it.cid + "." + it.ui + "." + it.li; all.add(k); (onDay[k] = onDay[k] || []).push(d); }));
        const moved = [...all].filter(k => later.has(k));
        // T-067 step 3: an optional lecture is never owed either (its own check follows), so it is not expected here.
        const L = {}; window.DAR.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => { L[c.id + "." + ui + "." + li] = l; })));
        const optional = [...all].filter(k => L[k].optional && !later.has(k));
        return { n: T.backlogCount(), expect: all.size - moved.length - optional.length, moved, optional, first: T.firstOwed(), statusOf: moved.length ? T.dayStatus(onDay[moved[0]][0]) : null, kept: moved.length ? onDay[moved[0]][0] : null };
      }, owedDays);
      check("v2: a v1 lecture v2 schedules again is not owed on its v1 day, which still lists it (backlogCount, firstOwed)",
        r.n === r.expect && r.moved.length > 0 && r.n > 0 && !r.moved.includes(r.first) && !r.optional.includes(r.first) && r.statusOf === "missed",
        "owed " + r.n + " (expected " + r.expect + "), " + r.moved.length + " re-scheduled by v2, e.g. " + r.moved.slice(0, 3).join(" ") +
        " (still on " + r.kept + ", which reads " + r.statusOf + "); first owed " + r.first);
      check("no page errors (plan v2 backlog)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // (e2) T-067 step 3: an optional lecture is never owed, on a past v1 day included. v1 put the
    // optional "Intro to Large Language Models" (ai200.2.0) on 19 and 20 Nov. Clock Sat 21 Nov,
    // everything else those days scheduled watched with its quiz passed, the optional one not:
    // nothing is owed, nothing comes first, and both days read completed.
    {
      const today = "2026-11-21";
      const owedDays = range(START, addDays(today, -1)).filter(d => !isSat(d));
      const probe = await scenario(browser, today, { studyDays: [START] });
      const keys = await probe.page.evaluate(owedDays => {
        const T = window.__brickfordTest, L = {}, out = { done: [], optional: [] };
        window.DAR.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => { L[c.id + "." + ui + "." + li] = l; })));
        owedDays.forEach(d => T.scheduledFor(d).filter(it => !it.pseudo).forEach(it => {
          const k = it.cid + "." + it.ui + "." + it.li, list = L[k].optional ? out.optional : out.done;
          if (list.indexOf(k) < 0) list.push(k);
          if (L[k].optional) out.optDay = out.optDay || d;
        }));
        return out;
      }, owedDays);
      await probe.ctx.close();
      const lessons = {};
      keys.done.forEach(k => { lessons[k] = { done: true, doneAt: "2026-11-20", notes: "", checks: [], quiz: { passedAt: "2026-11-20", total: 1, firstTry: 1 } }; });
      const { ctx, page, errors } = await scenario(browser, today, { studyDays: [START], lessons });
      const r = await page.evaluate(([a, b]) => { const T = window.__brickfordTest; return { n: T.backlogCount(), first: T.firstOwed(), s19: T.dayStatus(a), s20: T.dayStatus(b) }; }, ["2026-11-19", "2026-11-20"]);
      check("T-067: an optional lecture is never owed, a past v1 day included (backlogCount 0, firstOwed none, its days completed)",
        keys.optional.indexOf("ai200.2.0") >= 0 && keys.optDay === "2026-11-19" && r.n === 0 && r.first === null && r.s19 === "completed" && r.s20 === "completed",
        "optional on the v1 days: " + keys.optional.join(",") + " (first on " + keys.optDay + "); " + keys.done.length + " others watched; owed " + r.n +
        ", first owed " + r.first + ", 19 Nov " + r.s19 + ", 20 Nov " + r.s20);
      check("no page errors (optional never owed)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // (f) the pages: a lecture lists what it Needs (ticked once watched) and what it Leads to, and
    // the Atlas draws one ordered line per track, in the order the plan first reaches each course.
    {
      const { ctx, page, errors } = await scenario(browser, "2026-11-12",
        { lessons: { "cs100.0.8": { done: true, doneAt: "2026-11-10", notes: "", checks: [] } } });
      await page.evaluate(() => { location.hash = "#/lesson/ai200/3/0"; });
      await page.waitForSelector("#view .lsn-needs", { timeout: 8000 });
      const L = await page.evaluate(() => {
        const rows = sel => [...document.querySelectorAll("#view " + sel + " a.grow")].map(a => ({ href: a.getAttribute("href"), done: a.classList.contains("done-row"),
          // T-083 #12: the tick is the inline SVG check (svg.tick), no longer the "\u2713" text glyph; a watched row has
          // that and no text, an unwatched one neither.
          tick: (l => l && l.querySelector("svg.tick") && !l.textContent.trim() ? "tick" : (l ? l.textContent : ""))(a.querySelector(".g-lead")) }));
        const head = t => [...document.querySelectorAll("#view .ghead")].map(h => h.textContent).find(x => x.startsWith(t)) || "";
        return { needs: rows(".lsn-needs"), leads: rows(".lsn-leads"), needsHead: head("Needs"), leadsHead: head("Leads to"), want: window.DAR.PREREQ["ai200.3.0"].needs };
      });
      const hrefOf = k => "#/lesson/" + k.split(".").join("/");
      check("v2: a lecture page lists its Needs in the map's order, the watched one ticked, and Leads to",
        JSON.stringify(L.needs.map(r => r.href)) === JSON.stringify(L.want.map(hrefOf)) &&
        L.needs.every(r => r.done === (r.href === hrefOf("cs100.0.8")) && (r.tick === "tick") === r.done) &&
        L.needsHead === "Needs1 of " + L.want.length + " watched" && L.leads.some(r => r.href === hrefOf("ai200.3.1")) && /^Leads to\d+ lecture/.test(L.leadsHead),
        L.needsHead + ": " + L.needs.map(r => r.href.slice(9) + (r.done ? " (ticked)" : "")).join(", ") + "; " + L.leadsHead + ": " + L.leads.map(r => r.href.slice(9)).join(", "));
      await page.click("#view .lsn-leads a[href='" + hrefOf("ai200.3.1") + "']");
      await page.waitForFunction(() => location.hash === "#/lesson/ai200/3/1", null, { timeout: 8000 });
      check("v2: a Leads to row opens that lecture", true, "#/lesson/ai200/3/1");
      await page.evaluate(() => { location.hash = "#/atlas"; });
      await page.waitForSelector("#view .at-path", { timeout: 8000 });
      const A = await page.evaluate(() => {
        const T = window.__brickfordTest, want = { Theory: [], Build: [] };
        for (let d = T.studyIndex(T.PLAN_V2_FROM); d < 1094; d++) T.scheduledFor(T.dateForStudy(d)).forEach(it => {
          if (!it.pseudo && want[it.track] && want[it.track].indexOf(it.code) < 0) want[it.track].push(it.code); });
        const lines = [...document.querySelectorAll("#view .at-path")].map(p => ({ head: p.previousElementSibling.textContent,
          codes: [...p.querySelectorAll("a.at-step")].map(a => a.textContent.trim()) }));
        return { lines, want };
      });
      check("v2: the Atlas shows one ordered line per track (Math & Physics, AI / Python, Storytelling), each in the plan's order",
        A.lines.length === 3 && /^Math & Physics/.test(A.lines[0].head) && /^AI \/ Python/.test(A.lines[1].head) && /^Storytelling/.test(A.lines[2].head) &&
        JSON.stringify(A.lines[0].codes) === JSON.stringify(A.want.Theory) && JSON.stringify(A.lines[1].codes) === JSON.stringify(A.want.Build) &&
        JSON.stringify(A.lines[2].codes) === JSON.stringify(["SPCH 100"]),
        A.lines.map(l => l.head.replace("in order", "") + ": " + l.codes.join(" > ")).join(" | "));
      check("no page errors (plan v2 pages)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  }

  // ---- T-084: Plan v3 (loop/specs/T-084-plan-v3/spec.md) ----
  // The owner, 29 Nov 2026: maths resets to Monty Hall (math130.0.5, missed on 5 Nov) on Mon 30 Nov,
  // the day carries at least 150 minutes of lecture video, and the gates sum to 24 study-months.
  // Each check has a planted bug in loop/specs/T-084-plan-v3/verification/plants.sh. The owner's
  // numbers are written here and never read from app.js, so a planted constant cannot agree with
  // itself: floor 150, cap 180, ceiling 240 (no day of four hours), the 30 Nov cutover, 5 Nov.
  // T-090 (owner, 17 Dec 2026, reset nine): the restart. v3's lines are still built at 30 Nov (V3_DAY), the
  // same lectures in the same order; the packing starts at Fri 18 Dec (V3_START) and 30 Nov-17 Dec is paused.
  // The v3 loops below run from V3_START; the lines' own checks still build from V3_DAY. Plants:
  // loop/specs/T-090-restart-dec18/plants.sh.
  // T-093 (owner, 1 Jan 2027, reset ten and the last): the restart moved from Fri 18 Dec to Sun 3 Jan, so every
  // day literal below moved with it. cs100.0.5 (Unit Tests, really watched on 8 Dec) is not packed again: the
  // calendar shows it on Sat 2 Jan (CARRIED), and nothing else reads that. Plants: loop/specs/T-093-restart-jan3/plants.sh.
  {
    const FLOOR = 150, CAP = 180, CEIL = 240, V3_DAY = "2026-11-30", MATH_FROM = "2026-11-05", FIRST_MATH = "math130.0.5";
    const V3_START = "2027-01-03", FIRST_MATH_DAY = "2027-01-03", CARRIED_KEY = "cs100.0.5", CARRIED_DAY = "2027-01-02";
    const PD = require("./plan-dates.js");
    const { ctx, page, errors } = await scenario(browser, "2026-11-29", null);
    const P = await page.evaluate(() => {
      const T = window.__brickfordTest, D = window.DAR, L = {};
      D.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => {
        L[c.id + "." + ui + "." + li] = { min: l.min || 0, optional: !!l.optional, media: !!(l.v || l.read || l.paper) }; })));
      const dates = [];
      for (let d = 0; d < 1300; d++) dates.push(T.dateForStudy(d));
      const fmt = it => ({ key: it.pseudo ? "~" + it.short : it.cid + "." + it.ui + "." + it.li, track: it.track, dayN: it.dayN, spanN: it.spanN, pseudo: !!it.pseudo });
      const v1 = [], now = [];
      for (let d = 0; d < 1100; d++) { v1.push(T.scheduledV1(dates[d]).map(fmt)); now.push(T.scheduledFor(dates[d]).map(fmt)); }
      return { L, dates, v1, now, PREREQ: D.PREREQ, V3: T.V3, months: D.GATES.map(g => g.months), targets: T.gatePlan().map(g => g.target),
        cutIdx: T.studyIndex(T.PLAN_V2_FROM), v3Idx: T.studyIndex(T.PLAN_V3_FROM), mathIdx: T.studyIndex(T.V3_MATH_FROM),
        startIdx: T.studyIndex(T.V3_START), hookStart: T.planV3Start(), hookLast: T.planV3Last(),
        pausedStatus: (() => { const o = {}; for (let i = T.studyIndex(T.PLAN_V3_FROM); i < T.studyIndex(T.V3_START); i++) o[T.dateForStudy(i)] = T.dayStatus(T.dateForStudy(i)); return o; })(),
        planDays: T.planDays(), base: T.addStudyDays(D.START_DATE, T.planDays()), last: T.dateForStudy(T.planDays() - 1) };
    });
    await ctx.close();
    check("no page errors (plan v3 scenario)", errors.length === 0, errors.join(" | "));
    const real = d => P.now[d].filter(i => !i.pseudo);
    const nonMath = xs => JSON.stringify(xs.filter(i => i.track !== "Theory"));
    const mins = d => real(d).reduce((a, i) => a + (P.L[i.key].min || 50) / (i.spanN || 1), 0);
    const v3Idx = P.dates.indexOf(V3_DAY), mathIdx = P.dates.indexOf(MATH_FROM), startIdx = P.dates.indexOf(V3_START);
    let lastDay = startIdx;
    for (let d = startIdx; d < P.now.length; d++) if (real(d).length) lastDay = d;
    // (1) the cutover and the first maths lecture (T-090: of the packed plan, from V3_START)
    let firstMathAt = -1;
    for (let d = startIdx; d <= lastDay && firstMathAt < 0; d++) if (real(d).some(i => i.track === "Theory")) firstMathAt = d;
    const first30 = firstMathAt < 0 ? [] : real(firstMathAt).filter(i => i.track === "Theory").map(i => i.key);
    check("T-084 / T-090: Plan v3's lines start Mon " + V3_DAY + ", its packing Sun " + V3_START + ", and its first maths (" + FIRST_MATH_DAY + ") opens with " + FIRST_MATH + " (Monty Hall, Simpson's Paradox)",
      P.v3Idx === v3Idx && P.mathIdx === mathIdx && P.startIdx === startIdx && P.hookStart === startIdx && P.dates[firstMathAt] === FIRST_MATH_DAY && first30[0] === FIRST_MATH,
      "v3 at study index " + P.v3Idx + " (" + P.dates[P.v3Idx] + "), packed from " + P.hookStart + " (" + P.dates[P.hookStart] + "), first maths " + P.dates[firstMathAt] + ": " + first30.join(", "));
    // T-093: the first two days, as the owner was told at the stop.
    check("T-093: Sun " + V3_START + " carries math130.0.5, cs100.0.6, spch100.4.5 (Monty Hall, File I/O, Rookie to natural) and Mon 4 Jan math110.1.3, math120.1.2, cs100.2.1, spch100.4.6",
      real(startIdx).map(i => i.key).join(" ") === "math130.0.5 cs100.0.6 spch100.4.5" && real(startIdx + 1).map(i => i.key).join(" ") === "math110.1.3 math120.1.2 cs100.2.1 spch100.4.6",
      real(startIdx).map(i => i.key).join(" ") + " | " + real(startIdx + 1).map(i => i.key).join(" "));
    // T-090: the paused window. Every day PLAN_V3_FROM..V3_START schedules nothing (not even Frontier), and is
    // not a rest day unless it is a Saturday (the clock is 29 Nov, so each reads upcoming).
    {
      const bad = [];
      for (let i = 0; i < P.dates.length && P.dates[i] < V3_START; i++) {
        if (P.dates[i] < V3_DAY) continue;
        if (P.now[i].length) bad.push(P.dates[i] + " schedules " + P.now[i].map(x => x.key).join(" "));
        if (P.pausedStatus[P.dates[i]] === "rest") bad.push(P.dates[i] + " reads rest");
      }
      check("T-090: every study day " + V3_DAY + " .. 1 Jan schedules nothing (no lecture, no Frontier item) and none reads rest",
        bad.length === 0 && startIdx - v3Idx === 29 && Object.keys(P.pausedStatus).length === 29,
        bad.length ? bad.slice(0, 4).join("; ") : (startIdx - v3Idx) + " paused study days, statuses " + [...new Set(Object.values(P.pausedStatus))].join("/"));
    }
    // (2) the floor and the cap, every v3 study day to the last lecture
    const low = [], high = [], huge = [];
    for (let d = startIdx; d <= lastDay; d++) {
      const m = mins(d), xs = real(d);
      if (m < FLOOR && d < lastDay) low.push(P.dates[d] + " " + Math.round(m));
      if (m > CEIL) huge.push(P.dates[d] + " " + Math.round(m));
      if (m > CAP && !(xs.length === 1)) {
        // Over the cap only when no whole-lecture day in [floor, cap] exists: dropping the last lecture
        // any line started that day (a continuing part cannot be dropped) leaves it under the floor.
        const droppable = ["Theory", "Build", "Publish"].map(t => xs.filter(i => i.track === t && !(i.dayN > 1)).pop()).filter(Boolean);
        const spare = droppable.filter(i => m - (P.L[i.key].min || 50) / (i.spanN || 1) >= FLOOR);
        if (spare.length || !droppable.length) high.push(P.dates[d] + " " + Math.round(m) + (spare.length ? " (could drop " + spare[0].key + ")" : ""));
      }
    }
    const all = []; for (let d = startIdx; d <= lastDay; d++) all.push(mins(d));
    const srt = all.slice().sort((a, b) => a - b);
    check("T-084: every v3 study day has at least " + FLOOR + " minutes of lecture video while lectures remain (spans by share; the last lecture day excepted)",
      low.length === 0 && lastDay > startIdx + 100, low.length ? low.length + " under, first: " + low.slice(0, 4).join("; ") :
        (lastDay - startIdx + 1) + " study days " + V3_START + " .. " + P.dates[lastDay] + ", min " + Math.round(srt[0]) + " (the last day), median " + Math.round(srt[srt.length >> 1]) + ", max " + Math.round(srt[srt.length - 1]));
    check("T-084: no v3 day is over " + CAP + " minutes unless it must be (one lecture alone, or no whole-lecture day reaches " + FLOOR + " without it), and none reaches " + CEIL,
      high.length === 0 && huge.length === 0, high.length || huge.length ? high.concat(huge).slice(0, 4).join("; ") :
        all.filter(m => m > CAP).length + " day(s) over " + CAP + ", each minimal; max " + Math.round(srt[srt.length - 1]));
    // (3) each line is its v2 order from the 30 Nov start point, prerequisite-sorted, nothing skipped or duplicated
    const sim = PD.simulate({ days: P.v1.slice(0, P.cutIdx).map((xs, d) => ({ d, iso: P.dates[d], items: xs.filter(i => !i.pseudo).map(i => ({ key: i.key, track: i.track })) })), dates: P.dates, cutIdx: P.cutIdx }, true);
    const ok = k => !P.L[k].optional && P.L[k].media;
    const want = { Theory: [], Build: [], Publish: [] }, seen = new Set();
    const put = (t, k) => { if (!seen.has(k) && ok(k)) { seen.add(k); want[t].push(k); } };
    for (let d = mathIdx; d < P.cutIdx; d++) P.v1[d].forEach(i => { if (!i.pseudo && i.track === "Theory") put("Theory", i.key); });
    sim.schedule.forEach(r => r.math.forEach(i => put("Theory", i.x.key)));
    sim.schedule.forEach(r => { if (r.d >= v3Idx) r.ai.forEach(i => put("Build", i.x.key)); });
    for (let d = v3Idx; d < P.v1.length; d++) P.v1[d].forEach(i => { if (!i.pseudo && i.track === "Publish") put("Publish", i.key); });
    const needOf = k => (P.PREREQ[k] || {}).needs || [];
    Object.keys(want).forEach(t => {          // stable: the first lecture whose in-line needs are placed
      const inL = new Set(want[t]), done = new Set(), out = [], rest = want[t].slice();
      while (rest.length) { let i = rest.findIndex(k => needOf(k).every(n => !inL.has(n) || done.has(n))); if (i < 0) i = 0; const k = rest.splice(i, 1)[0]; done.add(k); out.push(k); }
      want[t] = out;
    });
    // T-093: the one lecture the restart does not pack again, written here and not read from app.js.
    const wantAll = want.Build.length;
    want.Build = want.Build.filter(k => k !== CARRIED_KEY);
    const got = { Theory: [], Build: [], Publish: [] }, parts = {}, firstAt = {}, lastAt = {};
    for (let d = startIdx; d <= lastDay; d++) real(d).forEach((i, pos) => {
      if (!got[i.track]) return;
      (parts[i.key] = parts[i.key] || []).push([d, i.dayN, i.spanN]);
      if (!(i.dayN > 1)) { got[i.track].push(i.key); firstAt[i.key] = [d, pos, i.track]; }
      if (!(i.spanN > 1) || i.dayN === i.spanN) lastAt[i.key] = [d, pos, i.track];
    });
    const seqBad = Object.keys(want).filter(t => JSON.stringify(want[t]) !== JSON.stringify(got[t]));
    check("T-084 / T-090: each line's v3 sequence (packed from " + V3_START + ") is its v2 order from the 30 Nov start (maths from " + FIRST_MATH + "), sorted only so no lecture precedes an in-line need: nothing dropped but " + CARRIED_KEY + " (already watched, shown on " + CARRIED_DAY + "), nothing added",
      seqBad.length === 0 && wantAll === want.Build.length + 1 && want.Theory.length === 297 && want.Build.length === 150 && want.Publish.length === 140 && want.Theory[0] === FIRST_MATH && want.Theory.length > 200 && want.Build.length > 100 && want.Publish.length > 50,
      seqBad.length ? seqBad.map(t => { const i = want[t].findIndex((k, j) => k !== got[t][j]); return t + " differs at " + i + ": want " + want[t][i] + ", got " + got[t][i]; }).join("; ")
        : "maths " + got.Theory.length + " from " + got.Theory[0] + ", AI / Build " + got.Build.length + " from " + got.Build[0] + ", Storytelling " + got.Publish.length + " from " + got.Publish[0]);
    const dup = Object.keys(parts).filter(k => { const ps = parts[k]; if (ps.length === 1) return !!(ps[0][2] > 1) && ps[0][2] !== 1; const n = ps[0][2]; return !(n === ps.length && ps.every((p, j) => p[1] === j + 1 && p[2] === n && (!j || p[0] > ps[j - 1][0]))); });
    check("T-084: nothing in v3 is scheduled twice: a lecture is one whole day, or parts 1..n of n on successive days", dup.length === 0 && Object.keys(parts).length > 400,
      dup.length ? dup.length + ", first: " + dup.slice(0, 3).map(k => k + " " + JSON.stringify(parts[k])).join("; ") : Object.keys(parts).length + " lectures");
    const early = [];
    Object.keys(firstAt).forEach(k => needOf(k).forEach(n => {
      if (!lastAt[n]) { if (firstAt[n]) early.push(k + " needs " + n + " (never finished)"); return; }   // not in v3: before the cutover
      const a = lastAt[n], b = firstAt[k];
      if (!(a[0] < b[0] || (a[0] === b[0] && a[2] === b[2] && a[1] < b[1]))) early.push(k + " on " + P.dates[b[0]] + " needs " + n + " (done " + P.dates[a[0]] + ")");
    }));
    check("T-084: no v3 lecture comes before one of its needs (another line's: an earlier day; its own: earlier in the line)", early.length === 0 && Object.keys(firstAt).length > 400,
      early.length ? early.length + ", first: " + early.slice(0, 3).join("; ") : Object.keys(firstAt).length + " lectures, every need met first");
    // (4) before 5 Nov byte-identical (v1, unchanged); 5-29 Nov: no maths, every other item as before
    const preBad = [], winBad = [];
    for (let d = 0; d < mathIdx; d++) if (JSON.stringify(P.now[d]) !== JSON.stringify(P.v1[d])) preBad.push(P.dates[d]);
    for (let d = mathIdx; d < v3Idx; d++) {
      if (P.now[d].some(i => i.track === "Theory")) { winBad.push(P.dates[d] + " has maths"); continue; }
      if (d < P.cutIdx) { if (nonMath(P.now[d]) !== nonMath(P.v1[d])) winBad.push(P.dates[d] + " (v1 day) differs"); continue; }
      const row = sim.schedule.find(r => r.d === d) || { ai: [] };
      const build = P.now[d].filter(i => i.track === "Build" && !i.pseudo).map(i => i.key + (i.spanN > 1 ? "#" + i.dayN + "/" + i.spanN : "")).join(" ");
      const pub = JSON.stringify(P.now[d].filter(i => i.track === "Publish")), pub1 = JSON.stringify(P.v1[d].filter(i => i.track === "Publish"));
      if (build !== row.ai.map(i => i.x.key + (i.n > 1 ? "#" + i.k + "/" + i.n : "")).join(" ") || pub !== pub1) winBad.push(P.dates[d] + " (v2 day) differs");
    }
    check("T-084: every date before " + MATH_FROM + " schedules exactly what v1 did (byte-identical)", preBad.length === 0 && mathIdx > 10,
      preBad.length ? preBad.length + ", first " + preBad[0] : mathIdx + " study days");
    check("T-084: " + MATH_FROM + " .. 29 Nov owe no maths, and every other item on them is what main scheduled (v1 days, then v2's AI / Build; Storytelling unchanged)",
      winBad.length === 0 && v3Idx - mathIdx === 21, winBad.length ? winBad.slice(0, 4).join("; ") : (v3Idx - mathIdx) + " study days, " +
        (function () { let n = 0; for (let d = mathIdx; d < v3Idx; d++) n += P.v1[d].filter(i => i.track === "Theory" && !i.pseudo).length; return n; })() + " maths items v1 / v2 had there (v2's own counted on its days by the v2 simulation)");
    // (5) the app equals plan-dates.js's v3 simulation, day by day
    const v3sim = PD.simulateV3({ days: P.v1.slice(0, 1094).map((xs, d) => ({ d, iso: P.dates[d], items: xs.filter(i => !i.pseudo).map(i => ({ key: i.key, track: i.track })) })),
      dates: P.dates, cutIdx: P.cutIdx, v3Idx: P.v3Idx, mathIdx: P.mathIdx, startIdx, carried: { key: CARRIED_KEY } }, sim, P.V3);
    const simBad = [];
    const simLast = v3sim.schedule[v3sim.schedule.length - 1].d;
    for (let d = v3Idx; d <= Math.max(simLast, lastDay); d++) {   // from the cutover: the paused days must be empty in both
      const r = v3sim.schedule.find(x => x.d === d) || { Theory: [], Build: [], Publish: [] };
      ["Theory", "Build", "Publish"].forEach(t => {
        const a = r[t].map(i => i.x.key + (i.n > 1 ? "#" + i.k + "/" + i.n : "")).join(" ");
        const b = real(d).filter(i => i.track === t).map(i => i.key + (i.spanN > 1 ? "#" + i.dayN + "/" + i.spanN : "")).join(" ");
        if (a !== b) simBad.push(P.dates[d] + " " + t + ": plan-dates " + (a || "-") + " | app " + (b || "-"));
      });
    }
    check("T-084: every v3 day equals tools/plan-dates.js's v3 simulation, line by line (" + V3_DAY + " .. " + P.dates[simLast] + "; T-090: packed from " + V3_START + ")",
      simBad.length === 0 && simLast === lastDay && v3sim.schedule[0].d === startIdx, simBad.length ? simBad.length + " differ, first: " + simBad.slice(0, 2).join("; ") : (simLast - startIdx + 1) + " study days");
    // T-090: the last lecture is computed (the app's planV3().last, the simulation's last row, and the last day
    // that schedules a lecture all agree), and it is not before the 29 Nov plan's (Fri 18 Jun 2027): a shift
    // that dropped nothing cannot end earlier.
    check("T-090: the last lecture is computed, not written: planV3().last = the simulation's last day = the last day with a lecture (" + P.dates[lastDay] + "), after the 29 Nov plan's 2027-06-18",
      P.hookLast === lastDay && simLast === lastDay && P.dates[lastDay] > "2027-06-18" && P.last === DAY_LAST,
      "hook " + P.dates[P.hookLast] + ", simulation " + P.dates[simLast] + ", last scheduled " + P.dates[lastDay] + "; final day " + P.last);
    // (6) the gates: 24 study-months, the baseline 730 study days on, and a fresh plan lands on it
    check("T-084: the gates sum to 24 study-months (2/4/5/4/9), the plan is " + PLAN_DAYS + " study days, its last day " + DAY_LAST + " and the baseline " + BASELINE,
      P.months.reduce((a, m) => a + m, 0) === 24 && JSON.stringify(P.months) === "[2,4,5,4,9]" && P.planDays === PLAN_DAYS && P.last === DAY_LAST && P.base === BASELINE,
      "months " + P.months.join("/") + ", planDays " + P.planDays + ", last " + P.last + ", baseline " + P.base);
    check("T-084: with no gate passed the last gate's target is the baseline (on baseline, not a day behind)", P.targets[P.targets.length - 1] === P.base,
      "targets " + P.targets.join(" ") + "; baseline " + P.base);
    {
      const fs = require("fs"), ROOT = path.resolve(__dirname, "..");
      const files = ["platform/js/app.js"];
      const walk = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach(e => { const p = dir + "/" + e.name; if (e.isDirectory()) walk(p); else if (/\.dart$/.test(e.name)) files.push(p); });
      walk("app/lib");
      const hits = [];
      files.forEach(f => fs.readFileSync(path.join(ROOT, f), "utf8").split("\n").forEach((line, i) => { if (/\b109[34]\b/.test(line)) hits.push(f + ":" + (i + 1)); }));
      check("T-084: no hard-coded 1094 / 1093 left in the app's code (app.js and app/lib/**/*.dart); the plan's length is derived from the gate sum",
        hits.length === 0 && files.length > 10, hits.length ? hits.join(", ") : files.length + " files");
    }
    // (7) owed in v3: a maths date frozen on 5-29 Nov (as the owner's device has them, T-074) is not trusted,
    // so Monty Hall is due on its v3 day; nothing owed is maths due 5-29 Nov; a Saturday owes nothing new.
    // T-093: v3 is packed from Sun 3 Jan, so Monty Hall is due that day and LU (math110.1.3) Mon 4 Jan; the
    // scenario days keep their shape: a Tuesday two study days on, then the week's Fri - Sun (8 - 10 Jan).
    {
      const MH_DAY = FIRST_MATH_DAY, LU_DAY = P.dates[(function () { for (let d = startIdx; d <= lastDay; d++) if (real(d).some(i => i.key === "math110.1.3")) return d; return -1; })()];
      const lessons = { "math130.0.5": { scheduledFor: MATH_FROM }, "math110.1.3": { scheduledFor: "2026-11-06" } };
      const at = {};
      for (const day of ["2027-01-05", "2027-01-08", "2027-01-09", "2027-01-10"]) {
        const sc = await scenario(browser, day, { studyDays: [START], lessons });
        at[day] = await sc.page.evaluate(() => { const T = window.__brickfordTest; return { owed: T.owedList(), n: T.backlogCount(), sat: T.dayStatus("2027-01-09"), satSched: T.scheduledFor("2027-01-09").length }; });
        at[day].errors = sc.errors;
        await sc.ctx.close();
      }
      const tue = at["2027-01-05"], mh = tue.owed.find(e => e.k === FIRST_MATH), lu = tue.owed.find(e => e.k === "math110.1.3");
      const mathWin = [].concat(...Object.values(at).map(a => a.owed.filter(e => /^(math|phys)/.test(e.k) && e.due >= MATH_FROM && e.due < V3_START)));
      check("T-084: a maths date frozen on 5-29 Nov is not trusted: on Tue 5 Jan, " + FIRST_MATH + " is due " + MH_DAY + " and 2 days late, LU due " + LU_DAY + ", and nothing owed is maths due 5 Nov-1 Jan",
        mh && mh.due === MH_DAY && mh.late === 2 && lu && lu.due === LU_DAY && LU_DAY === "2027-01-04" && mathWin.length === 0,
        (mh ? FIRST_MATH + " due " + mh.due + " late " + mh.late : FIRST_MATH + " not owed") + "; " + (lu ? "math110.1.3 due " + lu.due : "math110.1.3 not owed") + "; maths owed 5-29 Nov: " + (mathWin.map(e => e.k + "@" + e.due).join(" ") || "none"));
      const fri = at["2027-01-08"], sat = at["2027-01-09"], sun = at["2027-01-10"];
      const satKeys = sat.owed.map(e => e.k).join(" "), sunOld = sun.owed.filter(e => e.due < "2027-01-10").map(e => e.k).join(" ");
      check("T-084: in v3 a Saturday schedules nothing, reads rest, and owes nothing new (its list is Friday's, all late; Sunday's adds only Sunday's own)",
        sat.satSched === 0 && sun.sat === "rest" && satKeys === sunOld && sat.n === sat.owed.length && sun.n === sat.n &&
          fri.owed.filter(e => e.late > 0).length === fri.n && sat.owed.length === fri.owed.length,
        "Fri owed " + fri.owed.length + " (late " + fri.n + "), Sat " + sat.owed.length + " (late " + sat.n + "), Sun late " + sun.n + ", Sat status on Sun " + sun.sat);
      check("no page errors (plan v3 owed)", Object.values(at).every(a => a.errors.length === 0), [].concat(...Object.values(at).map(a => a.errors)).join(" | "));
    }
    // (8) T-090: the paused window owes nothing, and a date frozen inside it (T-074: the owner's device froze
    // its lectures before the restart) is not trusted. Fixture: Monty Hall frozen on 1 Dec, LU on 4 Dec, and
    // (T-093, the days T-090 had packed) math120.1.2 on 22 Dec; the restart puts them on 3 and 4 Jan. A lecture of
    // 27 Nov (v2, before the window) is still owed from its own day. Clocks: Thu 10 Dec (paused), Fri 1 Jan (the
    // last paused day), Sun 3 Jan (the restart) and Mon 4 Jan.
    {
      const lessons = { "math130.0.5": { scheduledFor: "2026-12-01" }, "math110.1.3": { scheduledFor: "2026-12-04" }, "math120.1.2": { scheduledFor: "2026-12-22" }, "cs100.2.0": { scheduledFor: "2026-11-27" } };
      const at = {};
      for (const day of ["2026-12-10", "2027-01-01", "2027-01-03", "2027-01-04"]) {
        const sc = await scenario(browser, day, { studyDays: [START], lessons });
        at[day] = await sc.page.evaluate(() => { const T = window.__brickfordTest, t = new Date().toISOString().slice(0, 10);
          return { owed: T.owedList(), n: T.backlogCount(), today: T.scheduledFor(t).length, status: T.dayStatus(t), paused: T.isPaused(t),
            past: T.dayStatus("2026-12-01"), pastSched: T.scheduledFor("2026-12-01").length }; });
        at[day].errors = sc.errors;
        await sc.ctx.close();
      }
      const inWin = [].concat(...Object.values(at).map(a => a.owed.filter(e => e.due >= V3_DAY && e.due < V3_START).map(e => e.k + "@" + e.due)));
      const d10 = at["2026-12-10"], d17 = at["2027-01-01"], d20 = at["2027-01-03"], d4 = at["2027-01-04"];
      const dv = d4.owed.find(e => e.k === "math120.1.2");
      const mh = d20.owed.find(e => e.k === FIRST_MATH), old = d10.owed.find(e => e.k === "cs100.2.0");
      check("T-090: on a paused day nothing is scheduled, today reads \"today\" (not rest) and a past paused day reads by its activity (missed), and nothing owed is due in the window",
        d10.today === 0 && d10.status === "today" && d10.paused && d17.today === 0 && d17.paused && d10.past === "missed" && d10.pastSched === 0 &&
          inWin.length === 0 && !d10.owed.some(e => e.k === FIRST_MATH || e.k === "math110.1.3") && !!old && old.due === "2026-11-27",
        "10 Dec: " + d10.today + " scheduled, " + d10.status + ", 1 Dec " + d10.past + "; owed in window: " + (inWin.join(" ") || "none") + "; cs100.2.0 " + (old ? "due " + old.due : "not owed"));
      check("T-090 / T-093: a lecture frozen on 1 Dec or 22 Dec (paused) is due on its restarted day and 0 days late on it (Monty Hall Sun 3 Jan, Derivatives Mon 4 Jan)",
        !!mh && mh.due === FIRST_MATH_DAY && mh.late === 0 && !d20.owed.some(e => e.k === "math110.1.3") && !!dv && dv.due === "2027-01-04" && dv.late === 0,
        (mh ? FIRST_MATH + " due " + mh.due + " late " + mh.late : FIRST_MATH + " not owed on 3 Jan") + "; " + (dv ? "math120.1.2 due " + dv.due + " late " + dv.late : "math120.1.2 not owed on 4 Jan"));
      // (9) T-093: the carried lecture. Watched, it shows on Sat 2 Jan and nowhere else; that Saturday stays a rest
      // day that schedules, owes and counts nothing; not watched, it shows nothing. It is packed on no v3 day, its v2
      // day (29 Nov) is unchanged, and the plan's total is still 668.
      {
        const W = { "cs100.0.5": { done: true, doneAt: "2026-12-08", notes: "", checks: [] } }, res = {};
        for (const [name, ls] of [["watched", W], ["not", {}]]) for (const day of ["2027-01-01", CARRIED_DAY, V3_START]) {
          const sc = await scenario(browser, day, { studyDays: ["2026-11-27"], lessons: ls });
          res[name + day] = await sc.page.evaluate(([c, s]) => { const T = window.__brickfordTest, t = new Date().toISOString().slice(0, 10);
            return { on: T.carriedOn(c), other: [T.carriedOn("2027-01-01"), T.carriedOn(s), T.carriedOn("2026-12-26")].filter(Boolean).length, sched: T.scheduledFor(c).length, status: T.dayStatus(c), streak: T.streak(),
              owedIt: T.owedList().some(e => e.k === "cs100.0.5" && e.due >= "2026-11-30"), today: T.scheduledFor(t).length, of: T.planProgress().of,
              v2: T.scheduledFor("2026-11-29").some(i => i.cid + "." + i.ui + "." + i.li === "cs100.0.5") }; }, [CARRIED_DAY, V3_START]);
          res[name + day].errors = sc.errors; await sc.ctx.close();
        }
        const all = Object.values(res), w = Object.keys(res).filter(k => /^w/.test(k)).map(k => res[k]), nt = Object.keys(res).filter(k => /^n/.test(k)).map(k => res[k]);
        check("T-093: " + CARRIED_KEY + " shows on Sat " + CARRIED_DAY + " when it is watched and not otherwise, and on no other day (clocks 1, 2 and 3 Jan)",
          w.every(r => r.on === CARRIED_KEY && r.other === 0) && nt.every(r => r.on === null && r.other === 0), JSON.stringify(all.map(r => [r.on, r.other])));
        check("T-093: that Saturday is still a rest day: nothing scheduled, status rest, no streak, not owed again; 1 and 2 Jan schedule nothing and 3 Jan three lectures; the plan still counts 668",
          all.every(r => r.sched === 0 && r.status === "rest" && r.streak === 0 && !r.owedIt && r.of === 668 && r.v2) && ["watched", "not"].every(n => res[n + "2027-01-01"].today === 0 && res[n + CARRIED_DAY].today === 0 && res[n + V3_START].today === 3) &&
            !Object.keys(parts).includes(CARRIED_KEY), JSON.stringify(all.map(r => [r.sched, r.status, r.streak, r.owedIt, r.today, r.of, r.v2])));
        check("no page errors (T-093 carried)", all.every(r => r.errors.length === 0), [].concat(...all.map(r => r.errors)).join(" | "));
      }
      // (10) T-093: the lock. The owner blocked every further reset; the plan may not differ from tools/plan-lock.json.
      {
        const LOCK = require("./plan-lock.js");
        const sc = await scenario(browser, LOCK.CLOCK, null), d = LOCK.diff(LOCK.seal(await sc.page.evaluate(LOCK.facts)));
        await sc.ctx.close();
        check("T-093: the plan is as locked (tools/plan-lock.json): the start, the cutovers, the restart, the gates, the final day and every day's lectures. Resets are blocked: CLAUDE.md",
          d.length === 0, d.join("; "));
      }
      check("no page errors (T-090 paused)", Object.values(at).every(a => a.errors.length === 0), [].concat(...Object.values(at).map(a => a.errors)).join(" | "));
    }
  }

  // ---- T-069: the near checkpoints (loop/specs/T-069-checkpoints/spec.md) ----
  // Ticks merge per item by `at`, both ways; drawing Today and Proof writes
  // nothing; days left is calendar arithmetic on pinned clocks (a Saturday among
  // them), "late" past the date and never red; the auto-ticks follow the state
  // and nothing stored overrides them; and a full set of ticks moves nothing in
  // scheduledFor, dayStatus, streak, backlogCount or the gates.
  {
    const daysTo = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
    const at = (d, h) => d + "T" + (h || "08:00") + ":00.000Z";
    const tk = (done, when) => ({ done, at: when });
    const view = page => page.evaluate(() => window.__brickfordTest.checkpointsView());
    const doneOf = (v, c, i) => { const x = (v.find(y => y.id === c) || { items: [] }).items.find(y => y.id === i); return x ? x.done : undefined; };

    // (1) merge, both ways. Device A and device B each hold ticks the other has
    // not seen, some on the same item at different times.
    const A = { c1: { routine: tk(true, at("2026-11-10")), sameday: tk(true, at("2026-11-12")), nn: tk(false, at("2026-11-09")) },
                c3: { micrograd: tk(true, at("2026-11-11")) } };
    const B = { c1: { routine: tk(false, at("2026-11-11")), sameday: tk(false, at("2026-11-12", "07:59")), nn: tk(true, at("2026-11-13")) },
                c2: { exam1: tk(true, at("2026-11-12")) } };
    const pullInto = async (local, remote) => {
      const { ctx, page, errors } = await scenario(browser, "2026-11-14", { checkpoints: local });
      const r = await page.evaluate(rm => {
        const T = window.__brickfordTest, file = { v: 1, device: "other", state: { checkpoints: JSON.parse(JSON.stringify(rm)) }, ledgers: {} };
        const first = T.mergeState(file).changed, second = T.mergeState(file).changed;
        return { first, second, v: T.checkpointsView() };
      }, remote);
      await ctx.close();
      return Object.assign(r, { errors });
    };
    const ab = await pullInto(A, B), ba = await pullInto(B, A);
    const want = { routine: false, sameday: true, nn: true, micrograd: true, exam1: true };
    const got = r => ({ routine: doneOf(r.v, "c1", "routine"), sameday: doneOf(r.v, "c1", "sameday"), nn: doneOf(r.v, "c1", "nn"),
      micrograd: doneOf(r.v, "c3", "micrograd"), exam1: doneOf(r.v, "c2", "exam1") });
    check("T-069: checkpoint ticks merge per item by `at`, both ways: the newer tick wins (an untick included), an item only one side has is kept, and both devices end the same",
      JSON.stringify(got(ab)) === JSON.stringify(want) && JSON.stringify(got(ba)) === JSON.stringify(want) &&
      ab.first === 3 && ba.first === 2 && ab.second === 0 && ba.second === 0 && JSON.stringify(ab.v) === JSON.stringify(ba.v),
      "A<-B " + JSON.stringify(got(ab)) + " (" + ab.first + ", then " + ab.second + "); B<-A " + JSON.stringify(got(ba)) + " (" + ba.first + ", then " + ba.second + ")");
    const odd = await pullInto({ c1: { routine: tk(true, at("2026-11-10")) } },
      { c1: { routine: tk(false), nn: null, sameday: "yes", cs50p: [1] }, c2: [tk(true, at("2030-01-01"))], c3: "x" });
    check("T-069: a remote tick without `at` never beats a local one, and nulls, strings and arrays in the remote are skipped",
      doneOf(odd.v, "c1", "routine") === true && odd.first === 0 && doneOf(odd.v, "c2", "bridge") === false, JSON.stringify(got(odd)) + ", " + odd.first + " change(s)");
    check("no page errors (T-069 merge)", ab.errors.length + ba.errors.length + odd.errors.length === 0, ab.errors.concat(ba.errors, odd.errors).join(" | "));

    // (2) a render is a read: the progress state is written zero times while
    // Today and Proof are drawn, again and again, with ticks, auto-ticks and
    // practice answers in it.
    {
      const seed = { checkpoints: A, lessons: { "cs100.0.3": { done: true, doneAt: "2026-11-02" } }, problems: { "Arrays & Hashing|Two Sum": "2026-11-02" },
        practice: { "math110.0.0": { p1: { answer: "1", mark: "ok", at: at("2026-11-13") } } } };
      const ctx = await browser.newContext({ timezoneId: "UTC", reducedMotion: "reduce" });
      await ctx.route("https://api.github.com/**", r => { githubHits++; return r.abort(); });
      await ctx.clock.setFixedTime(new Date("2026-11-14T12:00:00Z"));
      await ctx.addInitScript(s => { if (window.top === window) localStorage.setItem("darhikmah_v1", s); }, JSON.stringify(seed));
      await ctx.addInitScript(() => {
        if (window.top !== window) return;
        window.__stateWrites = 0;
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (k === "darhikmah_v1") window.__stateWrites++; return set.call(this, k, v); };
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(URL + "/__test", { waitUntil: "load" });
      await page.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
      const before = await page.evaluate(() => localStorage.getItem("darhikmah_v1"));
      const drawn = [];
      for (const r of ["/", "/record", "/", "/record"]) {
        await page.evaluate(() => { const c = document.querySelector("#view > *"); if (c) c.setAttribute("data-logic-stale", "1"); });
        await page.evaluate(r => { location.hash = "#" + r; }, r);
        await page.waitForFunction(() => document.querySelector("#view > *") && !document.querySelector("#view [data-logic-stale]"), null, { timeout: 8000 });
        await page.evaluate(() => { window.__brickfordTest.render(); window.__brickfordTest.render(); });
        // T-083 #2: the block moved from Today to Proof; Today is drawn too (it has to stay a read as well).
        drawn.push(await page.evaluate(r => !!document.querySelector(r === "/" ? "#view .card.one.lead" : "#view .cp-list"), r));
      }
      const after = await page.evaluate(() => ({ w: window.__stateWrites, s: localStorage.getItem("darhikmah_v1") }));
      check("T-069: a render is a read: drawing Today and Proof's Checkpoints block (T-083: moved there from Today) 4 times (and 8 renders) writes the progress state 0 times and leaves it byte-identical",
        drawn.every(Boolean) && after.w === 0 && after.s === before, "drawn " + drawn.join(",") + "; " + after.w + " write(s); state " + (after.s === before ? "unchanged" : "CHANGED"));
      check("no page errors (T-069 render)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }

    // (3) days left, on pinned clocks: a Saturday (a rest day), the study day
    // after it, the eve of the first checkpoint (a Saturday too), its own day,
    // the day after it, and a clock past all three. Expected from the calendar
    // here, not from the app.
    {
      const CLOCKS = ["2026-11-14", "2026-11-15", "2026-12-05", "2026-12-06", "2026-12-07", "2027-03-01"];
      const runs = [];
      for (const clock of CLOCKS) {
        const { ctx, page, errors } = await scenario(browser, clock, null, clock === "2026-12-07" ? "America/Los_Angeles" : undefined);
        await page.evaluate(() => { location.hash = "#/record"; });   // T-083 #2: the Checkpoints block is on Proof now
        await page.waitForSelector("#view .cp-list", { timeout: 8000 });
        const r = await page.evaluate(() => {
          const T = window.__brickfordTest;
          const metas = [...document.querySelectorAll("#view [data-cp-meta]")].map(e => ({ id: e.dataset.cpMeta, text: e.textContent, color: getComputedStyle(e).color }));
          const probe = document.createElement("span");
          probe.style.color = "var(--bad)";
          document.body.appendChild(probe);
          const bad = getComputedStyle(probe).color;
          probe.remove();
          return { v: T.checkpointsView(), dates: window.DAR.CHECKPOINTS.map(c => [c.id, c.date]), metas, bad, sat: new Date().getUTCDay() === 6 };
        });
        runs.push(Object.assign(r, { clock, errors }));
        await ctx.close();
      }
      const word = left => left < 0 ? "late" : left === 0 ? "today" : left + "d left";
      const bad = [];
      runs.forEach(r => r.dates.forEach(([id, date], i) => {
        const left = daysTo(r.clock, date), v = r.v[i], m = r.metas.find(x => x.id === id);
        if (!v || v.left !== left) bad.push(r.clock + " " + id + ": left " + (v && v.left) + ", want " + left);
        if (!m || !m.text.endsWith(word(left))) bad.push(r.clock + " " + id + ": drawn \"" + (m && m.text) + "\", want …" + word(left));
      }));
      check("T-069: days left is calendar days to each checkpoint on " + CLOCKS.length + " pinned clocks (two Saturdays, the day itself reads today, the day after reads late)",
        bad.length === 0 && runs[0].sat && runs[2].sat, bad.slice(0, 4).join("; ") || runs.map(r => r.clock + ": " + r.v.map(v => v.left).join("/")).join(" | "));
      const late = runs[runs.length - 1], lateMeta = late.metas[0], open = runs[0].metas[0];
      check("T-069: past its date a checkpoint reads \"late\" in the same ink as one that is not (never the bad colour), and can still be ticked",
        late.v.every(v => v.state === "late") && lateMeta.color === open.color && lateMeta.color !== late.bad,
        lateMeta.text + " in " + lateMeta.color + " (an open one: " + open.color + ")");
      check("no page errors (T-069 days left)", runs.every(r => r.errors.length === 0), runs.map(r => r.errors.join(" | ")).join(" "));
      // Still tickable when late: one tick on the late clock, stored.
      const { ctx, page, errors } = await scenario(browser, "2027-03-01", null);
      await page.evaluate(() => { location.hash = "#/record"; });   // T-083 #2: the Checkpoints block is on Proof now
      await page.waitForSelector("#view .cp-list", { timeout: 8000 });
      await page.evaluate(() => { const d = document.querySelector('#view details.cp[data-cp="c1"]'); d.open = true; });
      await page.click('#view label:has(input[data-cp-tick="c1|nn"])');
      const st = await page.evaluate(() => (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").checkpoints || {}).c1 || {});
      check("T-069: a late checkpoint's item ticks and is stored", !!st.nn && st.nn.done === true && /^2027-03-01T/.test(st.nn.at), JSON.stringify(st));
      check("no page errors (T-069 late tick)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }

    // (4) the auto-ticks follow the state, and a stored tick never overrides one.
    {
      const W = { done: true, doneAt: "2026-11-02", notes: "", checks: [] };
      const probs = n => { const o = {}; for (let i = 0; i < n; i++) o["Cat|P" + i] = "2026-11-0" + (1 + (i % 9)); return o; };
      const cases = [
        ["nothing watched, nothing solved", {}, false, false],
        ["CS50P 3 and 4 watched, 24 solved", { lessons: { "cs100.0.3": W, "cs100.0.4": W }, problems: probs(24) }, false, false],
        ["CS50P 3-5 watched, 25 solved", { lessons: { "cs100.0.3": W, "cs100.0.4": W, "cs100.0.5": W }, problems: probs(25) }, true, true],
        ["CS50P 5 unmarked again, 25 solved with 2 unticked (false)", { lessons: { "cs100.0.3": W, "cs100.0.4": W, "cs100.0.5": { done: false, firstDoneAt: "2026-11-02" } },
          problems: Object.assign(probs(25), { "Cat|P0": false, "Cat|P1": false }) }, false, false],
        ["stored ticks on both auto items, nothing watched or solved", { checkpoints: { c1: { cs50p: tk(true, at("2026-11-13")) }, c2: { neetcode: tk(true, at("2026-11-13")) } } }, false, false],
        ["stored unticks on both auto items, all watched and 30 solved", { lessons: { "cs100.0.3": W, "cs100.0.4": W, "cs100.0.5": W }, problems: probs(30),
          checkpoints: { c1: { cs50p: tk(false, at("2026-11-13")) }, c2: { neetcode: tk(false, at("2026-11-13")) } } }, true, true],
      ];
      const res = [];
      for (const [name, state, wantCs, wantNc] of cases) {
        const { ctx, page, errors } = await scenario(browser, "2026-11-14", state);
        const v = await view(page);
        res.push({ name, ok: doneOf(v, "c1", "cs50p") === wantCs && doneOf(v, "c2", "neetcode") === wantNc &&
          v[0].items.find(x => x.id === "cs50p").auto === true && v[1].items.find(x => x.id === "neetcode").auto === true &&
          v.every(c => c.items.filter(x => x.auto).length === (c.id === "c3" ? 0 : 1)), got: [doneOf(v, "c1", "cs50p"), doneOf(v, "c2", "neetcode")], errors });
        await ctx.close();
      }
      check("T-069: the auto-ticks follow the state (CS50P 3-5 watched; 25 on the CS 150 tracker), and a stored tick or untick never overrides them",
        res.every(r => r.ok), res.map(r => r.name + " " + r.got.join("/") + (r.ok ? "" : " WRONG")).join("; "));
      // On the page: an auto item is drawn ticked and disabled, and pressing it stores nothing.
      const { ctx, page, errors } = await scenario(browser, "2026-11-14", cases[2][1]);
      await page.evaluate(() => { location.hash = "#/record"; });   // T-083 #2: the Checkpoints block is on Proof now
      await page.waitForSelector("#view .cp-list", { timeout: 8000 });
      const box = await page.evaluate(() => { const i = document.querySelector('#view input[data-cp-tick="c1|cs50p"]'); return { checked: i.checked, disabled: i.disabled }; });
      await page.click('#view label:has(input[data-cp-tick="c1|cs50p"])', { force: true });   // Playwright calls a disabled control's label not enabled; the press is the reader's
      const after = await page.evaluate(() => ({ checked: document.querySelector('#view input[data-cp-tick="c1|cs50p"]').checked, st: JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").checkpoints || {} }));
      check("T-069: an auto item is drawn ticked and cannot be ticked by hand (a press changes nothing and stores nothing)",
        box.checked && box.disabled && after.checked && !(after.st.c1 && after.st.c1.cs50p), JSON.stringify(box) + " -> " + JSON.stringify(after));
      check("no page errors (T-069 auto-ticks)", res.every(r => r.errors.length === 0) && errors.length === 0, res.map(r => r.errors.join(" | ")).join(" ") + errors.join(" | "));
      await ctx.close();
    }

    // (5) the week's number: practice items marked ok whose last change is today
    // or one of the six days before; a missed one, an older one, an item that
    // does not exist and a lecture that does not exist do not count.
    {
      const PRK = await (async () => { const { ctx, page } = await scenario(browser, "2026-11-14", null);
        const r = await page.evaluate(() => { const P = window.DAR.PRACTICE; const ks = Object.keys(P).filter(k => P[k].length >= 3).slice(0, 2); return ks.map(k => [k, P[k].map(x => x.id)]); });
        await ctx.close(); return r; })();
      const [[k1, ids1], [k2, ids2]] = PRK;
      const ok = (d, h) => ({ answer: "1", mark: "ok", at: at(d, h) });
      const practice = {
        [k1]: { [ids1[0]]: ok("2026-11-14", "23:59"), [ids1[1]]: ok("2026-11-08", "00:00"), [ids1[2]]: ok("2026-11-07", "23:59"), p99: ok("2026-11-13") },
        [k2]: { [ids2[0]]: Object.assign(ok("2026-11-13"), { mark: "missed" }), [ids2[1]]: Object.assign(ok("2026-11-12"), { mark: "partly" }), [ids2[2]]: ok("2026-11-10") },
        "nope.0.0": { p1: ok("2026-11-13") },
      };
      const { ctx, page, errors } = await scenario(browser, "2026-11-14", { practice });
      const n = await page.evaluate(() => window.__brickfordTest.problemsThisWeek());
      await page.evaluate(() => { location.hash = "#/record"; });   // T-083 #2: the Checkpoints block is on Proof now
      await page.waitForSelector("#view [data-cp-week]", { timeout: 8000 });
      const line = await page.textContent("#view [data-cp-week]");
      check("T-069: problems solved this week counts the items marked got it or checked right in the last 7 days (today and the six before), nothing else",
        n === 3 && line === "3 problems solved this week", n + "; \"" + line + "\"");
      check("no page errors (T-069 week)", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }

    // (6) the plan does not move: the same reads with and without a full set of
    // ticks (every manual item ticked, and some unticked) on a study day and a Saturday.
    {
      const full = { c1: {}, c2: {}, c3: {} };
      ["routine", "sameday", "nn", "cs50p"].forEach(i => { full.c1[i] = tk(true, at("2026-11-12")); });
      ["bridge", "exam1", "post1", "neetcode"].forEach(i => { full.c2[i] = tk(true, at("2026-11-12")); });
      ["micrograd", "makemore"].forEach(i => { full.c3[i] = tk(false, at("2026-11-12")); });
      const base = { lessons: { "math110.0.0": { done: true, doneAt: "2026-10-16", notes: "", checks: [] } }, studyDays: ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"] };
      const reads = async (clock, state) => {
        const { ctx, page, errors } = await scenario(browser, clock, state);
        const r = await page.evaluate(() => {
          const T = window.__brickfordTest, out = { sched: [], status: [] };
          for (let i = -3; i < 120; i++) { const iso = new Date(Date.parse(window.DAR.START_DATE + "T00:00:00Z") + i * 864e5).toISOString().slice(0, 10);
            out.sched.push(T.scheduledFor(iso).map(it => it.track + ":" + (it.pseudo ? it.short : it.cid + "." + it.ui + "." + it.li)).join(" ")); out.status.push(T.dayStatus(iso)); }
          out.streak = T.streak(); out.best = T.bestStreak(); out.backlog = T.backlogCount(); out.gates = T.gatePlan().map(g => g.n + "@" + g.target + ":" + (g.doneDate || ""));
          return out;
        });
        await ctx.close();
        return { r, errors };
      };
      const diffs = [];
      for (const clock of ["2026-11-13", "2026-11-14"]) {
        const a = await reads(clock, base), b = await reads(clock, Object.assign({}, base, { checkpoints: full }));
        if (JSON.stringify(a.r) !== JSON.stringify(b.r)) diffs.push(clock);
        if (a.errors.length || b.errors.length) diffs.push(clock + " errors " + a.errors.concat(b.errors).join(" | "));
      }
      check("T-069: a full set of checkpoint ticks moves nothing in scheduledFor, dayStatus (123 dates), streak, bestStreak, backlogCount or the gates, on a study day and a Saturday",
        diffs.length === 0, diffs.join("; ") || "identical");
    }
  }

  // ---- T-074: the frozen schedule date, the first-watch timestamp, the reader contract ----
  // loop/specs/T-074-frozen-schedule/spec.md. Every expectation is walked here from the hook's
  // scheduledFor (the plan) and the calendar, never from the stored values it checks.
  {
    const CLK = "2026-11-25", NEXT = "2026-11-26";       // Wed after the v2 cutover; Thu
    // S as a push would write it: the freeze is in memory until the next ordinary save (a render is a read).
    const stored = page => page.evaluate(() => { const T = window.__brickfordTest; return T.syncPayload ? JSON.parse(JSON.stringify(T.syncPayload().state)) : JSON.parse(localStorage.getItem("darhikmah_v1") || "{}"); });
    const sfOf = st => Object.fromEntries(Object.entries(st.lessons || {}).filter(([, l]) => l && l.scheduledFor).map(([k, l]) => [k, l.scheduledFor]));
    // The expected freeze for [from .. to]: the first study day each non-optional lecture is on,
    // with a v1 lecture that v2 schedules again later skipped on its v1 day.
    const expectFreeze = (page, from, to) => page.evaluate(([from, to]) => {
      const T = window.__brickfordTest, v2 = new Set();
      for (let d = T.studyIndex(T.PLAN_V2_FROM); d < 1094; d++) T.scheduledFor(T.dateForStudy(d)).forEach(it => { if (!it.pseudo && it.track !== "Publish") v2.add(it.cid + "." + it.ui + "." + it.li); });
      const exp = {}, resched = [];
      for (let t = new Date(from + "T00:00:00Z"); t.toISOString().slice(0, 10) <= to; t.setUTCDate(t.getUTCDate() + 1)) {
        const iso = t.toISOString().slice(0, 10);
        if (t.getUTCDay() === 6) continue;
        T.scheduledFor(iso).forEach(it => {
          if (it.pseudo || (it.l && it.l.optional)) return;
          const k = it.cid + "." + it.ui + "." + it.li;
          if (iso < T.PLAN_V2_FROM && v2.has(k)) { resched.push([k, iso]); return; }
          if (!exp[k]) exp[k] = iso;
        });
      }
      return { exp, resched };
    }, [from, to]);
    const sameMap = (got, want) => { const ks = new Set(Object.keys(got).concat(Object.keys(want)));
      return [...ks].filter(k => got[k] !== want[k]).map(k => k + ": got " + got[k] + ", want " + want[k]); };

    // (1) after boot, from the first activity (the start) to today.
    const seed = { lessons: { "math110.0.0": { done: true, doneAt: START, firstDoneAt: START + "T09:00:00.000Z", notes: "", checks: [] } }, studyDays: [START] };
    const s1 = await scenario(browser, CLK, seed);
    const want1 = await expectFreeze(s1.page, START, CLK);
    const st1 = await stored(s1.page), got1 = sfOf(st1);
    const bad1 = sameMap(got1, want1.exp);
    check("T-074 (1): after boot every non-optional lecture on a study day from the first activity to today has scheduledFor = that date",
      bad1.length === 0 && Object.keys(want1.exp).length > 20, bad1.slice(0, 4).join("; ") || Object.keys(got1).length + " lectures frozen, " + START + " .. " + CLK);
    const satSf = Object.entries(got1).filter(([, d]) => isSat(d));
    check("T-074 (1): a Saturday freezes nothing", satSf.length === 0, satSf.slice(0, 3).map(x => x.join(" ")).join("; ") || "no scheduledFor on a Saturday");
    const onV1 = want1.resched.filter(([k, d]) => got1[k] === d);
    check("T-074 (1): a v1 lecture that v2 reschedules is not frozen on its v1 day",
      onV1.length === 0 && want1.resched.length > 0, onV1.slice(0, 3).map(x => x.join(" on ")).join("; ") || want1.resched.length + " v1 slots of rescheduled lectures skipped");

    // The first render after the date changes freezes the new day and moves nothing frozen before.
    await s1.ctx.clock.setFixedTime(new Date(NEXT + "T12:00:00Z"));
    await s1.page.evaluate(() => window.__brickfordTest.render());
    await s1.page.waitForTimeout(300);
    const want1b = await expectFreeze(s1.page, START, NEXT), got1b = sfOf(await stored(s1.page)), bad1b = sameMap(got1b, want1b.exp);
    check("T-074 (1): the first render after the date changes freezes the new day, the old dates unchanged",
      bad1b.length === 0 && Object.keys(got1b).length > Object.keys(got1).length, bad1b.slice(0, 4).join("; ") || Object.keys(got1b).length + " frozen");
    check("no page errors (T-074 freeze)", s1.errors.length === 0, s1.errors.join(" | "));
    await s1.ctx.close();

    // (2) working ahead: the next three study days' lectures marked, then the clock a day on.
    // A planted wrong (later) value on a past lecture proves an existing scheduledFor is never rewritten.
    {
      const pr = await scenario(browser, CLK, null);
      const ahead = await pr.page.evaluate(ds => ds.flatMap(d => window.__brickfordTest.scheduledFor(d).filter(it => !it.pseudo).map(it => it.cid + "." + it.ui + "." + it.li)),
        ["2026-11-26", "2026-11-27", "2026-11-29"]);
      await pr.ctx.close();
      const st = JSON.parse(JSON.stringify(st1));
      ahead.forEach(k => { st.lessons[k] = Object.assign({}, st.lessons[k] || {}, { done: true, doneAt: CLK, firstDoneAt: CLK + "T12:00:00.000Z" }); });
      const odd = Object.keys(want1.exp).find(k => want1.exp[k] < "2026-11-01");
      st.lessons[odd] = Object.assign({}, st.lessons[odd], { scheduledFor: "2026-12-31" });
      const before = sfOf(st);
      const s2 = await scenario(browser, NEXT, st);
      const after = sfOf(await stored(s2.page));
      const moved = Object.keys(before).filter(k => after[k] !== before[k]);
      check("T-074 (2): working ahead and the clock a day on never change an existing scheduledFor (a stored later value included)",
        moved.length === 0 && ahead.length > 0 && after[odd] === "2026-12-31",
        moved.slice(0, 4).map(k => k + " " + before[k] + " -> " + after[k]).join("; ") || Object.keys(before).length + " kept, " + ahead.length + " lectures worked ahead");
      check("no page errors (T-074 ahead)", s2.errors.length === 0, s2.errors.join(" | "));
      await s2.ctx.close();
    }

    // (3) mark -> unmark -> mark through the lesson page, the clock moving between presses.
    {
      const sc = await scenario(browser, CLK, null);
      const k = "math110.0.0";
      const press = async want => {
        await sc.page.evaluate(() => { const c = document.querySelector("#view > *"); if (c) c.setAttribute("data-logic-stale", "1"); });
        await sc.page.click("#view [data-act=toggleDone]");
        await sc.page.waitForFunction(w => !document.querySelector("#view [data-logic-stale]") &&
          ((document.querySelector("#view [data-act=toggleDone]") || {}).textContent || "").trim() === w, want, { timeout: 8000 });
      };
      const lesson = async () => ((await stored(sc.page)).lessons || {})[k] || {};
      let a = {}, b = {}, c = {}, harness = "";
      try {
        await sc.page.evaluate(() => { location.hash = "#/lesson/math110/0/0"; });
        await sc.page.waitForSelector("#view [data-act=toggleDone]", { timeout: 8000 });
        await press("Unmark watched"); a = await lesson();
        await sc.ctx.clock.setFixedTime(new Date(CLK + "T15:30:00Z"));
        await press("Mark watched"); b = await lesson();
        await sc.ctx.clock.setFixedTime(new Date(NEXT + "T08:00:00Z"));
        await press("Unmark watched"); c = await lesson();
      } catch (e) { harness = "harness: " + e.message.split("\n")[0] + " "; }
      check("T-074 (3): mark, unmark, mark leaves firstDoneAt byte-identical to the first mark, a full timestamp",
        !harness && /^\d{4}-\d{2}-\d{2}T/.test(a.firstDoneAt || "") && b.firstDoneAt === a.firstDoneAt && c.firstDoneAt === a.firstDoneAt &&
          a.doneAt === CLK && !b.done && !("doneAt" in b) && c.done && c.doneAt === NEXT,
        harness + JSON.stringify({ mark: a, unmark: b, again: c }));
      check("no page errors (T-074 toggle)", sc.errors.length === 0, sc.errors.join(" | "));
      await sc.ctx.close();
    }

    // (3b) review r2: the freeze leaves bare { scheduledFor } entries, and a Flutter mark on one adds no
    // `checks`. Marking a bare owed lecture watched and ticking a check, and ticking a check on a watched
    // entry with no `checks`, must both store checks[0] === true with no page error.
    {
      const sc = await scenario(browser, CLK, seed);
      const k = await sc.page.evaluate(() => { const L = window.__brickfordTest.syncPayload().state.lessons;
        return Object.keys(L).find(k => L[k].scheduledFor && !L[k].done && Object.keys(L[k]).length === 1 && !((((window.DAR.SUMMARIES || {})[k] || {}).checks || []).length)) || null; });
      const tick = () => sc.page.evaluate(() => { const c = document.querySelector("#view [data-check]"); if (!c) return false;
        c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); return true; });
      const lessonOf = kk => sc.page.evaluate(kk => ((JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").lessons || {})[kk]) || null, kk);
      let a = null, b = null, k2 = null, harness = "";
      try {
        await sc.page.evaluate(k => { location.hash = "#/lesson/" + k.split(".").join("/"); }, k);
        await sc.page.waitForSelector("#view [data-act=toggleDone]", { timeout: 8000 });
        await sc.page.click("#view [data-act=toggleDone]");
        await sc.page.waitForFunction(() => ((document.querySelector("#view [data-act=toggleDone]") || {}).textContent || "").trim() === "Unmark watched", null, { timeout: 8000 });
        if (!(await tick())) throw new Error("no check on the page");
        await sc.page.waitForTimeout(300);
        a = await lessonOf(k);
        // A watched entry as a Flutter mark leaves it: no checks, no notes.
        k2 = await sc.page.evaluate(k => { const L = window.__brickfordTest.syncPayload().state.lessons;
          return Object.keys(L).find(x => x !== k && L[x].scheduledFor && !L[x].done && Object.keys(L[x]).length === 1 && !((((window.DAR.SUMMARIES || {})[x] || {}).checks || []).length)) || null; }, k);
        await sc.page.evaluate(k2 => { const T = window.__brickfordTest;
          T.mergeState({ v: 1, device: "phone", state: { lessons: { [k2]: { scheduledFor: "2026-10-16", done: true, doneAt: "2026-11-25", firstDoneAt: "2026-11-25T11:00:00.000Z" } } }, ledgers: {} });
          location.hash = "#/lesson/" + k2.split(".").join("/"); }, k2);
        await sc.page.waitForFunction(() => ((document.querySelector("#view [data-act=toggleDone]") || {}).textContent || "").trim() === "Unmark watched", null, { timeout: 8000 });
        if (!(await tick())) throw new Error("no check on the second page");
        await sc.page.waitForTimeout(300);
        b = await lessonOf(k2);
      } catch (e) { harness = "harness: " + e.message.split("\n")[0] + " "; }
      check("T-074 r2: a bare frozen entry marked watched, then a check ticked, stores checks[0] = true; so does a watched entry with no checks (a Flutter mark)",
        !harness && !!k && !!k2 && !!a && (a.checks || [])[0] === true && a.scheduledFor && !!b && (b.checks || [])[0] === true && sc.errors.length === 0,
        harness + JSON.stringify({ k, a, k2, b }) + (sc.errors.length ? " errors: " + sc.errors.join(" | ") : ""));
      await sc.ctx.close();
    }

    // (4) a legacy lesson gains firstDoneAt = doneAt; nothing else changes; grandfathering as before.
    {
      const pr = await scenario(browser, addDays(START, -1), null);
      const GATE = await pr.page.evaluate(() => window.__brickfordTest.QUIZ_GATE_FROM);
      const days8 = await pr.page.evaluate(() => { const T = window.__brickfordTest, out = [];
        for (let i = 0; i < 8; i++) T.scheduledFor(T.dateForStudy(i)).forEach(it => { if (!it.pseudo) out.push(it.cid + "." + it.ui + "." + it.li); });
        return [...new Set(out)]; });
      const quizOf = await pr.page.evaluate(ks => Object.fromEntries(ks.map(k => [k, !!(((window.DAR.SUMMARIES || {})[k] || {}).checks || []).length])), days8);
      await pr.ctx.close();
      const LEG = { done: true, doneAt: "2026-10-20", notes: "kept", checks: [1], solved: 2 };
      // The owner's fixture: plan days 1-8 watched before the gate (date-only, as stored then), and three edges:
      // a timestamp the evening before the gate, one on the gate day, and one with no firstDoneAt watched after it.
      const lessons = {};
      days8.forEach(k => { lessons[k] = { done: true, doneAt: "2026-10-20", notes: "", checks: [] }; });
      lessons["math110.0.0"] = LEG;
      const qk = days8.filter(k => quizOf[k] && k !== "math110.0.0");
      lessons[qk[0]] = { done: true, doneAt: "2026-11-02", firstDoneAt: addDays(GATE, -1) + "T23:30:00.000Z", notes: "", checks: [] };
      lessons[qk[1]] = { done: true, doneAt: "2026-11-02", firstDoneAt: GATE + "T00:10:00.000Z", notes: "", checks: [] };
      lessons[qk[2]] = { done: true, doneAt: "2026-11-02", notes: "", checks: [] };
      const want = Object.fromEntries(Object.keys(lessons).map(k => { const l = lessons[k];
        const fw = [l.doneAt, l.firstDoneAt && l.firstDoneAt.slice(0, 10)].filter(Boolean).sort()[0];
        return [k, !quizOf[k] || fw < GATE]; }));
      const sc = await scenario(browser, CLK, { lessons: JSON.parse(JSON.stringify(lessons)), studyDays: ["2026-10-20"] });
      const st = await stored(sc.page);
      const cleared = await sc.page.evaluate(ks => Object.fromEntries(ks.map(k => [k, window.__brickfordTest.lessonCleared(k)])), Object.keys(lessons));
      const L0 = st.lessons["math110.0.0"];
      const changed = Object.keys(lessons).flatMap(k => Object.keys(lessons[k]).filter(f => JSON.stringify(st.lessons[k][f]) !== JSON.stringify(lessons[k][f])).map(f => k + "." + f));
      check("T-074 (4): a legacy {done, doneAt:\"2026-10-20\"} gains firstDoneAt \"2026-10-20\", and no existing field changes value",
        L0.firstDoneAt === "2026-10-20" && changed.length === 0 && st.lessons[qk[2]].firstDoneAt === "2026-11-02",
        changed.join(", ") || JSON.stringify(L0));
      const off = Object.keys(want).filter(k => cleared[k] !== want[k]);
      check("T-074 (4): grandfathering on the owner's fixture is as before (a timestamp's date part; the gate day is not grandfathered)",
        off.length === 0 && qk.length >= 3 && want[qk[0]] === true && want[qk[1]] === false && want[qk[2]] === false,
        off.map(k => k + " " + cleared[k]).join("; ") || Object.keys(want).length + " lessons");
      check("no page errors (T-074 legacy)", sc.errors.length === 0, sc.errors.join(" | "));
      await sc.ctx.close();
    }

    // (5) merge: the earlier scheduledFor both ways, the full timestamp kept on a same-day tie, nothing dropped.
    {
      const L = o => Object.assign({ done: false, notes: "", checks: [] }, o);
      const TS = "2026-11-02T08:00:00.000Z";
      const local = { lessons: {
        "zz.0.0": L({ scheduledFor: "2026-11-02" }), "zz.0.1": L({ scheduledFor: "2026-11-01" }),
        "zz.0.2": L({ scheduledFor: "2026-11-03" }), "zz.0.3": L({}),
        "zz.0.4": L({ done: true, doneAt: "2026-11-02", firstDoneAt: TS }), "zz.0.5": L({ done: true, doneAt: "2026-11-02", firstDoneAt: "2026-11-02" }),
        "zz.0.6": L({ done: true, doneAt: "2026-11-02", firstDoneAt: TS }),
        "zz.0.7": L({ done: true, doneAt: "2026-11-02", firstDoneAt: TS, scheduledFor: "2026-10-30" }),
        "zz.0.8": L({ done: true, doneAt: "2026-11-04", firstDoneAt: "2026-11-04T09:00:00.000Z", scheduledFor: "2026-11-01", verified: true }) } };
      const remote = { lessons: {
        "zz.0.0": L({ scheduledFor: "2026-11-01" }), "zz.0.1": L({ scheduledFor: "2026-11-02" }),
        "zz.0.2": L({}), "zz.0.3": L({ scheduledFor: "2026-11-05" }),
        "zz.0.4": L({ done: true, doneAt: "2026-11-02", firstDoneAt: "2026-11-02" }), "zz.0.5": L({ done: true, doneAt: "2026-11-02", firstDoneAt: TS }),
        "zz.0.6": L({ done: true, doneAt: "2026-11-02", firstDoneAt: "2026-11-01" }),
        "zz.0.7": L({ done: true, doneAt: "2026-11-03", verified: true, notes: "theirs" }),
        "zz.0.8": L({ done: true, doneAt: "2026-11-04" }) } };
      const want = {
        "zz.0.0": { scheduledFor: "2026-11-01" }, "zz.0.1": { scheduledFor: "2026-11-01" },
        "zz.0.2": { scheduledFor: "2026-11-03" }, "zz.0.3": { scheduledFor: "2026-11-05" },
        "zz.0.4": { firstDoneAt: TS }, "zz.0.5": { firstDoneAt: TS }, "zz.0.6": { firstDoneAt: "2026-11-01" },
        "zz.0.7": { verified: true, notes: "theirs", scheduledFor: "2026-10-30", firstDoneAt: TS },
        "zz.0.8": { verified: true, scheduledFor: "2026-11-01", firstDoneAt: "2026-11-04T09:00:00.000Z" } };
      const sc = await scenario(browser, CLK, local);
      const live = await sc.page.evaluate(rm => { const T = window.__brickfordTest;
        T.mergeState({ v: 1, device: "other", state: rm, ledgers: {} }); return T.syncPayload ? T.syncPayload().state.lessons : {}; }, remote);
      const bad = Object.keys(want).filter(k => Object.keys(want[k]).some(f => (live[k] || {})[f] !== want[k][f])).map(k => k + " " + JSON.stringify(live[k]));
      check("T-074 (5): merge takes the earlier scheduledFor both ways, keeps a full timestamp over a same-day date, drops neither side's fields",
        bad.length === 0, bad.join("; ") || Object.keys(want).length + " cases");
      check("no page errors (T-074 merge)", sc.errors.length === 0, sc.errors.join(" | "));
      await sc.ctx.close();
    }

    // (8) the reader contract: every field docs/SYNCED-STATE.md lists is in a real payload, in its format.
    {
      const doc = require("fs").readFileSync(path.join(path.resolve(__dirname, ".."), "docs/SYNCED-STATE.md"), "utf8");
      const rows = [...doc.matchAll(/^\| `([^`]+)` \| `([^`]+)` \|/gm)].map(m => ({ path: m[1], fmt: m[2].replace(/\\\|/g, "|") }));
      const FMT = { bool: v => typeof v === "boolean", date: v => /^\d{4}-\d{2}-\d{2}$/.test(v),
        datetime: v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v),
        string: v => typeof v === "string", object: v => !!v && typeof v === "object" && !Array.isArray(v) };
      const fmtOk = (fmt, v) => fmt.split("|").some(f => FMT[f] && FMT[f](v));
      // Every value at a path: `*` is each value of an object, `[]` each item of an array.
      const at = (obj, p) => p.split(".").reduce((vs, seg) => vs.flatMap(v => {
        const arr = seg.endsWith("[]"), key = arr ? seg.slice(0, -2) : seg;
        const xs = key === "*" ? (v && typeof v === "object" ? Object.values(v) : []) : (v && typeof v === "object" && key in v ? [v[key]] : []);
        return arr ? xs.flatMap(x => Array.isArray(x) ? x : []) : xs;
      }), [obj]);
      const sc = await scenario(browser, CLK, seed);
      let payload = null, harness = "";
      try {
        await sc.page.evaluate(() => { location.hash = "#/lesson/math110/0/1"; });
        await sc.page.waitForSelector("#view [data-act=toggleDone]", { timeout: 8000 });
        await sc.page.click("#view [data-act=toggleDone]");
        await sc.page.waitForFunction(() => ((document.querySelector("#view [data-act=toggleDone]") || {}).textContent || "").trim() === "Unmark watched", null, { timeout: 8000 });
        payload = await sc.page.evaluate(() => JSON.parse(JSON.stringify(window.__brickfordTest.syncPayload())));
      } catch (e) { harness = "harness: " + e.message.split("\n")[0]; }
      const bad = payload ? rows.map(r => {
        const vs = at(payload, r.path), off = vs.filter(v => !fmtOk(r.fmt, v));
        if (!r.fmt.split("|").every(f => FMT[f])) return r.path + ": unknown format " + r.fmt;
        if (!vs.length) return r.path + ": missing";
        return off.length ? r.path + ": " + JSON.stringify(off[0]) + " is not " + r.fmt : null;
      }).filter(Boolean) : [harness];
      check("T-074 (8): a synced payload has every field docs/SYNCED-STATE.md lists, in its stated format",
        bad.length === 0 && rows.length >= 9, bad.join("; ") || rows.length + " fields: " + rows.map(r => r.path).join(", "));
      check("no page errors (T-074 contract)", sc.errors.length === 0, sc.errors.join(" | "));
      await sc.ctx.close();
    }
  }

  // ---- T-079: the owed list behind Today's banner (loop/specs/T-079-owed-banner/spec.md) ----
  // The expected list is walked here from the hook's scheduledFor and the lesson data, never from owedList:
  // each lecture not cleared, once, on the first study day from the first activity to today it is on (an
  // optional one never, a v1 lecture v2 schedules again not on its v1 day), oldest first; late counts the
  // non-Saturday dates after due up to today, by the calendar here, not by studyIndex. On a Saturday the
  // Friday before it has ended, so a Saturday counts as the Sunday after it would: Friday's lecture is
  // 1 late on both (a rest day adds no lateness), and Saturday's backlogCount still owes Friday's lectures.
  {
    const lateBy = (due, today) => range(addDays(due, 1), isSat(today) ? addDays(today, 1) : today).filter(d => !isSat(d)).length;
    const expectOwed = (page, from, today, dueOf) => page.evaluate(([from, today]) => {
      const T = window.__brickfordTest, v2 = new Set(), L = {};
      window.DAR.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => { L[c.id + "." + ui + "." + li] = l; })));
      for (let d = T.studyIndex(T.PLAN_V2_FROM); d < 1094; d++) T.scheduledFor(T.dateForStudy(d)).forEach(it => { if (!it.pseudo && it.track !== "Publish") v2.add(it.cid + "." + it.ui + "." + it.li); });
      const out = [], seen = new Set(), optional = [];
      for (let t = new Date(from + "T00:00:00Z"); t.toISOString().slice(0, 10) <= today; t.setUTCDate(t.getUTCDate() + 1)) {
        const iso = t.toISOString().slice(0, 10);
        if (t.getUTCDay() === 6) continue;
        T.scheduledFor(iso).forEach(it => {
          if (it.pseudo) return;
          const k = it.cid + "." + it.ui + "." + it.li;
          if (L[k].optional) { if (!T.lessonCleared(k)) optional.push(k); return; }
          if (seen.has(k) || T.lessonCleared(k) || (iso < T.PLAN_V2_FROM && v2.has(k))) return;
          seen.add(k); out.push({ k, due: iso });
        });
      }
      return { out, optional, got: T.owedList(), backlog: T.backlogCount() };
    }, [from, today]).then(r => {
      r.want = r.out.map(e => ({ k: e.k, due: (dueOf && dueOf[e.k]) || e.due })).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
        .map(e => Object.assign(e, { late: lateBy(e.due, today) }));
      r.bad = [];
      if (r.got.length !== r.want.length) r.bad.push(r.got.length + " entries, want " + r.want.length);
      r.want.forEach((w, i) => { const g = r.got[i] || {}; if (g.k !== w.k || g.due !== w.due || g.late !== w.late) r.bad.push("#" + i + " got " + [g.k, g.due, g.late].join(" ") + ", want " + [w.k, w.due, w.late].join(" ")); });
      return r;
    });
    // (1) The owner's shape: everything from the start, one lecture watched, the clock after the v2 cutover;
    // the walk crosses v1 days (19 and 20 Nov carry the optional ai200.2.0) and Saturdays.
    {
      const today = "2026-11-25";
      const seed = { lessons: { "math110.0.0": { done: true, doneAt: START, notes: "", checks: [] } }, studyDays: [START] };
      const s = await scenario(browser, today, seed);
      const r = await expectOwed(s.page, START, today);
      check("T-079 (1): owedList on the owner fixture (" + START + " .. " + today + ") gives the right keys, order, due and late",
        r.bad.length === 0 && r.want.length > 20 && r.want.some(e => e.late === 0) && r.want.some(e => e.late > 6),
        r.bad.slice(0, 4).join("; ") || r.want.length + " owed, late " + r.want[0].late + " .. 0");
      check("T-079 (1): an optional lecture is never listed (ai200.2.0 is on the walk, not watched)",
        r.optional.indexOf("ai200.2.0") >= 0 && !r.got.some(e => e.k === "ai200.2.0"), "optional on the walk: " + r.optional.join(","));
      const late = r.got.filter(e => e.late > 0).length;
      check("T-079 (1): backlogCount equals the entries with late > 0", r.backlog === late && late > 0, "backlogCount " + r.backlog + ", late entries " + late);
      check("no page errors (T-079 owner)", s.errors.length === 0, s.errors.join(" | "));
      await s.ctx.close();
    }
    // (2) Owed on Friday 27 Nov, Saturday 28 rest, the clock Sunday 29: Friday's lectures are 1 day late, not 2.
    // On the Saturday the list is Friday's, nothing new, and they are 1 late there too.
    {
      const FRI = "2026-11-27", SAT = "2026-11-28", SUN = "2026-11-29", seed = { studyDays: [FRI] };
      const at = {};
      for (const d of [FRI, SAT, SUN]) {
        const s = await scenario(browser, d, seed);
        at[d] = await expectOwed(s.page, FRI, d);
        at[d].errors = s.errors;
        await s.ctx.close();
      }
      const fri = at[SUN].got.filter(e => e.due === FRI);
      check("T-079 (2): Fri owed, Sat rest, Sun today: Friday's lectures are late 1 (a Saturday adds no lateness), Sunday's late 0, keys and order right",
        at[SUN].bad.length === 0 && fri.length > 0 && fri.every(e => e.late === 1) && at[SUN].got.some(e => e.due === SUN && e.late === 0),
        at[SUN].bad.slice(0, 3).join("; ") || fri.length + " from Friday (late " + fri.map(e => e.late).join(",") + "), " + (at[SUN].got.length - fri.length) + " today");
      const ks = x => x.got.map(e => e.k).join(" ");
      check("T-079 (2): a Saturday clock adds no new entries (Saturday's list is Friday's, each late 1, as on Sunday)",
        at[SAT].bad.length === 0 && ks(at[SAT]) === ks(at[FRI]) && at[SAT].got.length > 0 && at[SAT].got.every(e => e.late === 1) && at[FRI].got.every(e => e.late === 0),
        at[SAT].bad.slice(0, 3).join("; ") || at[SAT].got.length + " on Sat (late " + at[SAT].got.map(e => e.late).join(",") + "), " + at[FRI].got.length + " on Fri");
      check("T-079 (2): backlogCount equals the entries with late > 0 on Fri, Sat and Sun",
        [FRI, SAT, SUN].every(d => at[d].backlog === at[d].got.filter(e => e.late > 0).length), [FRI, SAT, SUN].map(d => d.slice(5) + " " + at[d].backlog).join(", "));
      check("no page errors (T-079 Fri/Sat/Sun)", [FRI, SAT, SUN].every(d => at[d].errors.length === 0), [].concat(...[FRI, SAT, SUN].map(d => at[d].errors)).join(" | "));
    }
    // (3) A frozen scheduledFor is the due date where the computed plan puts the lecture later: one of Friday's
    // lectures stored with scheduledFor Thu 26 Nov (as a merge from another device can leave it), the clock Sunday.
    // Working ahead does not produce this by itself: past and current slots never move (windowFor), so a
    // lecture's frozen date and its walk date agree; a stored date is the only way to make them differ.
    {
      const FRI = "2026-11-27", SUN = "2026-11-29", THU = "2026-11-26";
      const pr = await scenario(browser, SUN, { studyDays: [FRI] });
      const first = (await pr.page.evaluate(() => window.__brickfordTest.owedList()))[0];
      await pr.ctx.close();
      // T-084: a Friday that owes nothing (a planted bug can empty it) fails here instead of throwing.
      if (!first) check("T-079 (3): the Friday fixture owes a lecture to freeze", false, "nothing owed from " + FRI);
      else {
      const k = first.k;
      const s = await scenario(browser, SUN, { studyDays: [FRI], lessons: { [k]: { scheduledFor: THU } } });
      const r = await expectOwed(s.page, FRI, SUN, { [k]: THU });
      const e = r.got.find(x => x.k === k) || {};
      check("T-079 (3): a lesson with a frozen scheduledFor (" + k + " on " + THU + ", the computed plan says " + FRI + ") uses it: due " + THU + ", late 2, listed first",
        r.bad.length === 0 && e.due === THU && e.late === 2 && r.got[0].k === k, r.bad.slice(0, 3).join("; ") || JSON.stringify(e));
      check("no page errors (T-079 frozen)", s.errors.length === 0, s.errors.join(" | "));
      await s.ctx.close();
      }
    }
  }

  // The hook is test-only: an ordinary load must not publish it.
  {
    const ctx = await browser.newContext({ timezoneId: "UTC", reducedMotion: "reduce" });
    await ctx.clock.setFixedTime(new Date("2026-11-01T12:00:00Z"));
    await ctx.route("https://api.github.com/**", r => { githubHits++; return r.abort(); });
    const page = await ctx.newPage();
    await page.goto(URL + "/", { waitUntil: "load" });
    await page.waitForSelector("#view > *");
    const has = await page.evaluate(() => "__brickfordTest" in window);
    check("the test hook exists only under #__test", !has, has ? "published on an ordinary load" : "absent on #/");
    await ctx.close();
  }

  await browser.close();
  check("no network sync (GitHub requests from test contexts)", githubHits === 0, githubHits + " request(s)");

  console.log("\n" + (fails === 0
    ? "PASS — " + checks + " invariants hold"
    : fails + " of " + checks + " invariant(s) FAILED"));
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
