# T-090: Plan v3 restarts on Fri 18 Dec 2026 (nothing dropped), plus a progress bar on Today

## Context
**The owner, 17 Dec 2026.** He has not studied since early December and wants to restart from 18 Dec and commit. He clarified: "don't drop … I need to finish everything, so don't just remove or skip lectures."

This is **reset number nine.** The refusal came first, with the numbers: 16 study days, 66 lectures (about 57 hours) owed on 30 Nov–17 Dec; the last lecture moves from Fri 18 Jun to Wed 7 Jul 2027; the final day (Tue 13 Feb 2029) and the gates do not move. He chose "Reset anyway: 18 Dec restart".

**State checked** in the synced file, updated 17 Dec 20:02, so his laptop syncs:
- the last sealed day was 13 Nov, so the streak is already 0;
- `streakFrom` is 2026-11-06;
- 2 lectures were watched since 30 Nov (on 1 Dec and 8 Dec).

He also asked for "a bar that shows progress on top of the homepage, on top of the lessons, so that I get excited as I finish".

The owner's method applies: plan, review, one stop, implement, audit. No merge until he says so.

## Part A: the restart (a shift, not a drop)
**Behaviour.**
- **Shift.** Plan v3's sequence is unchanged. Its first packed day moves from Mon 30 Nov to Fri 18 Dec. Study day N of v3 now falls 16 study days later than before. 18 Dec carries exactly what 30 Nov carried (Monty Hall, A = LU, Unit Tests, Rookie…), and every lecture after it keeps its order.
- **The paused window.** 30 Nov–17 Dec (`PLAN_V3_FROM` up to `V3_START`) schedules **nothing** and owes nothing. Those days read as missed or partial by their real activity, which is the truth. The 2 lectures he watched then stay watched; when the shifted plan reaches them they already show ✓.
- **Unchanged:** `START_DATE`, `planDays()` (730), the gates, the final day, the v1/v2 days before 30 Nov, the 5–29 Nov maths drop, and the stored state. The streak is already 0, so `streakFrom` is untouched; sealing 18 Dec makes it 1.

**Mechanism.**
- `const V3_START = "2026-12-18"` in `platform/js/app.js`, beside `PLAN_V3_FROM`, which stays the anchor the lines are built from: v2's line as of 30 Nov, and the speech slot at 30 Nov.
- `planV3()`'s packing loop starts at `studyIndex(V3_START)` instead of `cut`.
- `scheduledFor`: for `PLAN_V3_FROM <= iso < V3_START`, it returns `[]`. It returns neither v2's list nor the Frontier pseudo-items.
- `owedList`: a frozen `scheduledFor` (T-074) that falls inside the paused window is not trusted, just as `v3Dropped` dates already are. Otherwise a lecture frozen on 1 Dec would read as 13+ days late.
- These are ported 1:1 to `app/lib/engine/engine.dart` (verify-app holds Dart equal to JS on every date).
- `tools/plan-dates.js` simulates the same shift. `loop/specs/T-084-plan-v3/dates.md` is regenerated, or a T-090 `dates.md`.
- verify-logic:
  - its v3 assertions move to `V3_START`;
  - new: every paused day schedules nothing, owes nothing, and is not "rest";
  - new: no lecture of the 30 Nov plan is missing from the shifted plan (the same keys, the same order);
  - new: 18 Dec's list equals the old 30 Nov's;
  - new: the last lecture is 2027-07-07.
- `CLAUDE.md` (protected; named by this spec, and the owner approved the reset): record reset nine with its numbers and the mechanism.
- Bump `?v=`, rebuild `app-web`.

## Part B: the progress bar on Today
**Placement and content.** At the very top of Today, above the hero and the lecture list, one full-width block:
- **Today:** "1 of 3 lectures · 52 of 172 min", with a thick bar filling by **minutes** watched of today's scheduled minutes. Optional lectures are excluded.
  - It fills in the faculty-neutral accent while the day is underway.
  - At 100% it turns gold and reads "Day complete. Seal it ✓".
  - Each lecture marked watched moves it at once, with a short CSS width transition that is off under `prefers-reduced-motion`.
- **The plan:** a thinner second bar, "Lectures watched: 41 of 640 · 6%", counting every scheduled, non-optional lecture in the plan, plus "Last lecture: Wed 7 Jul 2027".
- **On a rest day or a paused day:** the Today bar shows "Rest day" with no bar; the plan bar stays.
- **Markup and access:** `role="progressbar"` with `aria-valuenow`/`aria-valuemax`/`aria-valuetext`. Plain text stays readable without the bar. Contrast 4.5:1 for text, and 3:1 for the bar against its track, in every theme.
- **A render is a read:** the block only reads `S`, so it adds no `save()` and no sync.
- **Phone app:** the owner chooses at the stop.

**Checks** (each with a plant that must fail it):
- verify-design: the block is first in Today's view on every width; its numbers equal `scheduledFor(today)`/`S.lessons` and the plan totals; marking a lecture watched moves the bar (pixel or width, not just the rule); the gold state appears at 100%.
- verify-contrast covers it automatically. verify-clip and verify-shell run unchanged. verify-density: the ceiling may only shrink, so the new block must fit, or the baseline is re-measured with the owner told.

## Risks
- **T-074 frozen dates** inside the paused window: handled in `owedList` and asserted.
- **Gate 1 (27 Dec) now arrives with less lecture progress behind it.** It is a calendar target only; the owner is told, nothing changes.
- **The Dart port drifts:** verify-app parity catches it. Its 21 pre-existing T-083 failures stay noted and are not new.
- **Density:** the bar adds height above the hero, so on a phone the hero moves down about 70px.

## Verification
- All gates: content, logic, sync-loop, shell, contrast, flows, design, clip, offline, density, app, boot; `flutter analyze` and `flutter test`.
- Screenshots of Today at 1440 and 390, dark and light: 0%, part-way and 100%.
- A fixed-clock check that Fri 18 Dec's list equals the old 30 Nov's.
