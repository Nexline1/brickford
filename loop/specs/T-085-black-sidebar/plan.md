# T-085: back to black, a touch of the phone app, and a narrower sidebar with the original stacked logo

## Context
The owner, 1 Dec 2026, asked for three changes to the website (`platform/`).

- **Colours.** "I don't like the theme colors, I like the darker one better." He later clarified this as:
  - the old near-black theme from before T-080;
  - plus "a touch of the mobile app design", wherever it suits the overall look best.
- **Skills.** Use find-skills to look for better skills on UI/UX, layout, and the best colour style for the user experience.
- **Sidebar.** It "doesn't feel right": too wide, and the previous logo was better. He picked the original stacked, medium layout from before the redesign:
  - a crest about 70px tall;
  - BRICKFORD under it;
  - a gold rule;
  - SELF-BUILT UNIVERSITY.

**His global working method (16 Nov) applies:** plan, independent review, one approval stop, implement, audit. No merge and no PR unless he asks, so the work ends with the branch pushed.

## Facts (from main)
**Sidebar width:** `platform/css/style.css` sets `.sidebar { width: 250px }`, around line 444.

**The dark theme before T-080** (`git show 8a5585f:platform/css/style.css`, around line 282):

| Token | Value |
|---|---|
| `--bg` | `#000000` |
| `--surface`, `--panel` | `#1c1c1e` |
| `--surface-2` | `#2c2c2e` |
| `--line` | `#38383a` |
| `--line-strong` | `#48484a` |
| `--ink` | `#f5f5f7` |
| `--ink-2` | `#98989d` |
| `--accent` | `#409cff` |
| `--btn-bg` | `#0071e3` |
| `--crest` | `#e0b35a` |

**The original lockup:**
- the crest at 62×70;
- the name in the display face at 1.3rem, tracked 0.14em;
- a 34px gold rule;
- `.est` at 0.6rem, tracked 0.2em.

**Skills found** (a skills.sh search, ranked by installs):
- `jakubkrehel/skills@better-colors` (46K installs): builds colour systems and measures contrast, never estimating it.
- `dammyjay93/interface-design@interface-design` (36K installs): written for dashboards and app tools, including navigation.

impeccable's separate "colorize" and "layout" skills are already part of the installed impeccable skill.

## Steps
1. **Install the two skills on branch `loop/T-085-black-sidebar`** (from main).
   - Bring in the T-082 skills branch's `.claude/skills/` and `skills-lock.json`.
   - Run `npx skills add jakubkrehel/skills --skill better-colors -a claude-code -y` and `npx skills add dammyjay93/interface-design --skill interface-design -a claude-code -y`.
   - Read every file before using it. Run no downloaded binaries; run scripts only after reading them.
2. **Colour system, with better-colors.** Dark uses one near-black neutral ramp and one accent ramp. Every pair is measured; `verify-contrast` stays the judge.
   - **Page:** `--bg #000000`.
   - **Surfaces and lines:** the pre-T-080 neutral greys above.
   - **Inks:** `#f5f5f7` and `#98989d`, re-measured on every surface they land on.
   - **Filled button:** keeps the app's navy `#1E4F8F`, with white text.
   - **Links and tinted text:** a navy-family accent that clears 4.5:1 on `#000` and on the sidebar.
   - **Gold `#DFB46B`:** for the crest and achievements.
3. **The touch of the phone app.** The sidebar panel takes the app's midnight `#12141C` on the black page. The app's identity (midnight, gold crest, Playfair) then lives in the navigation frame, while the reading area stays pure black.
   - The current-page pill is the app's navy tint.
   - The crest and the rule are gold.
   - Page titles stay in Playfair.
4. **Light theme and default.**
   - Light keeps its current values.
   - When no theme has been stored, the default becomes Dark (it is Auto today).
   - Auto and Light stay selectable in Settings, and a stored choice is never overwritten.
5. **Sidebar, with interface-design.**
   - **Width:** 250 → 220px.
   - **Header:** the original stacked lockup, centred, sized in px so it keeps its proportions (T-002):
     - the crest at 70px;
     - BRICKFORD in Playfair Bold at about 19px, tracked 0.14em;
     - a 34px gold rule;
     - SELF-BUILT UNIVERSITY in Inter SemiBold at about 9.5px, tracked 0.2em.
   - **Rows:** 40px tall, 15px labels, 18px icons, an 8px pill radius, 2px between rows. Group headers in sentence case.
   - **Footer:** stays under the nav (T-081).
   - **Below 861px:** unchanged (tab bar only).
6. **Records.**
   - `loop/design/brief.md`: a new section 0 entry, "1 Dec 2026: black page, midnight sidebar". It reverses T-080's midnight page.
   - A line in `loop/state.md`.
   - Bump `?v=`.

## Risks
- **Checks reversed on purpose.** T-080's check "the page is midnight, not #000" and T-081's one-row header check are reversed by this change. Update both with a T-085 comment and new checks with plants. Never delete them silently.
- **Contrast.** Contrast on black differs from contrast on midnight, so re-measure `--ink-3` and the accent.
- **Width fit.** 220px must still fit the longest nav label, the Settings row and the group chevrons at a 24px root (`verify-clip`).
- **First paint.** The first-paint panel colour and the meta `theme-color` in `index.html` must follow the new tokens.
- **Not affected:** data, sync and the schedule.

## Verification
- **New verify-design checks, each with a plant that must fail it:**
  - the dark page is `#000`;
  - the dark sidebar is `#12141C`;
  - the sidebar is at most 224px wide;
  - the stacked lockup: crest 66–74px tall and centred, name below the crest, descriptor visible;
  - the filled button is navy;
  - the default is Dark when nothing is stored.
- **Gates:** content, logic, sync-loop, shell, contrast (all themes × 2 widths), flows, design, clip.
  - Known pre-existing failures: the design Inter check and the flows (j) flake.
  - No `app/` changes.
- **Screenshots** at 1440, 1024 and 390, in dark and light: Today, Courses and a lecture. I look at every one, and the owner gets them before any merge.

## Delivery
Push the branch only. The owner reviews the screenshots and says whether to merge and publish (global rule: no PR or merge unless asked).
