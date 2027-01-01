// The brand (owner, 5 Nov: "I don't see my logo in it, neither am I seeing
// the colors of the brand"): the crest is the mark in every header and on the
// splash, the palette is midnight + white sheet + gold crest + navy, no stage-1
// green is left anywhere in lib/, and every pair the app paints text with
// clears WCAG AA, measured here rather than asserted in a comment.
import 'dart:async';
import 'dart:io';

import 'package:app/main.dart';
import 'package:app/state/app_model.dart';
import 'package:app/theme/theme.dart';
import 'package:app/theme/tokens.dart';
import 'package:app/widgets/crest.dart';
import 'package:app/widgets/pill_button.dart';
import 'package:app/widgets/sheet_scaffold.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

double contrast(Color a, Color b) {
  final la = a.computeLuminance(), lb = b.computeLuminance();
  final hi = la > lb ? la : lb, lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

Future<void> pumpHome(WidgetTester tester) async {
  SharedPreferences.setMockInitialValues({});
  final data = await AppModel.loadData(rootBundle);
  final m = AppModel(data, await SharedPreferences.getInstance(), today: () => '2026-11-04');
  tester.view.physicalSize = const Size(375 * 3, 812 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(BrickfordApp(model: m));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() => GoogleFonts.config.allowRuntimeFetching = false);

  // T-092 (owner, 1 Jan 2027): the Old University palette replaces T-064's (midnight #12141C, a white sheet, navy
  // #1E4F8F). Every pair is measured on the surface it is really drawn on: paper, leaf or chosen fill; the leather.
  test('the palette: navy leather, cream paper, gold; text pairs clear 4.5:1, glyphs and rules 3:1', () {
    expect(Tokens.midnight, const Color(0xFF0D1C36));
    expect(Tokens.sheet, const Color(0xFFF3EAD6));
    expect(Tokens.fieldFill, const Color(0xFFFBF5E6));
    expect(Tokens.gold, const Color(0xFFC89B60));
    expect(Tokens.accent, const Color(0xFF17345F));
    expect(Tokens.primary, Tokens.accent);
    for (final paper in [Tokens.sheet, Tokens.fieldFill, Tokens.accentWash]) {
      for (final ink in [Tokens.ink, Tokens.ink2, Tokens.quiet, Tokens.accent, Tokens.goldInk, Tokens.done, Tokens.missed, Tokens.half]) {
        expect(contrast(ink, paper), greaterThanOrEqualTo(4.5), reason: '$ink on $paper');
      }
    }
    for (final cover in [Tokens.midnight, Tokens.badge, Tokens.card]) {
      for (final ink in [Tokens.onMidnight, Tokens.onMidnight2, Tokens.gold, Tokens.goldHi, Tokens.navyOnDark, Tokens.doneOnDark]) {
        expect(contrast(ink, cover), greaterThanOrEqualTo(4.5), reason: '$ink on $cover');
      }
    }
    for (final fill in [Tokens.primary, Tokens.done, Tokens.missed, Tokens.navyFillOnDark]) {
      expect(contrast(Tokens.onAccent, fill), greaterThanOrEqualTo(4.5), reason: 'a label on $fill');
    }
    expect(contrast(Tokens.espresso, Tokens.gold), greaterThanOrEqualTo(4.5));
    for (final paper in [Tokens.sheet, Tokens.fieldFill]) {
      expect(contrast(Tokens.ringOpen, paper), greaterThanOrEqualTo(3), reason: 'an open ring on $paper');
      expect(contrast(Tokens.ruleGold, paper), greaterThanOrEqualTo(3), reason: 'a gold rule on $paper');
    }
  });

  // T-092: google_fonts matches a bundled file by family and exact weight and fetching is off, so a weight with no
  // file falls back silently. Every weight body(), display() and caps() can be asked for must come to a bundled file,
  // and the families before them are gone from the app.
  test('every type weight the app can ask for is bundled; no Inter or Playfair is left', () {
    final name = {FontWeight.w400: 'Regular', FontWeight.w600: 'SemiBold', FontWeight.w700: 'Bold'};
    final spec = File('pubspec.yaml').readAsStringSync();
    for (final w in FontWeight.values) {
      for (final f in ['assets/fonts/ebgaramond/EBGaramond-${name[garamondWeight(w)]}.ttf', 'assets/fonts/cinzel/Cinzel-${name[cinzelWeight(w)]}.ttf']) {
        expect(File(f).existsSync(), isTrue, reason: '$w -> $f');
        expect(spec, contains('    - ${f.substring(0, f.lastIndexOf('/') + 1)}\n'));
      }
    }
    final old = RegExp(r'GoogleFonts\.(inter|playfair)|PlayfairDisplay-|Inter-(Regular|SemiBold|Bold)');
    for (final f in [File('pubspec.yaml'), File('web/index.html'), ...Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))]) {
      expect(old.hasMatch(f.readAsStringSync()), isFalse, reason: f.path);
    }
  });

  // T-092: square corners. The only round things are the calendar's marks, the record button, and dots that are data.
  test('no corner is rounder than 2px and nothing is a pill, a gradient or a shadow', () {
    final bad = RegExp(r'StadiumBorder|CircleBorder|(Linear|Radial)Gradient\(|BoxShadow\(|circular\((?!Tokens\.(radius|cardRadius|sheetRadius)|sheetRadius|rec )');
    expect([Tokens.radius, Tokens.cardRadius, Tokens.sheetRadius], [2.0, 2.0, 0.0]);
    final hits = <String>[
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart')))
        for (final (i, line) in f.readAsLinesSync().indexed)
          if (!line.trimLeft().startsWith('//') && bad.hasMatch(line)) '${f.path}:${i + 1} ${line.trim()}',
    ];
    expect(hits, isEmpty);
  });

  test('no stage-1 green is left in lib/ (the old accent, its wash, the orb gradient)', () {
    final greens = RegExp(r'10875B|E3F2EA|3FBF86|B9F0D2|1F4D3A|14231D', caseSensitive: false);
    final hits = <String>[
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart')))
        for (final (i, line) in f.readAsLinesSync().indexed)
          if (greens.hasMatch(line)) '${f.path}:${i + 1}',
    ];
    expect(hits, isEmpty);
  });

  // T-087 (owner, 7 Dec 2026): the crest is the owner's artwork, an image (assets/brand/crest.webp)
  // in its own colours, so the old field/cut colour checks went with the painted mark. What is held
  // instead: it is that asset, laid out at the asset's own ratio, decoded at the size drawn.
  testWidgets('Home: the crest is the mark top-left, the owner\'s artwork at its own ratio, BRICKFORD beside it; the primary pill is navy', (tester) async {
    await pumpHome(tester);
    // The branding row's crest (the lecture cards' thumbnails carry a quieter one of their own).
    final crest = find.descendant(of: find.byKey(SheetScaffold.canvasKey).first, matching: find.byType(Crest)).first;
    final at = tester.getTopLeft(crest);
    expect(at.dx, lessThan(40));
    expect(at.dy, lessThan(80));
    // The artwork's own ratio (1110x992), not the old 200:224 viewBox.
    final size = tester.getSize(crest);
    expect(Crest.pixels, const Size(1110, 992));
    expect(size.width / size.height, closeTo(1110 / 992, 0.01));
    expect(size.height, 32);
    final img = tester.widget<Image>(find.descendant(of: crest, matching: find.byType(Image)));
    expect((img.image as ResizeImage).imageProvider, isA<AssetImage>().having((a) => a.assetName, 'asset', Crest.asset));
    expect((img.image as ResizeImage).width, (size.width * 3).ceil(), reason: 'decoded at the size drawn (dpr 3)');
    expect(find.bySemanticsLabel('Brickford crest'), findsWidgets);
    expect(find.text('BRICKFORD'), findsWidgets);
    final pill = tester.widget<ElevatedButton>(find.descendant(of: find.byType(PillButton).first, matching: find.byType(ElevatedButton)));
    expect(pill.style!.backgroundColor!.resolve({}), Tokens.accent);
    expect(pill.style!.foregroundColor!.resolve({}), Tokens.onAccent);
  });

  test('the crest asset is in the bundle and is the size Crest.pixels says (T-087)', () {
    final b = File('assets/brand/crest.webp').readAsBytesSync();
    expect(String.fromCharCodes(b.sublist(0, 4)), 'RIFF');
    expect(String.fromCharCodes(b.sublist(8, 12)), 'WEBP');
    expect(String.fromCharCodes(b.sublist(12, 16)), 'VP8X', reason: 'an extended WebP: the one with an alpha channel');
    int le24(int o) => b[o] | b[o + 1] << 8 | b[o + 2] << 16;
    expect(Size(1.0 + le24(24), 1.0 + le24(27)), Crest.pixels);
    expect(File('pubspec.yaml').readAsStringSync(), contains('    - assets/brand/\n'));
  });

  // T-087: the splash's lockup is the crest (its ribbon reads BRICKFORD) over SELF-BUILT UNIVERSITY;
  // the separate wordmark and gold rule are gone.
  testWidgets('the splash: the large crest over SELF-BUILT UNIVERSITY, no second BRICKFORD', (tester) async {
    tester.view.physicalSize = const Size(375 * 3, 812 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const SplashApp());
    await tester.pumpAndSettle();
    expect(find.byType(CrestLockup), findsOneWidget);
    expect(tester.getSize(find.byType(Crest)).width, closeTo(180, 1e-9));
    expect(find.text('BRICKFORD'), findsNothing);
    expect(find.text('SELF-BUILT UNIVERSITY'), findsOneWidget);
    expect(find.bySemanticsLabel('Brickford crest'), findsOneWidget);
    // The full file, not a resized decode: main() decodes exactly this before the first frame.
    final img = tester.widget<Image>(find.descendant(of: find.byType(Crest), matching: find.byType(Image)));
    expect(img.image, isA<AssetImage>().having((a) => a.assetName, 'asset', Crest.asset));
  });

  // T-072: the HTML boot screen (web/index.html #boot) paints this lockup in CSS px before the
  // engine is up, so it has to be one fixed set of numbers: no ScreenUtil .sp, no system text
  // scale, even leading (CSS half-leading), and the heights the CSS line-heights copy.
  // T-087: the crest is 180 wide at its own ratio (240 until the owner's "too big", 9 Dec), then an 18px gap (web/index.html's #boot .est
  // margin) and the subtitle, unchanged.
  testWidgets('the splash lockup is the same logical px at every screen size and text scale (T-072)', (tester) async {
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    final html = File('web/index.html').readAsStringSync();
    expect(html, contains('#boot .crest-img { display: block; width: 180px; height: auto; }'));
    // T-092: a gold rule between them, and Cinzel 11 in the place of Inter 11.22.
    expect(html, contains('#boot .rule { width: 40px; height: 1px; margin: 14px 0 calc(12px - 0.9px); background: #C89B60; }'));
    expect(html, contains('#boot .est { margin: 0 0 -0.9px; font: 600 11px/15px "Brickford Cinzel"'));
    expect(html, contains('background: #0D1C36'));
    expect(html, isNot(contains('gradient(')));
    expect(html, contains('<img class="crest-img" src="assets/assets/brand/crest.webp" width="1110" height="992"'));
    for (final size in const [Size(375, 812), Size(390, 844), Size(430, 932), Size(1280, 800)]) {
      tester.view.physicalSize = size * 2;
      tester.view.devicePixelRatio = 2;
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(const SplashApp());
      await tester.pumpAndSettle();
      final crest = tester.getRect(find.byType(Crest));
      expect(crest.width, closeTo(180, 1e-9), reason: '$size');
      expect(crest.height, closeTo(180 * 992 / 1110, 1e-9), reason: '$size');
      final sub = tester.getRect(find.text('SELF-BUILT UNIVERSITY'));
      expect(sub.top - crest.bottom, closeTo(14 + 1 + 12, 1e-9), reason: '$size');
      final est = tester.widget<Text>(find.text('SELF-BUILT UNIVERSITY')).style!;
      expect(est.fontFamily, contains('Cinzel'));
      expect(est.fontWeight, FontWeight.w600);
      expect(est.fontSize, closeTo(11, 1e-9), reason: '$size');
      expect(est.letterSpacing, closeTo(11 * 0.16, 1e-9));
      expect(est.height, 1.2);
      expect(est.leadingDistribution, TextLeadingDistribution.even);
      expect(tester.renderObject<RenderParagraph>(find.text('SELF-BUILT UNIVERSITY')).textScaler, TextScaler.noScaling, reason: 'at $size');
    }
  });

  // T-092: the glow of T-086 is gone by the owner's choice (1 Jan 2027); both stages are the flat leather.
  testWidgets('the splash is the plain leather, edge to edge', (tester) async {
    await tester.pumpWidget(const SplashApp());
    await tester.pumpAndSettle();
    expect(tester.widget<Scaffold>(find.byKey(const ValueKey('splash'))).backgroundColor, Tokens.midnight);
    expect(find.byWidgetPredicate((w) => w is DecoratedBox && w.decoration is BoxDecoration && (w.decoration as BoxDecoration).gradient != null), findsNothing);
  });

  testWidgets('BootApp: the splash until the app is ready, then one 250 ms cross-fade (T-072)', (tester) async {
    final ready = Completer<Widget>();
    await tester.pumpWidget(BootApp(app: ready.future));
    await tester.pumpAndSettle();
    expect(find.byType(SplashApp), findsOneWidget);
    expect(bootFade, const Duration(milliseconds: 250));
    ready.complete(const ColoredBox(key: ValueKey('next'), color: Color(0xFF000000)));
    await tester.pump(); // the future resolves and the switch is built
    await tester.pump(); // the fade's ticker takes its start time
    await tester.pump(const Duration(milliseconds: 125));
    expect(find.byType(SplashApp), findsOneWidget, reason: 'mid-fade both are on screen');
    expect(find.byKey(const ValueKey('next')), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 130));
    expect(find.byType(SplashApp), findsNothing);
    expect(find.byKey(const ValueKey('next')), findsOneWidget);
  });
}
