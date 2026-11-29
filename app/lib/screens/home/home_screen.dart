// Home: a greeting with the plan day under it, Monk's day as a persistent
// badge, a chip row over today's courses, the one next action, and today's
// lectures as dark cards with a glyph each. Numbers, glyphs and the lecture
// titles; nothing else to read.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../engine/dates.dart';
import '../../engine/engine.dart';
import '../../engine/lecture_practice.dart';
import '../../engine/record.dart';
import '../../state/app_model.dart';
import '../../theme/theme.dart';
import '../../theme/tokens.dart';
import '../../widgets/blocks.dart';
import '../../widgets/pill_button.dart';
import '../../widgets/record_widgets.dart' show toast;
import '../../widgets/sheet_scaffold.dart';
import '../calendar/calendar_screen.dart';
import '../learn/recall_screen.dart';
import '../lesson/lesson_screen.dart';
import '../monk/monk_screen.dart';
import '../monk/monk_start.dart';
import '../practice/practice_screen.dart';
import '../quiz/quiz_screen.dart';
import '../week/week_screen.dart';
import 'checkpoints_block.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  static IconData trackIcon(String track) => switch (track) {
    'Theory' => Icons.functions,
    'Build' => Icons.construction,
    'Publish' => Icons.record_voice_over_outlined,
    _ => Icons.circle_outlined,
  };

  static String greeting(int hour) => hour < 5
      ? 'Good evening'
      : hour < 12
      ? 'Good morning'
      : hour < 18
      ? 'Good afternoon'
      : 'Good evening';

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  /// The chip row's filter: null is All, otherwise a course code.
  String? only;

  /// T-079: the owed banner's "+N more" fold, closed until tapped (in memory only).
  bool owedOpen = false;

  @override
  Widget build(BuildContext context) {
    final m = AppScope.of(context);
    final e = m.engine;
    final today = e.todayISO();
    final idx = e.studyToday();
    final rest = e.isRestDay(today) && today.compareTo(e.START_DATE) >= 0;
    // On a rest day the page number is the day just worked (weekNumber's rule).
    final dayN = idx >= 0 ? idx + 1 : (today.compareTo(e.START_DATE) < 0 ? 0 : e.studyAnchor() + 1);
    final total = e.planDays(); // T-084: the plan's length from the gate sum, not the 3-year plan's fixed day count
    final monk = e.monkDay(today);
    final items = e.scheduledFor(today);
    final real = items.where((it) => !it.pseudo).toList();
    final doneN = real.where(e.schedDone).length;
    final owed = e.backlogCount();
    final next = e.nextAction();
    final reviewsN = e.reviewsDue().length;
    void openRecall() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RecallScreen()));
    final codes = <String>{for (final it in real) ?it.code}.toList();
    if (only != null && !codes.contains(only)) only = null;

    final header = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(HomeScreen.greeting(DateTime.now().hour), style: display(30)),
        SizedBox(height: 8.h),
        Row(
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  'Day ',
                  style: body(16, color: Tokens.onMidnight2, weight: FontWeight.w500),
                ),
                Text(
                  '$dayN',
                  key: const ValueKey('home-day'),
                  style: body(16, color: Tokens.onMidnight, weight: FontWeight.w800),
                ),
                Text(
                  ' / $total',
                  style: body(16, color: Tokens.onMidnight2, weight: FontWeight.w500),
                ),
              ],
            ),
            SizedBox(width: 12.w),
            FrostButton(
              key: const ValueKey('home-calendar'),
              id: 'home-calendar',
              icon: Icons.calendar_month_outlined,
              tooltip: 'Calendar',
              dark: true,
              onPressed: () => openCalendar(context),
            ),
          ],
        ),
        SizedBox(height: 14.h),
        Wrap(
          spacing: 18.w,
          runSpacing: 6.h,
          children: [
            Stat(icon: Icons.local_fire_department_outlined, value: '${e.streak()}', semantic: 'streak'),
            Stat(icon: Icons.task_alt, value: '$doneN/${real.length}', semantic: 'cleared today'),
            if (owed > 0) Stat(icon: Icons.history, value: owed > 20 ? '20+' : '$owed', semantic: 'owed'),
            if (rest) const Stat(icon: Icons.bedtime_outlined, value: '', semantic: 'rest day'),
          ],
        ),
      ],
    );

    void open(String cid, int ui, int li) => Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => LessonScreen(cid: cid, ui: ui, li: li),
      ),
    );

    final (IconData icon, String label) = switch (next.kind) {
      'lecture' => (next.workAhead ? Icons.fast_forward_rounded : Icons.play_arrow_rounded, 'Play'),
      'quiz' => (next.seen ? Icons.quiz_outlined : Icons.lock_open_rounded, 'Quiz'),
      'resume' => (Icons.replay, 'Resume'),
      'recall' => (Icons.psychology_alt_outlined, 'Recall'),
      'rest' => (Icons.bedtime_outlined, 'Rest'),
      _ => (Icons.check, 'Done'),
    };

    final shown = [
      for (final it in items)
        if (only == null || (!it.pseudo && it.code == only)) it,
    ];

    return SheetScaffold(
      tabbed: true,
      // T-065: until the owner starts Monk Mode the badge is the one Start button (it opens the sheet); after
      // day 21 there is nothing here (the Monk chip still opens the screen, which reads "21 days done").
      trailing: e.monkFrom == null
          ? RhythmBadge(
              key: const ValueKey('home-monk-start'),
              id: 'home-monk-start',
              icon: Icons.self_improvement,
              label: 'Start Monk Mode',
              onTap: () => openMonkStart(context),
            )
          : monk != null
          ? RhythmBadge(
              key: const ValueKey('home-monk'),
              id: 'home-monk',
              icon: Icons.self_improvement,
              label: 'Day $monk / ${Engine.MONK.days}',
              onTap: () => openMonk(context),
            )
          : null,
      header: header,
      children: [
        ChipRow(
          children: [
            Semantics(
              identifier: 'chip-calendar',
              child: BrickChip(
                key: const ValueKey('chip-calendar'),
                label: 'Calendar',
                icon: Icons.calendar_month_outlined,
                selected: false,
                onTap: () => openCalendar(context),
              ),
            ),
            Semantics(
              identifier: 'chip-week',
              child: BrickChip(
                key: const ValueKey('chip-week'),
                label: 'Week',
                icon: Icons.verified_outlined,
                selected: false,
                onTap: () => openWeek(context),
              ),
            ),
            Semantics(
              identifier: 'chip-monk',
              child: BrickChip(
                key: const ValueKey('chip-monk'),
                label: 'Monk',
                icon: Icons.self_improvement,
                selected: false,
                onTap: () => openMonk(context),
              ),
            ),
            if (!rest && !e.sealedToday && ge(today, e.START_DATE))
              Semantics(
                identifier: 'chip-seal',
                child: BrickChip(
                  key: const ValueKey('chip-seal'),
                  label: 'Seal day',
                  icon: Icons.task_alt,
                  selected: false,
                  onTap: () => m.sealDay(),
                ),
              ),
            if (codes.length > 1) ...[
              BrickChip(key: const ValueKey('chip-all'), label: 'All', selected: only == null, onTap: () => setState(() => only = null)),
              for (final c in codes)
                BrickChip(key: ValueKey('chip-$c'), label: c, selected: only == c, onTap: () => setState(() => only = c)),
            ],
          ],
        ),
        SizedBox(height: 18.h),
        _NextUp(
          icon: icon,
          label: label,
          title: next.title,
          code: next.code,
          onPressed: next.kind == 'quiz' && next.seen && next.opensLesson
              ? () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => QuizScreen.lecture(lessonKey(next.cid!, next.ui!, next.li!))),
                )
              : next.opensLesson
              ? () => open(next.cid!, next.ui!, next.li!)
              : next.kind == 'recall'
              ? openRecall
              : null,
        ),
        SizedBox(height: 18.h),
        // T-079 (app.js owedBannerHTML): which lectures are behind and by how much, first under the next action.
        ...owedBanner(e.owedList(), open: owedOpen, onMore: () => setState(() => owedOpen = !owedOpen), onOpen: open),
        // The daily review (app.js: "Recall due"): only while something is due.
        if (reviewsN > 0) ...[
          _ReviewRow(n: reviewsN, onPressed: openRecall),
          SizedBox(height: 18.h),
        ],
        // The first rep owed (app.js: the dashboard's row to #/practice); repsDue is empty on a rest day.
        ?practiceRow(context, m),
        for (final it in shown)
          if (it.pseudo)
            ItemBlock(
              leading: LeadTile(icon: HomeScreen.trackIcon(it.track)),
              title: it.short ?? it.title,
              subtitle: it.track,
            )
          else
            LectureCard(
              key: ValueKey('home-lesson-${it.key}'),
              title: it.title,
              code: it.code,
              span: it.spanN != null && it.spanN! > 1 ? '${it.dayN}/${it.spanN}' : null,
              minutes: it.l?['min'],
              videoId: it.l?['v'] as String?,
              mark: m.markOf(it.key),
              onTap: () => open(it.cid!, it.ui!, it.li!),
            ),
        if (items.isEmpty)
          Padding(
            padding: EdgeInsets.symmetric(vertical: 32.h),
            child: Icon(
              rest ? Icons.bedtime_outlined : Icons.event_available,
              size: 48,
              color: Tokens.quiet,
              semanticLabel: rest ? 'rest day' : 'nothing scheduled',
            ),
          ),
        // T-067 step 3: the problems of today's lectures, and practice due again (app.js practiceDashHTML).
        ...practiceToday(context, m),
        // T-069: the three near checkpoints, and the week's solved problems (app.js checkpointsHTML).
        ...checkpointsBlock(context, m),
      ],
    );
  }
}

/// T-079: the owed banner. One row per owed lecture (oldest first) with "today", "1 day late" or "N days late",
/// each opening its lecture; five rows, the rest behind a closed "+N more". Nothing when nothing is owed, and
/// nothing to dismiss: it goes when the work is done. Building it writes nothing.
List<Widget> owedBanner(List<OwedEntry> list, {required bool open, required VoidCallback onMore, required void Function(String cid, int ui, int li) onOpen}) {
  if (list.isEmpty) return const [];
  Widget row(OwedEntry o) => ItemBlock(
    key: ValueKey('home-owed-${o.k}'),
    id: 'home-owed-${o.k}',
    leading: const LeadTile(icon: Icons.history),
    title: o.title,
    meta: o.label,
    onTap: () => onOpen(o.it.cid!, o.it.ui!, o.it.li!),
  );
  final more = list.length - 5;
  return [
    SheetLabel(Icons.history, 'Not watched yet · ${list.length}', key: const ValueKey('home-owed')),
    for (final o in list.take(5)) row(o),
    if (more > 0) ...[
      ItemBlock(
        key: const ValueKey('home-owed-more'),
        id: 'home-owed-more',
        leading: Icon(open ? Icons.expand_less : Icons.expand_more, color: Tokens.quiet),
        title: open ? 'Show fewer' : '+$more more',
        onTap: onMore,
      ),
      if (open) for (final o in list.skip(5)) row(o),
    ],
    SizedBox(height: 8.h),
  ];
}

/// "Today's practice": the lectures scheduled today that have practice items and the ones with items due again,
/// then "Copy this week's answers" when there are any. Nothing when there is neither.
List<Widget> practiceToday(BuildContext context, AppModel m) {
  final d = m.engine.practiceDash();
  if (d == null) return const [];
  return [
    SheetLabel(Icons.edit_outlined, 'Today\u2019s practice · ${d.items} items'),
    for (final r in d.rows)
      ItemBlock(
        key: ValueKey('home-practice-${r.k}'),
        id: 'home-practice-${r.k}',
        leading: LeadTile(icon: r.seen ? Icons.check : Icons.edit_outlined, fg: r.seen ? Tokens.done : Tokens.ink),
        title: r.title,
        subtitle: r.sub,
        onTap: () {
          final p = r.k.split('.');
          Navigator.of(context).push(MaterialPageRoute(builder: (_) => LessonScreen(cid: p[0], ui: int.parse(p[1]), li: int.parse(p[2]))));
        },
      ),
    if (d.week > 0)
      ItemBlock(
        key: const ValueKey('home-practice-copy'),
        id: 'home-practice-copy',
        leading: const LeadTile(icon: Icons.content_copy),
        title: 'Copy this week\u2019s answers',
        subtitle: d.weekSub,
        subtitleLines: 2,
        onTap: () async {
          final w = m.engine.weekText();
          try {
            await Clipboard.setData(ClipboardData(text: w.text));
            if (context.mounted) toast(context, 'Copied ${w.n} answer${w.n == 1 ? '' : 's'}. Paste them into a chat.');
          } catch (_) {
            // As the web does when the clipboard refuses: the text itself, to select and copy.
            if (!context.mounted) return;
            toast(context, 'Select and copy the text below.');
            showListSheet(context, title: 'This week\u2019s answers', rows: [SelectableText(w.text, key: const ValueKey('home-practice-week-text'), style: body(13.5, height: 1.45))]);
          }
        },
      ),
  ];
}

/// The next-up card: a soft accent-washed gradient, the one action's title,
/// and the primary pill.
class _NextUp extends StatelessWidget {
  const _NextUp({required this.icon, required this.label, required this.title, required this.code, this.onPressed});
  final IconData icon;
  final String label, title, code;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey('home-nextup'),
      padding: EdgeInsets.all(16.w),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(Tokens.cardRadius),
        gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Colors.white, Tokens.accentWash]),
        border: Border.all(color: Tokens.hairline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              LeadTile(icon: icon, color: Tokens.accent, fg: Colors.white),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (code.isNotEmpty)
                      Text(
                        code,
                        style: body(11.5, color: Tokens.ink2, weight: FontWeight.w700).copyWith(letterSpacing: 0.8),
                      ),
                    Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: body(15.5, weight: FontWeight.w700, height: 1.3),
                    ),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 14.h),
          PillButton(key: const ValueKey('home-next'), icon: icon, label: label, onPressed: onPressed),
        ],
      ),
    );
  }
}

/// "N due" with its one button into Recall; the web dashboard's "Recall due" row.
class _ReviewRow extends StatelessWidget {
  const _ReviewRow({required this.n, required this.onPressed});
  final int n;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey('home-review'),
      padding: EdgeInsets.fromLTRB(12.w, 10.h, 10.w, 10.h),
      decoration: BoxDecoration(color: Tokens.fieldFill, borderRadius: BorderRadius.circular(Tokens.radius)),
      child: Row(
        children: [
          const LeadTile(icon: Icons.psychology_alt_outlined),
          SizedBox(width: 12.w),
          Expanded(
            child: Semantics(
              label: '$n lectures due for recall',
              excludeSemantics: true,
              child: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(text: '$n', style: body(20, weight: FontWeight.w800)),
                    TextSpan(text: ' due', style: body(14.5, color: Tokens.ink2, weight: FontWeight.w600)),
                  ],
                ),
              ),
            ),
          ),
          PillButton(key: const ValueKey('home-review-go'), id: 'home-review-go', label: 'Recall', icon: Icons.arrow_forward_rounded, expand: false, onPressed: onPressed),
        ],
      ),
    );
  }
}
