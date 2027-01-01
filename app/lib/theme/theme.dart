import 'dart:math' as math;

import 'package:flutter/cupertino.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// T-092: Cinzel (Roman inscription capitals) for titles, section heads, buttons and numerals; EB Garamond for
/// everything that is read. Only the weights bundled in assets/fonts/ are ever asked for: google_fonts matches a
/// file by its exact weight and fetching is off, so an unbundled one would fall back silently (brand_test holds it).
FontWeight garamondWeight(FontWeight w) => w.value >= 700 ? FontWeight.w700 : w.value >= 600 ? FontWeight.w600 : FontWeight.w400;
FontWeight cinzelWeight(FontWeight w) => w.value >= 700 ? FontWeight.w700 : FontWeight.w600;

/// Cinzel has no lower case (small capitals instead) and is wide, so it is set at 0.84 of the size asked for.
TextStyle display(double size, {Color color = Tokens.onMidnight, FontWeight weight = FontWeight.w700}) =>
    GoogleFonts.cinzel(fontSize: size.sp * 0.84, color: color, fontWeight: cinzelWeight(weight), height: 1.18, letterSpacing: size * 0.012);

/// Garamond's letters are small for their size: 1.12 of the size asked for, and never under 13.
double bodySize(double size) => math.max(13, size * 1.12);
TextStyle body(double size, {Color? color = Tokens.ink, FontWeight weight = FontWeight.w400, double? height}) =>
    GoogleFonts.ebGaramond(fontSize: math.max(13, bodySize(size).sp), color: color, fontWeight: garamondWeight(weight), height: height);

/// A label in spaced capitals: buttons, tabs, section heads.
TextStyle caps(double size, {Color? color = Tokens.ink, FontWeight weight = FontWeight.w700, double spacing = 0.08}) =>
    GoogleFonts.cinzel(fontSize: size.sp, color: color, fontWeight: cinzelWeight(weight), height: 1.2, letterSpacing: size * spacing);

/// iOS Safari zooms the page when a text field under 16 logical px takes focus, and the
/// zoom shifts the page sideways. Every text field's style goes through this floor.
const double minFieldFontSize = 16;
TextStyle fieldStyle(TextStyle s) => s.copyWith(fontSize: math.max(s.fontSize ?? minFieldFontSize, minFieldFontSize));

ThemeData brickfordTheme() {
  final base = ThemeData(useMaterial3: true, colorScheme: ColorScheme.fromSeed(seedColor: Tokens.primary));
  return base.copyWith(
    scaffoldBackgroundColor: Tokens.midnight,
    colorScheme: base.colorScheme.copyWith(primary: Tokens.primary, onPrimary: Tokens.onPrimary, surface: Tokens.sheet),
    // Not GoogleFonts.*TextTheme: google_fonts 9 builds on package:material_ui, whose TextTheme is not
    // this one. Every visible style is set through body() and display(); this is the fallback family.
    textTheme: base.textTheme.apply(fontFamily: GoogleFonts.ebGaramond().fontFamily, bodyColor: Tokens.ink, displayColor: Tokens.ink),
    pageTransitionsTheme: kIsWeb ? webPageTransitions : base.pageTransitionsTheme,
  );
}

/// T-078: one back swipe, not two. In a browser on an iPhone the edge swipe
/// is Safari's (it goes back in history, which WebHistory turns into closing
/// the page). Flutter's iOS page route ALSO listens for that swipe, so both
/// moved at once: Safari's snapshot of the page before slid in from the left
/// while Flutter dragged the page aside over a second, offset copy of the same
/// page (owner's screenshot, 16 Nov). On the web the pages slide exactly as on
/// iOS, but without Flutter's gesture; the back button still slides them out.
const webPageTransitions = PageTransitionsTheme(builders: {
  TargetPlatform.iOS: SlideNoSwipeTransitionsBuilder(),
  TargetPlatform.macOS: SlideNoSwipeTransitionsBuilder(),
  TargetPlatform.android: ZoomPageTransitionsBuilder(),
});

/// The iOS slide (CupertinoPageTransition) with no edge-swipe detector.
class SlideNoSwipeTransitionsBuilder extends PageTransitionsBuilder {
  const SlideNoSwipeTransitionsBuilder();

  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) =>
      CupertinoPageTransition(primaryRouteAnimation: animation, secondaryRouteAnimation: secondaryAnimation, linearTransition: false, child: child);
}
