# Part A first: restart on Sunday 3 January (T-093). Part B: the Old University look (T-092)

# Part A. T-093: the plan restarts on Sunday 3 January 2027

## Context
On 1 Jan 2027 the owner asked to find the last day he watched lessons, show it as tomorrow (watched), and start the following lessons on Sunday. He was told no first, with the numbers, and confirmed. This is **reset number ten**.

- Last recorded lesson: Tue 8 Dec, CS50P Lecture 5 "Unit Tests" (`cs100.0.5`). He confirmed nothing was watched after it.
- 46 lectures on 13 study days (18 Dec to 1 Jan) move later. **None is dropped.**
- The final day (13 Feb 2029), the gates and `START_DATE` do not move.
- He chose to have Saturday 2 Jan shown as watched.

## What he will see (simulated on his real progress)
| Day | |
|---|---|
| Sat 2 Jan | Unit Tests, ticked |
| Sun 3 Jan | Monty Hall 49m, CS50P File I/O 92m, Rookie to natural 28m |
| Mon 4 Jan | A = LU 48m, Derivatives 50m, Transformers 27m, Nerves 38m |
| Last lecture | Wed 21 Jul 2027 (it was 7 Jul; 23 Jul before Unit Tests was taken out) |
| Owed | 8, all from before 30 Nov |

30 Nov to 1 Jan owe nothing and read by what really happened on them. The streak is already 0; it becomes 1 when he seals Sunday. Saturday never counts toward it.

## Change
- `V3_START` becomes `2027-01-03` in `platform/js/app.js:1605` and `app/lib/engine/engine.dart`. The T-090 pause (`isPaused`, the empty days, the frozen-date guard, the "plan restarts" card) already derives from it.
- One new constant on both sides, `CARRIED = { date: "2027-01-02", key: "cs100.0.5" }`:
  - `planV3()` and `tools/plan-dates.js` `simulateV3()` take that lecture out of the Build line after the order is sorted, so it is not scheduled again. Its existing entry on 29 Nov stays, which is why the plan total stays 668.
  - A separate `carriedOn(iso)` is read only by the calendar cell and the day sheet, on the website and in Flutter (`calendar_screen.dart`, `day_sheet.dart`). They show a tick and the lecture row if it is watched, otherwise the normal rest mark.
  - `scheduledFor`, `dayStatus`, the streak, owed lectures, progress and frozen dates never read it: 2 Jan stays a rest day to all of them.
  - On 2 Jan, Today shows "Paused, plan restarts Sun 3 Jan" and no seal button.
- **Nothing stored is edited.** Unit Tests keeps its real date, 8 Dec.
- `tools/plan-dates.js` follows, and writes `loop/specs/T-093-restart-jan3/dates.md`.
- `verify-content`'s practice clock moves from 18 Dec to 3 Jan, because the old window is now mostly paused. Every maths lecture in the new window already has practice, so `uncovered` stays 271.
- Records: `CLAUDE.md` (reset ten, its numbers and mechanism), `docs/SYNCED-STATE.md`, `loop/state.md`, `?v=`, rebuilt `app-web/`. Approving this plan approves the `CLAUDE.md` edit.

## Checks
- verify-logic: first packed day is 3 Jan; 29 paused study days, empty and owing nothing; lines of 297 / 150 / 140 lectures in the same order; Unit Tests in no packed row; total 668; earlier days unchanged; 1, 2 and 3 Jan each tested; the last date computed. verify-app holds the phone equal to the website.
- Some fixtures need redesign, not just new dates: the progress-bar fixture in `verify-design` (the new Sunday has lectures with quizzes), `UX_DAY` in `verify-flows`, the owed fixtures in `verify-app` and `verify-logic`, `plan_v2_test`, `plan_v3_test`, and the hard-coded path and year filter in `plan-dates.js`. Each new check is planted to fail once.
- Same gate list as Part B, compared with a baseline on main.

## Resets are blocked from now on
The owner, 1 Jan 2027: "Today should be the last ever reset", then "Block me from resetting ever again in the future because I need to complete the lectures."

**The rule.** `CLAUDE.md`'s standing rule said: refuse once, and do it if he confirms. That let ten through. It becomes: **no reset, and no override.** Confirming gets a no. Asking to lift the rule gets a no. The answer offers what works without moving anything: missed lectures stay owed, can be done late, and a caught-up day still turns green.

**The lock.** `tools/plan-lock.json` holds `START_DATE`, the plan cutovers, `V3_START`, the gate lengths, the final day, and a fingerprint of every day's lecture list. `verify-logic` fails if any of them changes, on the website or the phone. Planted: moving `V3_START` by one day must fail it.

**What it doesn't block.** Fixing a real bug in the dates, and adding lectures after the last one; each needs the lock updated in the same change, with the reason written beside it. The streak counter's own restart button in the app stays: it moves no lecture.

**Its limit.** He owns the repository, so nothing can stop him editing the files by hand. This blocks every route through Claude and makes an accidental change fail loudly.

## Independent review
Verdict: **Changes Requested**; 4 major and 3 minor findings, all folded in above. It confirmed the dates, the total and the Sunday and Monday lists by running the code. No gates have been run yet.

## Delivery
Branch `loop/T-093-restart-jan3` from `origin/main`. **Approving this plan is approval to merge Part A** once its checks show no new failure, so it is live before Sunday. Part B then starts from the new main and waits for a separate "merge".

## Still true after this
- **Correction to what I told you in December.** I said 7 lectures (CS50P 0 to 5 and AI 200 2.0) were unfinished because their quizzes weren't taken. Those lectures have no quiz, and they count as finished. Your late-November days read "partial" because that day's storytelling lecture wasn't watched. Those storytelling lectures are the 8 still owed.
- Reload Brickford on every device before Sunday. One still running the old version on Sunday could store the old dates.
- The phone shows none of this progress until its sync token is added (Profile, then Sync).

---

# Part B. T-092: the Old University look (phone app and website)

## Context
On 1 Jan 2027 the owner said the app "looks right now super modern, doesn't fit the logo or the brand guidelines. I want something traditional (and ancient)". The crest is navy, gold and cream, with Roman capitals, a temple and open books. The app around it is iOS-modern: white sheets with 36px corners, pill buttons, a floating tab bar, and Inter.

**His choices**
| Question | Choice |
|---|---|
| Style | **Old university**: navy leather cover, cream paper, gold double rules, ruled lists, square corners |
| Scope | **Phone app and website**, live together |
| Roman numerals | **Almost everywhere**; minutes, dates, scores, percentages and maths stay plain |
| Website themes | **Paper and a dark "library"**, opens on paper; a stored pick is kept |

This changes only how things look. The schedule, sync, stored data, lecture content and the crest artwork do not change.

**For the owner to know**
- A browser where you once picked Dark keeps Dark, now as the library theme. Choose Light in Settings to see paper there.
- Protected file: `docs/CONTENT-STANDARD.md` gains one exception (the website's phone header may use the navy cover). Approving this plan approves that edit.
- It reverses earlier decisions of yours. `loop/design/brief.md` §0 gets a new top entry naming each: 25 Sep iOS-native, T-051 type, T-080 tokens, T-085 black page, T-086 glow, and "gold is never an action" (in library only).

## The design system
**Colour** (contrast measured; lowest text ratio is 5.39:1 on paper and 5.58:1 in library)

| Role | Paper | Library (website dark) |
|---|---|---|
| page / leaf / fill | `#f3ead6` / `#fbf5e6` / `#ebdfc4` | `#0a1324` / `#131f36` / `#1d2b47` |
| ink / second ink | `#14213a` / `#5b4f3b` | `#f3ead6` / `#b9ae97` |
| action fill + label | navy `#17345f` + cream `#fbf5e6` (11.4) | gold foil `#dfb46b` + navy `#0a1324` (9.6) |
| links, current item | navy `#17345f` | gold foil `#dfb46b`, underlined |
| wins, gold text | `#74500f` | `#c89b60` |
| rules (never text) | gold `#a87b2d`, on page and leaf only | gold `#c89b60` |
| done / missed / due | `#2b6338` / `#8f2a22` / `#8a4208` | `#7fc08b` / `#f0897c` / `#eaa256` |
| subjects: math, ai, sys, phys, res, speech | `#3f3d9e` `#85300c` `#0c555e` `#8c1420` `#67347f` `#8e1638` | `#a9a8f5` `#eaa25a` `#6fc3d2` `#f28b82` `#cf9be6` `#f08aa2` |

Some library colours sit close together (due and AI, missed and physics), so done, missed and due always carry a mark or word, never colour alone.

**The cover** is navy leather `#0d1c36`: the phone app's header, the website sidebar and phone header, and the start screen. Text on it: cream 15.6, gold 8.8, quiet cream `#c3b797` 8.5. A gold edge separates it from the page.
- On the website it is `--panel`, painted only on `.sidebar` and `.topbar`. Each restates every ink, line, hover and accent token it uses (`--ink*`, `--accent*`, `--bg-2`, `--line*`, `--gold`), because page inks are unreadable on navy.
- The tab bar is paper, docked, with a gold top rule.

**Type.** Two free (OFL) families, self-hosted. Font files are copied from the npm packages `@expo-google-fonts/cinzel` and `@expo-google-fonts/eb-garamond`, with their licences; nothing is added at run time.
- **Cinzel** (Roman inscription capitals) SemiBold and Bold: page titles, section heads, buttons, tabs, numerals. Lecture titles are never set in it.
- **EB Garamond** Regular, SemiBold, Bold: everything you read. Its letters are small, so sizes rise about 12%. Nothing on the phone is under 13px (51 places are today).
- Phone files are named the way the font loader looks them up (`EBGaramond-SemiBold.ttf`, `Cinzel-Bold.ttf`). `body()` and `display()` map weight 500 to 400 and 800 to 700. The website gets woff2 versions.
- Total is about 1.63 MB against 1.75 MB today. Inter and Playfair are removed. Code and maths keep JetBrains Mono and KaTeX.

**Shapes**
- Corners 0, or 2px on controls. Circles stay only for calendar marks and the record button.
- No drop shadows, pills, gradients, blur or floating bars.
- A page opens with a gold double rule. Lists are rows with hairlines, not grey blocks.
- The one main action is a plate with a thin inner line.
- One ornament: the crest's four-point star, centred on a rule, at most once per screen. A very faint paper grain drawn in code, never behind small text.
- Progress bar: a ruled channel that fills navy, and gold when complete.

**Roman numerals**
- Roman: day (LV of DCCXXX), week, lecture order, gate, phase labels, "II of III today", Monk day. Unit names already say "Unit I" and are left alone.
- Plain: minutes, dates, scores, percentages, calendar cells, streak and owed counts, the 668 total, maths, prose, source titles ("Lecture 1 Part 2"), exports, calendar files and links, PDFs, pop-up messages, and anything typed or stored. 0 stays "0".
- The engines keep plain numbers; conversion happens only when drawing.
  - Website: `romanHTML(n)` in `platform/js/app.js` returns `<span class="rn" role="img" aria-label="55">LV</span>`, inserted after escaping.
  - Phone: `app/lib/engine/roman.dart`, drawn with `semanticsLabel` so screen readers hear 55.
- Code that reads a heading's text (`mountTopbar` at `app.js:2874`, `tools/revision-pdf.js:102`) moves to a plain source.

## Work, in order
Branch `loop/T-092-old-university` from `origin/main` after Part A is merged, with separate commits per step.

**0. Setup.** This container is new: reinstall Flutter 3.47.9 in `/opt/flutter`, then record a baseline of every gate on main. Save this plan as `loop/specs/T-092-old-university/plan.md`.

**1. Foundations**
- Phone: `app/lib/theme/tokens.dart`, `theme.dart`, `app/pubspec.yaml`, `app/assets/fonts/`, and the font lists in `main.dart`.
- Website: the `:root` and `[data-theme="dark"]` blocks, type, radius and `@font-face` in `platform/css/style.css`; `platform/fonts/`; `manifest.json`.
- Theme default, changed together: `app.js:9039–9040`, and in `index.html` the static `data-theme`, `theme-color`, `PANEL` map, `pick || "dark"` and menu swatches. Unset or unknown opens on paper; stored Dark and Auto are kept.
- Roman helpers on both, with tests.

**2. Shared parts**
- Phone: `sheet_scaffold.dart` (square leaf under the cover), `blocks.dart` (`ItemBlock`, `LectureCard` become ruled rows with a numeral; chips become ruled tabs), `pill_button.dart`, `brickford_field.dart`, `day_glyph.dart`, `record_widgets.dart`, `question_view.dart`, `shell.dart` (docked bar: Home, Learn, Build, Profile, Search, with new bottom padding).
- Five small engraved-style tab glyphs (temple, book, compass, laurel, lens), one path file for both. Other small icons stay as thin outlines.
- Website: sidebar, header, tab bar, buttons, cards, lists, tables, inputs, sheets and toasts, in place in `style.css`. Class names, hooks and `data-act` values stay. Print colours, white insets and the skip link are restyled too. The reduced-transparency and more-contrast rules stay.

**3. First look.** Today and one lecture on both, as screenshots sent to the owner. Work continues meanwhile; he can redirect.

**4. Every other screen.** Phone: all of `app/lib/screens/**` (about 75 hard-coded colours in 22 files move to tokens). Website: every route, including charts, calendar and Monk.

**5. Start screen.** `app/web/index.html` `#boot` and `SplashApp` change together: crest on leather, gold rule, SELF-BUILT UNIVERSITY in Cinzel. `tools/boot-files.js` and the preloads follow the fonts.

**6. Checks and records.** The checks below, `brief.md`, `CONTENT-STANDARD.md`, `loop/state.md`, both `?v=` tokens, `tools/build-app.sh`.

## Checks that pin the old look
Each is restated to the new value with a T-092 comment, and seen to fail once on a planted fault. None is deleted silently and no tolerance is loosened.
- `verify-design.js`: colour tables, radii, glow, button pair, font stack, capsules, blur, tab bar, floating-bar gaps, title size, light sidebar, dark default.
- `verify-contrast.js`: the cover rule gains `.topbar` only. `verify-offline.js`: font names.
- `verify-app.js`, `verify-logic.js`, `verify-flows.js`: read numbers through one shared `plainText()` helper. Checks that assert a "Day N of…" text is *absent* are re-planted, or they would pass without testing anything.
- Flutter: `brand_test`, `widgets_test`, `monk_test`, `sync_test`, `record_test`.

## Risks
- **Long numerals and wide capitals** (CCCLXXXVIII) at 320px and with large text are the likeliest clipping failures. `verify-clip` must show nothing new; `verify-density` ceilings may not rise. If one must, stop and ask.
- **Missing characters** (✓, arrows, Greek, macrons): scan all app text against the font files, with a named fallback.
- **Start screen mismatch:** `verify-boot` section 6 keeps its 1px tolerance.
- **Rollback:** revert one merge commit. No data migration.

## Verification
- `TZ=America/Los_Angeles`: content, logic, sync-loop, shell, contrast, flows, design, clip, offline, density, app, boot, nudge; `flutter analyze`; `flutter test`. Compared with the step 0 baseline; no new failure is accepted.
- New checks, each planted to fail:
  - every weight `body()` and `display()` can request resolves to a bundled file;
  - no Inter or Playfair renders anywhere;
  - no corner above 2px outside the named exceptions;
  - Roman conversion against a table, and equal in Dart and JS for 1–730;
  - screen-reader labels carry plain numbers;
  - website opens on paper with nothing stored, and keeps a stored Dark or Auto.
- Screenshots of every phone screen at 390 and every website route at 1440 and 390, both themes. I look at each before sending a set.
- Phase 3 audit of the real diff, then push the branch. **Merging waits for his word.**

## Independent review
Verdict: **Changes Requested**; 2 critical, 6 major and 6 minor findings, all folded in above. The most important were font files that would have silently failed to load on the phone, and Roman numerals breaking code that reads page text. The reviewer recomputed the contrast figures and they held. It ran no gates.

## Limits
- Real iPhone rendering, including the status bar over the navy header, can only be checked by the owner after release. Testing here is Chromium only.
- This is a large change: about 30 phone files and a 3,776-line stylesheet.
- Not included: the phone not syncing (the token on his phone), and the older failing checks.
