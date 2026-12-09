# Lessons (read at the start of every run; max 60 lines; merge duplicates)

## Invariants from CLAUDE.md
- START_DATE (curriculum.js) is fixed. A date bug means fixing the arithmetic, never the date.
- The plan is planDays() = round(gate months x 30.4) = 730 study days (T-084; it was 1094). Day 730 = dateForStudy(729) = 2029-02-13; the gate baseline addStudyDays(START,730) = 2029-02-14. The one-day gap is intentional. Never hard-code the length.
- REST_DOW = 6 (Saturday). If it changes, change nothing else; everything derives from it.
- Rest day: scheduledFor → [], streak steps over it, backlogCount skips it, dayStatus → "rest".
- The streak is derived, never stored. streakFrom merges by taking the LATER date. bestStreak ignores streakFrom.
- Refuse plan resets first, show the numbers, then obey a reaffirmation. Never refuse twice.

## Code
- app.js is one IIFE; nothing is exported. Tests drive the UI or use an explicitly spec'd hook.
- A render is a read: any persist during a render goes through syncQuiet, or it arms a network push that re-enters render.
- A new network write (an upload) hangs off an event (the save, the route arriving), never wire() or a view; test it by counting requests across forced renders and a wait, and let a harness that captured every PUT as a state push sort the new path apart rather than loosen its checks (T-046).
- Background repaints use render({ background: true }). A repaint while a video is on screen destroys the iframe.
- summaryHTML injects prose raw, so no bare `<` before a letter in content (`\lt`, or `&lt;` for code).
- Bump every `?v=` cache token in platform/index.html when any JS/CSS/data file changes (sed the token).
- Tap targets 44x44 on phone widths. Measure with checkVisibility(), not the bounding box (closed <details>).
- A focusable but invisible checkbox in a 44px row must cover the row (inset:0), not shrink to 1x1: verify-shell counts the 1x1 box as a control (T-069).
- A screen drawn twice (HTML boot, then Flutter) must share units and faces: no ScreenUtil .sp in one only, each font loaded before its first frame (google_fonts loads lazily; the first frame was Roboto), and CSS baselines round, so give lines zero leading and offset with margins (T-072).
- A sheet finds its own <dialog> by its own class: `$("dialog.sheet")` also matches the Settings sheet, so a confirm opened from Settings removed Settings (T-083).
- Anything that replaces S wholesale (a restore) must apply load()'s defaults (review, ledger, ...) or the next render throws in reviewsDue (T-083).

## Verification habits
- After a plan reset, move each pinned clock to the same plan day (if the start weekday changes, plan day and weekday cannot both hold: keep the plan day, re-pick weekday fixtures, derive gate-relative dates from QUIZ_GATE_FROM). Keeping the weekday preserves plan-day and weekday content but not the month grid, which gains or loses pre-start cells: re-plant the bug for every fixture that picks a calendar cell by position or first match (reset six silently turned verify-design's Saturday check into a pre-start-day check). An unchanged clip baseline is a measurement, not a consequence.
- Check computed style, not screenshots. Then look at the rendered page anyway.
- Wait on proof (a marker gone, a value changed), never on a fixed duration.
- A settle condition is "changed, then stopped", not "nothing moving".
- A finding must survive a re-measure. A gate that has never failed is untested: plant the bug, watch it fail.
- Look at the whole window, not just .main (the sidebar once vanished with all gates green).
- After T-000 the clip baseline may only shrink; adding an entry is loosening a test — automatic CHANGES REQUIRED unless the spec names it and the owner approved.
- KaTeX loads from a CDN that headless Chromium in the cloud may not reach, so raw `$…$` in screenshots can be the harness.
- The transcript tool truncates at 120k chars. Auto-captions come back tripled; dedupe first.
- Every harness context pins the clock and timezone (setFixedTime + timezoneId UTC); a gate that reads the real date passes only on the day it was written.
- A check's name must claim only what its fixture can violate: plant the exact bug the name promises to catch (a random draw can hide a whole layout, e.g. numeric answers).
- A layout fix is measured on the label box as well as the tab box: a rule that fits the boxes can push text out of them at a width next door.
- A gate's summary line counts one unit on pass and fail, and prints a pass only when its own fail count is zero.
- A new section on a page can shift a harness that reads by position (verify-app reads /record's 2nd .gh-meta): grep the harnesses for the route before adding a .ghead above existing ones (T-069).
- On a Windows checkout (core.autocrlf=true) export-data --check calls every JSON stale and each verify-app plant is then "caught" by that, proving nothing: run verify-app and build-app from an autocrlf=false clone, and read which check caught each plant (T-074).
- A field written into an existing lesson entry can leave it without notes/checks: every handler that indexes st.checks/st.notes must default them, not only when the entry is missing (T-074 r1).
- A "first frame already has X" check must hold X back (route it 3 s, as the fonts are): from a local server an image decodes within the screenshot's latency, so a splash that drew it a frame late passed until the .webp was held too (T-087).
- Timing gates (verify-boot's 300 ms checks) fail when verify-app plants run alongside: run the browser gates and the plant suite one after the other, and re-run a lone timing failure idle before calling it real (T-079).
