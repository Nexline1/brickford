# T-086: a navy-to-crimson glow (sidebar, Today's hero, and the phone app's start screen)

## Context
On 2 Dec 2026 the owner sent a reference image: a telecom app's splash screen, deep navy at the top fading into a crimson glow at the bottom. He asked to "add some of the gradient colors to the design … take inspiration, don't copy it exactly".

His choices:
- **Website:** the glow goes on the **sidebar and Today's hero**. Reading areas stay black.
- **Phone app:** the start screen gets the same glow.

**Base.** This builds on T-085 (black page, midnight sidebar, 220px sidebar, stacked logo), branch `loop/T-085-black-sidebar` at ebe3cb5. That branch is still unmerged, so T-086 sits on top of it and both ship together when he says so.

**Owner's working method.** Plan, then independent review, then one approval stop, then implement, then audit. The work ends with the branch pushed; no PR or merge unless he asks.

**Inspiration, not a copy.** We take two things from the reference: the vertical navy-to-crimson field, and the crimson rising from one corner. Nothing else from that brand is used (no logo, type or layout). Brickford keeps:
- its gold crest;
- Playfair titles;
- the app's navy.

Navy, crimson and gold together are a classic collegiate palette, so the crimson suits a "university".

## Colours (dark theme and Auto-dark only; Light is unchanged)
Two new primitive colours, in `platform/css/style.css`, each with a semantic token that uses it:

| Token | Value | Role |
|---|---|---|
| `--glow-navy` | about `#0d1b3d` | the top of the field; the app navy family, darkened |
| `--glow-crimson` | about `#8a1238` | the deepest glow, in the bottom corner, a darker Brickford crimson than the reference's vivid red |

Final values are solved with the better-colors skill and measured, not chosen by eye.

**Contrast rule.** Every piece of text that sits on a glow is measured on the **brightest pixel under it**. It must clear 4.5:1 (CLAUDE.md, solid inks). Where the glow would be too bright under text, the glow moves or dims; the text does not.

## Steps
1. **Sidebar** (dark).
   - `background-color` stays `--panel #12141c`, the solid colour all the checks read.
   - A `background-image` is laid over it:
     - a linear navy (`--glow-navy`) wash at the top that fades into `#12141c` by about 40% of the height;
     - a radial crimson (`--glow-crimson`) glow anchored at the bottom-left, fading out by about 60% of the width.
   - The nav and the footer (Settings, motto) sit in the upper part (T-081/T-085), so the brightest crimson falls in the empty lower part.
   - The glow is pinned to the sidebar's own height (`background-attachment: local` is not used), so it does not move when the nav scrolls.
2. **Today's hero (`.one.lead`, dark).**
   - A soft glow sits behind the hero block: navy at the top-right and a faint crimson at the bottom-left, low intensity, ending in the page black.
   - The hero title (Playfair, white), the subtitle (`--ink-2`) and the navy Open button are measured on the brightest point under each.
   - Only on Today's hero, not on every card.
3. **Phone app start screen.** Both boot stages get the same field: the HTML `#boot` in `app/web/index.html`, and the Flutter splash, `SplashApp` in `app/lib/main.dart`, via a `BoxDecoration` gradient. That covers:
   - navy at the top into `Tokens.midnight`;
   - a crimson glow at the bottom-left.

   The crest, wordmark and rule stay in exactly the same boxes. verify-boot section 6 (T-072) compares the two stages' lockup bands pixel by pixel, and the two gradients must render identically so the cross-fade still shows no jump.
   - New tokens in `app/lib/theme/tokens.dart` (`glowNavy`, `glowCrimson`), with the HTML values the same.
4. **Reduced transparency and contrast.** Under `prefers-reduced-transparency` or `prefers-contrast: more`, the glow is removed: plain solid colours, as now.
5. **Records.**
   - `loop/design/brief.md` §0 gets a "2 Dec 2026: the glow" entry.
   - `loop/state.md` gets a line.
   - `?v=` is bumped.
   - The app is rebuilt with `tools/build-app.sh`.

## Risks
- **verify-boot section 6** finds the lockup's ink bands as "rows with pixels well off the background". With a gradient behind the lockup, its background reference must become the row's local background, or the bands will be misdetected. The section is updated to compare the two stages against each other on the same gradient, with a T-086 comment and a plant (one stage without the gradient must fail). Its tolerance (1 CSS px) is not loosened.
- **verify-contrast** reads declared colour pairs. A gradient behind text is not a declared pair, so a new verify-design check samples the rendered pixels under each glow-covered text element (sidebar nav labels and footer, hero title, subtitle, Open label) and asserts 4.5:1 against the brightest sample.
- **verify-clip and verify-shell** are unaffected: no box changes size.
- **The `meta theme-color` status bar** stays `--panel` (solid). The glow is not extended into the status bar.
- **Performance:** two CSS gradients, with no images, no blur filters and no animation.
- **None apply:** data, sync, schedule.

## Verification
- **New checks, each with a plant that must fail it:**
  - verify-design: the dark sidebar has a background image containing the two glow colours, and its `background-color` is still `#12141c`. Plant: glow removed.
  - verify-design: every glow-covered text element clears 4.5:1 on its brightest sampled pixel. Plant: crimson brightened to the reference's `#c00a3e` and moved under the nav.
  - verify-design: Light theme has no glow (light is unchanged). Plant: glow applied in light.
  - verify-boot: the HTML boot and the Flutter splash have the same gradient field, and the lockup bands match within 1px. Plant: the gradient removed from one stage.
  - verify-design: under `prefers-reduced-transparency` the sidebar has no background image.
- **Gates:** content, logic, sync-loop, shell, contrast, flows, design, clip; flutter analyze and test; verify-app (plan parity: the 21 pre-existing failures are T-083's and are noted, not new); `tools/build-app.sh`; verify-boot (restore the T-064 shots afterwards).
  - Known pre-existing: design's Inter check; flows (j).
- **Screenshots** of the website at 1440 and 390, dark and light (Today, Courses, a lecture), and the phone app's start screen (HTML boot and Flutter splash, mid cross-fade). I look at every one, and the owner gets them before any merge.

## Delivery
Push the branch only, then show the owner. He decides whether to merge and publish T-085 and T-086 together.

---

## Independent review: Changes Requested (folded in; supersedes the steps above where they differ)
The review was done in a fresh context against the worktree, with WCAG ratios measured.

### Critical
- **C1. No Flutter SDK in this container.** `/opt/flutter` is gone after the container restart, so the phone-app half cannot be built or tested here.
  - **Decision:** Step 3 (the app's start screen) is deferred to a follow-up. It runs once the SDK is installed (`flutter --version` passing).
  - No `app/` or `app/web/index.html` change is committed without a matching rebuilt `app-web/`.
- **C2. Crimson can sit under sidebar text.** At 700–720px window heights, larger text or a scrolled nav, the peak `#8a1238` would put `--ink-2` at 3.29:1.
  - **Fix:** the crimson radius is in px, with its peak in the lower-left.
  - Wherever a text row can be, the field's relative luminance is ≤ 0.0316 (`--ink-2` ≥ 4.5:1), and ≤ 0.010 around the Open button.
  - In practice that means a deep crimson of about `#5a0c25` or darker, solved with better-colors.

### Major
- **M1.** Three existing checks assert "no gradient in the chrome": verify-design `:3043` (sidebar half), `:3196` (drawer) and `:3210` (1280 sidebar).
  - They come from T-025, the owner's own decision of 7 Oct to remove an earlier glow because it was "too bright, not comfortable … for long".
  - All three are **rewritten**, not loosened. Dark has both glow colours with `background-color` still `--panel`; light stays `none`; `.main` stays `none`.
  - The brief records that this partly supersedes T-025 items 3–4, for the sidebar and Today's hero only.
- **M2.** The phone drawer (under 860px) gets the same field, through `[data-theme="dark"] .sidebar`, and is included in the pixel check.
- **M3.** The Open button's edge must stay ≥ 3:1 against the brightest glow pixel in a 4px ring around it. Today it is only 2.91:1 on navy, so the hero glow stays clear of the button.
  - The same check applies to the hero's progress bar and its top border.
- **M4.** The hero check covers every text node in `.card.one.lead`, not just three.
- **M5/M6.** These are boot-only and move to the deferred app follow-up: the verify-boot plate-based band detection, and the CSS/Flutter gradient matching rules (px radius, same-hue alpha-0 fades, identical stops).
- **M7. Pixel-sampling method.**
  1. Make the text transparent, keeping backgrounds.
  2. Wait two frames, then screenshot.
  3. Take the maximum luminance per text rect, inflated by 2px, and compare it with the text's computed colour.
  4. Run at 1440×900, 1280×720, 1100×700 (sidebar scrolled to the bottom), 390×844 (drawer open), and once with large text.

### Minor
- **m1.** The status bar stays `#12141c`. The navy wash starts from `#12141c` at the very top, so there is no seam.
- **m2.** The hero glow is painted on `.card.one.lead::before`, inset, fading to alpha 0.
- **m4.** Reduced-transparency and more-contrast also assert `backgroundImage: none`.
