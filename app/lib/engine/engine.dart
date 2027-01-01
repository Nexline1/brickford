// The Brickford engine: a 1:1 port of the date, schedule, quiz-gate, streak,
// revision-week and Monk functions in platform/js/app.js.
//
// PORTED, NOT REDESIGNED. Every function keeps its JS name and its JS body,
// line for line where Dart allows, including the guards and the odd corners
// (the `|| 50` for a lesson with no minutes, the strict `<` against
// QUIZ_GATE_FROM, the -1 a rest day indexes to). Where Dart and JS differ the
// port reproduces JS: integer division is FLOOR division (Dart's ~/ truncates
// toward zero, Math.floor does not, and todayTurn divides a negative), and
// `x || y` is JS truthiness (see [truthy]).
//
// tools/verify-app.js runs this engine (tool/engine_dump.dart) and app.js over
// every date of the plan and a set of state fixtures and fails on the first
// disagreement, so a change here that is not also a change there cannot ship.
//
// CLAUDE.md rules this file must keep, as app.js does:
//   - START_DATE comes from the data (meta.json), never from here.
//   - REST_DOW is the only rest-day constant; everything else derives from it.
//   - the streak is derived from S.studyDays, never stored; it stops at
//     S.settings.streakFrom; bestStreak ignores streakFrom.
// ignore_for_file: non_constant_identifier_names, constant_identifier_names
library;

import 'dart:convert';

import 'dates.dart';
import 'lecture_practice.dart';

/// JS truthiness, for porting `a || b`, `!!a` and `if (a)` faithfully.
bool truthy(Object? v) {
  if (v == null || v == false) return false;
  if (v is num) return v != 0 && !v.isNaN;
  if (v is String) return v.isNotEmpty;
  return true;
}

/// Math.floor(a / b).
int fdiv(num a, num b) => (a / b).floor();

T? _at<T>(List<T> list, int i) => i >= 0 && i < list.length ? list[i] : null;

Map<String, dynamic> _map(Object? v) => v is Map ? v.cast<String, dynamic>() : <String, dynamic>{};

// ---------- data ----------

/// app/assets/data/*.json, as written by tools/export-data.js.
class BrickfordData {
  BrickfordData({
    required this.startDate,
    required this.identity,
    required this.courses,
    required this.summaries,
    required this.quizKeys,
    required this.quizzes,
    required this.psets,
    required this.labs,
    this.niches = const [],
    this.electives = const [],
    required this.gates,
    required this.diagnostics,
    required this.weekPlan,
    required this.drills,
    required this.speechCourseIds,
    this.prereq = const {},
    this.practice = const {},
    this.checkpoints = const [],
  });

  /// DAR.START_DATE.
  final String startDate;
  final Map<String, dynamic> identity;
  final List<Map<String, dynamic>> courses;
  /// summaries.json: read when a lecture opens, not at startup (it is 1.9 MB),
  /// so empty until [summariesLoaded]. The quiz gate never waits on it: it
  /// asks [quizKeys].
  Map<String, dynamic> summaries;
  bool summariesLoaded = false;

  /// quiz-keys.json: the lectures whose summary carries checks (app.js
  /// lessonQuiz(k) != null), exported from the same data.
  final Set<String> quizKeys;
  final Map<String, dynamic> quizzes;
  final List<Map<String, dynamic>> psets;
  final List<Map<String, dynamic>> labs;

  /// DAR.NICHES: the earning offers the Treasury locks one of.
  final List<Map<String, dynamic>> niches;
  final List<Map<String, dynamic>> electives;
  final List<Map<String, dynamic>> gates;
  final List<Map<String, dynamic>> diagnostics;
  final List<Map<String, dynamic>> weekPlan;
  final Map<String, dynamic> drills;
  final List<String> speechCourseIds;

  /// prereq.json, DAR.PREREQ (T-067): per lesson key, { needs: [key, …], level }.
  final Map<String, dynamic> prereq;

  /// practice.json, DAR.PRACTICE (T-067 step 3): per lesson key, the practice items under its quiz.
  final Map<String, dynamic> practice;

  /// checkpoints.json, DAR.CHECKPOINTS (T-069): the three near checkpoints, each { id, date, title, items }.
  final List<Map<String, dynamic>> checkpoints;

  /// What startup reads.
  static const files = [
    'meta.json', 'courses.json', 'quiz-keys.json', 'quizzes.json', 'workshop.json', 'gates.json', 'storytelling.json',
    'prereq.json', 'practice.json', 'checkpoints.json',
  ];

  /// Read later, on first need.
  static const lazyFiles = ['summaries.json'];

  /// From the decoded text of [files] (and [lazyFiles], when given), keyed by file name.
  factory BrickfordData.fromText(Map<String, String> text) {
    Map<String, dynamic> obj(String f) => _map(jsonDecode(text[f]!));
    List<Map<String, dynamic>> list(Object? v) => (v as List).map((e) => _map(e)).toList();
    final meta = obj('meta.json'), work = obj('workshop.json'), gates = obj('gates.json'), story = obj('storytelling.json');
    return BrickfordData(
      startDate: meta['START_DATE'] as String,
      identity: _map(meta['IDENTITY']),
      courses: list(jsonDecode(text['courses.json']!)),
      summaries: text['summaries.json'] != null ? obj('summaries.json') : <String, dynamic>{},
      quizKeys: (jsonDecode(text['quiz-keys.json']!) as List).cast<String>().toSet(),
      quizzes: obj('quizzes.json'),
      psets: list(work['PSETS']),
      labs: list(work['LABS']),
      niches: list(work['NICHES'] ?? const []),
      electives: list(work['ELECTIVES'] ?? const []),
      gates: list(gates['GATES']),
      diagnostics: list(gates['DIAGNOSTICS']),
      weekPlan: list(gates['WEEK_PLAN']),
      drills: _map(story['DRILLS']),
      speechCourseIds: (story['courses'] as List).cast<String>(),
      prereq: text['prereq.json'] != null ? obj('prereq.json') : const {},
      practice: text['practice.json'] != null ? obj('practice.json') : const {},
      checkpoints: text['checkpoints.json'] != null ? list(jsonDecode(text['checkpoints.json']!)) : const [],
    )..summariesLoaded = text['summaries.json'] != null;
  }

  Map<String, dynamic>? course(String id) {
    for (final c in courses) {
      if (c['id'] == id) return c;
    }
    return null;
  }
}

/// One entry of flatLessons(cid): { cid, ui, li, l, code }.
class FlatLesson {
  const FlatLesson(this.cid, this.ui, this.li, this.l, this.code);
  final String cid;
  final int ui, li;
  final Map<String, dynamic> l;
  final String? code;
  String get key => lessonKey(cid, ui, li);
}

/// A window of packWindows: { idxs, dayN?, spanN? }.
class Window {
  const Window(this.idxs, [this.dayN, this.spanN]);
  final List<int> idxs;
  final int? dayN, spanN;
}

/// One item of scheduledFor(iso). A real lecture carries cid/ui/li/l/code; a
/// pseudo block (Psets, Project, Frontier) carries short/t/href instead.
class SchedItem {
  SchedItem.lesson(this.track, FlatLesson f, this.dayN, this.spanN)
      : pseudo = false, cid = f.cid, ui = f.ui, li = f.li, l = f.l, code = f.code, short = null, t = null, href = null;
  SchedItem.pseudo(this.track, String this.short, String this.t, String this.href)
      : pseudo = true, cid = null, ui = null, li = null, l = null, code = null, dayN = null, spanN = null;
  final String track;
  final bool pseudo;
  final String? cid, code, short, t, href;
  final int? ui, li, dayN, spanN;
  final Map<String, dynamic>? l;
  String get key => pseudo ? '~$short' : lessonKey(cid!, ui!, li!);
  String get title => pseudo ? t! : (l!['t'] as String? ?? '');
}

/// One row of the owed banner (T-079, app.js owedList): the lecture, its due date and how many study days late.
class OwedEntry {
  const OwedEntry(this.k, this.it, this.title, this.due, this.late);
  final String k, title, due;
  final SchedItem it;
  final int late;
  /// "today", "1 day late" or "N days late" (app.js owedLabel).
  String get label => late > 1 ? '$late days late' : late == 1 ? '1 day late' : 'today';
}

/// The dashboard's one next action (app.js nextAction), without the HTML.
class NextAction {
  const NextAction(this.kind,
      {this.cid, this.ui, this.li, this.title = '', this.code = '', this.workAhead = false, this.seen = false});
  /// lecture | quiz | recall | resume | rest | none
  final String kind;
  final String? cid;
  final int? ui, li;
  final String title, code;
  final bool workAhead;
  /// For a quiz action: the lecture is watched, so its quiz is what is left ("Quiz:"), else "Watch: …, then its quiz".
  final bool seen;
  bool get opensLesson => cid != null;
}

String lessonKey(String cid, int u, int i) => '$cid.$u.$i';

// ---------- state ----------

/// app.js DEFAULT, fresh each call.
Map<String, dynamic> defaultState() => {
      'v': 1,
      'lessons': <String, dynamic>{},
      'problems': <String, dynamic>{},
      'quizAttempts': <String, dynamic>{},
      'quizMisses': <String, dynamic>{},
      'diag': <String, dynamic>{},
      'gates': <String, dynamic>{},
      'studyDays': <dynamic>[],
      'weeks': <dynamic>[],
      'labs': <String, dynamic>{},
      'psets': <String, dynamic>{},
      'electives': <String, dynamic>{},
      'treasury': <String, dynamic>{'offer': '', 'clients': <dynamic>[], 'entries': <dynamic>[], 'niche': ''},
      'reps': <String, dynamic>{'bank': <dynamic>[], 'story': <dynamic>[], 'humor': <dynamic>[], 'review': <dynamic>[]},
      'settings': <String, dynamic>{
        'lastBackup': null, 'dailyStart': '08:00', 'streakFrom': null, 'lastSyncAt': null, 'syncError': null,
      },
    };

/// app.js's load: DEFAULT under what was stored, the nested objects merged the
/// same way, S.review and S.monk created when missing.
Map<String, dynamic> normalizeState(Map<String, dynamic>? stored) {
  final d = defaultState();
  final s = <String, dynamic>{...d, ...?stored};
  s['treasury'] = {...d['treasury'] as Map<String, dynamic>, ..._map(s['treasury'])};
  s['reps'] = {...d['reps'] as Map<String, dynamic>, ..._map(s['reps'])};
  s['settings'] = {...d['settings'] as Map<String, dynamic>, ..._map(s['settings'])};
  s['review'] = s['review'] is Map ? _map(s['review']) : <String, dynamic>{};
  // T-067 step 3: practice answers, S.practice[lessonKey][itemId] (app.js load: an object, or {}).
  s['practice'] = s['practice'] is Map ? _map(s['practice']) : <String, dynamic>{};
  // T-069: checkpoint ticks, S.checkpoints[checkpointId][itemId] = {done, at} (app.js load: an object, or {}).
  s['checkpoints'] = s['checkpoints'] is Map ? _map(s['checkpoints']) : <String, dynamic>{};
  if (s['monk'] is! Map) s['monk'] = <String, dynamic>{};
  for (final k in ['lessons', 'problems', 'labs', 'psets']) {
    s[k] = _map(s[k]);
  }
  if (s['studyDays'] is! List) s['studyDays'] = <dynamic>[];
  // app.js adds these after load (S.ledger = S.ledger || [] and so on); they
  // are what the sync payload and mergeState read.
  for (final k in ['concepts', 'foreignLedgers']) {
    s[k] = s[k] is Map ? _map(s[k]) : <String, dynamic>{};
  }
  for (final k in ['ledger', 'anchors']) {
    if (s[k] is! List) s[k] = <dynamic>[];
  }
  return s;
}

// ---------- the engine ----------

class Engine {
  Engine(this.D, Map<String, dynamic>? state, {String Function()? today})
      : S = normalizeState(state),
        todayISO = today ?? (() => localISO(DateTime.now()));

  final BrickfordData D;
  Map<String, dynamic> S;
  final String Function() todayISO;

  String get START_DATE => D.startDate;
  Map<String, dynamic> get lessons => S['lessons'] as Map<String, dynamic>;
  Map<String, dynamic> get settings => S['settings'] as Map<String, dynamic>;
  List<String> get studyDays => (S['studyDays'] as List).whereType<String>().toList();

  // ---------- the memo (T-064 perf) ----------
  // scheduledFor, backlogCount, streak, bestStreak, dayStatus and firstOwed are pure functions of S, the
  // date and the data, and the screens ask for them on every build (Home, the Calendar's 35 cells, Profile).
  // The app (AppModel) switches [memoize] on and calls [touch] whenever S may have changed; the answers are
  // kept until then, and dropped when the date rolls over. Off by default, so a bare Engine (the parity
  // harness, tests that edit S directly) computes every call afresh exactly as before. The memo never
  // answers while [planOnly] is set: that flag changes what scheduledFor means.
  bool memoize = false;
  int _rev = 0;

  /// The state revision: bumped by [touch].
  int get rev => _rev;

  /// S changed (or may have): every memoised answer is stale.
  void touch() => _rev++;

  int _memoRev = -1;
  String _memoToday = '';
  final Map<String, List<SchedItem>> _schedMemo = {};
  final Map<String, String> _statusMemo = {};
  int? _streakMemo, _bestMemo, _backlogMemo;
  ({SchedItem? v})? _owedMemo;
  List<OwedEntry>? _owedListMemo;

  /// True when answers may be kept; clears them first when S or the date moved on since they were made.
  bool _memoLive() {
    if (!memoize || planOnly) return false;
    final t = todayISO();
    if (_memoRev != _rev || _memoToday != t) {
      _schedMemo.clear();
      _statusMemo.clear();
      _streakMemo = _bestMemo = _backlogMemo = null;
      _owedMemo = null;
      _owedListMemo = null;
      _memoRev = _rev;
      _memoToday = t;
    }
    return true;
  }

  // ---------- six days a week ----------
  static const int REST_DOW = 6; // 0 = Sunday … 6 = Saturday
  bool isRestDay(String iso) => dowOf(iso) == REST_DOW;
  int? _restK;
  int restOffset() => _restK ??= (REST_DOW - dowOf(START_DATE) + 7) % 7;
  int restsWithin(int n) {
    final k = restOffset();
    return n > k ? fdiv(n - k - 1, 7) + 1 : 0;
  }

  int studyIndex(String iso) {
    if (lt(iso, START_DATE) || isRestDay(iso)) return -1;
    final n = daysBetween(START_DATE, iso);
    return n - restsWithin(n);
  }

  String dateForStudy(int i) {
    final k = restOffset();
    if (i < k) return addDaysISO(START_DATE, i);
    final j = i - k;
    return addDaysISO(START_DATE, k + 1 + fdiv(j, 6) * 7 + (j % 6));
  }

  // ---- the speech calendar ----
  static const int SPEECH_OFF_DOW = 5; // Friday
  int? _friK;
  int speechOffset() {
    if (_friK == null) {
      var i = 0;
      while (i < 7 && dowOf(dateForStudy(i)) != SPEECH_OFF_DOW) {
        i++;
      }
      _friK = i;
    }
    return _friK!;
  }

  int speechOffsWithin(int d) {
    final k = speechOffset();
    return d > k ? fdiv(d - k - 1, STUDY_WEEK) + 1 : 0;
  }

  int speechSlot(String iso) {
    final d = studyIndex(iso);
    if (d < 0 || dowOf(iso) == SPEECH_OFF_DOW) return -1;
    return d - speechOffsWithin(d);
  }

  String addStudyDays(String iso, int n) {
    final base = studyIndex(iso);
    if (base < 0) {
      var cur = lt(iso, START_DATE) ? START_DATE : addDaysISO(iso, 1);
      while (isRestDay(cur)) {
        cur = addDaysISO(cur, 1);
      }
      return dateForStudy(studyIndex(cur) + n);
    }
    return dateForStudy(base + n);
  }

  int studyToday() => studyIndex(todayISO());

  /// T-063: the slot windowing treats as "today" (the last study day on a rest day).
  int studyAnchor() {
    final i = studyToday();
    return i >= 0 || lt(todayISO(), START_DATE) ? i : studyIndex(prevStudyDay(todayISO()));
  }

  /// T-066: the same for Publish. speechSlot(today) is -1 on a Friday (the rep day) and a Saturday, which
  /// re-anchored every past Storytelling day to the first unwatched lecture. This is the slot of the last
  /// speech day on or before today; -1 before the start. Windowing only: a Friday still schedules nothing.
  int speechAnchor() {
    final t = todayISO();
    if (lt(t, START_DATE)) return -1;
    var c = t;
    for (var i = 0; i < 7; i++, c = addDaysISO(c, -1)) {
      final s = speechSlot(c);
      if (s >= 0) return s;
    }
    return -1;
  }

  String nextStudyDay(String iso) {
    var cur = addDaysISO(iso, 1);
    for (var guard = 0; guard < 14 && isRestDay(cur); guard++) {
      cur = addDaysISO(cur, 1);
    }
    return cur;
  }

  static const int STUDY_WEEK = 6;
  int weekNumber() {
    final i = studyToday();
    final prev = studyIndex(prevStudyDay(todayISO()));
    final eff = i >= 0 ? i : (prev > 0 ? prev : 0);
    final w = fdiv(eff, STUDY_WEEK) + 1;
    return w < 1 ? 1 : w;
  }

  String prevStudyDay(String iso) {
    var cur = addDaysISO(iso, -1);
    for (var guard = 0; guard < 14 && (isRestDay(cur) || lt(cur, START_DATE)); guard++) {
      if (lt(cur, START_DATE)) return START_DATE;
      cur = addDaysISO(cur, -1);
    }
    return cur;
  }

  // ---------- the streak ----------
  int streak() {
    if (_memoLive()) return _streakMemo ??= _streak();
    return _streak();
  }

  int _streak() {
    final set = studyDays.toSet();
    final floor = truthy(settings['streakFrom']) ? settings['streakFrom'] as String : '';
    var n = 0;
    var cur = todayISO();
    if (!set.contains(cur)) cur = addDaysISO(cur, -1);
    for (var guard = 0; guard < 4000; guard++) {
      if (lt(cur, floor)) break;
      if (isRestDay(cur)) {
        cur = addDaysISO(cur, -1);
        continue;
      }
      if (!set.contains(cur)) break;
      n++;
      cur = addDaysISO(cur, -1);
    }
    return n;
  }

  int bestStreak() {
    if (_memoLive()) return _bestMemo ??= _bestStreak();
    return _bestStreak();
  }

  int _bestStreak() {
    final days = studyDays..sort();
    var best = 0, run = 0;
    String? prev;
    for (final d in days) {
      if (prev != null) {
        var gap = addDaysISO(prev, 1);
        while (lt(gap, d) && isRestDay(gap)) {
          gap = addDaysISO(gap, 1);
        }
        run = gap == d ? run : 0;
      }
      run++;
      if (run > best) best = run;
      prev = d;
    }
    return best;
  }

  // ---------- the fixed syllabus ----------
  final Map<String, List<FlatLesson>> _flatCache = {};
  List<FlatLesson> flatLessons(String cid) {
    return _flatCache.putIfAbsent(cid, () {
      final c = D.course(cid);
      if (c == null) throw StateError('flatLessons: no course $cid');
      final out = <FlatLesson>[];
      final units = (c['units'] as List?) ?? const [];
      for (var ui = 0; ui < units.length; ui++) {
        final ls = (units[ui]['lessons'] as List);
        for (var li = 0; li < ls.length; li++) {
          out.add(FlatLesson(cid, ui, li, _map(ls[li]), c['code'] as String?));
        }
      }
      return out;
    });
  }

  static double EFFORT(num m) => m * 1.8 + 4;
  static const int THEORY_BUDGET = 120, BUILD_BUDGET = 90;
  static const int SPEECH_BUDGET = 40;
  static num _min(Map<String, dynamic> l) => truthy(l['min']) ? l['min'] as num : 50;

  List<Window> packWindows(List<FlatLesson> flat, int from, num budget) {
    final out = <Window>[];
    var i = from;
    while (i < flat.length) {
      final e = EFFORT(_min(flat[i].l));
      if (e > budget * 1.15) {
        final n = (e / budget).ceil();
        for (var k = 1; k <= n; k++) {
          out.add(Window([i], k, n));
        }
        i++;
      } else {
        double eff = 0;
        var j = i;
        while (j < flat.length) {
          final ej = EFFORT(_min(flat[j].l));
          if (ej > budget * 1.15) break;
          if (j > i && eff + ej > budget * 1.05) break;
          eff += ej;
          j++;
        }
        out.add(Window([for (var k = i; k < j; k++) k]));
        i = j;
      }
    }
    return out;
  }

  final Map<String, List<Window>> _winCache = {};
  List<Window> fixedWindows(String key, List<FlatLesson> flat, num budget) =>
      _winCache.putIfAbsent(key, () => packWindows(flat, 0, budget));

  int firstUnfinished(List<FlatLesson> flat) {
    for (var i = 0; i < flat.length; i++) {
      if (!truthy(_map(lessons[flat[i].key])['done'])) return i;
    }
    return flat.length;
  }

  bool planOnly = false;

  Window? windowFor(String key, List<FlatLesson> flat, num budget, int slot, int todaySlot) {
    final fixed = fixedWindows(key, flat, budget);
    if (planOnly) return _at(fixed, slot);
    if (todaySlot < 0 && firstUnfinished(flat) == 0) return _at(fixed, slot);
    if (slot <= todaySlot) return _at(fixed, slot);
    final fu = firstUnfinished(flat);
    final nextFixedStart = todaySlot + 1 < fixed.length ? fixed[todaySlot + 1].idxs[0] : flat.length;
    if (fu <= nextFixedStart) return _at(fixed, slot);
    final dyn = packWindows(flat, fu, budget);
    return _at(dyn, slot - todaySlot - 1);
  }

  static const THEORY_ROT = ['math110', 'math120', 'math130'];
  static const SPEECH_COURSES = ['spch100', 'spch110'];
  static const int P2_DAY = 182;

  List<SchedItem> scheduledFor(String iso) {
    if (!_memoLive()) return _scheduledFor(iso);
    // A copy each time: callers own the list they get, as they did before the memo.
    return [...(_schedMemo[iso] ??= _scheduledFor(iso))];
  }

  List<SchedItem> _scheduledFor(String iso) {
    final d = studyIndex(iso);
    if (d < 0) return [];
    // T-084: from PLAN_V3_FROM on, Plan v3. Before it v1/v2 run unchanged (T-067: v2 from its cutover), except
    // that the maths (Theory) items of V3_MATH_FROM..PLAN_V3_FROM are dropped (app.js scheduledFor).
    // T-090: PLAN_V3_FROM..V3_START is paused: nothing scheduled, nothing owed, not rest (app.js scheduledFor).
    if (isPaused(iso)) return [];
    if (ge(iso, PLAN_V3_FROM)) return scheduledV3(iso, d);
    final items = ge(iso, PLAN_V2_FROM) ? scheduledV2(iso, d) : scheduledV1(iso);
    return ge(iso, V3_MATH_FROM) ? items.where((it) => !v3Dropped(iso, it.track)).toList() : items;
  }

  List<SchedItem> scheduledV1(String iso) {
    final d = studyIndex(iso);
    if (d < 0) return [];
    final items = <SchedItem>[];

    // ---- Theory ----
    final dT = studyAnchor();
    final rotIdx = d % 3, rot = THEORY_ROT[rotIdx];
    final rotFlat = flatLessons(rot);
    final turn = fdiv(d, 3);
    final todayTurn = dT < 0 ? -1 : fdiv(dT - rotIdx, 3);
    final tw = windowFor('t:$rot', rotFlat, THEORY_BUDGET, turn, todayTurn);
    var theoryAdded = false;
    if (tw != null) {
      for (final k in tw.idxs) {
        items.add(SchedItem.lesson('Theory', rotFlat[k], tw.dayN, tw.spanN));
      }
      theoryAdded = tw.idxs.isNotEmpty;
    }
    if (!theoryAdded && d >= P2_DAY) {
      const chain = [['math210', 1], ['sys250', 2], ['ai310', 2], ['res400', 3]];
      var off = d - P2_DAY;
      for (final c in chain) {
        final cid = c[0] as String, span = c[1] as int;
        final flat = flatLessons(cid);
        final len = flat.length * span;
        if (off < len) {
          items.add(SchedItem.lesson('Theory', flat[fdiv(off, span)], (off % span) + 1, span));
          theoryAdded = true;
          break;
        }
        off -= len;
      }
      final physFlat = flatLessons('phys100');
      final pIdx = fdiv(d - P2_DAY, 4);
      if ((d - P2_DAY) % 4 == 0 && pIdx >= 0 && pIdx < physFlat.length) {
        items.add(SchedItem.lesson('Theory', physFlat[pIdx], 1, 1));
      }
    }
    if (!theoryAdded) {
      items.add(d < P2_DAY
          ? SchedItem.pseudo('Theory', 'Psets',
              'Problem sets & exam prep — MIT psets, Stat 110 practice, checkpoint exams', '#/workshop')
          : SchedItem.pseudo('Theory', 'Frontier',
              'Frontier study on your fork — new papers, ARENA, outside courses', '#/electives'));
    }

    // ---- Build ----
    // T-067: the second-pass unit (lessons with an `alias`) is Plan v2's; the v1 spine is the lessons it had.
    final spineFlat = [...flatLessons('ai200').where((f) => !truthy(f.l['alias'])), ...flatLessons('ai210')];
    final bw = windowFor('b:spine', spineFlat, BUILD_BUDGET, d, dT < 0 ? -1 : dT);
    var buildAdded = false;
    if (bw != null) {
      for (final k in bw.idxs) {
        items.add(SchedItem.lesson('Build', spineFlat[k], bw.dayN, bw.spanN));
      }
      buildAdded = bw.idxs.isNotEmpty;
    }
    if (!buildAdded) {
      if (d < P2_DAY) {
        items.add(SchedItem.pseudo('Build', 'Project',
            'Original project block — your GPT on your corpus, nanoGPT depth, labs (see week focus)', '#/workshop'));
      } else {
        final papers = flatLessons('ai300');
        final pi = fdiv(d - P2_DAY, 21);
        if (pi < papers.length) {
          items.add(SchedItem.lesson('Build', papers[pi], ((d - P2_DAY) % 21) + 1, 21));
        } else {
          items.add(SchedItem.pseudo('Build', 'Frontier',
              'Frontier build — ship on your fork: labs, open source, product', '#/workshop'));
        }
      }
    }

    publishFor(iso, items);
    return items;
  }

  /// The Publish block, the same under v1 and v2.
  void publishFor(String iso, List<SchedItem> items) {
    final sd = speechSlot(iso);
    final speechFlat = <FlatLesson>[
      for (final cid in SPEECH_COURSES.where((cid) => D.course(cid) != null)) ...flatLessons(cid),
    ];
    if (speechFlat.isNotEmpty) {
      if (sd >= 0) {
        final sToday = speechAnchor();
        final sw = windowFor('s:speech', speechFlat, SPEECH_BUDGET, sd, sToday);
        if (sw != null) {
          for (final k in sw.idxs) {
            items.add(SchedItem.lesson('Publish', speechFlat[k], sw.dayN, sw.spanN));
          }
        }
      }
    }
  }

  // ---------- Plan v2 (T-067): app.js planV2, ported line for line ----------
  static const PLAN_V2_FROM = '2026-11-22';
  static const int V2_MATH = 90, V2_AI = 60;
  static const V2_MATH_CORE = ['math110', 'math120', 'math130', 'phys100', 'math210', 'math140'];
  static const V2_MATH_ADDS = ['math160', 'phys300', 'math150', 'phys200'];
  static const V2_AI_COURSES = ['cs100', 'ai200', 'ai210', 'ai300', 'sys250', 'ai310', 'res400', 'cs150', 'cs110'];
  static final V2_BUILD_KEPT = RegExp(r'^ai200\.(0\.\d+|1\.[0-4])$');
  static const V2_WATCHED = ['ai200.0.0', 'ai200.0.1', 'ai200.0.2', 'ai200.0.3', 'ai200.1.0', 'ai200.1.1', 'ai200.1.2', 'ai200.1.3', 'ai200.1.4'];
  static bool v2Schedulable(Map<String, dynamic> l) =>
      !truthy(l['optional']) && (truthy(l['v']) || truthy(l['read']) || truthy(l['paper']));

  PlanV2? _v2;
  PlanV2 planV2() {
    if (_v2 != null) return _v2!;
    List<String> needs(String k) => [for (final n in (_map(D.prereq[k])['needs'] as List? ?? const [])) n as String];
    var cut = studyIndex(PLAN_V2_FROM);
    if (cut < 0) cut = studyIndex(addStudyDays(PLAN_V2_FROM, 0));
    final doneDay = <String, int>{}, done = <String>{};
    final was = planOnly;
    planOnly = true;
    try {
      for (var d = 0; d < cut; d++) {
        for (final it in scheduledV1(dateForStudy(d))) {
          if (it.pseudo || it.cid == null) continue;
          final k = it.key;
          if (it.track == 'Build' && !V2_BUILD_KEPT.hasMatch(k)) continue;
          done.add(k);
          doneDay[k] = -1;
        }
      }
    } finally {
      planOnly = was;
    }
    for (final k in V2_WATCHED) {
      done.add(k);
      doneDay[k] = -1;
    }
    final Q = <String, List<FlatLesson>>{};
    for (final cid in [...V2_MATH_CORE, ...V2_MATH_ADDS, ...V2_AI_COURSES]) {
      Q[cid] = D.course(cid) == null ? <FlatLesson>[] : flatLessons(cid).where((f) => v2Schedulable(f.l) && !done.contains(f.key)).toList();
    }
    var sameDay = <String>{};
    bool ready(FlatLesson e, int day) => needs(e.key).every((n) {
          final dd = doneDay[n];
          return (dd != null && dd < day) || (dd == day && sameDay.contains(n));
        });
    final span = <String, V2Part?>{'MATH': null, 'AI': null, 'FRI': null};
    void remove(FlatLesson e) => Q[e.cid]!.remove(e);
    List<V2Part> take(String lane, num budget, FlatLesson first, int day, FlatLesson? Function() next) {
      final e = EFFORT(_min(first.l));
      remove(first);
      if (e > budget * 1.15) {
        final n = (e / budget).ceil();
        span[lane] = V2Part(first, 1, n);
        return [V2Part(first, 1, n)];
      }
      final got = [V2Part(first)];
      var eff = e;
      doneDay[first.key] = day;
      sameDay.add(first.key);
      for (;;) {
        final nx = next();
        if (nx == null || !ready(nx, day)) break;
        final ej = EFFORT(_min(nx.l));
        if (ej > budget * 1.15 || eff + ej > budget * 1.05) break;
        remove(nx);
        eff += ej;
        got.add(V2Part(nx));
        doneDay[nx.key] = day;
        sameDay.add(nx.key);
      }
      return got;
    }

    List<V2Part> cont(String lane, int day) {
      final s = span[lane]!;
      final k = s.k! + 1;
      final it = V2Part(s.e, k, s.n);
      if (k >= s.n!) {
        doneDay[s.e.key] = day;
        span[lane] = null;
      } else {
        span[lane] = V2Part(s.e, k, s.n);
      }
      return [it];
    }

    var rot = 0;
    var altMath = 'phys200', altAI = 'cs150';
    const pair = ['math150', 'phys200'];
    final mathAll = [...V2_MATH_CORE, ...V2_MATH_ADDS];
    List<FlatLesson> aiMain() => [
          ...Q['cs100']!.where((e) => e.ui <= 1),
          ...Q['ai200']!.where((e) => e.ui == 3),
          ...Q['ai200']!.where((e) => e.ui == 1),
          ...Q['ai300']!,
          ...(altAI == 'cs150' ? [...Q['ai210']!, ...Q['cs150']!] : [...Q['cs150']!, ...Q['ai210']!]),
          ...Q['sys250']!,
          ...Q['ai310']!,
          ...Q['res400']!,
        ];
    List<FlatLesson> aiFriday() => [...Q['cs100']!.where((e) => e.ui == 2), ...Q['ai200']!.where((e) => e.ui == 2), ...Q['cs110']!];
    final rows = <int, V2Row>{};
    final keys = <String>{};
    var last = planDays() - 1; // T-084: the plan's length from the gate sum
    for (var day = cut; day < planDays(); day++) {
      final iso = dateForStudy(day);
      sameDay = <String>{};
      var math = <V2Part>[];
      if (span['MATH'] != null) {
        math = cont('MATH', day);
      } else {
        for (var t = 0; t < V2_MATH_CORE.length; t++) {
          final c = V2_MATH_CORE[(rot + t) % V2_MATH_CORE.length];
          final nx = _at(Q[c]!, 0);
          if (nx != null && ready(nx, day)) {
            math = take('MATH', V2_MATH, nx, day, () => _at(Q[c]!, 0));
            rot = (rot + t + 1) % V2_MATH_CORE.length;
            break;
          }
        }
        if (math.isEmpty) {
          final order = [...V2_MATH_ADDS.where((c) => !pair.contains(c)), ...(altMath == 'phys200' ? pair : pair.reversed)];
          for (final c in order) {
            final nx = _at(Q[c]!, 0);
            if (nx != null && ready(nx, day)) {
              math = take('MATH', V2_MATH, nx, day, () => _at(Q[c]!, 0));
              if (pair.contains(c)) altMath = c;
              break;
            }
          }
        }
      }
      final mathDone = !mathAll.any((c) => Q[c]!.isNotEmpty) && span['MATH'] == null;
      final aiBudget = mathDone ? V2_MATH + V2_AI : V2_AI;
      List<V2Part>? pick(String lane, List<FlatLesson> list) {
        for (final e in list) {
          if (ready(e, day)) {
            if (e.cid == 'ai210' || e.cid == 'cs150') altAI = e.cid;
            return take(lane, aiBudget, e, day, () {
              final nx = _at(Q[e.cid]!, 0);
              return nx != null && nx.ui == e.ui ? nx : null;
            });
          }
        }
        return null;
      }

      List<V2Part>? main() => span['AI'] != null ? cont('AI', day) : pick('AI', aiMain());
      final List<V2Part> ai;
      if (dowOf(iso) == SPEECH_OFF_DOW) {
        ai = (span['FRI'] != null ? cont('FRI', day) : pick('FRI', aiFriday())) ?? main() ?? [];
      } else {
        ai = main() ?? (span['FRI'] != null ? null : pick('FRI', aiFriday())) ?? [];
      }
      for (final x in [...math, ...ai]) {
        keys.add(x.e.key);
      }
      rows[day] = V2Row(math, ai, mathDone);
      if (!Q.values.any((q) => q.isNotEmpty) && span['MATH'] == null && span['AI'] == null && span['FRI'] == null) {
        last = day;
        break;
      }
    }
    return _v2 = PlanV2(cut, rows, keys, last);
  }

  List<SchedItem> scheduledV2(String iso, int d) {
    final row = planV2().rows[d];
    final items = <SchedItem>[];
    void put(String track, List<V2Part> xs) {
      for (final x in xs) {
        items.add(SchedItem.lesson(track, x.e, x.n != null ? x.k : null, x.n));
      }
    }

    if (row != null && row.math.isNotEmpty) {
      put('Theory', row.math);
    } else if (row == null) {
      items.add(SchedItem.pseudo('Theory', 'Frontier', 'Frontier study on your fork — new papers, ARENA, outside courses', '#/electives'));
    } else if (!row.toAI) {
      items.add(SchedItem.pseudo('Theory', 'Psets', 'Problem sets & exam prep — MIT psets, Stat 110 practice, checkpoint exams', '#/workshop'));
    }
    if (row != null && row.ai.isNotEmpty) {
      put('Build', row.ai);
    } else {
      items.add(SchedItem.pseudo('Build', 'Frontier', 'Frontier build — ship on your fork: labs, open source, product', '#/workshop'));
    }
    publishFor(iso, items);
    return items;
  }

  /// A lecture v1 put before the cutover that v2 schedules again later: not owed on its v1 day.
  bool v2Rescheduled(String iso, String k) => lt(iso, PLAN_V2_FROM) && planV2().keys.contains(k);

  // ---------- Plan v3 (T-084): app.js planV3, ported line for line ----------
  static const PLAN_V3_FROM = '2026-11-30';
  static const V3_MATH_FROM = '2026-11-05';
  // T-090 (owner, 17 Dec 2026): the restart. The lines are built at PLAN_V3_FROM; packing starts at V3_START.
  // T-093 (owner, 1 Jan 2027, reset ten and the last: tools/plan-lock.json): from 18 Dec to Sun 3 Jan.
  static const V3_START = '2027-01-03';
  bool isPaused(String iso) => ge(iso, PLAN_V3_FROM) && lt(iso, V3_START);
  // T-093 (app.js CARRIED): the last lecture watched before the restart, shown ticked on the rest day before it and
  // not packed again. Display only: the calendar reads it through [carriedOn], and nothing else does.
  static const CARRIED = (date: '2027-01-02', key: 'cs100.0.5', track: 'Build');
  SchedItem? carriedOn(String iso) {
    if (iso != CARRIED.date || !truthy((S['lessons'] as Map?)?[CARRIED.key]?['done'])) return null;
    for (final f in flatLessons(CARRIED.key.split('.').first)) {
      if (f.key == CARRIED.key) return SchedItem.lesson(CARRIED.track, f, null, null);
    }
    return null;
  }
  static const int V3_FLOOR = 150, V3_CAP = 180, V3_CEIL = 240, V3_SPAN = 120;
  static const V3_TRACKS = ['Theory', 'Build', 'Publish'];
  static const V3_SHARE = {'Theory': V2_MATH, 'Build': V2_AI, 'Publish': SPEECH_BUDGET};
  bool v3Dropped(String iso, String track) => track == 'Theory' && ge(iso, V3_MATH_FROM) && lt(iso, PLAN_V3_FROM);

  PlanV3? _v3;
  PlanV3 planV3() {
    if (_v3 != null) return _v3!;
    List<String> needs(String k) => [for (final n in (_map(D.prereq[k])['needs'] as List? ?? const [])) n as String];
    final v2 = planV2();
    int idxOf(String iso) {
      final i = studyIndex(iso);
      return i >= 0 ? i : studyIndex(addStudyDays(iso, 0));
    }

    final cut = idxOf(PLAN_V3_FROM), from = idxOf(V3_MATH_FROM), start = idxOf(V3_START);
    final lines = <String, List<V3Entry>>{'Theory': [], 'Build': [], 'Publish': []};
    final seen = <String>{};
    void add(String t, FlatLesson f) {
      final k = f.key;
      if (seen.contains(k) || !v2Schedulable(f.l)) return;
      seen.add(k);
      lines[t]!.add(V3Entry(f, _min(f.l)));
    }

    final was = planOnly;
    planOnly = true;
    try {
      for (var d = from; d < v2.cut; d++) {
        for (final it in scheduledV1(dateForStudy(d))) {
          if (!it.pseudo && it.track == 'Theory') add('Theory', flatLessons(it.cid!).firstWhere((f) => f.ui == it.ui && f.li == it.li));
        }
      }
    } finally {
      planOnly = was;
    }
    final v2days = v2.rows.keys.toList()..sort();
    for (final d in v2days) {
      for (final x in v2.rows[d]!.math) {
        add('Theory', x.e);
      }
    }
    for (final d in v2days) {
      if (d >= cut) {
        for (final x in v2.rows[d]!.ai) {
          add('Build', x.e);
        }
      }
    }
    final speechFlat = <FlatLesson>[
      for (final cid in SPEECH_COURSES.where((cid) => D.course(cid) != null)) ...flatLessons(cid),
    ];
    final sw = speechFlat.isNotEmpty ? _at(fixedWindows('s:speech', speechFlat, SPEECH_BUDGET), speechSlot(PLAN_V3_FROM)) : null;
    if (sw != null) {
      for (final f in speechFlat.sublist(sw.idxs[0])) {
        add('Publish', f);
      }
    }
    // Nothing before a need in its own line: repeatedly the first lecture whose in-line needs are placed.
    for (final t in V3_TRACKS) {
      final inL = {for (final e in lines[t]!) e.k};
      final placed = <String>{}, out = <V3Entry>[], rem = [...lines[t]!];
      while (rem.isNotEmpty) {
        var i = rem.indexWhere((e) => needs(e.k).every((n) => !inL.contains(n) || placed.contains(n)));
        if (i < 0) i = 0;
        final e = rem.removeAt(i);
        placed.add(e.k);
        out.add(e);
      }
      lines[t] = [for (final e in out) if (e.k != CARRIED.key) e]; // T-093: already watched, shown on CARRIED.date
    }
    final home = <String, String>{};
    for (final t in V3_TRACKS) {
      for (final e in lines[t]!) {
        home[e.k] = t;
      }
    }
    final pos = <String, int>{'Theory': 0, 'Build': 0, 'Publish': 0};
    final used = <String, double>{'Theory': 0, 'Build': 0, 'Publish': 0};
    final span = <String, V3Span?>{'Theory': null, 'Build': null, 'Publish': null};
    final doneDay = <String, int>{};
    final rows = <int, V3Row>{};
    var last = start;
    for (var day = start; day < planDays(); day++) {
      final fri = dowOf(dateForStudy(day)) == SPEECH_OFF_DOW;
      final row = V3Row();
      for (final t in V3_TRACKS) {
        final s = span[t];
        if (s == null) continue;
        s.k++;
        row.parts[t]!.add(V2Part(s.e.f, s.k, s.n));
        row.min += s.sh;
        used[t] = used[t]! + s.sh;
        if (s.k >= s.n) {
          doneDay[s.e.k] = day;
          span[t] = null;
        }
      }
      ({int n, double sh}) shareOf(V3Entry e) {
        final n = e.min > V3_SPAN ? (e.min / V3_SPAN).ceil() : 1;
        return (n: n, sh: e.min / n);
      }

      V3Entry? head(String t) {
        if (span[t] != null || (t == 'Publish' && fri)) return null;
        final e = _at(lines[t]!, pos[t]!);
        if (e == null) return null;
        return needs(e.k).every((n) => home[n] == null || home[n] == t || (doneDay[n] != null && doneDay[n]! < day)) ? e : null;
      }

      List<V3Cand> cands() {
        final rest = V3_TRACKS.where((t) => row.parts[t]!.isNotEmpty).toList()
          ..sort((a, b) {
            final ra = used[a]! / V3_SHARE[a]!, rb = used[b]! / V3_SHARE[b]!;
            return ra < rb ? -1 : ra > rb ? 1 : V3_TRACKS.indexOf(a) - V3_TRACKS.indexOf(b);
          });
        final out = <V3Cand>[];
        for (final t in [...V3_TRACKS.where((t) => row.parts[t]!.isEmpty), ...rest]) {
          final e = head(t);
          if (e == null) continue;
          final s = shareOf(e);
          out.add(V3Cand(t, e, s.n, s.sh));
        }
        return out;
      }

      bool baseOpen() => V3_TRACKS.any((t) {
            if (row.parts[t]!.isNotEmpty) return false;
            final e = head(t);
            return e != null && row.min + shareOf(e).sh <= V3_CAP;
          });
      void push(V3Cand c) {
        pos[c.t] = pos[c.t]! + 1;
        row.parts[c.t]!.add(c.n > 1 ? V2Part(c.e.f, 1, c.n) : V2Part(c.e.f));
        row.min += c.sh;
        used[c.t] = used[c.t]! + c.sh;
        if (c.n > 1) {
          span[c.t] = V3Span(c.e, 1, c.n, c.sh);
        } else {
          doneDay[c.e.k] = day;
        }
      }

      void pop(V3Cand c) {
        pos[c.t] = pos[c.t]! - 1;
        row.parts[c.t]!.removeLast();
        row.min -= c.sh;
        used[c.t] = used[c.t]! - c.sh;
        span[c.t] = null;
        doneDay.remove(c.e.k);
      }

      ({double min, List<String> path})? best;
      final path = <String>[];
      bool dfs(num cap, bool first) {
        if (row.min >= V3_FLOOR && !baseOpen()) {
          if (first) return true;
          if (best == null || row.min < best!.min) best = (min: row.min, path: [...path]);
          return false;
        }
        for (final c in cands()) {
          if (row.min + c.sh > cap) continue;
          push(c);
          path.add(c.t);
          if (dfs(cap, first)) return true;
          path.removeLast();
          pop(c);
        }
        return false;
      }

      if (!dfs(V3_CAP, true)) {
        dfs(V3_CEIL, false);
        if (best != null) {
          for (final t in best!.path) {
            push(cands().firstWhere((c) => c.t == t));
          }
        } else {
          for (;;) {
            V3Cand? c;
            for (final x in cands()) {
              if (row.min + x.sh <= V3_CAP) {
                c = x;
                break;
              }
            }
            if (c == null) break;
            push(c);
          }
        }
      }
      rows[day] = row;
      last = day;
      if (V3_TRACKS.every((t) => pos[t]! >= lines[t]!.length && span[t] == null)) break;
    }
    return _v3 = PlanV3(cut, start, lines, rows, last);
  }

  List<SchedItem> scheduledV3(String iso, int d) {
    final row = planV3().rows[d];
    final items = <SchedItem>[];
    if (row == null) {
      items.add(SchedItem.pseudo('Theory', 'Frontier', 'Frontier study on your fork — new papers, ARENA, outside courses', '#/electives'));
      items.add(SchedItem.pseudo('Build', 'Frontier', 'Frontier build — ship on your fork: labs, open source, product', '#/workshop'));
      return items;
    }
    for (final t in V3_TRACKS) {
      for (final x in row.parts[t]!) {
        items.add(SchedItem.lesson(t, x.e, x.n != null ? x.k : null, x.n));
      }
    }
    return items;
  }

  /// The map read the other way: the lectures that need [k] ("Leads to").
  Map<String, List<String>>? _leadsTo;
  List<String> leadsTo(String k) {
    if (_leadsTo == null) {
      _leadsTo = {};
      for (final x in D.prereq.keys) {
        for (final n in (_map(D.prereq[x])['needs'] as List? ?? const [])) {
          (_leadsTo!['$n'] ??= []).add(x);
        }
      }
    }
    return _leadsTo![k] ?? const [];
  }

  List<String> needsOf(String k) => [for (final n in (_map(D.prereq[k])['needs'] as List? ?? const [])) '$n'];

  /// A lesson by its key, and the key its summary and quiz live under (a second-pass lesson's `alias`).
  Map<String, Map<String, dynamic>>? _lessonAt;
  Map<String, dynamic>? lessonAt(String k) {
    if (_lessonAt == null) {
      _lessonAt = {};
      for (final c in D.courses) {
        final units = (c['units'] as List?) ?? const [];
        for (var ui = 0; ui < units.length; ui++) {
          final ls = units[ui]['lessons'] as List;
          for (var li = 0; li < ls.length; li++) {
            _lessonAt![lessonKey(c['id'] as String, ui, li)] = _map(ls[li]);
          }
        }
      }
    }
    return _lessonAt![k];
  }

  String sumKey(String k) {
    final a = lessonAt(k)?['alias'];
    return a is String && a.isNotEmpty ? a : k;
  }

  // ---------- the lecture quiz gate (T-043) ----------
  static const QUIZ_GATE_FROM = '2026-10-24';

  /// lessonQuiz(k) != null, answered from quiz-keys.json so it holds before
  /// summaries.json is read. Every gate decision goes through this.
  /// T-067: a second-pass lesson asks under its `alias` (app.js lessonQuiz reads sumKey(k)).
  bool hasQuiz(String k) => D.quizKeys.contains(sumKey(k));

  /// The checks themselves (the lesson page), once summaries.json is read.
  List<dynamic>? lessonQuiz(String k) {
    final sm = D.summaries[sumKey(k)];
    if (sm is! Map) return null;
    final checks = sm['checks'];
    return checks is List && checks.isNotEmpty ? checks : null;
  }

  bool quizPassed(String k) => truthy(_map(_map(lessons[k])['quiz'])['passedAt']);

  static String? firstWatched(Map<String, dynamic>? st) {
    if (st == null) return null;
    // T-074: firstDoneAt can be a full timestamp; it is compared on its date part (app.js firstWatched).
    final l = [st['doneAt'], st['firstDoneAt']].where(truthy).map((e) => e.toString()).map((s) => s.length > 10 ? s.substring(0, 10) : s).toList()..sort();
    return l.isEmpty ? null : l.first;
  }

  static bool grandfathered(Map<String, dynamic>? st) {
    final fw = firstWatched(st);
    return st != null && truthy(st['done']) && fw != null && lt(fw, QUIZ_GATE_FROM);
  }

  bool lessonCleared(String k) {
    final st = _map(lessons[k]);
    return truthy(st['done']) && (quizPassed(k) || !hasQuiz(k) || grandfathered(st));
  }

  // The lecture's own date in the plan, read with no work-ahead re-anchoring.
  var _planNext = 0;
  final Map<String, String> _planDate = {};
  String? planDateOf(String k) {
    while (_planDate[k] == null && _planNext < 1300) {
      final iso = dateForStudy(_planNext++);
      planOnly = true;
      try {
        for (final it in scheduledFor(iso)) {
          if (!it.pseudo) _planDate.putIfAbsent(it.key, () => iso);
        }
      } finally {
        planOnly = false;
      }
    }
    return _planDate[k];
  }

  /// T-090 (app.js planProgress): every lecture the plan schedules (non-optional, once each), read with
  /// planOnly and remembered; how many are cleared; and the plan's last lecture day. A read.
  List<String>? _planKeys;
  ({int n, int of, String last}) planProgress() {
    if (_planKeys == null) {
      final ks = <String>{};
      final was = planOnly;
      planOnly = true;
      try {
        for (var i = 0; i < planDays(); i++) {
          for (final it in scheduledFor(dateForStudy(i))) {
            if (!it.pseudo && !truthy(it.l?['optional'])) ks.add(it.key);
          }
        }
      } finally {
        planOnly = was;
      }
      _planKeys = ks.toList();
    }
    var n = 0;
    for (final k in _planKeys!) {
      if (lessonCleared(k)) n++;
    }
    return (n: n, of: _planKeys!.length, last: dateForStudy(planV3().last));
  }

  bool lessonBlocks(String k) =>
      !truthy(lessonAt(k)?['optional']) &&
      hasQuiz(k) &&
      !quizPassed(k) &&
      !grandfathered(lessons[k] is Map ? _map(lessons[k]) : null) &&
      ge(planDateOf(k) ?? '9999', QUIZ_GATE_FROM);

  FlatLesson? lockedBy(String cid, int ui, int li) {
    if (truthy(_map(lessons[lessonKey(cid, ui, li)])['done'])) return null;
    final flat = flatLessons(cid);
    final i = flat.indexWhere((f) => f.ui == ui && f.li == li);
    if (i <= 0) return null;
    final p = flat[i - 1];
    return lessonBlocks(p.key) ? p : null;
  }

  FlatLesson? lockRoot(String cid, int ui, int li) {
    var b = lockedBy(cid, ui, li);
    for (var guard = 0; b != null && guard < 1000; guard++) {
      final up = lockedBy(b.cid, b.ui, b.li);
      if (up == null) break;
      b = up;
    }
    return b;
  }

  bool schedDone(SchedItem it) => !it.pseudo && lessonCleared(it.key);
  List<SchedItem> realSched(String iso) => scheduledFor(iso).where((it) => !it.pseudo).toList();

  ({int lessons, int problems, bool sealed, bool any}) dayActivity(String iso) {
    var nl = 0, np = 0;
    for (final l in lessons.values) {
      if (l is Map && l['doneAt'] == iso) nl++;
    }
    for (final v in _map(S['problems']).values) {
      if (v == iso) np++;
    }
    final sealed = (S['studyDays'] as List).contains(iso);
    return (lessons: nl, problems: np, sealed: sealed, any: nl + np > 0 || sealed);
  }

  String? firstActivityISO() {
    String? first;
    for (final d in studyDays) {
      if (first == null || lt(d, first)) first = d;
    }
    for (final l in lessons.values) {
      if (l is Map && truthy(l['doneAt'])) {
        final d = l['doneAt'].toString();
        if (first == null || lt(d, first)) first = d;
      }
    }
    for (final v in _map(S['problems']).values) {
      if (v is String && (first == null || lt(v, first))) first = v;
    }
    return first;
  }

  /// The owed count Home shows: the entries of [owedList] that are late (app.js backlogCount, T-079).
  int backlogCount() {
    if (_memoLive()) return _backlogMemo ??= _backlogCount();
    return _backlogCount();
  }

  int _backlogCount() => owedList().where((e) => e.late > 0).length;

  /// T-079 (app.js owedList): every lecture not yet cleared, from the first activity up to and including today,
  /// once each, oldest first. due is the frozen scheduledFor (T-074) when it is a study day on or before the walk's
  /// date, else the walk's date; late is study days from due to today, a Saturday counting as the study day after
  /// the Friday it follows (a rest day adds no lateness). A read: no lesson entry is created.
  List<OwedEntry> owedList() {
    if (_memoLive()) return _owedListMemo ??= _owedList();
    return _owedList();
  }

  List<OwedEntry> _owedList() {
    final today = todayISO();
    final from = firstActivityISO();
    if (from == null) return [];
    final now = isRestDay(today) ? studyIndex(prevStudyDay(today)) + 1 : studyIndex(today);
    final owed = <String>{};
    final out = <OwedEntry>[];
    for (var iso = gt(from, START_DATE) ? from : START_DATE; le(iso, today); iso = addDaysISO(iso, 1)) {
      if (isRestDay(iso)) continue;
      for (final it in realSched(iso)) {
        if (truthy(it.l?['optional'])) continue;   // T-067 step 3: an optional lecture is never owed (app.js backlogCount)
        if (owed.contains(it.key)) continue;
        if (!schedDone(it) && !v2Rescheduled(iso, it.key)) owed.add(it.key);
        if (!owed.contains(it.key)) continue;
        final sf = _map(lessons[it.key])['scheduledFor'];
        // T-084: a maths date frozen on a day that no longer owes maths (5-29 Nov) is not trusted either.
        // T-090: nor a date frozen in the paused window (30 Nov-17 Dec).
        final due = sf is String && sf.isNotEmpty && le(sf, iso) && studyIndex(sf) >= 0 && !v3Dropped(sf, it.track) && !isPaused(sf) ? sf : iso;
        final late = now - studyIndex(due);
        out.add(OwedEntry(it.key, it, it.title, due, late < 0 ? 0 : late));
      }
    }
    // Stable: walk order within a date (List.sort is not stable, so the index breaks ties).
    final idx = {for (var i = 0; i < out.length; i++) out[i]: i};
    out.sort((a, b) { final c = a.due.compareTo(b.due); return c != 0 ? c : idx[a]!.compareTo(idx[b]!); });
    return out;
  }

  SchedItem? firstOwed() {
    if (_memoLive()) return (_owedMemo ??= (v: _firstOwed())).v;
    return _firstOwed();
  }

  SchedItem? _firstOwed() {
    final today = todayISO(), from = firstActivityISO();
    if (from == null) return null;
    for (var iso = gt(from, START_DATE) ? from : START_DATE; lt(iso, today); iso = addDaysISO(iso, 1)) {
      if (isRestDay(iso)) continue;
      for (final x in realSched(iso)) {
        if (!schedDone(x) && !v2Rescheduled(iso, x.key) && !truthy(x.l?['optional'])) return x;
      }
    }
    return null;
  }

  /// completed | partial | missed | today | upcoming | rest
  String dayStatus(String iso) {
    if (_memoLive()) return _statusMemo[iso] ??= _dayStatus(iso);
    return _dayStatus(iso);
  }

  String _dayStatus(String iso) {
    final today = todayISO();
    if (isRestDay(iso) && ge(iso, START_DATE)) return 'rest';
    if (gt(iso, today)) return 'upcoming';
    if (iso == today) return 'today';
    final real = realSched(iso);
    final sched = real.where((it) => !truthy(it.l?['optional'])).toList();   // T-067 step 3 (app.js dayStatus)
    if (real.isNotEmpty && sched.isEmpty) return 'completed';   // T-084: a day whose every lecture is optional owes nothing
    if (sched.isNotEmpty) {
      final done = sched.where(schedDone).length;
      if (done == sched.length) return 'completed';
      if (done > 0 || dayActivity(iso).any) return 'partial';
      return 'missed';
    }
    final a = dayActivity(iso);
    if (a.sealed) return 'completed';
    if (a.any) return 'partial';
    return 'missed';
  }

  // ---------- the one next action ----------
  List<String> reviewsDue() {
    final today = todayISO();
    final review = _map(S['review']);
    final keys = review.keys.where((k) {
      // T-067 step 3: a practice item due again (app.js reviewsDue), when its item still exists.
      if (isPracticeKey(k)) return practiceRef(k) != null && le(_map(review[k])['due'].toString(), today);
      final st = lessons[k];
      return st is Map && truthy(st['verified']) && le(_map(review[k])['due'].toString(), today);
    }).toList();
    keys.sort((a, b) => _map(review[a])['due'].toString().compareTo(_map(review[b])['due'].toString()));
    return keys;
  }

  NextAction nextAction() {
    final real = realSched(todayISO());
    SchedItem? nextUp;
    for (final it in real) {
      if (!schedDone(it)) {
        nextUp = it;
        break;
      }
    }
    final due = reviewsDue();
    if (nextUp != null) return lectureAction(nextUp, real, false);
    if (due.isNotEmpty) {
      return NextAction('recall', title: '${due.length} lecture${due.length == 1 ? '' : 's'} due', code: 'RECALL');
    }
    if (real.isNotEmpty) {
      SchedItem? ahead = backlogCount() > 0 ? firstOwed() : null;
      if (ahead == null) {
        for (final it in realSched(addStudyDays(todayISO(), 1))) {
          if (!schedDone(it)) {
            ahead = it;
            break;
          }
        }
      }
      if (ahead != null) return lectureAction(ahead, real, true);
    }
    return idleAction();
  }

  NextAction lectureAction(SchedItem nextUp, List<SchedItem> real, bool workAhead) {
    final nk = nextUp.key;
    final root = lockRoot(nextUp.cid!, nextUp.ui!, nextUp.li!);
    final watchedOpen = truthy(_map(lessons[nk])['done']) && hasQuiz(nk) && !quizPassed(nk);
    if (root != null || watchedOpen) {
      final cid = root?.cid ?? nextUp.cid!, ui = root?.ui ?? nextUp.ui!, li = root?.li ?? nextUp.li!;
      final t = root != null ? (root.l['t'] as String? ?? '') : nextUp.title;
      final seen = truthy(_map(lessons[lessonKey(cid, ui, li)])['done']);
      return NextAction('quiz', cid: cid, ui: ui, li: li, title: t, code: root?.code ?? nextUp.code ?? '', seen: seen);
    }
    return NextAction('lecture',
        cid: nextUp.cid, ui: nextUp.ui, li: nextUp.li, title: nextUp.title, code: nextUp.code ?? '', workAhead: workAhead);
  }

  NextAction idleAction() {
    final last = settings['lastLesson'];
    if (last is Map) {
      return NextAction('resume',
          cid: last['cid'] as String?, ui: (last['ui'] as num?)?.toInt(), li: (last['li'] as num?)?.toInt(),
          title: last['label']?.toString() ?? '', code: 'RESUME');
    }
    if (isRestDay(todayISO()) && ge(todayISO(), START_DATE)) return const NextAction('rest', code: 'REST');
    return const NextAction('none', code: 'TODAY');
  }

  // ---------- T-056 r2: the revision week ----------
  String firstSunday() => addDaysISO(START_DATE, (7 - dowOf(START_DATE)) % 7);

  ({int r, String from, String to, String sun}) revisionWeek(int r) {
    final sun = addDaysISO(firstSunday(), 7 * r);
    return (r: r, from: r == 1 ? START_DATE : addDaysISO(sun, -7), to: prevStudyDay(sun), sun: sun);
  }

  int revisionWeekOf(String iso) {
    final w = (daysBetween(firstSunday(), iso) / 7).ceil();
    return w < 1 ? 1 : w;
  }

  /// app.js isSealDay: every Sunday from the first revision Sunday on.
  bool isSealDay(String iso) => dowOf(iso) == 0 && ge(iso, revisionWeek(1).sun);

  /// The week sealed for revision week [r] (V.review's rule: a week sealed
  /// under an earlier start can carry the same number, so it counts only if
  /// it was sealed on or after this week began), or null.
  Map<String, dynamic>? sealedWeek(int r) {
    final from = revisionWeek(r).from;
    for (final x in (S['weeks'] as List? ?? const [])) {
      if (x is! Map) continue;
      final w = x['week'];
      final n = w is num ? w : num.tryParse('$w');
      if (n == r && ge((x['date'] ?? '').toString(), from)) return x.cast<String, dynamic>();
    }
    return null;
  }

  /// app.js weekRowFor's week: a rest day belongs to the week just worked.
  int weekOf(String iso) {
    final i = studyIndex(iso) >= 0 ? studyIndex(iso) : studyIndex(prevStudyDay(iso));
    final w = fdiv(i < 0 ? 0 : i, STUDY_WEEK) + 1;
    return w < 1 ? 1 : w;
  }

  // ---------- the gates (T-038) ----------
  /// app.js gateRec: a gate's stored record in any of its shapes.
  ({String? date, String? at, bool passed}) gateRec(Object? raw, int n) {
    if (raw is Map) {
      final date = truthy(raw['date']) ? raw['date'].toString() : null;
      final at = truthy(raw['at']) ? raw['at'].toString() : null;
      return (date: date, at: at, passed: raw['passed'] == true && date != null);
    }
    String midnight(String iso) => DateTime(int.parse(iso.substring(0, 4)), int.parse(iso.substring(5, 7)), int.parse(iso.substring(8, 10)))
        .toUtc()
        .toIso8601String();
    if (raw is String && RegExp(r'^\d{4}-\d\d-\d\d$').hasMatch(raw)) return (date: raw, at: midnight(raw), passed: true);
    if (raw == true) {
      String? ts;
      final ledgers = [S['ledger'], ..._map(S['foreignLedgers']).values];
      for (final l in ledgers) {
        if (l is! List) continue;
        for (final e in l) {
          if (e is Map && e['type'] == 'gate' && e['ref'] == 'gate$n' && e['data'] is Map && truthy((e['data'] as Map)['passed']) &&
              truthy(e['ts']) && (ts == null || e['ts'].toString().compareTo(ts) > 0)) {
            ts = e['ts'].toString();
          }
        }
      }
      return ts != null
          ? (date: localISO(DateTime.parse(ts).toLocal()), at: ts, passed: true)
          : (date: START_DATE, at: midnight(START_DATE), passed: true);
    }
    return (date: null, at: null, passed: false);
  }

  /// app.js gatePlan: each gate's target is the previous gate's completion date
  /// (its target while still open) plus this gate's duration in study days.
  /// T-084: a gate's length is round(cum x 30.4) - round(previous cum x 30.4), so an on-schedule
  /// plan's last target is exactly [planDays] (app.js gatePlan).
  List<({int n, String label, String target, String? doneDate})> gatePlan() {
    var base = START_DATE;
    num cum = 0;
    final gates = _map(S['gates']);
    return [
      for (final g in D.gates)
        () {
          final n = (g['n'] as num).toInt();
          final rec = gateRec(gates['$n'], n);
          final doneDate = rec.passed ? rec.date : null;
          final m = g['months'] as num;
          final len = ((cum + m) * 30.4).round() - (cum * 30.4).round();
          cum += m;
          final target = addStudyDays(base, len);
          base = doneDate ?? target;
          return (n: n, label: (g['label'] ?? '').toString(), target: target, doneDate: doneDate);
        }(),
    ];
  }

  /// T-084 (app.js planDays): the plan's length in study days, from the gate sum (24 study-months x 30.4 = 730).
  /// The final day is dateForStudy(planDays() - 1); the gate baseline addStudyDays(START_DATE, planDays()).
  int planDays() {
    num sum = 0;
    for (final g in D.gates) {
      sum += g['months'] as num;
    }
    return (sum * 30.4).round();
  }

  /// The open gate whose target is [iso] (the calendar's diamond), or null.
  ({int n, String label, String target, String? doneDate})? gateOn(String iso) {
    for (final g in gatePlan()) {
      if (g.doneDate == null && g.target == iso) return g;
    }
    return null;
  }

  // ---------- Monk Mode (T-052, T-054, T-057, T-062, T-065) ----------
  // T-065: the start is no longer a date in this file. It is S['monkStart'],
  // written once by startMonk on the day the owner presses and holds Start;
  // [monkFrom] reads it: null until then, and every reader handles null.
  static const MONK = (days: 21, url: 'https://claude.ai/artifact/44WXCMiUaxiwt6jebgcS2Z');
  static const MONK_SYNCS = false;

  /// app.js MONK.from: the Monk start date, or null while it has not been started.
  String? get monkFrom {
    final v = S['monkStart'];
    return v is String && v.isNotEmpty ? v : null;
  }

  int? monkDay(String iso) {
    final from = monkFrom;
    if (from == null) return null;
    final n = daysBetween(from, iso) + 1;
    return n >= 1 && n <= MONK.days ? n : null;
  }

  /// app.js startMonk, the engine's half: today's date becomes the start, only when there is none.
  /// False (and nothing changes) on every later call. AppModel.startMonk persists and pushes.
  bool startMonk() {
    if (monkFrom != null) return false;
    S['monkStart'] = todayISO();
    return true;
  }

  static const PRAYER_METHOD = (fajr: 17.7, maghrib: 4.5, isha: 14, combine: true);

  static List<({String k, String label, String at, int mins})> monkSlots([bool combine = true]) => combine
      ? const [
          (k: 'fajr', label: 'Fajr', at: 'fajr', mins: 15),
          (k: 'dhuhrAsr', label: 'Dhuhr & Asr', at: 'dhuhr', mins: 25),
          (k: 'maghribIsha', label: 'Maghrib & Isha', at: 'maghrib', mins: 25),
        ]
      : [
          for (final p in const [['fajr', 'Fajr'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']])
            (k: p[0], label: p[1], at: p[0], mins: 15),
        ];

  static const MONK_GERMAN = [('podcast', 'Podcast', 45), ('speak', 'Speak', 10), ('write', 'Write', 10), ('read', 'Read', 25)];
  static const MONK_PRI = [
    ('prayers', 'Prayer on time'), ('nosin', 'No sin today'), ('work', 'Work 10 h'), ('bfh', 'Brickford 3 h'), ('german', 'German 1.5 h'),
  ];

  static bool mkHabitDone(Map<String, dynamic> d, String k) {
    if (k == 'german') {
      final g = d['german'];
      return truthy(g) && g is Map && MONK_GERMAN.every((x) => truthy(g[x.$1]));
    }
    return truthy(d[k]);
  }

  static int mkPrayed(Map<String, dynamic> d, [bool combine = true]) {
    final p = d['prayers'];
    return monkSlots(combine).where((s) => truthy(p) && p is Map && truthy(p[s.k])).length;
  }

  static bool mkHours(Map<String, dynamic> d, String k, num h) => d[k] is num && (d[k] as num) >= h;

  static bool mkPriDone(Map<String, dynamic> d, String k, [bool combine = true]) {
    if (k == 'prayers') return mkPrayed(d, combine) == monkSlots(combine).length;
    if (k == 'nosin') return d['nosin'] == true;
    if (k == 'work') return mkHours(d, 'work', 10);
    if (k == 'bfh') return mkHours(d, 'bfh', 3);
    return mkHabitDone(d, k);
  }

  static ({int done, int n, int pct}) monkScore(Map<String, dynamic>? d, [bool combine = true]) {
    final dd = d ?? <String, dynamic>{};
    final done = MONK_PRI.where((p) => mkPriDone(dd, p.$1, combine)).length, n = MONK_PRI.length;
    return (done: done, n: n, pct: (100 * done / n).round());
  }

  // ---------- writes ----------

  /// The lesson page's "Mark watched" toggle (app.js act === "toggleDone").
  /// T-074: the first mark stamps firstDoneAt ([at], an ISO timestamp) once; unmark never writes it.
  void toggleDone(String k, String at) {
    final st = lessons[k] is Map ? _map(lessons[k]) : <String, dynamic>{'done': false, 'notes': '', 'checks': <dynamic>[]};
    st['done'] = !truthy(st['done']);
    if (truthy(st['done'])) {
      st['doneAt'] = todayISO();
      if (!truthy(st['firstDoneAt'])) st['firstDoneAt'] = at;
    } else {
      st.remove('doneAt');
    }
    lessons[k] = st;
  }

  // T-074 (app.js freezeSchedule): each lecture's due date stored once, from the later of the start and the first
  // activity up to today; a legacy watched lesson gets firstDoneAt = doneAt. Runs once per date; returns the writes.
  String? _frozenOn;
  int freezeSchedule() {
    final today = todayISO();
    if (_frozenOn == today) return 0;
    _frozenOn = today;
    var n = 0;
    for (final l in lessons.values) {
      if (l is Map && truthy(l['done']) && truthy(l['doneAt']) && !truthy(l['firstDoneAt'])) {
        l['firstDoneAt'] = l['doneAt'];
        n++;
      }
    }
    final from = firstActivityISO();
    if (from != null) {
      for (var iso = gt(from, START_DATE) ? from : START_DATE; le(iso, today); iso = addDaysISO(iso, 1)) {
        for (final it in realSched(iso)) {   // a rest day schedules nothing
          if (truthy(it.l?['optional']) || v2Rescheduled(iso, it.key)) continue;
          if (lessons[it.key] is! Map) lessons[it.key] = <String, dynamic>{};
          final st = _map(lessons[it.key]);
          if (!truthy(st['scheduledFor'])) {
            st['scheduledFor'] = iso;
            n++;
          }
        }
      }
    }
    if (n > 0) touch();
    return n;
  }
}

/// One part of a Plan v2 day: a lecture, or part [k] of [n] of a long one.
class V2Part {
  const V2Part(this.e, [this.k, this.n]);
  final FlatLesson e;
  final int? k, n;
}

class V2Row {
  const V2Row(this.math, this.ai, this.toAI);
  final List<V2Part> math, ai;
  final bool toAI;
}

class PlanV2 {
  const PlanV2(this.cut, this.rows, this.keys, this.last);
  final int cut, last;
  final Map<int, V2Row> rows;
  final Set<String> keys;
}

/// T-084: one lecture of a Plan v3 line, with the minutes it counts for (l.min, or 50).
class V3Entry {
  V3Entry(this.f, this.min);
  final FlatLesson f;
  final num min;
  String get k => f.key;
}

/// A Plan v3 candidate: line [t]'s next lecture [e], in [n] parts of [sh] minutes.
class V3Cand {
  const V3Cand(this.t, this.e, this.n, this.sh);
  final String t;
  final V3Entry e;
  final int n;
  final double sh;
}

/// A long lecture in progress on a Plan v3 line: part [k] of [n], [sh] minutes a day.
class V3Span {
  V3Span(this.e, this.k, this.n, this.sh);
  final V3Entry e;
  int k;
  final int n;
  final double sh;
}

/// One Plan v3 day: each line's parts, and the day's minutes (spans counted by share).
class V3Row {
  final Map<String, List<V2Part>> parts = {'Theory': [], 'Build': [], 'Publish': []};
  double min = 0;
}

class PlanV3 {
  const PlanV3(this.cut, this.start, this.lines, this.rows, this.last);
  final int cut, start, last;
  final Map<String, List<V3Entry>> lines;
  final Map<int, V3Row> rows;
}
