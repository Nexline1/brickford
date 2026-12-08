# T-087: the new crest, everywhere

## Context
On 7 Dec 2026 the owner sent new artwork and asked to "change the logo everywhere to this". The artwork is:
- a navy shield with a gold keyline, a temple, and three open books reading GL · ŌR · IA;
- a gold laurel wreath around it;
- a cream ribbon reading BRICKFORD.

Branch: `loop/T-087-new-crest`, from main 140c4d3. The owner's working method applies: plan, independent review, one approval stop, implement, audit. Push the branch only; no PR or merge unless asked.

## Facts (verified)
**The source file.**
- `1.webp` is 1536×1024 and fully opaque (minimum alpha 255).
- The grey checkerboard is **painted in**, not transparency, so it has to be cut out.
- A prototype cut-out (flood-fill from the border over low-saturation mid-grey, with the 1–2px fringe un-blended against the navy outline) gives a clean 1110×992 emblem.
  - It has been checked on black, on midnight and on white, at 1× and zoomed.
  - Known gap: small checker pockets **enclosed** by artwork are not reached from the border. They sit between the laurel tips and the ribbon, visible on white. The real cut must remove them too.

**Where the crest comes from today.** One master, `platform/icons/crest.svg`: a single-colour path, viewBox 200×224. `tools/crest-gen.js` writes it into:
1. the sidebar and drawer of `platform/index.html` (`<path class="cr-mark">`, coloured by `--crest`);
2. the phone app's HTML boot crest in `app/web/index.html` (`#boot .crest`);
3. Flutter: `app/lib/widgets/crest_data.dart`, painted by `CrestPainter`. That covers `Crest(height: 32)` in `lesson_screen.dart:380` and `sheet_scaffold.dart:77`, the 34px seal in `blocks.dart:283`, and `CrestLockup(height: 132)` on the splash in `main.dart:164`;
4. 13 icons: the favicons (16, 32, 48), apple-touch 180, icons 192 and 512, and maskable 512, in both `platform/icons` and `app/web/icons`, plus `app/web/favicon.png`.

**Checks that assert the old crest's shape.**
- verify-design `:1001`/`:3462`: the crest is one `.cr-mark` in `--crest`.
- verify-design `:6181`–`6191`: the stacked lockup, with the crest 66–74px tall and BRICKFORD, rule and descriptor below it.
- verify-boot section 6: four bands (crest, wordmark, rule, subtitle) in the same boxes in the HTML boot and the Flutter splash.

The Flutter SDK (3.47.9) is present at `/opt/flutter`.

## Design decisions (owner confirms at the stop)
1. **The artwork exactly as drawn.** It is cut out, not redrawn. The motto stays "GL ŌR IA" as drawn (it reads GLŌRIA across the three books). A vector redraw that could correct or change the motto would be a separate follow-up.
2. **Large places use the full emblem.** These are the sidebar, the drawer and the phone app's start screen. The emblem already carries BRICKFORD on its ribbon, so the separate BRICKFORD wordmark and the gold rule are **removed**, or it would say Brickford twice. SELF-BUILT UNIVERSITY stays under the emblem.
   - Sidebar: the emblem is 150px wide and about 134px tall, centred. The old lockup was a 70px crest plus about 60px of text, so the header grows by roughly 20px.
   - Splash: the emblem is 240px wide.
3. **Small places use the shield alone,** cropped from the same artwork, without the laurels or the ribbon.
   - At 16–48px, and at the app's 32–34px crests, the wreath and the ribbon text turn to mud. This is the same "two drawings of one crest" rule as `platform/icons/README.md`.
   - It applies to the favicons, the app's in-screen crests, and the home-screen and install icons (180–512): a single shield reads as an app icon, where a wide emblem on a square leaves it tiny.
   - Every icon is on opaque black. iOS composites any transparency onto black.
4. **The colours are fixed.** The crest is the artwork's own navy, gold and cream, so it no longer follows `--crest`. Light theme shows the same emblem.
   - The navy outline nearly vanishes on black, but the gold edge carries the silhouette, as the preview shows.

## Steps
1. **`tools/crest-cut.js` (new).** It takes the owner's original, stored as `platform/icons/crest-source.webp`, and writes:
   - `platform/icons/crest.webp`: the full emblem, 600px wide (4× the 150px sidebar size, 2.5× the splash), with alpha;
   - `platform/icons/crest-shield.webp` and a PNG copy for the icon renderer: the shield alone, cropped to its own box.

   How the cut works:
   - flood-fill from the border;
   - then remove enclosed regions that match the painted checker (low saturation, mid-grey, the two-tone alternation), keeping any region inside the shield's navy field or the ribbon's cream;
   - un-blend the fringe;
   - trim to the artwork's box with 4px of padding;
   - Chromium canvas only, no new dependency.
2. **`tools/crest-gen.js` rewritten** to place the new files (an `<img>` instead of an inline path):
   - `platform/index.html` sidebar: `<img class="crest-img" src="icons/crest.webp?v=…" width="150" height="134" alt="Brickford">`, then `.est`. Remove `.name-en` and `.wordrule`.
   - `app/web/index.html` `#boot`: the same `<img>` at 240px wide, then SELF-BUILT UNIVERSITY. Remove `.wm` and `.rule`.
   - Flutter: `crest.webp` and `crest-shield.webp` are copied to `app/assets/brand/`, with a new `assets/brand/` entry in `pubspec.yaml`.
     - `Crest` becomes `Image.asset('assets/brand/crest-shield.webp')` at the given height, and keeps its `semantic` label.
     - `CrestLockup` becomes the emblem plus SELF-BUILT UNIVERSITY, with the same box fractions as the HTML boot.
     - `CrestPainter`, `parseCrestPath` and `crest_data.dart` are deleted, and every caller is checked with `grep`.
   - The 13 icons are rendered from the shield PNG on black, at the same sizes and fill ratios as today: 80%, 62% for maskable, 94% for favicons.
   - The old `crest.svg` is deleted (it stays in git history).
3. **CSS.**
   - `.crest .crest-img`: 150px wide, auto height, `display:block`, centred.
   - Drop the `.cr-mark`, `.name-en` and `.wordrule` rules. `.est` stays.
   - Image loading: a decoded `<img>` with width and height attributes, so there is no layout shift. `fetchpriority=high` is not needed.
4. **Checks**, each changed on purpose with a T-087 comment and a plant that must fail it:
   - **verify-design `:3462`** (one `.cr-mark` in `--crest`) is replaced by: the sidebar crest is `icons/crest.webp`, loaded (`naturalWidth` > 0), with `alt="Brickford"`.
     - Plant: a broken src fails it.
   - **verify-design `:6190`** (stacked lockup) is replaced by: the sidebar is at most 224px wide, and the emblem is 146–154px wide and centred within 2px. SELF-BUILT UNIVERSITY is visible below it, with no BRICKFORD text node in the header.
     - Plant: the old wordmark put back fails it.
   - **verify-design `:6168`** (Playfair BRICKFORD) is removed with a comment. The wordmark it measured is now part of the artwork.
   - **verify-boot section 6**: the bands become crest and subtitle, and they must sit in the same boxes in the HTML boot and the Flutter splash, within 1px. The tolerance is not loosened.
     - Plant: the splash emblem at 230px fails it.
   - **verify-design `BRIEF` `--crest`**: the token stays, because it is still used for the gold hairlines and badges. Only the crest no longer reads it.
5. **Records.**
   - `platform/icons/README.md`: the new source and the two drawings.
   - `loop/design/brief.md` §0: a "7 Dec 2026: the new crest" entry.
   - A line in `loop/state.md`.
   - Bump `?v=` and rebuild `app-web/` with `tools/build-app.sh`.

## Risks
- **Sidebar height.** The header grows by about 20px.
  - verify-shell and verify-clip run at 700px and 720px heights with the footer under the nav (T-081). If the footer would leave the screen, the emblem goes to 130px wide rather than the footer moving.
  - verify-clip's baseline has a known sidebar-crest clip entry, which is re-measured and not hand-edited.
- **Page weight.** About 60–100KB of WebP for the emblem, against about 4KB of SVG today. It is loaded once and cached under `?v=`. The phone app's boot screen shows the emblem only once it has decoded, so set `decoding="sync"` on the boot image, and the plate check in verify-boot will show any blank first frame.
- **Flutter WebP.** Flutter web decodes WebP through the browser, which all current browsers support. A Flutter widget test pumps `Crest` and `CrestLockup` and asserts that an `Image` is found with the semantic label.
- **The checker cut** could eat artwork pixels that are grey: the white ribbon's shading and the books' pages. These are cream and above the 228 luminance cap, and the enclosed-pocket pass only removes regions that touch no navy or cream. This is verified by diffing the cut against the source inside the emblem's box: no pixel inside the shield or ribbon loses alpha.
- **Not affected:** data, sync and the schedule.

## Verification
- Every gate: content, logic, sync-loop, shell, contrast, flows, design, clip, app, boot; flutter analyze and test; `tools/build-app.sh`.
- Known pre-existing failures: design's Inter check, the flows (j) flake, the design switch (c) flake, and verify-app's 21 page readers (T-083). These are noted, not new.
- Screenshots, each of which I look at before the owner sees them:
  - the sidebar at 1440 and 1024, dark and light;
  - the drawer at 390;
  - the phone app's start screen;
  - a lecture's toolbar crest;
  - the favicon and the home-screen icon at actual size.

## Unresolved
- The motto stays as drawn unless the owner says otherwise.
- Icons on a light tab bar: the black tile stays, as today.
