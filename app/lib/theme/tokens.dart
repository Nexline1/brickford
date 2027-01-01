// Brickford design tokens (skill_ui_blueprint.md). Every colour, radius and
// shadow the screens use is named here, so a restyle is an edit to this file.
import 'package:flutter/material.dart';

abstract final class Tokens {
  // ---- T-092 (owner, 1 Jan 2027): the Old University look ----
  // "super modern, doesn't fit the logo": navy leather, cream paper, gold rules. The names below are kept and their
  // values changed, so every screen follows; the notes beside them describe the role, and the ratios are T-092's
  // (loop/specs/T-092-old-university/plan.md, held by app/test/brand_test.dart). [sheet] is the paper page,
  // [fieldFill] a raised leaf on it, [accentWash] a pressed or chosen fill, [midnight] the leather cover.
  /// A gold rule on paper (3.2:1 on the page): a line or an edge, never text.
  static const ruleGold = Color(0xFFA87B2D);
  /// A gold rule on the leather.
  static const coverRule = Color(0xFFC89B60);

  // ---- colour ----
  /// The background canvas: deep midnight.
  static const midnight = Color(0xFF0D1C36);

  /// T-086 (owner, 2 Dec 2026): the glow on the start screen, the website's two
  /// primitives (platform/css/style.css --glow-navy / --glow-gold), solved in
  /// OKLCH with the hue held: the navy at the app navy's hue (L 0.230, relative
  /// luminance 0.0119), the gold at the crest's gold #DFB46B's hue (L 0.282, 0.0221) — Brickford's
  /// own gold, not the reference's crimson (owner, 2 Dec).
  /// Text on the gold's own peak: white 14.5:1, onMidnight2 6.6:1, the boot failure text 11.9:1.
  static const glowNavy = Color(0xFF041C3D);
  static const glowGold = Color(0xFF372605);

  /// The overlapping content sheet.
  static const sheet = Color(0xFFF3EAD6);

  /// Input fill: light slate. Also the fill of separated item blocks.
  static const fieldFill = Color(0xFFFBF5E6);

  /// Prefix icons and quiet glyphs on the sheet.
  static const quiet = Color(0xFF6B5D45);

  /// Text on the sheet.
  static const ink = Color(0xFF14213A);

  /// Secondary text on the sheet (6.9:1 on white).
  static const ink2 = Color(0xFF5B4F3B);

  /// Text on the midnight canvas.
  static const onMidnight = Color(0xFFFBF5E6);

  /// Secondary text on the canvas and on dark cards (8.4:1 on midnight).
  static const onMidnight2 = Color(0xFFC3B797);

  /// Unselected chip edge, bar edge.
  static const hairline = Color(0xFFCDBE9C);

  // ---- the brand (T-064 brand) ----
  // The web app's identity before the T-051 iOS palette (platform/css/style.css
  // history, platform/icons): the gold crest on a dark panel, navy for the tint
  // and filled buttons. Ratios are WCAG 2 contrast, measured.

  /// The crest's gold (platform/icons, the drawer's seal): 7.3:1 on midnight.
  /// Crest, canvas highlights and badges on the canvas. Never on white (2.5:1).
  static const gold = Color(0xFFC89B60);

  /// The crest's own gold (the owner's artwork, 23 Nov 2026: #DFB46B on near-black).
  static const crest = Color(0xFFDFB46B);

  /// The lighter caramel (--crest): 8.4:1 on midnight. Highlights on the canvas.
  static const goldHi = Color(0xFFD3A874);

  /// Gold where it sits on the white sheet (the gate diamond, a seal's icon):
  /// the old light --gold, 5.6:1 on white.
  static const goldInk = Color(0xFF74500F);

  /// The espresso of the app icon's ground: the ink on a gold fill (6.2:1).
  static const espresso = Color(0xFF0A1324);

  /// THE accent: Brickford navy (--accent / --accent-fill, Light). 8.2:1 with
  /// white either way round, so a white label on it and it as text on the
  /// sheet both pass AA; 6.9:1 on [accentWash]. It is 2.3:1 on midnight, so on
  /// the canvas the tint is [navyOnDark] instead.
  static const accent = Color(0xFF17345F);
  static const onAccent = Color(0xFFFBF5E6);

  /// Navy on the dark canvas and dark cards (the old Dark --accent): 8.0:1 on midnight.
  static const navyOnDark = Color(0xFFDFB46B);

  /// A navy fill on dark (the old Dark --accent-fill): white on it is 5.3:1.
  static const navyFillOnDark = Color(0xFF2B4A7A);

  /// A pale wash of the navy (--accent-soft): the next-up card's gradient,
  /// the selected tab's soft pill.
  static const accentWash = Color(0xFFEBDFC4);

  /// The primary action is the navy.
  static const primary = accent;
  static const onPrimary = onAccent;

  /// A persistent badge on the canvas (§5, Rhythm): a raised midnight with a
  /// gold hairline. White on it 15.8:1, gold on it 6.3:1.
  static const badge = Color(0xFF16284A);

  /// The dark lecture card on the white sheet.
  static const card = Color(0xFF12233F);

  /// A progress bar's empty track, on a field-filled block.
  static const track = Color(0xFFDDCFAE);

  /// Cleared / done: the one green left, and only as the semantic "done" tick
  /// (and the Watched pill's fill). 5.1:1 on white, and white on it 5.1:1.
  static const done = Color(0xFF2B6338);

  /// The done tick on a dark card: 7.6:1 on [card].
  static const doneOnDark = Color(0xFF7FC08B);

  /// Watched, quiz still to pass (3.3:1 on white: a glyph, never body text).
  static const half = Color(0xFF8A4208);

  /// Calendar marks (glyphs only, never text). Missed: a red ring, 4.9:1 on
  /// white. Ahead: a grey ring, 3.2:1 (the non-text 3:1 rule). The half ring's
  /// unfilled half and a rest day's moon are quieter on purpose.
  static const missed = Color(0xFF8F2A22);
  static const ringOpen = Color(0xFF85765A);
  static const ringTrack = Color(0xFFD9CBA9);
  static const restMark = Color(0xFFBFAE86);

  /// The record button's dot on the dark card: 4.6:1 on [card] (a glyph, never text).
  static const rec = Color(0xFFE5484D);

  /// The floating bar's frosted fill. 98% white: with no blur behind it (a live BackdropFilter was what made the
  /// phone lag) 90% and even 95% let the text scrolling underneath read through, so the fill is denser.
  static const frost = Color(0xFFFBF5E6);

  // ---- geometry ----
  /// The sheet's top corners: exactly 36, upper points only.
  static const sheetRadius = 0.0;

  /// Fields, pills and blocks.
  static const radius = 2.0;

  /// Cards (lecture, next up).
  static const cardRadius = 2.0;

  /// Where the sheet starts and how tall the branding layer is (design px; .h applied at use).
  static const sheetTop = 240.0;
  static const headerHeight = 280.0;

  /// The floating bar: its height and the gap under it. Tab screens pad their
  /// sheet by [barClearance] so the last row scrolls clear of it.
  static const barHeight = 62.0;
  static const barGap = 0.0;
  static const barClearance = barHeight + barGap + 24;

  static const sheetBorderRadius = BorderRadius.only(topLeft: Radius.circular(sheetRadius), topRight: Radius.circular(sheetRadius));
  static const sheetShadow = <BoxShadow>[]; // T-092: nothing floats; the leaf is edged by its double rule
}
