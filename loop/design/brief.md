# Brickford design brief: premium, iOS-native

Owner decision, 2026-09-25: the app should look and feel like a premium app on the App Store, phone first and desktop too. Every design spec (T-005 onward) points here. If a spec and this brief disagree, the brief wins until the owner changes it.

## 0. The owner's identity decisions (newest first; the newer entry wins)

### 1 Jan 2027: the Old University look (T-092)

**Owner decision (T-092).** "Let's design the app better (it looks right now super modern, doesn't fit the logo or the brand guidelines). I want something traditional (and ancient)." Of three directions he chose **Old university** (over Roman temple and Dark library); the **phone app and website together**; Roman numerals **almost everywhere**, with minutes, dates, scores, percentages and maths plain; and two website themes, **paper by default** and a dark library. Plan, palette and measurements: `loop/specs/T-092-old-university/plan.md`.

**What it supersedes.** Where an older entry disagrees, this one wins:
- 25 Sep 2026, the iOS-native direction (§1, and the shapes, type and colour of §2-§9): large system-font titles, inset grouped cards, translucent chrome, capsules, floating bars.
- T-051's type (SF and Inter) and T-080's Playfair titles; T-080's tokens.
- T-085's black page, and dark as the default theme. A stored Dark or Auto is kept.
- T-086's glow, on both apps. Nothing is a gradient now.
- "Gold is never an action", in the library theme only, where links and the filled button are gold foil.
- T-087's "no gold rule" on the start screen: one returns, between the crest and SELF-BUILT UNIVERSITY.

**What does not change.** The crest artwork; one primary action per screen; lists for what repeats; solid inks and 4.5:1; 44x44 targets; a render is a read; reduced motion, reduced transparency and increased contrast.

**The system.**
- **Materials.** Cream paper (`#f3ead6` page, `#fbf5e6` leaf, `#ebdfc4` fill) under a navy leather cover (`#0d1c36`): the phone's header and start screen, the website's sidebar and phone header. Library: `#0a1324`, `#131f36`, `#1d2b47`.
- **Type.** Cinzel for titles, section heads, buttons and numerals; EB Garamond for everything that is read. A lecture's title is read, so it is never set in Cinzel. Weights 400, 600 and 700 only.
- **Lines, not boxes.** A page opens with a gold double rule, a section head sits on a single one, a list is rows with hairlines. Corners are 0 or 2px. No shadow, pill, gradient, blur or floating bar. Circles are the calendar's marks and the record button.
- **The action** is a plate with a fine line inside its edge.
- **Numerals.** `romanText` and `RN()` draw Roman and speak the plain number. Engines, stored values, routes, exports, calendar files, toasts and PDFs stay plain.

**How it is held.** `app/test/brand_test.dart` (every pair measured on the surface it is drawn on, every weight bundled, no Inter or Playfair, no corner over 2px), `roman_test.dart`, `verify-design`, `verify-contrast`.

### 7 Dec 2026: the new crest (T-087)

**Owner decision (T-087).** He sent new artwork and asked to "change the logo everywhere to this": a navy shield with a gold keyline, a temple and three open books reading GL · ŌR · IA, a gold laurel wreath, and a cream ribbon reading BRICKFORD. At the approval stop (8 Dec) he chose: the sidebar emblem **150px wide**; the **full crest everywhere**, every icon included (favicons 16/32/48, apple-touch 180, 192, 512, maskable 512 at ~62%), with no shield-only crop and no redraw; the motto as drawn; the icon tile stays `#000`.

**What it supersedes.** The 23 Nov crest (one gold even-odd path, `platform/icons/crest.svg`, painted in `--crest`) and T-085's stacked lockup (70px crest, BRICKFORD in Playfair, a gold rule, SELF-BUILT UNIVERSITY). The crest's own ribbon reads BRICKFORD, so the separate wordmark and gold rule are **gone** from the sidebar, the drawer, the phone app's HTML boot and its Flutter splash; SELF-BUILT UNIVERSITY stays under the emblem. The crest is the artwork's own navy, gold and cream in every theme, so it no longer reads `--crest` (the token stays for the gold hairlines and badges). The phone app's toolbar crests (32px) and the lecture thumbnails' seal (34px) are the same full emblem, decoded at the size drawn.

**Where it comes from.** `platform/icons/crest-source.webp` (1536x1024, the checkerboard painted in) is cut out by `tools/crest-cut.js` (Chromium canvas, no dependency) into `app/assets/brand/crest.webp` (1110x992) and `platform/icons/crest-sidebar.webp` (600 wide), and `tools/crest-gen.js` places them and renders the icons. `platform/icons/README.md` has the steps.

**Sizes.** Sidebar: 150 x 134 CSS px, centred, then SELF-BUILT UNIVERSITY 10px below. Splash and HTML boot: 240 x 214.5, then an 18px gap and SELF-BUILT UNIVERSITY (Inter SemiBold 11.22px, unchanged); the boot `<img>` is the file Flutter loads (one download, preloaded), and the splash decodes it before its first frame, so neither stage shows an empty box.

**How it is held.** verify-design: the sidebar crest is one `<img>` of `icons/crest-sidebar.webp`, decoded, alt "Brickford", no painted mark left; the header is the crest 146-154px wide, centred within 2px at its own ratio, SELF-BUILT UNIVERSITY below and no BRICKFORD text node (the Playfair wordmark check is removed with the wordmark). verify-boot section 6: two bands (crest, subtitle) in the same boxes in the HTML boot and the Flutter splash within 1px, and the first Flutter frame's crest in its final box. app/test/brand_test.dart: the asset, its size, the splash's px.

### 2 Dec 2026: the glow (T-086)

**Owner decision (T-086).** He sent a reference: a telecom app's splash, deep navy at the top fading into a crimson glow at the bottom, and asked to "add some of the gradient colors to the design … take inspiration, don't copy it exactly". His choices: the glow goes on the **sidebar and Today's hero**; the reading areas stay black. The phone app's start screen gets the same field (below). Only the idea is taken from the reference — a vertical field with a glow rising from one corner — and nothing else of that brand.

**Gold, not crimson (owner, the same day).** The first build used a deep crimson; the owner kept the design but said the colours must not look like the reference brand's. The glow is now **Brickford's own gold**, from the crest's hue: navy at the top into a warm, deep gold at the bottom — the crest's two colours, nobody else's.

**What it supersedes.** T-025 items 3–4 ("no decorative gradient anywhere in the chrome"; "the sidebar is a plain, solid `--panel`"), **for the sidebar and Today's hero only**. T-025 removed T-024's glow because the owner found it "too bright, not comfortable for my eyes to stay on the platform for long". That reason still governs: this glow is deep, it is never behind the reading column (`.main` paints nothing), and it is measured so it can never cost a line of text its contrast. Everything else of T-025 — and the whole Light theme — stands.

**Colours (Dark and Auto-dark only), solved in OKLCH with the hue held and lightness solved to a luminance ceiling:**

| Token | Value | OKLCH | Relative luminance | Role |
|---|---|---|---|---|
| `--glow-navy` → `--glow-top` | `#041c3d` | 0.230 0.070 257° (the app navy's hue) | 0.0119 | the top of the field, behind the crest |
| `--glow-gold` → `--glow-foot` | `#372605` | 0.282 0.053 80° (the crest's gold `#dfb46b`'s hue, held) | 0.0221 | the glow in the bottom-left corner |

The gold is a deep amber, far darker than the crest, on purpose: `--ink-2` `#98989d`, the sidebar's dimmest text, needs a field at or under 0.0316 for 4.5:1, and on the gold's own peak it measures **5.07:1** (`--accent` 6.29:1). So no window height, scroll position or text size can put a row on a pixel too bright for it.

**Sidebar.** `background-color` stays the solid `--panel` `#12141c` (what verify-contrast reads, and the status bar's `theme-color`). Over it: a navy wash that starts at `#12141c` at the very top (no seam with the status bar), deepens to `--glow-top` at 120px and is gone by 45% of the height; and a gold radial anchored at the bottom-left, 340×460px, fading through an easing hint to nothing. The field is pinned to the sidebar's box (no `background-attachment: local`).

**Today's hero.** A faint version on `.card.one.lead::before`, inside the hero's box and behind its contents: navy centred on the top rule towards the right, gold centred on the bottom hairline towards the left, each fading to nothing before any side, the layer at 0.5 opacity (the gold dims less than the crimson did at 0.6, so the layer is fainter). Its brightest pixel is about 0.0072 luminance, under the 0.010 the navy Open button `#3566a8` needs to keep 3:1 against what is around it (it is 3.62:1 on black and only 2.91:1 on the full navy).

**Reduced transparency and more contrast** remove both glows: plain solid colours, as before.

**The phone app's start screen.** Both boot stages — the HTML `#boot` in `app/web/index.html` and the Flutter splash (`BootGlow` behind `SplashApp` in `app/lib/main.dart`) — paint one field, from `Tokens.glowNavy` / `Tokens.glowGold` (the same two values): a wash from midnight `#12141C` at the very top to the navy at 120px, gone by 45%, over a 420px gold circle on the bottom-left corner. Px, not percentages, so the two agree at every window size (Flutter's radius is the px over the shortest side); every fade ends in the colour's own alpha 0, never `transparent`, because Flutter interpolates unpremultiplied and CSS premultiplied. The lockup does not move. The failure screen's text is ≥ 7:1 on the field's brightest point (11.9:1). verify-boot section 6 now finds the lockup against a plate (the HTML boot shot with the lockup hidden) and compares the two stages' fields at 56 points (within 6 per channel; measured: 1).

**How it is held.** verify-design photographs the sidebar and the hero with their text made transparent and holds every text rect against the brightest pixel under it (4.5:1), and the hero's button, progress bar and top rule against a 4px ring (≤ 0.010, 3:1), at 1440×900, 1280×720 and 1100×700 (sidebar scrolled to its bottom), with large text, under Auto, and at 390×844. Each check was planted and seen to fail.

### 1 Dec 2026: black page, midnight sidebar (T-085)

**Owner decision (T-085).** "I don't like the theme colors, I like the darker one better", then: the old near-black theme from before T-080, plus "a touch of the mobile app design" wherever it suits. And the sidebar "doesn't feel right": too wide, and the previous logo was better (he picked the original stacked, medium lockup). This entry reverses T-080's midnight page. Where it and the 25 Nov entry below disagree, this one wins.

**What it supersedes, row by row in the 25 Nov table (Dark column only; Light is unchanged):**

| Token | Was (T-080) | Now (T-085) | Measured (WCAG 2) |
|---|---|---|---|
| `--bg`, `--bg-2` | `#12141c` | `#000000` | the page is pure black again |
| `--surface` | `#1e2230` | `#1c1c1e` | the pre-T-080 cell |
| `--surface-2`, `--surface-float` | `#2a2f40` | `#2c2c2e` | the pre-T-080 fill |
| `--line`, `--line-strong` | `#363c50`, `#474e66` | `#38383a`, `#48484a` | the pre-T-080 hairlines |
| `--ink-2`, `--ink-3` | `#a9aec2` | `#98989d` | 4.85:1 on `#2c2c2e` (its worst), 6.40:1 on the sidebar, 7.31:1 on the page |
| `--accent-soft` | `#2b364b` | `#29303b` | the tint 14% into the card; `--accent` on it 5.77:1; 1.38:1 off the sidebar, 1.28:1 off a card |
| `--accent-fill`, `--btn-bg` | `#1e4f8f` | `#3566a8` | the navy's OKLCH hue at L 0.51: white on it 5.81:1 **and** 3.62:1 against `#000` (WCAG non-text 3:1; `#1e4f8f` is only 2.57:1 on black, the pre-T-080 `#0071e3` was 4.47:1) |
| `--btn-bg-hover` | `#1a437a` | `#3060a2` | one OKLCH L step down: white 6.32:1, 3.32:1 on `#000` |
| `--panel` | `#1e2230` | `#12141c` | **the app's midnight, on the sidebar only** (and the status bar / `theme-color`) |

Unchanged: `--ink`; `--accent` and `--panel-accent` `#78aef0` (6.05:1 on `#2c2c2e`, 7.97:1 on the sidebar); `--gold`; `--crest`; every `--fac`; `--good`; `--bad` (4.94:1 on `#2c2c2e`); `--urgent`. The 25 Nov line "`--bg` … never `#000`" is withdrawn, and §8's "keep the true black" holds again.

**The touch of the phone app** is the navigation frame. The sidebar is the app's midnight `#12141c` beside the black reading area, and it carries:
- the gold crest;
- the navy current-page pill;
- the Playfair wordmark.

Page titles stay Playfair. The `interface-design` skill advises a sidebar the same colour as the canvas; the owner's approved plan chose the midnight frame on purpose, and that wins here.

**The sidebar** is 220px (was 250), with padding `--sp-3` by 12px.
- **Header:** the original stacked lockup, in px (T-002):
  - the crest at 70px;
  - BRICKFORD in Playfair Bold 19px, tracked 0.14em;
  - a 34px gold rule;
  - SELF-BUILT UNIVERSITY in Inter SemiBold 9.5px, tracked 0.2em (decorative, 6.40:1).
- **Rows:** at least 40px; the two group headers keep 44px. Labels stay in the rem type scale and may wrap at a large text size rather than clip. Icons are 18px.

This reverses T-081's one-row header. T-081's footer under the nav stays. Below 861px nothing changes (tab bar only).

**Default.** It is already Dark when nothing is stored. A device that stored Auto or Light keeps its choice.

### 25 Nov 2026: the phone app's identity (dark column superseded by 1 Dec above)

**Owner decision (T-080).** The owner asked for the website to be improved and, asked which way, answered "match the phone app". The site was iOS settings (pure black, bright blue `#0A84FF` pills, the system font for titles); the Flutter app and the new crest are midnight, navy, gold and Playfair. The site now wears the app's identity. Where this section and the rest of the brief disagree, this section wins.

**What it supersedes:**
- **§3's colour table and T-051's iOS palette.** The iOS blue tint and filled button, the pure-black dark page and the iOS-orange gold all go.
- **§8's "keep the true black".** The dark page is midnight now, by the owner's choice.
- **The single type family for titles.** Page titles are a serif again; everything else stays the body face.

**Tokens (from `app/lib/theme/tokens.dart`; every ratio measured):**

| Token | Light | Dark | Source / role |
|---|---|---|---|
| `--bg` | `#f2f1ee` | `#12141c` | warm off-white / `Tokens.midnight`; never `#000` |
| `--surface` | `#ffffff` | `#1e2230` | the app's white sheet / `Tokens.badge`, one step up from midnight |
| `--surface-2` | `#f2f1ee` | `#2a2f40` | fills, pressed cells |
| `--ink` | `#12141c` | `#f5f5f7` | `Tokens.ink` |
| `--ink-2` | `#55596a` | `#a9aec2` | `Tokens.ink2` / `Tokens.onMidnight2` (6.2:1, 8.3:1 on the page) |
| `--accent` | `#1e4f8f` | `#78aef0` | navy tint / `Tokens.navyOnDark` |
| `--accent-fill`, `--btn-bg` | `#1e4f8f` | `#1e4f8f` | **`Tokens.primary`**: the filled button is navy in both themes, white label 8.2:1 |
| `--accent-soft` | `#e6edf6` | `#2b364b` | `Tokens.accentWash` / the tint 14% into the card |
| `--gold` | `#8a5f12` | `#c89b60` | wins: the streak, achievements, today's ring (`Tokens.goldInk` / `Tokens.gold`); never the crest's own value, so the crest stays distinct |
| `--crest` | `#d3a874` | `#dfb46b` | the crest (the owner's artwork, T-079) |
| `--panel` | `#ffffff` | `#1e2230` | sidebar and tab bar only |

`--good`, `--bad`, `--urgent` and the faculty hues are unchanged and were re-measured on the new dark fills (the lowest is `--bad` on `--surface-2`, 4.7:1).

**Type.** Page titles — the large title (`h1`, the phone's large-title folio) and the dashboard hero — are **Playfair Display Bold**, the app's bundled file, re-encoded to woff2 and self-hosted in `platform/fonts/` like Inter, so the service worker precaches it. Body, labels, row titles and every other heading stay Inter (the system face on Apple).

**Themes.** Only Light, Dark and Auto exist since T-025; Auto follows the phone into the same two palettes. (The spec's "other five themes" were removed before this decision; nothing is left to inherit.)

**What does not change.** The structure rules of §1 and §2 (one primary action per screen, lists for what repeats, numbers on the right), the radius and spacing scales of §3, and every CONTENT-STANDARD rule: solid inks only, 4.5:1 everywhere, `--panel` only on the sidebar and tab bar, 44×44 targets, a render is a read.

**Detector fixes carried with it (design-detect, 25 Nov):** every `100dvh` has a `100vh` fallback before it; chart, concept-graph and curve labels and the tab badge are at least 13px; the icon ticks (✓ glyphs standing alone) are the app's inline SVG check. The placeholder-only inputs it named (`ghTok`, `aiKeyIn`, `anWhere`, `anUrl`, `rvShipped`, `diagScore`) already had real `<label for>`s.

**Next (T-080 PR 2 and 3):** fewer buttons per page, grouped navigation, and a layout of its own for each page. See `loop/specs/T-080-redesign/spec.md`.

## 1. The decision, and what it replaces

**What it replaces.** `platform/css/style.css` opens with "a register, not an app". That stance means:
- ruled content, not cards;
- square corners and nothing floating;
- a Libre Caslon serif display face.

It was a deliberate choice, made on 20 Sep 2026 *against* the iOS grouped list.

**The new decision.** The owner chose the iOS-native direction on 25 Sep 2026: large titles, inset grouped lists, translucent chrome, the system font and spring motion. T-005 rewrites that header so the stylesheet states the current intent instead of contradicting it.

**What does not change:**
- **The structure** the register work produced. There is one primary action per screen, a list for anything that repeats, and numbers in a right-hand column. Only the clothes change.
- **The brand.** Navy and gold, and the crest. The accent stays in the navy family, gold stays for the crest and achievement moments, and the app icon is untouched.
- **Every rule in `docs/CONTENT-STANDARD.md` (PROTECTED):**
  - inks are solid colours, never alpha;
  - 4.5:1 contrast in all 7 themes;
  - `--panel` is allowed only on the sidebar and tab bar;
  - no overflow at 320px;
  - motion only where it shows change.
- **Every CLAUDE.md gate:**
  - 44×44 targets;
  - no fixed control over text;
  - a render is a read;
  - REST_DOW and the start date.

**Themes.** Light and dark lead, and a new **Auto** setting follows the phone. The other five themes (parchment, forest, midnight, latte, slate) inherit the new shapes, type and spacing. They keep their own colours and must keep passing `verify-contrast`, but they are not tuned screen by screen.

## 2. Principles (from `/apple-design`, applied here)

1. **Respond on press-down.** Every tappable already has press feedback, which is good. Keep it at ≤100ms, `scale(.97)`, and never only on release.
2. **Critically damped springs by default** (damping 1.0, response 0.3–0.4). Bounce (damping about 0.8) only after a flick. The drawer spring (`app.js`, around line 1306) is the house spring; sheets reuse it.
3. **Enter and exit on the same path.** A sheet that rises from the bottom leaves downward. The theme menu grows from its trigger.
4. **Translucent chrome, a scroll-edge effect instead of rules.** The nav bar and tab bar are materials with content scrolling under them. The 1.5px ink rule under the topbar goes; a hairline appears only once content is actually under the bar.
5. **Hierarchy comes from weight, size and leading together.** It does not come from caps, letter-spacing and rules. Uppercase tracked labels are the register's voice; the iOS voice is sentence case.
6. **Tracking depends on size.** Large titles are tight (−0.022em), body is 0, captions +0.01em.
7. **Respect text size.** Everything is rem-based, so a larger phone text setting scales the layout (T-001's lesson).
8. **Fallbacks are part of the design:**
   - `prefers-reduced-motion`: cross-fades, no slides;
   - `prefers-reduced-transparency`: solid chrome;
   - `prefers-contrast: more`: solid backgrounds and defined borders.
9. **One primary action per screen.** The screen's single filled button is the thing to do next. Everything else is tinted, gray or plain.
10. **Progress is shown, not stated** (Brilliant, Duolingo, Apple Fitness):
    - a ring for today;
    - a week strip for the six study days, with Saturday visibly rest;
    - a streak that opens its calendar.

## 3. Target tokens

These are the values T-005 lands. Anything not listed keeps its current value until a later spec changes it.

### Type: system font, iOS text styles, in rem (1rem = 16px, so larger text still scales)

The family is `-apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, sans-serif`. Numbers use `font-variant-numeric: tabular-nums`. Big stat numbers use `ui-rounded` first (SF Pro Rounded on Apple, falling back to the system face). JetBrains Mono stays for code only. Libre Caslon is dropped, and so is its Google Fonts request.

| Style | Size / line | Weight | Tracking |
|---|---|---|---|
| Large title | 2.125rem (34) / 1.2 | 700 | −0.022em |
| Title 1 | 1.75rem (28) / 1.2 | 700 | −0.02em |
| Title 2 | 1.375rem (22) / 1.25 | 700 | −0.015em |
| Title 3 | 1.25rem (20) / 1.25 | 600 | −0.01em |
| Headline | 1.0625rem (17) / 1.3 | 600 | −0.005em |
| Body | 1.0625rem (17) / 1.45 | 400 | 0 |
| Callout | 1rem (16) / 1.4 | 400 | 0 |
| Subhead | 0.9375rem (15) / 1.35 | 400 | 0 |
| Footnote | 0.8125rem (13) / 1.35 | 400 | 0.005em |
| Caption | 0.75rem (12) / 1.3 | 500 | 0.01em |

On desktop (≥ 861px) the large title steps up to 2.5rem. Everything else keeps the same values.

### Colour, light and dark (the lead pair)

Every ink is solid, and every pair is checked by `verify-contrast`.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--bg` | `#f2f1ee` | `#000000` | grouped page background (warm, not iOS's cool `#f2f2f7`) |
| `--surface` | `#ffffff` | `#1c1c1e` | cells, cards |
| `--surface-2` | `#f7f6f3` | `#2c2c2e` | gray fills, pressed cells |
| `--line` | `#dcdad5` | `#38383a` | hairline separators (non-text) |
| `--ink` | `#111111` | `#ffffff` | primary label |
| `--ink-2` | `#5c5a55` | `#a1a1a6` | secondary label (≥ 4.5:1 on `--bg` and `--surface`) |
| `--ink-3` | `#6e6b65` | `#8e8e93` | tertiary; still text, so still 4.5:1 |
| `--accent` | `#1e4f8f` | `#78aef0` | tint: links, the active tab, tinted-button labels |
| `--accent-fill` | `#1e4f8f` | `#2f6bbd` | filled-button and done-day fill; label is always white (≥ 5.3:1) |
| `--accent-soft` | `#e6edf6` | `#1a2a3f` | tinted-button fill (label = `--accent`, ≥ 4.5:1) |
| `--gold` | `#8a5f12` | `#e0b35a` | crest, streak, achievement; never an action |
| `--good` / `--bad` / `--urgent` | current values | current values | unchanged |

### Shape, space, depth

- **Radius:**
  - `--r-sm` 8: chips, small tiles.
  - `--r-md` 12: list sections, inputs, buttons.
  - `--r-lg` 16: cards.
  - `--r-xl` 22: the hero card and sheets.
  - Capsules use 999px.
- **Spacing:** a 4pt grid (4, 8, 12, 16, 20, 24, 32, 40, 48) in rem. The page gutter is 16px on phone and 20px from 390px up. The gap between sections is 32px.
- **Depth:**
  - Cards sit on `--bg` by contrast of fill, not shadow.
  - One soft shadow is reserved for things that truly float: sheets, menus, the hero card on desktop. The value is `0 1px 2px rgb(0 0 0 / .06), 0 8px 24px rgb(0 0 0 / .08)` in light; in dark the shadow is replaced by a 1px `--line` border.
  - The `--lift`, `--btn-gloss` and `--sink` key-cap depth goes. iOS controls are flat fills.
- **Materials:** chrome is `color-mix(in srgb, var(--surface) 78%, transparent)` with `backdrop-filter: blur(20px) saturate(180%)`. Reduced transparency gives the solid `--surface`.

## 4. Components

- **Nav bar (phone):**
  - A 44px bar with a centred inline title (17/600), which appears only after the large title has scrolled under it.
  - The large title sits in the page flow beneath it.
  - Leading: the menu button. Trailing: a capsule chip, e.g. "Day 14 · Wk 3".
  - Material background; a hairline appears only once content is under the bar.
- **Tab bar:**
  - 49px plus the safe area, material background, a 0.5px top hairline.
  - 24px glyphs, 10px/500 labels in sentence case.
  - Active tab `--accent`, inactive `--ink-3`.
  - Keeps T-001's `min(…, 3.5vw)` cap.
- **Buttons:**

  | Kind | Look | Use |
  |---|---|---|
  | Filled | `--accent-fill` with white 17/600 label, 50px tall, `--r-md`, full width on phone | the screen's one primary action |
  | Tinted | `--accent-soft` fill with an `--accent` label | secondary actions |
  | Gray | `--surface-2` fill with an `--ink` label | tertiary actions |
  | Plain | `--accent` text only | inline actions |
  | Destructive | tinted, in `--bad` | destructive actions |

- **Inset grouped list** (`.ghead` / `.glist` / `.grow`):
  - **Section:** a `--surface` block with `--r-md` corners, a 16px inset from the page edge, and 32px between sections.
  - **Section header:** Title 3 in sentence case, with its meta on the right in Subhead `--ink-2`.
  - **Rows:** at least 44px (56 with a subtitle); headline title, subhead subtitle, value in `--ink-2` with tabular numerals, then a chevron.
  - **Separators:** hairlines inset from the text's leading edge.
- **Hero card (Today):**
  - `--surface`, `--r-xl`, 20px padding.
  - Eyebrow: "Up next · MATH 120" (footnote, 600, `--accent`).
  - Title 2 title, subhead meta, and a progress ring for today on the right.
  - A full-width filled button: "▶ Open lecture".
- **Week strip:** six study-day dots plus Saturday as rest. Done days are filled, today is ringed, rest is a dash. It opens the calendar.
- **Stat tiles:** a 2×2 grid inside one section, each tile a `ui-rounded` 28/600 number over a caption label. These replace the ruled boxed grid on the course page.
- **Sheets:** they rise from the bottom with `--r-xl` top corners and a grabber, and can be dragged to dismiss using the drawer spring. Theme, backup and settings move into sheets.

## 5. Screen roadmap (one spec each, three specced per loop run)

| Item | Screen / area | Premium target |
|---|---|---|
| **T-005** | Foundations + `verify-design.js` gate | Tokens above; Auto theme; header stance rewritten; `@keyframes cellPick` defined |
| **T-006** | Chrome | Collapsing large title, material nav and tab bar, scroll-edge hairline; desktop sidebar as material |
| **T-007** | Lists | Inset grouped sections everywhere `.glist` is used |
| T-008 | Controls | Button hierarchy, segmented control, switch, inputs |
| ~~T-009~~ | Today (dashboard) | Superseded by T-017 (Home feed), which keeps the ring, the week strip and the streak chip |
| ~~T-010~~ | Lesson | Superseded by T-018 (Watch page) |
| T-011 | Quiz, drill, review | Large answer cards, spring correct/wrong states, progress bar across the top |
| T-012 | Calendar, record | iOS Calendar month grid; the streak opens its calendar (the Duolingo pattern); refined heatmap |
| T-013 | Sheets | Theme, backup, settings as bottom sheets |
| T-014 | Motion polish | No opacity-0 first frame under reduced motion; `riseIn` and `viewIn` gated |
| T-015 | Desktop | Content column, hover states, rail material |
| **T-016** | Thumbnails + media model | §8: a thumbnail for every lecture, a progress bar on it, resume points |
| **T-017** | Home becomes a feed | §8: Continue watching hero, Up Next rail, one shelf per running course |
| **T-018** | Watch page | §8: full-bleed player, desktop Up Next column, autoplay countdown |
| **T-019** | Mini-player | §8: the player survives navigation, docked above the tab bar |
| **T-020** | Session continuity | §8: the break nudge, the end-of-day card |

T-002 and T-003 (clipping) stay in the queue, and T-003 should land before T-009 and T-011.

## 6. How a design item is proven

Taste is not a gate, so each spec proves itself three ways:

1. **Computed style, not screenshots.** `tools/verify-design.js` (added in T-005, extended by each item) asserts the tokens on real elements at 390 and 1280, in light and dark. Examples: the h1 font-size and letter-spacing, the list section radius, the tab bar's `backdrop-filter`.
2. **The existing gates stay green:** contrast in all 7 themes, shell (44×44 and nothing over text), clip, and the rest. A new gate is shown failing on a planted bug first.
3. **Before and after screenshots** at 390 (light and dark) and 1280, beside `loop/design/before/`. The owner looks at them at the training-mode SHIP pause.

## 7. References

The owner named appshots.design, screensdesign.com, refero.design, pageflows.com, gummble.com, collectui.com and revyl.com. All seven are blocked by this environment's network policy (checked twice on 2026-09-25), so no screens were studied directly. What was taken from their published text:
- Imprint: bite-sized lesson cards with knowledge checks inside the flow.
- Duolingo: tapping the streak opens a month calendar.
- Brilliant: streaks and XP, and a loading motif that carries identity.
- Brainscape: mastery, totals and time together on a progress view.

The rest comes from the `/apple-design` skill (Apple's WWDC design talks). Screenshots the owner drops into `loop/inbox.md` get folded into this brief.

Before census (this environment, 2026-09-25, T-001 branch): `loop/design/before/<screen>-<390-light|390-dark|1280-light>.png`, covering home, lesson, courses, course, calendar, quiz, workshop and record. Note that the cloud browser cannot reach Google Fonts, so the serif and mono in these shots are fallbacks, not Libre Caslon or JetBrains Mono.

## 8. Long-form continuity (owner decision, 2026-10-03)

**The ask.** Brickford should feel like one seamless app, on phone and desktop, built the way long-form video platforms are built to hold viewers for hours. The owner's three decisions:
- **Continuity, with a break nudge.** Take the continuity patterns, keep Saturday as rest, and add a break reminder that can be switched off.
- **Keep the iOS look.** The system font and true black stay, even though `/stitch-design-taste` would replace them.
- **Order.** Ship T-006 and T-007 first, then these items.

### Why those platforms hold attention, and which parts we take
YouTube and Netflix keep people watching mainly by removing the moment of decision between one video and the next. Brickford already has the queue: the plan says what comes next every day for three years. What it lacks is the hand-off. Each lecture currently ends at a page with buttons on it.

| Platform pattern | Brickford object | Taken? |
|---|---|---|
| Continue watching, with a progress bar on the thumbnail | the lecture in progress, with its resume point | yes (T-016, T-017) |
| Up Next queue | today's scheduled lectures, then the backlog, from `scheduledFor` and `backlogCount` | yes (T-017, T-018) |
| Autoplay countdown on the end card | the next lecture in the plan, crossing unit boundaries (today `li+1` stops at the end of a unit, `app.js` ~2223) | yes, cancellable, about 8s (T-018) |
| Shelves (rows of thumbnails) | one shelf per running course, plus the current unit | yes (T-017) |
| Watch page with a side column of what's next | the lesson page, with the video, then the summary and checks | yes (T-018) |
| Mini-player that survives navigation | the player docked above the tab bar, so you can check the summary or calendar without stopping | yes (T-019) |
| Thumbnails everywhere | `https://i.ytimg.com/vi/<v>/hqdefault.jpg`, derived from the `v` id in `platform/data/curriculum.js` (296 of 324 lessons). The 28 readings and papers get a typeset cover in their course colour. | yes (T-016) |
| Infinite recommendation feed of things outside the plan | — | **no.** The plan is the feed. Watching ahead stays possible from the course page. |
| Streak-loss alarms, red badges, notifications at night | — | **no.** Saturday stays rest (`REST_DOW`), and the copy never threatens a streak. |
| Variable rewards (random badges or XP) | — | **no.** Progress is shown as real progress: rings, sealed days, the record. |

### Guardrails, which each spec must test
- **A rest day stays a rest day.** It schedules nothing (`studyIndex` −1), and autoplay never starts on a Saturday.
- **Autoplay never skips proof.** If a lecture has a "prove it" check, the end card offers it before the countdown starts.
- **The break nudge.** After N minutes of continuous watching (default 90, set in settings, can be switched off), a toast offers a 10-minute break. It never pauses the video and never blocks anything.
- **A render is a read, more than ever.** The resume point is written on pause, on leaving and on `ended`, through the existing save path. It is never written from a render or a timer tick. The mini-player means the iframe must never be re-attached (see CLAUDE.md, "a repaint nobody asked for…").
- **No new script.** Resume, `ended` and autoplay use `enablejsapi=1` and the YouTube iframe's `postMessage` protocol. That is what the IFrame API does underneath, so `iframe_api` is not loaded. Thumbnails load straight from `i.ytimg.com`: the app has no CSP and no service worker, so nothing blocks it.
- **`platform/data/` is not edited.** Everything is derived from the existing `v`, `min` and `playlist` fields.

### Look (the taste rules applied on top of §3)
- **Kept from `/stitch-design-taste`:**
  - one accent;
  - no neon or gradients;
  - skeleton loaders that match the layout, not spinners;
  - horizontal-scroll shelves instead of three equal cards;
  - no filler text such as "scroll to explore".
- **Dropped:**
  - "perpetual micro-interactions", because `docs/CONTENT-STANDARD.md` (PROTECTED) allows motion only where it shows change;
  - the font and pure-black bans, because the owner chose to keep the iOS look.
- **Thumbnails:**
  - 16:9 frames with `--r-md` corners;
  - the duration on a dark chip at bottom-right;
  - a 3px accent progress bar along the bottom edge;
  - a `--surface-2` skeleton while loading.
- **Phone shelves:** 72% card width so the next card peeks in, with scroll-snap.
- **Desktop:**
  - the feed is a responsive grid;
  - the watch page is the video plus a 360px Up Next column (YouTube's layout);
  - the mini-player sits at the bottom right.
- **Motion:**
  - the countdown is a ring that fills;
  - the mini-player docks and expands on the drawer spring (§2.2), along the same path both ways (§2.3);
  - reduced motion turns both into cross-fades.

Specimen: `loop/design/specimen-feed.html` and its `specimen-feed-*.png` renders.


## 9. Navy into gold, Batelco-inspired (owner decision, 2026-10-06)

**Source.** The owner sent five screenshots of Batelco's app and asked for its strongest parts, phone first:
- the opening screen: gradient, a logo that zooms out and in, a wordmark that fades in;
- the floating bottom bar you slide along;
- the clean layout, with a gradient glow and a welcome message;
- less text and more visuals;
- smoother scrolling and tab switching.

**The owner's choices:**
- **Tab bar:** slide along the bar; a glass bubble follows the finger and switches tab on release.
- **Gradient:** navy into Brickford gold, not Batelco's red.
- **Default look:** dark navy, with light still available.
- **Opening animation:** allowed as a recorded exception to the PROTECTED "motion only where it shows change" rule. Reduce Motion makes it still.

Batelco's logo and brand are not copied; the opening screen uses the Brickford crest and wordmark.

**Navy palette (the `dark` theme).**

| Token | Value | Role |
|---|---|---|
| `--bg` | `#0c1330` | page |
| `--bg-2` | `#101839` | the sheet that rises under the greeting |
| `--surface` | `#1a2248` | cards |
| `--surface-2` | `#232c58` | inner wells |
| `--line` | `#2e3866` | lines |
| `--ink` | `#ffffff` | primary text |
| `--ink-2` | `#c3c8de` | secondary text |
| `--ink-3` | `#9aa2c4` | tertiary text |
| `--gold` | `#e0b35a` | the single accent: primary buttons, active chip, active tab, progress fill. Its label is navy `#121a38`. |
| `--badge` | `#c4342a` | badges, with white text |

- Corner radii: cards 24px, wells 16px, chips and buttons as full capsules.

**Gradients:**
- **Opening screen:** navy `#0d1636` top to bottom, with a gold radial glow from the bottom-left corner. The glow passes through bronze and plum, the way Batelco's passes through purple, so the blend never goes muddy.
- **In the app:** a faint gold glow top-right and an indigo glow top-left behind the greeting. Cards are solid.
- **Contrast rule:** every gradient element also declares a solid `background-color` that is the worst case for its text, so `verify-contrast` measures a real pair.

**Components:**
- **Greeting header:** day, week and streak in a small line, then "Good evening, Ali" at 32/700.
- **Content sheet:** rises with 32px top corners.
- **Continue card:** a thumbnail, three stat wells with big numbers, and a gold capsule "Resume" button.
- **Icon chips** for switching, in the style of Data/Voice/Roaming.
- **Meters:** a big number, a short label and a gold bar.
- **Course tiles:** an icon tile plus two short lines.
- **Course "membership card":** cream gradient, the crest and big numbers, in the style of Jawaher.
- **Floating tab bar:**
  - a capsule 14px from the screen edges, glass, 70px tall;
  - a glass bubble behind the active tab, with the icon and label in gold;
  - a red badge for counts.

**Desktop:** a navy sidebar with gold pills, the greeting, then a two-column card grid and a four-column tile row.

**Specimen:** `loop/design/specimen-navy.html`, with renders in `specimen-navy-*.png`. The opening screen has three frames plus a live `#splash` animation; there are also Home, Home with the bar mid-slide, Course, and Home at desktop width. Every text pair is at 5.4:1 or better, every control is at least 44×44, and nothing scrolls sideways.

**Roadmap from here:**
1. T-024, the navy theme;
2. T-023, the floating slide-to-switch tab bar, with scroll memory per tab and tap-to-top;
3. T-022, the opening screen and the iOS startup images;
4. T-017, the Home feed, re-scoped to this layout;
5. then T-018, T-019 and T-020.
