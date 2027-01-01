// The blueprint, measured on the widgets themselves (skill_ui_blueprint.md):
// the canvas is #12141C, the sheet's top corners are 36 and nothing else, its
// shadow is black12 blur 12 offset (0, -4) (was blur 20 before the perf round); fields are #F3F4F6, radius 16,
// with no border in any state; pills are radius 16 with elevation 0 in every
// state. Plus Home on the real data at a fixed date.
import 'dart:convert';

import 'package:app/engine/engine.dart';
import 'package:app/main.dart';
import 'package:app/shell.dart';
import 'package:app/state/app_model.dart';
import 'package:app/widgets/brickford_field.dart';
import 'package:app/widgets/pill_button.dart';
import 'package:app/widgets/sheet_scaffold.dart';
import 'package:app/theme/tokens.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// [monkStart] (T-065): Monk has no start until the owner presses Start, so a test that reads a Monk day carries one.
Future<AppModel> model(String today, {String? monkStart}) async {
  SharedPreferences.setMockInitialValues({if (monkStart != null) AppModel.storageKey: jsonEncode({'monkStart': monkStart})});
  final data = await AppModel.loadData(rootBundle);
  return AppModel(data, await SharedPreferences.getInstance(), today: () => today);
}

Future<void> pumpApp(WidgetTester tester, AppModel m) async {
  tester.view.physicalSize = const Size(375 * 3, 812 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(BrickfordApp(model: m));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() => GoogleFonts.config.allowRuntimeFetching = false);

  testWidgets('the canvas is the leather and the sheet is a square paper leaf under it (T-092)', (tester) async {
    await pumpApp(tester, await model('2026-11-04'));
    final canvas = tester.widget<ColoredBox>(find.byKey(SheetScaffold.canvasKey).first);
    expect(canvas.color, const Color(0xFF0D1C36));

    final sheet = tester.widget<Container>(find.byKey(SheetScaffold.sheetKey).first);
    final deco = sheet.decoration! as BoxDecoration;
    expect(deco.color, const Color(0xFFF3EAD6));
    expect(deco.borderRadius, BorderRadius.zero);
    expect(sheet.foregroundDecoration, isNotNull, reason: 'the double gold rule');
    final r = deco.borderRadius! as BorderRadius;
    expect(r.bottomLeft, Radius.zero);
    expect(r.bottomRight, Radius.zero);
    expect(deco.boxShadow, isEmpty);

    // The sheet starts at 240 of the 812 design height, over a 280-high branding layer.
    final top = tester.getTopLeft(find.byKey(SheetScaffold.sheetKey).first).dy;
    expect(top, closeTo(240, 0.5));
    expect(find.text('BRICKFORD'), findsWidgets);
    final scroll = tester.widget<ListView>(
      find.descendant(of: find.byKey(SheetScaffold.sheetKey).first, matching: find.byType(ListView)).first,
    );
    expect(scroll.physics, isA<BouncingScrollPhysics>());
  });

  testWidgets('fields: a leaf with a hairline edge, navy while focused, corners of 2, a quiet prefix icon, explicit padding (T-092)', (tester) async {
    final m = await model('2026-11-04');
    await pumpApp(tester, m);
    // The field lives in the round search button's sheet.
    await tester.tap(find.byKey(const ValueKey('brickford-search')));
    await tester.pumpAndSettle();
    final field = tester.widget<TextField>(find.descendant(of: find.byType(BrickfordField), matching: find.byType(TextField)));
    final d = field.decoration!;
    expect(d.filled, isTrue);
    expect(d.fillColor, Tokens.fieldFill);
    expect(d.contentPadding, isNotNull);
    for (final b in [d.border, d.enabledBorder, d.focusedBorder, d.disabledBorder]) {
      expect(b, isA<OutlineInputBorder>());
      final o = b! as OutlineInputBorder;
      expect(o.borderSide, b == d.focusedBorder ? const BorderSide(color: Tokens.accent, width: 1.5) : const BorderSide(color: Tokens.hairline));
      expect(o.borderRadius, BorderRadius.circular(2.0));
    }
    final icon = d.prefixIcon! as Icon;
    expect(icon.color, Tokens.quiet);
  });

  testWidgets('buttons: corners of 2 (T-092), elevation 0 when idle, hovered, focused, pressed and disabled', (tester) async {
    await pumpApp(tester, await model('2026-11-04'));
    final pills = find.byType(PillButton);
    expect(pills, findsWidgets);
    final button = tester.widget<ElevatedButton>(find.descendant(of: pills.first, matching: find.byType(ElevatedButton)));
    final style = button.style!;
    for (final states in <Set<WidgetState>>[
      {},
      {WidgetState.hovered},
      {WidgetState.focused},
      {WidgetState.pressed},
      {WidgetState.disabled},
    ]) {
      expect(style.elevation!.resolve(states), 0, reason: 'elevation in $states');
    }
    final shape = style.shape!.resolve({})! as RoundedRectangleBorder;
    expect(shape.borderRadius, BorderRadius.circular(2.0));
  });

  testWidgets('the docked bar has the 4 tabs, Home Learn Build Profile, then Search, and switches (T-092)', (tester) async {
    await pumpApp(tester, await model('2026-11-04'));
    final bar = find.byKey(const ValueKey('brickford-tabs'));
    expect(bar, findsOneWidget);
    final tabs = find.descendant(of: bar, matching: find.byType(BarTab));
    expect(tabs, findsNWidgets(5));
    expect([for (final t in tester.widgetList<BarTab>(tabs)) t.label], ['Home', 'Learn', 'Build', 'Profile', 'Search']);
    expect(tester.getBottomLeft(bar).dy, tester.view.physicalSize.height / tester.view.devicePixelRatio, reason: 'docked, not floating');
    expect(tester.widget<BarTab>(tabs.first).selected, isTrue);
    // Every tab is a full fingertip: at least 44 x 44.
    for (final e in tabs.evaluate()) {
      final size = (e.renderObject! as RenderBox).size;
      expect(size.width >= 44 && size.height >= 44, isTrue, reason: 'tab is $size');
    }
    await tester.tap(find.byKey(const ValueKey('tab-Profile')));
    await tester.pumpAndSettle();
    expect(tester.widget<BarTab>(find.byKey(const ValueKey('tab-Profile'))).selected, isTrue);
  });

  testWidgets('entry points moved: courses on Learn, Treasury on Build, neither on Profile', (tester) async {
    await pumpApp(tester, await model('2026-11-04'));
    Finder courses() => find.byWidgetPredicate((w) => w.key is ValueKey && '${(w.key! as ValueKey).value}'.startsWith('learn-course-'));
    Future<void> goto(String t) async {
      await tester.tap(find.byKey(ValueKey('tab-$t')));
      await tester.pumpAndSettle();
    }

    await goto('Learn');
    expect(courses(), findsWidgets);
    await goto('Build');
    expect(find.byKey(const ValueKey('chip-treasury')), findsOneWidget);
    await goto('Profile');
    expect(find.byKey(const ValueKey('chip-treasury')), findsNothing);
    expect(find.byKey(const ValueKey('chip-record')), findsOneWidget);
    expect(find.byKey(const ValueKey('chip-library')), findsOneWidget);
    expect(find.byKey(const ValueKey('profile-sync')), findsOneWidget);
    expect(find.byWidgetPredicate((w) => w.key is ValueKey && '${(w.key! as ValueKey).value}'.startsWith('profile-course-')), findsNothing);
  });

  testWidgets('search sheet: the field is at least 16px at phone widths, and the sheet shrinks above the keyboard', (tester) async {
    await pumpApp(tester, await model('2026-11-04'));
    for (final w in [320.0, 375.0, 390.0, 430.0]) {
      tester.view.physicalSize = Size(w * 3, 844 * 3);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('brickford-search')));
      await tester.pumpAndSettle();
      final ed = tester.widget<EditableText>(find.descendant(of: find.byKey(const ValueKey('search-field')), matching: find.byType(EditableText)));
      expect(ed.style.fontSize! >= 16, isTrue, reason: 'search field is ${ed.style.fontSize}px at width $w');
      // The keyboard (300 logical px) opens: the sheet ends above it.
      tester.view.viewInsets = const FakeViewPadding(bottom: 300 * 3);
      await tester.pumpAndSettle();
      final bottom = tester.getBottomLeft(find.byType(DraggableScrollableSheet)).dy;
      expect(bottom <= 844 - 300 + 0.5, isTrue, reason: 'sheet bottom $bottom runs under the keyboard at width $w');
      tester.view.resetViewInsets();
      await tester.pumpAndSettle();
      Navigator.of(tester.element(find.byType(DraggableScrollableSheet))).pop();
      await tester.pumpAndSettle();
    }
  });

  testWidgets('every BrickfordField, at any width, is at least 16px', (tester) async {
    for (final w in [320.0, 390.0]) {
      tester.view.physicalSize = Size(w * 3, 800 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(home: Builder(builder: (c) => ScreenUtilInit(designSize: const Size(375, 812), minTextAdapt: true, builder: (_, _) => const Scaffold(body: BrickfordField(icon: Icons.search, hint: 'x'))))));
      await tester.pumpAndSettle();
      expect(tester.widget<EditableText>(find.byType(EditableText)).style.fontSize! >= 16, isTrue);
    }
  });

  testWidgets('Home on the real plan: 4 Nov 2026 is plan day 17 and Monk day 4 of 21; four tabs', (tester) async {
    await pumpApp(tester, await model('2026-11-04', monkStart: '2026-11-01'));
    expect(tester.widget<Text>(find.byKey(const ValueKey('home-day'))).data, 'Day XVII of DCCXXX');
    expect(tester.widget<Text>(find.byKey(const ValueKey('home-day'))).semanticsLabel, 'Day 17 of 730'); // T-092: drawn in Roman, spoken plain
    expect(find.text('Day IV of XXI'), findsOneWidget);
    for (final t in ['Home', 'Learn', 'Build', 'Profile']) {
      expect(find.text(t), findsOneWidget);
    }
    // Saturday 7 Nov is a rest day: still the day just worked, nothing scheduled.
    await pumpApp(tester, await model('2026-11-07', monkStart: '2026-11-01'));
    expect(tester.widget<Text>(find.byKey(const ValueKey('home-day'))).data, 'Day XIX of DCCXXX');
    expect(find.byIcon(Icons.bedtime_outlined), findsWidgets);
  });

  testWidgets('Mark watched stores lessons[k] in the web app\'s shape', (tester) async {
    final m = await model('2026-11-04');
    await pumpApp(tester, m);
    final first = m.engine.realSched('2026-11-04').first;
    final card = find.byKey(ValueKey('home-lesson-${first.key}'));
    await tester.ensureVisible(card);
    await tester.pumpAndSettle();
    await tester.tap(card);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('lesson-mark')));
    await tester.pumpAndSettle();
    final st = m.lesson(first.key);
    expect(st['done'], isTrue);
    expect(st['doneAt'], '2026-11-04');
    expect(m.prefs.getString(AppModel.storageKey), contains('"doneAt":"2026-11-04"'));
    // T-074: the first mark stamps firstDoneAt (a full timestamp) once.
    final firstAt = st['firstDoneAt'];
    expect(firstAt, matches(RegExp(r'^\d{4}-\d{2}-\d{2}T')));
    // Unmarking keeps the first watch, as the web app does: firstDoneAt untouched, no doneAt.
    await tester.tap(find.byKey(const ValueKey('lesson-mark')));
    await tester.pumpAndSettle();
    final un = m.lesson(first.key);
    expect(un['done'], isFalse);
    expect(un.containsKey('doneAt'), isFalse);
    expect(un['firstDoneAt'], firstAt);
  });

  testWidgets('startup does not read summaries.json; quiz-keys.json is exactly lessonQuiz != null; a lecture reads it on open', (tester) async {
    final m = await model('2026-11-04');
    expect(m.data.summariesLoaded, isFalse);
    expect(m.data.summaries, isEmpty);
    // The index agrees with the summaries it was exported from.
    final full = BrickfordData.fromText({
      for (final f in [...BrickfordData.files, ...BrickfordData.lazyFiles])
        f: utf8.decode((await rootBundle.load('assets/data/$f')).buffer.asUint8List()),
    });
    final withChecks = {
      for (final e in full.summaries.entries)
        if (e.value is Map && (e.value as Map)['checks'] is List && ((e.value as Map)['checks'] as List).isNotEmpty) e.key,
    };
    expect(m.data.quizKeys, withChecks);
    expect(withChecks, isNotEmpty);
    await pumpApp(tester, m);
    final first = m.engine.realSched('2026-11-04').first;
    final card = find.byKey(ValueKey('home-lesson-${first.key}'));
    await tester.ensureVisible(card);
    await tester.pumpAndSettle();
    await tester.tap(card);
    await tester.pumpAndSettle();
    expect(m.data.summariesLoaded, isTrue);
    expect(m.data.summaries.length, full.summaries.length);
  });
}
