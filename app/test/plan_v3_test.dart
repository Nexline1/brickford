// T-084 Plan v3 on the Flutter side: maths resumes at Monty Hall on Mon 30 Nov 2026, 5-29 Nov owe no
// maths, every v3 day carries at least 150 minutes of lecture video, and the plan's length comes from
// the gate sum. Day-by-day parity with app.js is tools/verify-app.js; this is the engine on its own.
import 'dart:convert';
import 'dart:io';

import 'package:app/engine/dates.dart';
import 'package:app/engine/engine.dart';
import 'package:app/state/app_model.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<AppModel> model({String today = '2026-11-29'}) async {
  SharedPreferences.setMockInitialValues({});
  final data = await AppModel.loadData(rootBundle);
  return AppModel(data, await SharedPreferences.getInstance(), today: () => today);
}

List<String> keys(Engine e, String iso, String track) =>
    [for (final it in e.scheduledFor(iso)) if (!it.pseudo && it.track == track) it.key];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('maths resumes at Monty Hall on 30 Nov; 5-29 Nov owe no maths, their other lectures unchanged', () async {
    final e = (await model()).engine;
    expect(Engine.PLAN_V3_FROM, '2026-11-30');
    // T-090: the restart moved Plan v3's first packed day to Fri 18 Dec; its maths still opens at Monty Hall (T-093: Sun 3 Jan).
    expect(keys(e, '2027-01-03', 'Theory').first, 'math130.0.5');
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

  test('T-090 / T-093: 30 Nov-2 Jan is paused (nothing scheduled, not rest), the plan restarts Sun 3 Jan, nothing dropped, last lecture computed', () async {
    final e = (await model()).engine;
    expect(Engine.V3_START, '2027-01-03');
    final p = e.planV3();
    expect(p.start, e.studyIndex('2027-01-03'));
    expect(p.cut, e.studyIndex('2026-11-30'));
    for (var iso = '2026-11-30'; iso.compareTo('2027-01-03') < 0; iso = addDaysISO(iso, 1)) {
      expect(e.scheduledFor(iso), isEmpty, reason: iso);
      expect(e.isPaused(iso), isTrue, reason: iso);
      if (!e.isRestDay(iso)) expect(e.dayStatus(iso), isNot('rest'), reason: iso);   // the clock is 29 Nov: upcoming, never rest
    }
    expect(e.isPaused('2027-01-03'), isFalse);
    expect([for (final it in e.scheduledFor('2027-01-03')) it.key], ['math130.0.5', 'cs100.0.6', 'spch100.4.5']);
    // Every line's lectures are packed, each once: the rows from start to last hold exactly the lines.
    final packed = <String>{};
    for (var d = p.start; d <= p.last; d++) {
      for (final it in e.scheduledFor(e.dateForStudy(d))) {
        if (!it.pseudo) packed.add(it.key);
      }
    }
    final lines = {for (final t in Engine.V3_TRACKS) ...p.lines[t]!.map((x) => x.k)};
    expect(packed, lines);
    expect(packed.contains('cs100.0.5'), isFalse); // T-093: watched, shown on Sat 2 Jan instead
    expect(e.planProgress().of, 668);
    expect(e.planProgress().last, e.dateForStudy(p.last));
  });

  test('T-093: Unit Tests shows on Sat 2 Jan only when it is watched, and that day stays a rest day', () async {
    final m = await model();
    final e = m.engine;
    expect(e.carriedOn('2027-01-02'), isNull);
    (e.S['lessons'] as Map)['cs100.0.5'] = {'done': true, 'doneAt': '2026-12-08'};
    expect(e.carriedOn('2027-01-02')!.key, 'cs100.0.5');
    expect(e.schedDone(e.carriedOn('2027-01-02')!), isTrue);
    expect(e.carriedOn('2027-01-09'), isNull);
    expect(e.dayStatus('2027-01-02'), 'rest');
    expect(e.scheduledFor('2027-01-02'), isEmpty);
  });

  // verify-app compares this with the website, but its run stops before that block (an older timeout), so it is held here too.
  test('T-093: a date frozen in the pause is not trusted: on Sun 3 Jan Monty Hall is due that day, not late', () async {
    final e = (await model(today: '2027-01-03')).engine;
    e.S['studyDays'] = ['2026-11-27'];
    (e.S['lessons'] as Map)['math130.0.5'] = {'scheduledFor': '2026-12-01'};
    final mh = e.owedList().firstWhere((o) => o.k == 'math130.0.5');
    expect((mh.due, mh.late), ('2027-01-03', 0));
    expect(e.owedList().where((o) => o.due.compareTo('2026-11-30') >= 0 && o.due.compareTo('2027-01-03') < 0), isEmpty);
  });

  // The owner blocked every further reset on 1 Jan 2027: the phone app's constants are held to the same lock.
  test('T-093: the plan constants are as locked (tools/plan-lock.json)', () async {
    final e = (await model()).engine;
    final lock = jsonDecode(File('../tools/plan-lock.json').readAsStringSync())['plan'] as Map;
    expect({
      'START_DATE': e.START_DATE, 'PLAN_V2_FROM': Engine.PLAN_V2_FROM, 'V3_MATH_FROM': Engine.V3_MATH_FROM, 'PLAN_V3_FROM': Engine.PLAN_V3_FROM,
      'V3_START': Engine.V3_START, 'CARRIED': '${Engine.CARRIED.date} ${Engine.CARRIED.key}', 'PLAN_DAYS': e.planDays(),
      'FINAL_DAY': e.dateForStudy(e.planDays() - 1), 'LAST_LECTURE': e.planProgress().last, 'LECTURES': e.planProgress().of,
    }, {for (final k in ['START_DATE', 'PLAN_V2_FROM', 'V3_MATH_FROM', 'PLAN_V3_FROM', 'V3_START', 'CARRIED', 'PLAN_DAYS', 'FINAL_DAY', 'LAST_LECTURE', 'LECTURES']) k: lock[k]});
  });

  test('the plan is 730 study days from the gate sum; with no gate passed Gate 5 lands on the baseline', () async {
    final e = (await model()).engine;
    expect(e.planDays(), 730);
    expect(e.dateForStudy(e.planDays() - 1), '2029-02-13');
    expect(e.gatePlan().last.target, e.addStudyDays(e.START_DATE, e.planDays()));
  });
}
