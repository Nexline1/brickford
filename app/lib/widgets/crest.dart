// The Brickford crest (T-087, owner, 7 Dec 2026: "change the logo everywhere to
// this"): the owner's own artwork, as drawn — the navy shield with the temple and
// the three books (GL · ŌR · IA), the laurel wreath and the BRICKFORD ribbon. It is
// cut out of platform/icons/crest-source.webp by tools/crest-cut.js into
// assets/brand/crest.webp, the same file the web app's boot screen shows
// (web/index.html) and every icon is rendered from (tools/crest-gen.js). The full
// emblem everywhere, small places included (owner, 8 Dec 2026): never a crop or a
// redraw.
import 'dart:async';

import 'package:flutter/material.dart';

import '../theme/theme.dart';
import '../theme/tokens.dart';

class Crest extends StatelessWidget {
  const Crest({super.key, this.height = 30, this.semantic = 'Brickford crest', this.resize = true});

  /// The crest's height; its width follows the artwork's own ratio ([pixels]).
  final double height;
  final String? semantic;

  /// Decode at the size it is drawn (cacheWidth), as a 32px toolbar crest should. The
  /// splash passes false: it decodes the full file, which main() has already decoded
  /// before the first frame (crestReady), so the splash never shows an empty box.
  final bool resize;

  static const asset = 'assets/brand/crest.webp';

  /// The asset's size in pixels. Written by tools/crest-gen.js from the file itself.
  static const pixels = Size(1110, 992);

  double get width => height * pixels.width / pixels.height;

  @override
  Widget build(BuildContext context) {
    final w = width;
    final dpr = MediaQuery.maybeDevicePixelRatioOf(context) ?? 1;
    // An explicit box from the asset's ratio, so the layout never waits on a decode.
    final image = SizedBox(
      width: w,
      height: height,
      child: Image.asset(
        asset,
        width: w,
        height: height,
        fit: BoxFit.contain,
        cacheWidth: resize ? (w * dpr).ceil() : null,
        filterQuality: FilterQuality.medium,
        gaplessPlayback: true,
        excludeFromSemantics: true,
      ),
    );
    return semantic == null ? image : Semantics(label: semantic, image: true, child: image);
  }
}

/// Decodes the splash's crest (the full file, as [CrestLockup] draws it) so the first
/// frame already has it (T-087: no pop-in). main() awaits this before runApp; the
/// listener stays attached, so the decoded image stays in the cache. A crest that
/// fails or hangs never holds the app: this gives up after 8 s.
Future<void> crestReady() async {
  final done = Completer<void>();
  final stream = const AssetImage(Crest.asset).resolve(ImageConfiguration.empty);
  _crestHold = ImageStreamListener((_, _) {
    if (!done.isCompleted) done.complete();
  }, onError: (_, _) {
    if (!done.isCompleted) done.complete();
  });
  stream.addListener(_crestHold!);
  await done.future.timeout(const Duration(seconds: 8), onTimeout: () {});
}

ImageStreamListener? _crestHold;

/// The lockup, as the web app's drawer sets it: the crest, then SELF-BUILT
/// UNIVERSITY under it (T-087: the crest's own ribbon reads BRICKFORD, so the
/// separate wordmark and the gold rule are gone).
///
/// The splash draws it, and web/index.html's #boot draws the same lockup in CSS
/// px before the engine is up (T-072), so every measure is a fixed fraction of
/// [width] in logical px: no ScreenUtil .sp, no system text scale, and even
/// leading, which is CSS's half-leading. For width 180: the crest 180 wide at its
/// own ratio, a 40x1 gold rule 14 under it, then 12 on SELF-BUILT UNIVERSITY, Cinzel 11/13 at .16em (T-092).
class CrestLockup extends StatelessWidget {
  const CrestLockup({super.key, this.width = 180});
  final double width;

  @override
  Widget build(BuildContext context) {
    const est = 11.0; // T-092: Cinzel. // T-087, 9 Dec: the subtitle and its gap stay fixed when the crest shrinks (web/index.html #boot .est)
    return MediaQuery.withNoTextScaling(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Whole px, so the gold rule under it falls on a pixel and not between two.
          SizedBox(height: (width * Crest.pixels.height / Crest.pixels.width).ceilToDouble(), child: Crest(height: width * Crest.pixels.height / Crest.pixels.width, resize: false)),
          Container(width: 40, height: 1, margin: const EdgeInsets.only(top: 14, bottom: 12), color: Tokens.coverRule),
          Text(
            'SELF-BUILT UNIVERSITY',
            style: caps(est, color: Tokens.onMidnight2, weight: FontWeight.w600).copyWith(
                fontSize: est, letterSpacing: est * 0.16, height: 13 / 11, leadingDistribution: TextLeadingDistribution.even),
          ),
        ],
      ),
    );
  }
}
