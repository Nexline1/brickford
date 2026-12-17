// T-084 Plan v3 on the Flutter side: maths resumes at Monty Hall on Mon 30 Nov 2026, 5-29 Nov owe no
// maths, every v3 day carries at least 150 minutes of lecture video, and the plan's length comes from
// the gate sum. Day-by-day parity with app.js is tools/verify-app.js; this is the engine on its own.
import 'package:app/engine/dates.dart';
import 'package:app/engine/engine.dart';
import 'package:app/state/app_model.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<AppModel> model() async {
  SharedPreferences.setMockInitialValues({});
  final data = await AppModel.loadData(rootBundle);
  return AppModel(data, await SharedPreferences.getInstance(), today: () => '2026-11-29');
}

List<String> keys(Engine e, String iso, String track) =>
    [for (final it in e.scheduledFor(iso)) if (!it.pseudo && it.track == track) it.key];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('maths resumes at Monty Hall on 30 Nov; 5-29 Nov owe no maths, their other lectures unchanged', () async {
    final e = (await model()).engine;
    expect(Engine.PLAN_V3_FROM, '2026-11-30');
    // T-090: the restart moved Plan v3's first packed day to Fri 18 Dec; its maths still opens at Monty Hall (Sun 20 Dec).
    expect(keys(e, '2026-12-20', 'Theory').first, 'math130.0.5');
    expect(keys(e, '2026-11-04', 'Theory'), ['math120.1.1']);          // before 5 Nov: as it was
    for (var iso = '2026-11-05'; iso.compareTo('2026-11-30') < 0; iso = addDaysISO(iso, 1)) {
      expect(keys(e, iso, 'Theory'), isEmpty, reason: iso);
    }
    expect(keys(e, '2026-11-05', 'Build'), ['ai200.1.5']);
    expect(keys(e, '2026-11-05', 'Publish'), ['spch100.2.10']);
  });

  test('every v3 study day has at least 150 minutes of lecture video until the lectures end', () async {
    final e = (await model()).engine;
    final p = e.planV3();
    for (var d = p.start; d < p.last; d++) {   // T-090: packing starts at V3_START
      var min = 0.0;
      for (final it in e.scheduledFor(e.dateForStudy(d))) {
        if (it.pseudo) continue;
        final m = (it.l!['min'] as num?) ?? 0;
        min += (m == 0 ? 50 : m) / (it.spanN ?? 1);
      }
      expect(min, greaterThanOrEqualTo(150), reason: e.dateForStudy(d));
    }
  });

  test('T-090: 30 Nov-17 Dec is paused (nothing scheduled, not rest), the plan restarts Fri 18 Dec, nothing dropped, last lecture computed', () async {
    final e = (await model()).engine;
    expect(Engine.V3_START, '2026-12-18');
    final p = e.planV3();
    expect(p.start, e.studyIndex('2026-12-18'));
    expect(p.cut, e.studyIndex('2026-11-30'));
    for (var iso = '2026-11-30'; iso.compareTo('2026-12-18') < 0; iso = addDaysISO(iso, 1)) {
      expect(e.scheduledFor(iso), isEmpty, reason: iso);
      expect(e.isPaused(iso), isTrue, reason: iso);
      if (!e.isRestDay(iso)) expect(e.dayStatus(iso), isNot('rest'), reason: iso);   // the clock is 29 Nov: upcoming, never rest
    }
    expect(e.isPaused('2026-12-18'), isFalse);
    expect([for (final it in e.scheduledFor('2026-12-18')) it.key], ['cs100.0.5', 'cs100.0.6', 'cs100.2.1']);
    // Every line's lectures are packed, each once: the rows from start to last hold exactly the lines.
    final packed = <String>{};
    for (var d = p.start; d <= p.last; d++) {
      for (final it in e.scheduledFor(e.dateForStudy(d))) {
        if (!it.pseudo) packed.add(it.key);
      }
    }
    final lines = {for (final t in Engine.V3_TRACKS) ...p.lines[t]!.map((x) => x.k)};
    expect(packed, lines);
    expect(e.planProgress().last, e.dateForStudy(p.last));
  });

  test('the plan is 730 study days from the gate sum; with no gate passed Gate 5 lands on the baseline', () async {
    final e = (await model()).engine;
    expect(e.planDays(), 730);
    expect(e.dateForStudy(e.planDays() - 1), '2029-02-13');
    expect(e.gatePlan().last.target, e.addStudyDays(e.START_DATE, e.planDays()));
  });
}
