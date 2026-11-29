# T-084 (REVISED, supersedes the section below): Plan v3, a 2.5 h lecture day, maths resumes at Monty Hall, a 2-year plan (CURRENT)

## Context
The owner, 29 Nov 2026, said three things.
1. **Reset maths only.** Maths restarts at "Monty Hall, Simpson's Paradox" (`math130.0.5`, missed on 5 Nov; he last watched "Limits" on 4 Nov) from **Mon 30 Nov**.
   - The standing rule was followed: the refusal came first, with the numbers (21 owed maths lectures, about 3½ weeks of maths slip). He reaffirmed.
2. **The day is too light.** He's right, as measured with `scheduledFor`, counting each spanning lecture's daily share (`min/spanN`):
   - from 30 Nov the median is **76 min** of lecture video a day, p90 95 min;
   - **no day reaches 120 min**, and 60 days are under an hour;
   - about 441 h of lectures remain, ending 28 Jan 2028.

   He wants **at least 2 hours** of lectures, practice on top, and two lectures of one subject in a day are fine. He chose **2.5 h (150 min)**.
3. **Finish sooner.** He is 22, nearly 23, and "out of time". He chose **2 years (about Nov 2028)**. The gates shrink from 36 to 24 study-months:
   - Calibration 2;
   - Core skills 4;
   - Research legs 5;
   - Fork 4;
   - Arrival 9.

   The requirements are unchanged.

## Design
**1. Plan v3 cutover, `PLAN_V3_FROM = "2026-11-30"`** (a Monday), in `platform/js/app.js`, next to `PLAN_V2_FROM`.
- Days before it run the existing v1/v2 paths unchanged, with one exception: **maths items on 5–29 Nov are dropped**. Those days owe no maths. Other tracks' owed lectures stay owed.

**2. The v3 day.** Each track keeps its v2 order (the same `prerequisites`/sequence data). Per study day, whole lectures are packed until the day reaches **≥150 min of video**, with these rules:
- each day carries maths, one Build/AI lecture or slice, and Storytelling, as today;
- the remainder fills from the track furthest behind its v2 share, so two maths lectures in a day can happen;
- a lecture longer than about 120 min still spans days, its share counted per day;
- cap a day at about 180 min, so no day becomes 4 h of video.

Packing reads the plan only (`planOnly`), so days don't move as he watches. Missed days stay owed, as now.

**3. Where each line starts on 30 Nov.**
- Maths starts at `math130.0.5` (Monty Hall), then continues the v2 maths order from there. No maths lecture is skipped or repeated.
- Build/AI and Storytelling start at what v2 schedules for 30 Nov.

**4. Gates** in `platform/data/curriculum.js` `DAR.GATES` (PROTECTED; the owner approved this change):
- months become 2/4/5/4/9 = 24;
- the baseline becomes `addStudyDays(START_DATE, round(24 × 30.4))`, about 730 study days, roughly Nov 2028;
- the "Day N / 1094" displays derive from the gate sum. The builder finds where 1094 appears (app.js, tools, docs) and derives it, rather than hard-coding a new number.

**5. Dart, 1:1** in `app/lib/engine/engine.dart` (`_scheduledFor`, gate totals), via `tools/export-data.js` for `DAR.GATES`. `verify-app` parity covers every day from the start to the end of the lectures.

**6. Dates.** `tools/plan-dates.js` is re-run, and new `loop/specs/T-084-plan-v3/dates.md` shows the real dates: last maths, last AI, last lecture (expected around late June 2027), each gate's target, and the final day.

## Invariants: new verify-logic checks, each with a plant
- Every v3 study day has ≥150 min of scheduled lecture video while any lecture remains in any track, and ≤180 min (a single lecture over 180 is the only exception).
- Each track's v3 sequence equals its v2 order from the 30 Nov start point. For maths that start point is `math130.0.5`. Nothing is skipped, duplicated or out of prerequisite order (`needs`).
- Dates before 5 Nov are byte-identical to main. On 5–29 Nov the non-maths items are identical to main and there is no maths.
- 30 Nov schedules `math130.0.5`.
- Rest days owe nothing, and the `streak`, `dayStatus` and `backlogCount` invariants hold.
- The gate sum is 24 months; the baseline is `addStudyDays(START, 730)`; and there is no hard-coded 1094 left in code paths.
- Dart equals JS on every day (`verify-app`).
- **Plants:** the floor dropped to 120; maths starting at `math130.0.6`; the maths drop extended to other tracks; Arrival back to 18. Each must exit 1.

## Records and gates
- **CLAUDE.md (protected; the rule says update it):**
  - the start-date section: day 1094 becomes the new final day with the 2-year baseline, keeping the one-day explanation pattern;
  - "the fifth override, 29 Nov 2026, maths only", with the numbers;
  - a "Plan v3" note with the 150-minute floor.
- `loop/state.md`; and `loop/design/brief.md` if needed.
- **Gates to run:** content, logic, sync-loop, flows, design, clip, flutter analyze/test, verify-app, `tools/build-app.sh`, verify-boot. Bump `?v=`.

## Delivery
One builder on a branch from main. I verify independently:
- spot-check 30 Nov – 6 Dec: Monty Hall on the 30th, each day ≥150 min;
- `dates.md`;
- the scope diff;
- parity.

Then I merge, confirm Pages, and tell the owner the new dates.

---

