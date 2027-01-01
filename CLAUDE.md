# Brickford — working rules for anyone (or anything) editing this repo

## The start date

`DAR.START_DATE` in `platform/data/curriculum.js` is **2026-10-16**. Day 1 is Friday
16 October 2026. The first rest day is the next day, Saturday 17 October. Since T-084 (29 Nov
2026) the plan is **730 study days**, and day 730 lands on **Tuesday 2029-02-13**.

The plan's length is not a number written anywhere: it is `planDays()` in `platform/js/app.js`
(and `Engine.planDays` in the Flutter port), the gate sum — 24 study-months × 30.4, rounded, =
730. Until T-084 the gates summed to 36 months and the plan was 1094 study days, ending
2030-04-14; that number was hard-coded in the code, and verify-logic now fails if it comes back.

Two finish dates exist and they differ by one day, which is not a bug in the date arithmetic
and must not be "fixed" as one. **Day 730 is `dateForStudy(729)`** — the 730th study day,
counting day 1 as the first — and that is 2029-02-13. The **gate baseline** the dashboard
prints is `addStudyDays(START_DATE, 730)`, which advances 730 study days *from* the start and
therefore lands on the 731st, Wednesday 2029-02-14. The same one-day gap was there under the
three-year plan (day 1094 2030-04-14 against a baseline of 2030-04-15), before that reset
(2030-04-02 against 2030-04-03), and under every start since 12 August. Under the 30 July
start it was two days (2030-01-25 against 2030-01-27), because day 1094 fell on a Friday and
the Saturday rest sat between them. If it is ever closed, close it by
deciding which reading the gates should use, not by editing a date to match the other surface.
Both new dates were computed by replicating `studyIndex`/`dateForStudy` exactly, as before.

### The standing rule, and how it has been used

On 30 July 2026 the owner asked to be refused future resets:

> "from now on whenever I ask you to reset the plan like the days you don't do it just tell me
> no because I've already did this two or three times and I should be starting and I should be
> committing to this that's why I'm resetting for the last time"

### RESETS ARE BLOCKED (owner, 1 January 2027)

After the tenth reset he said: "Today should be the last ever reset", then:

> "Block me from resetting ever again in the future because I need to complete the lectures"

**So: no reset, and no override.** If a request is "reset the days" / "make today day one" / "push the
start back a week" / "restart from Monday", the answer is **no**. Confirming gets a no. Asking to lift
this rule gets a no. Do not cost it, offer it, or present it as an option. Say kindly that he blocked it
himself, and why, and then help with what does work:

- missed days stay owed and can be cleared late, and a caught-up day still turns green (`dayStatus`);
- the calendar shows exactly which lectures belong to which date;
- the streak's own restart (`streakFrom`) is still there, because it moves no lecture.

**The dates are locked** in `tools/plan-lock.json`: the start, the cutovers, the restart, the gates, the final
day, and a fingerprint of every day's lectures. `verify-logic` fails if any of them changes, and
`app/test/plan_v3_test.dart` holds the phone app to the same file. `node tools/plan-lock.js --write` exists
only for a real bug in the date arithmetic or for lectures added after the last one; it demands a reason and
keeps it. Writing a new lock to move the plan is the reset he blocked.

What follows is the record of the ten, and of the older rule (refuse once, do it if he confirms) that let them
through. It is history, not a procedure.

**On 12 August 2026 the owner overrode it explicitly** — the refusal was given, the cost was
shown (11 study days discarded, gate baseline moving from 2030-01-27 to 2030-02-08; day 1094
from 2030-01-25 to 2030-02-07), and they
reaffirmed with a reason: they had watched day one and part of day two and wanted the run to
begin from a day they were actually on. The rule is theirs to release; that is what an override
is. It was carried out (start 2026-08-12).

**On 14 September 2026 they overrode it a second time.** The refusal was given with the numbers
(28 study days discarded, finish slipping 33 days from 2030-02-07 to 2030-03-12) and the
observation that the dashboard read `never SYNCED`, so the `20+ behind` and `3 proven` on that
screen were one browser's local state and not necessarily the owner's real progress. They
reaffirmed. It was carried out.

**On 22–23 September 2026 they overrode it a third time.** The request was "restart the streak
to have today as day 2 (22nd of sep 2026)". The refusal was given with the numbers — 6 study
days discarded, finish slipping 7 calendar days from 2030-03-12 to 2030-03-19 — and the reply
the next day was "do the reset". Note the shape of this one: it is the smallest of the four
overrides by a wide margin, a single week rather than the two and the five weeks that came before.

Two details worth having. First, the owner pinned the DATE in parentheses rather than saying
"today", so the reset was anchored to 22 September being day 2 — which is why the start is the
21st and not the 22nd, even though the instruction arrived on the 23rd. Under the new start,
23 September is day 3. That was stated plainly rather than quietly resolved. Second, the numbers
above were not estimated: they were computed by replicating `studyIndex`/`dateForStudy` from
`platform/js/app.js` exactly, because a reset costed by hand is a reset costed wrongly.

**On 6 October 2026 they overrode it a fourth time** (the sixth reset in all). The request was "reset the streak for the
7th of OCT to be day 3" — the same shape as the third override, a DATE pinned to a day number,
so it was read as a plan reset (moving `START_DATE`), not a streak-counter reset. The refusal was
given with the numbers — 12 study days discarded, day 1094 slipping 14 calendar days from
2030-03-19 to 2030-04-02 (gate baseline 2030-03-20 → 2030-04-03) — plus two alternatives: missed
days stay owed and can be caught up, and a streak-counter reset (`streakFrom`) moves nothing in
the plan. The refusal also pointed out that the owner's own phone screenshot that week read
"This device is not syncing". The reply was "do the reset, 7th of Oct as day 3". It was carried
out: `START_DATE` 2026-10-05, so 6 October is day 2 and 7 October is day 3. As before, the
numbers were computed by replicating `studyIndex`/`dateForStudy` exactly. The gates' pinned
clocks moved with it (verify-design, verify-clip and verify-flows from 2026-10-06 to 2026-10-20,
verify-logic's fixtures two weeks forward), so every pinned clock keeps its plan day and weekday —
day 14 everywhere, except verify-logic's rest-day backlog scenario, which stays on day 12. The
month grid did change: 1, 2 and 4 October were plan days 10–12 and Saturday 3 October was the
rest day the check measured. All four are now days before the start, which also carry `.rest`,
so the first `.rest` cell became Thu 1 Oct and verify-design's rest-day check had silently
stopped measuring a Saturday. Its selector now names
the "· rest" status rather than the first `.rest` cell, and its cellPick click skips `.rest`
cells; a planted bug (Saturdays without `.rest`) fails it again. The clip baseline was
re-measured and did not change. (verify-shell,
verify-contrast and verify-sync-loop pin no clock and measure whatever day they run on.)

**On 23 October 2026 they overrode it a fifth time** (the seventh reset in all). The request was
"reset brickford progress so that the day 1 becomes the 16th of oct", read as a plan reset
(moving `START_DATE`). The refusal was given with the numbers — 10 study days discarded (5–15
Oct), day 1094 moving from 2030-04-02 to 2030-04-14 and the gate baseline from 2030-04-03 to
2030-04-15 — and the owner chose "Reset anyway: day 1 = 16 Oct". It was carried out:
`START_DATE` 2026-10-16, a Friday, so the first rest day is the very next day. The owner added:
keep the days and videos already watched, and do not make him rewatch. Nothing about a lecture
is keyed by date, so done, doneAt, quiz and notes were not touched, and the lectures he watched
from the old plan's days 1–8 are the new plan's days 1–8 too.

This one was asked for **alongside a real bug**, and the bug was fixed in the same change. The
quiz gate (T-043) shipped with `QUIZ_GATE_FROM` 2026-10-16, so every lecture ticked from 16 Oct
on counted only once its quiz was passed: days whose every lecture was watched painted "Part",
and the ✓ beside a watched lecture (drawn from `lessonCleared`, not from `done`) did not appear —
which is what "ticks disappearing" looked like. `QUIZ_GATE_FROM` now moves to **2026-10-24, the day
after the fix is expected to merge** (23 Oct), so everything watched up to and including the merge
day counts and its quiz waits on the catch-up list (the comparison stays a strict `<`; the 24th is
a Saturday, so in practice the gate starts with Sunday 25 Oct's lectures). And when today's
lectures are all cleared, the dashboard's next action is the first lecture not yet watched: the
earliest owed lecture in plan order when anything is owed, otherwise the next study day's
work-ahead plan — never Resume or "Nothing scheduled".
verify-logic holds both, on the owner's own fixture.

A Monday start becoming a Friday one cannot keep a pinned clock's plan day AND its weekday, so
this time the clocks kept the **plan day**: every study-day fixture moved 10 study days
(`dateForStudy(studyIndex(d))` under the old start, replicated, not counted by hand), and each
Saturday fixture moved to the Saturday of the same plan week. The plan-day-14 clocks
(verify-design, verify-clip, verify-flows, verify-shell, verify-logic) went from Tue 20 Oct to
**Sun 1 Nov**. Weekday-only fixtures (a Friday's speech rep, a Saturday rest card) kept their
own dates, which are still a Friday and a Saturday inside the plan. Two fixtures did NOT keep
their plan day: verify-logic's rest-day backlog scenario went from plan day 12 to day 14 (Sun
1 Nov), its Saturday moved to Sat 31 Oct, because the new day 12 is a Thursday with no Saturday
just before it; and verify-design's calendar extra days are now Sat 7 Nov and Thu 5 Nov, because
the mapped Saturday (31 Oct) is not in the pinned month's grid. The fixtures that mean
"watched before / after the gate" are derived from `QUIZ_GATE_FROM`, so moving the gate is a
one-line edit. verify-design's rest-day check still measures a Saturday (Saturdays planted
without `.rest` fail it, 2 of 2596 at the round-3 head), and the clip baseline was re-measured: 797, unchanged.

A Friday start also made plan weeks run Fri–Thu, so "Seal the week · Week N" on a Sunday named a
plan week two days in. **The owner decided "Keep Sunday"**: Sunday stays the weekly
seal-and-revision day, and each Sunday seals and revises the six study days before it, Sun–Fri.
The first, Sun 25 Oct, takes the start to Fri 23 Oct (days 1–7); then 25–30 Oct, 1–6 Nov, and so
on. These **revision weeks** (`revisionWeek`/`revisionWeekOf` in app.js) are deliberately not
plan weeks (`weekNumber`/`weekSpan`, unchanged): the Week page, the Seal it stores, the
calendar's Sunday seal tile, the .ics review, the Library's revision tiles and
`tools/revision-pdf.js` all use them, and revision/week-01..06.pdf were regenerated from them.
A week sealed before the reset can carry the same number as a new revision week; it is kept beside
the new one, never overwritten, on this device and across sync (`mergeState` treats two entries as
the same seal only when both sit on the same side of that revision week's start).

**On 29 November 2026 they overrode it a sixth time — maths only** (the eighth reset in all,
and the first that did not move `START_DATE`; the T-084 spec calls it "the fifth override", but
this file already records five). He had last watched "Limits" on 4 November and missed Thursday
5 November's "Monty Hall, Simpson's Paradox" (`math130.0.5`); the request was to reset maths so
that it starts again there. The refusal came first, with the numbers: **21 owed maths lectures
would be discarded** (one a study day, 5–29 Nov), and **maths slips about three and a half
weeks** — Monty Hall moves 25 calendar days, 21 study days, from 5 Nov to 30 Nov. He reaffirmed.
It was carried out as part of Plan v3 (below). The mechanism, so nobody re-derives it:
`scheduledFor` drops the maths (Theory) items of `V3_MATH_FROM` (2026-11-05) up to `PLAN_V3_FROM`
(2026-11-30), so those days owe no maths; every other item on them is unchanged, and every date
before 5 Nov is byte-identical. Plan v3's maths line is every maths lecture the plan had from
5 Nov on, so it opens on Mon 30 Nov with Monty Hall and skips nothing. Nothing in the stored
state was touched: sealed days, the streak, watched lectures and the hash chain did not move. The
`scheduledFor` dates T-074 froze for those 21 lectures stay stored as they are (a migration
would rewrite stored data); `owedList` simply does not trust a maths date that falls inside
5–29 Nov, so Monty Hall reads as due on 30 Nov, not 25 days late. One side effect, fixed with it:
Fri 20 Nov is left with only an optional lecture, so `dayStatus` now returns `completed` for a
past day whose every lecture is optional (it owes nothing), where it used to fall through to the
activity reading.

**On 17 December 2026 they overrode it a seventh time** (the ninth reset in all, T-090, and the
second that did not move `START_DATE`). He had not studied since early December and wanted to
restart from Friday 18 December and commit. The refusal came first, with the numbers: **16 study
days and 66 lectures (about 57 hours) owed on 30 Nov–17 Dec**; the last lecture moving from Fri
18 Jun to Wed 7 Jul 2027; the final day (Tue 13 Feb 2029) and the gates not moving. He chose
"Reset anyway: 18 Dec restart", then clarified: "don't drop … I need to finish everything, so
don't just remove or skip lectures." So it was carried out as a **shift with nothing dropped**,
re-packed (his choice at the stop over copying the old rows day for day, which would have broken
the Friday rule). The mechanism, so nobody re-derives it: Plan v3's three lines are still built at
`PLAN_V3_FROM` (30 Nov) — the same 588 lectures in the same order per line — and `planV3()` packs
them from **`V3_START` (2026-12-18)** under the same rules; `scheduledFor` returns `[]` for
`PLAN_V3_FROM <= iso < V3_START` (`isPaused`), so those 16 days owe nothing, are not rest days, and
read by their real activity on the calendar (mostly missed; the two lectures he watched then stay
watched and show ✓ when the plan reaches them). Fri 18 Dec is cs100.0.5, cs100.0.6, cs100.2.1 (a
Friday has no Storytelling); Monty Hall is Sun 20 Dec; the last lecture is **Wed 7 Jul 2027**,
computed by `planV3().last` and `tools/plan-dates.js`, not written anywhere. `owedList` does not
trust a `scheduledFor` frozen inside the paused window (a lecture frozen on 1 Dec reads due on its
restarted day, not 13+ days late), in app.js and engine.dart alike (`docs/SYNCED-STATE.md`).
Nothing in the stored state was touched; the streak was already 0 and `streakFrom` did not move.
About **7 lectures owed from before 30 Nov stay owed** — that is "don't drop", and he was told. The
dates are in `loop/specs/T-090-restart-dec18/dates.md`. The same change put a progress bar inside
Today's hero (website and phone app): today's lectures cleared, gold and the seal action when
full, and a line with the plan's lectures cleared and the last lecture's date.

**On 1 January 2027 they overrode it an eighth time** (the tenth reset in all, T-093, and the last). He asked
to find the last day he watched lessons, show it as the next day, and start the lessons after it on Sunday.
The refusal came first, with the numbers: 46 lectures on 13 study days (18 Dec–1 Jan) move later, none
dropped; the final day (Tue 13 Feb 2029), the gates and `START_DATE` do not move. He confirmed the last day
was Tue 8 December (CS50P Lecture 5, Unit Tests, `cs100.0.5`) and confirmed the restart. The mechanism is
T-090's, with `V3_START` moved to **2027-01-03**, a Sunday: 30 Nov–2 Jan is paused (29 study days), and the
last lecture is **Wed 21 Jul 2027**, computed. One addition, `CARRIED`: he chose to have Saturday 2 January
show Unit Tests, ticked. It is display only, read by the calendar through `carriedOn()` and by nothing else;
the day stays a rest day, the stored date stays 8 December, and the lecture is not packed again (its v2 day,
29 Nov, keeps it, so the plan still counts 668). Dates: `loop/specs/T-093-restart-jan3/dates.md`.

**Count, for whoever reads this next: there were ten, and there is no eleventh** (27 Jul → 30 Jul → 12 Aug →
14 Sep → 23 Sep → 6 Oct → 23 Oct → 29 Nov, maths only → 17 Dec, a shift of Plan v3 to 18 Dec with
nothing dropped → 1 Jan 2027, the same shift to 3 Jan). It is not a reason to
editorialise at the owner. It is a fact the next session should have, because the honest thing
to check first is whether a reset is being asked for in place of a fix — at least twice on record the
screen around one was a device that was not syncing: 14 Sep's `never SYNCED`, and the week of
6 Oct, when the owner's phone read "This device is not syncing". And on 23 Oct the reset came
with a real defect (half-done days), which needed a fix, not a new start.

The one thing that needs no permission: a genuine bug in the date arithmetic, where the code
disagrees with the date above being day one. Fix the arithmetic, never the date.

## Six study days a week, not seven

`REST_DOW = 6` in `platform/js/app.js` — **Saturday is a rest day.** The owner works a
part-time job, freelances, and runs a community; seven days was not survivable, and a plan
nobody keeps teaches nothing.

Everything downstream indexes by **study day**, not calendar day:

- `studyIndex(iso)` — 0-based index among study days; **-1** on a rest day or before the start.
- `dateForStudy(i)` — the exact inverse, used for gate dates.
- `addStudyDays(iso, n)` — walks the study calendar.
- `weekNumber()` / `STUDY_WEEK` — a plan week is **six** study days.

Consequences that must hold, because each one is a way the platform could quietly lie:

- A rest day **schedules nothing** (`scheduledFor` returns `[]` via the -1 index).
- A rest day **cannot break a streak** — `streak()` steps over it without counting it.
- A rest day **owes no lessons** — `backlogCount()` skips it.
- A rest day is **not "missed"** — `dayStatus()` returns `"rest"`, so Saturdays are not painted
  red for three years.
- The **exported calendar** uses `BYDAY=SU,MO,TU,WE,TH,FR`, derived from `REST_DOW` so the two
  cannot drift apart.
- Gates are measured in months of **work** (~30.4 study days each) and their calendar targets
  are walked through `addStudyDays`, so the countdown stays honest. Six days a week is why day 730 is
  13 February 2029 (gate baseline 14 February) rather than 14 October 2028 — about four months later; under the
  three-year plan it put day 1094 on 14 April 2030 rather than 13 October 2029. It is also why "two years" (the
  owner's ask on 29 Nov 2026, "about Nov 2028") is February 2029: 24 months of *work*. That was the accepted trade: the load per day was the
  thing that was too heavy, so compressing seven days of work into six would have defeated the
  point.

If the rest day ever changes, change `REST_DOW` and nothing else — every other behaviour is
derived from it.

## Plan v2 (T-067, from Sunday 22 November 2026)

Not a reset: `START_DATE`, day 1094, the gates, sealed days, the streak and watched lectures did not move.

- **The cutover.** `scheduledFor(iso)` runs the v1 path for every date before `PLAN_V2_FROM`
  (`2026-11-22`) and `planV2()` from it on (`platform/js/app.js`, ported 1:1 in
  `app/lib/engine/engine.dart`). Past days keep their v1 lists; a v1 lecture that v2 schedules again
  later is not owed on its v1 day (`backlogCount`, `firstOwed`), and that day still turns green once
  it is watched.
- **The map.** `platform/data/prerequisites.js` (`DAR.PREREQ[lessonKey] = { needs, level }`). A lecture
  is scheduled only after everything it needs. Budgets: Math & Physics 90, AI / Python 60 (150 once the
  math line ends), Storytelling 40 unchanged; Fridays carry the no-code talks, then the Missing Semester.
  The algorithm is `tools/plan-dates.js`'s simulation; `verify-logic` holds the app equal to it day by day.
- **Keys are append-only.** New courses and units go at the end; `data/curriculum-ledger.json` pins every
  lesson key (SPCH 100 has its own ledger) and `verify-content` fails if one moves. The second pass
  (`ai200.3.*`) re-uses the first pass's video, summary and quiz through `alias`.
- **Optional.** A lesson with `optional: true`, or with no video, reading or paper (`math150.0.17`), is
  never scheduled, stays watchable, counts if watched, and never locks the lecture after it.
- **Where the plan lives:** `loop/specs/T-067-plan-v2/` (`plan.md`, `plan-data.js`, `prerequisites.json`,
  `sequence.md`, `dates.md`). Change the map there, regenerate with `node tools/plan-dates.js`, then copy
  it into `prerequisites.js`; the content gate fails while the two differ.

## Plan v3 (T-084, from Monday 30 November 2026)

The owner, 29 Nov 2026: the day was too light (from 30 Nov, a median of 76 minutes of lecture
video and no day reaching two hours), maths resets to Monty Hall (above), and the plan is two
years. Not a `START_DATE` reset.

- **The 150-minute floor.** From `PLAN_V3_FROM` every study day carries **at least 150 minutes of
  lecture video** while lectures remain (`V3_FLOOR`); practice is on top. Whole lectures only; one
  over 120 minutes spans `ceil(min / 120)` days and counts its share on each (`V3_SPAN`).
- **The cap is 180, the ceiling 240.** A day stays at or under 180 whenever some choice of the lines'
  next lectures in order reaches 150. When none does — one line left with ~48-minute lectures, where
  three are 144 and four are 192 — the floor wins and the day is the smallest total over it, never 4 h.
  verify-logic asserts both, and that each day over 180 is minimal (dropping any line's last lecture
  takes it under 150). 21 of 173 days are over 180; the longest is 209 (re-packed from 18 Dec by T-090: 24 of 173, the longest 219).
- **The lines keep v2's order.** Maths is every lecture the plan had from 5 Nov on; AI / Build is v2's
  line from what v2 had on 30 Nov; Storytelling its fixed windows from 30 Nov. Each is sorted only so
  nothing comes before an in-line `needs` (v1 never read the map: `math130.0.6` needs
  `math120.1.14`). A day carries one of each line it can (no Storytelling on a Friday), then fills from
  the line furthest behind its v2 share of the day (90 / 60 / 40), so two maths lectures in a day is normal.
  Another line's need must be finished on an earlier day.
- **It reads the plan only.** Packing never looks at progress (`planOnly` semantics, computed once),
  so a day does not move as he watches; missed days stay owed, as before.
- **The gates are 2/4/5/4/9 = 24 study-months** (requirements unchanged). A gate's length is
  `round(cum × 30.4) − round(previous cum × 30.4)`, so a plan with no gate passed lands Gate 5 on the
  baseline (rounded gate by gate they sum to 731 against 730, and a fresh plan read a day behind).
- **Where it lives:** `planV3` in `platform/js/app.js` (ported 1:1 in `app/lib/engine/engine.dart`),
  simulated by `tools/plan-dates.js` (verify-logic holds the two equal day by day; verify-app holds Dart
  equal to JS on every date). The 29 Nov plan's dates are in `loop/specs/T-084-plan-v3/dates.md` (last
  lecture Fri 18 Jun 2027; it was 28 Jan 2028 under v2). **Since T-090 (17 Dec) the packing starts at
  `V3_START`, 2026-12-18, and 30 Nov–17 Dec is paused** (reset nine, above). **Since T-093 (1 Jan 2027) it is 2027-01-03, and the pause runs to 2 Jan**: last
  lecture Wed 21 Jul 2027, `loop/specs/T-093-restart-jan3/dates.md`. T-090's dates were in
  `loop/specs/T-090-restart-dec18/dates.md`, last lecture Wed 7 Jul 2027.

## The streak, and what resetting it may touch

The streak is **derived**, never stored. `streak()` walks back from today over `S.studyDays`,
stepping over Saturdays without counting them, and stops at `S.settings.streakFrom`.

`streakFrom` is the whole of the reset mechanism, and it is deliberately the smallest one that
works: it moves the line the counter starts from and **deletes nothing**. Sealed days, the
heatmap, the "Days sealed" tile, the calendar and the hash chain are all untouched by a reset,
because none of them stopped being true. A reset appends a `streak` event to the chain recording
the run that ended, so the record says a reset happened rather than quietly showing a smaller
number.

Two things that must hold:

- **`streakFrom` merges by taking the later date.** `studyDays` union on every pull, so a reset
  stored only as a deletion would be undone the moment another device pushed those days back.
  Taking the later date also means an older device that has not heard about the reset cannot
  un-do it.
- **`bestStreak()` ignores `streakFrom` entirely.** Zeroing the counter must not erase the fact
  that a 27-day run once happened; the Record page shows both numbers side by side.

If a "wipe the sealed days as well" reset is ever wanted, that is a different and much more
destructive operation — it takes the heatmap and the day count with it — and needs its own
confirmation, not a quiet widening of this one.

## Verify before every deploy

```
node tools/verify-content.js       # structure, numerics recomputed, registries
node tools/verify-contrast.js      # 4.5:1 on every route × 7 themes × 2 widths
node tools/verify-shell.js         # the frame: sidebar, drawer, reading column
node tools/verify-sync-loop.js     # sync must never repaint a page being read
node tools/verify-logic.js         # the date/streak invariants above, asserted with a fixed clock
node tools/verify-flows.js         # open today's lecture, answer a question, mark watched
node tools/verify-clip.js          # the clipping sweep (below); known clips in verify-clip.baseline.json
node tools/verify-offline.js       # no connection: every route, KaTeX, the PDFs, one push on return, updates
node tools/verify-density.js       # how much a phone screen asks you to read; ceilings in verify-density.baseline.json, may only shrink
```

`verify-offline.js` exists because on 28 Oct 2026 the owner asked for the whole platform to
work with no Wi-Fi and no connection, and with no service worker it did not open at all. `sw.js`
sits at the site root, not in `platform/`, so its scope covers `revision/` too (GitHub Pages
cannot send `Service-Worker-Allowed`), and its `?v=` is the same token as every asset, so the
token bump is also the update. It is the only gate on http rather than `file://`, because a
service worker cannot be registered from `file://`. In Chromium `navigator.serviceWorker` does
exist there and `register()` rejects, so the app's `/^https?:$/` guard means it never calls
`register()` on `file://` at all; the gate spies on `register()` to hold that. Offline there is
three things, each its own block: `setOffline(true)` and the gate's own server refusing
connections, both at once; a Wi-Fi with no internet (`navigator.onLine` stays true, everything
refused); and a network that accepts a request and never answers.

Plus the clipping sweep, which is `tools/verify-clip.js` (all routes at
320/390/768/1024/1100/1280/1440 — no overflow, nothing clipped inside an `overflow:hidden` box). `docs/CONTENT-STANDARD.md` has the reasoning,
including the bug that made the contrast gate necessary.

`verify-content.js` grew a summaries block on 22 Sep 2026, when MATH 110 went from 6 lecture
summaries to 51. Before that it loaded `summaries-math110.js` into its VM and never looked at it,
so a bogus lesson key, a `fig` that does not exist, a concept id that does not exist, a missing
`worked`, or a **wrong numeric answer** all passed — and then failed *silently in the browser*,
because `summaryHTML()` returns `""` for an unknown key and both the figure and concept lookups
are guarded. A typo produced a page that was merely missing something, which is
indistinguishable from a lecture nobody has written up yet. And `docs/CONTENT-STANDARD.md` is
explicit about the worst case: a wrong item does not just fail to teach, the spaced scheduler
rehearses it for months.

So the block asserts the shape — key resolves, required fields present, at least three beats,
every `fig` real, every concept id real, each check numeric-or-MCQ with an answer inside its
options — and **recomputes every numeric answer from the mathematics**, via an `expectedSummary`
table keyed by lesson. Derived independently, never copied from the data file: where a summary
quotes a recursion, the table uses elimination instead; where it quotes $2^n \det A$, the table
doubles the matrix and takes the determinant. Plus one the raw-HTML injection needs: no bare `<`
before a letter, because the five prose fields are written into the page unescaped so KaTeX can
see the `$...$`.

Six bug classes were put back one at a time and it caught each. It then rejected all ten Unit I
entries and all five of the last batch on their first run, for numeric answers that had been
stated but not derived — which is the gate doing exactly its job.

`verify-sync-loop.js` exists because on 17 Sep 2026 **the lesson page reloaded itself every four
seconds** and a lecture could not be watched. `V.lesson` wrote `settings.lastLesson` during its own
render; `save()` armed a push 4s out; the push failed on a read-only token; and the failure handler
re-rendered "so the banner reaches whatever page is open" — which ran `V.lesson`, which saved,
which armed another push. Two rules came out of it, and the gate holds both:

- **A render is a read.** Anything a view must persist while rendering goes through `syncQuiet`,
  or it arms a network write that can re-enter the render that armed it.
- **A repaint nobody asked for must not destroy what is on screen.** Re-attaching an `<iframe>`
  discards its browsing context *by specification*, so a video cannot survive an `innerHTML` swap —
  the only fix is not to swap. Background callers pass `render({ background: true })` and are
  deferred while a video is on screen; foreground renders (the reader acted) always run.

Related: a rejected token is latched so it stops re-arming automatic pushes, but manual pull and
push always run and a success lifts the latch — a lockout would be worse than the loop.

`verify-shell.js` exists because on 17 Sep 2026 the **desktop sidebar was missing entirely** and
all three other gates were green. They each measure inside `.main`: content, contrast, overflow.
None of them had ever asked whether the navigation was on screen. It asserts the sidebar is
visible and carries no inline style at eight desktop widths on twelve routes, that it survives
being *clicked* through (not just `goto`-ed — the second half of that defect only fired on a nav
click), that the hamburger and the drawer take over below 860px, and that the reading column is
the same box on every route.

It grew a second half on 21 Sep 2026, when the owner opened a lecture on his phone. The menu
button was `position: fixed` with nothing behind it, and the page was asked to get out of its
way: the folio and the breadcrumb each carried `padding-left: 52px` so their first line cleared
it. That only ever indented the FIRST line, and the breadcrumb's rule used `display: flex`,
which makes a course-code link and the unit name after it two flex ITEMS rather than one run of
text — so Unit I of MATH 110 printed as

    [x]  MATH - UNIT I - ESSENCE OF LINEAR
         110   ALGEBRA (3BLUE1BROWN)

with the code split down the middle. **A control that floats over the page will always be
arguing with the page**; the phone has a real running head now, and the button lives in it.
The gate takes the box of every fixed control and asks whether any TEXT is underneath it, across
23 routes x 5 phone widths. Putting the old frame back makes it fail on every route, which is
how it was tested.

And a third half, the same day: **44x44, which is the size of a fingertip.** `.btn.tiny` had
carried that rule and a comment about physical constants for several rounds, and nothing else in
the file ever got it — because nothing measured it. At 390px almost every control in the app came
in under Apple's minimum: sidebar links 39px, the theme menu 32px, the footer rows 34px, ordinary
buttons 38px, concept links 27px, and the hamburger at 34x34. None of that shows up in a
screenshot, a contrast ratio or an overflow sweep, which is exactly why it survived six design
rounds. It is the difference between a control you hit and one you aim at.

Two things the measurement needs, and both were got wrong first:

- **`checkVisibility()`, not a bounding box.** Half this app's controls live inside a closed
  `<details>`; they still have a non-zero rect. Counting those said /workshop put 61 tap targets
  on one phone screen when the real number is 5, and nearly sent a whole round after a density
  problem that does not exist.
- **Not everything clickable is a control.** A link inside a sentence is text being read; a
  `<label class="field">` is a caption over a textarea; the heatmap and the month grid are dense
  date matrices, the way a native calendar's is. Padding those to 44px would wreck them to
  satisfy a number.

`verify-contrast.js` was rewritten on 21 Sep 2026 because it was **flaky**, which is worse than
absent: it returned 0, then 1, then 0 failures across identical runs, each time a different
element, each time a light theme's ink measured against a dark theme's page. Three rounds of
tuning the waits did not fix it. What did was measuring instead of guessing: when `data-theme`
changes in the **same frame as a route render**, the whole document's computed style stays on the
previous theme for hundreds of milliseconds while the attribute itself already reads the new one
— every reproduction was exactly one theme behind. That is also why a stability check *alone*
made it worse (12 failures): during the lag the stale values are perfectly stable, so "nothing is
moving" is true and says nothing.

Three things came out of it, and they are the shape to copy in any harness here:

- **A settle condition has to be that something CHANGED, then stopped** — not that nothing is
  moving. The theme is set once per theme now, never while a route is rendering.
- **Wait on proof, not on a duration.** The per-route wait marks the current view's first child
  and waits for the marker to be gone, because `renderInner()` replaces those children wholesale.
  A fixed wait would have measured the *previous* page whenever a render ran long — a silent
  coverage hole, not a failure. It is also six times faster: 14s instead of ~90s.
- **A finding has to survive a re-measure.** What this gate looks for is a declared colour pair,
  identical on every measurement; a reading that does not reproduce is by definition not that.

Three habits that have each caught real defects here:

- **Check computed style, not screenshots**, for anything visual. Three separate times a change
  was styled onto nothing and looked applied.
- **Read the rendered page anyway.** Numbers said the calendar was fine while it was cut in
  half, and said the dashboard was fine while three of its blocks were invisible.
- **Look at the whole window, not just the view.** Every harness here renders `.main`, so for
  one release the app shipped with no navigation at all on desktop and nothing said a word.
  When a gate is added, first put the bug back and watch it fail — a gate that has never failed
  has not been tested.
- **Press it, do not read the rule.** Four "findings" in the press-feedback round were the
  harness's own fault — it read `document.styleSheets` on a `file://` page (which throws, so
  every selector looked missing), it pressed a row that was below the fold, it compared a press
  against the *hovered* state on a platform that has no hover, and it clicked a button that an
  earlier case had already toggled. Meanwhile a `.grow` override really was dead, because an
  equal-specificity rule further down the file beat it. The rule being present proves nothing;
  the pixel moving proves it.
