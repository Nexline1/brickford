// The four tabs: Home, Learn, Build, Profile, and Search, in a docked paper bar
// under a gold rule (T-092): an engraved glyph over its name in capitals.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import 'screens/build/build_screen.dart';
import 'screens/home/home_screen.dart';
import 'screens/lesson/lesson_screen.dart';
import 'screens/learn/learn_screen.dart';
import 'screens/profile/profile_screen.dart';
import 'state/app_model.dart';
import 'theme/theme.dart';
import 'theme/tokens.dart';
import 'widgets/blocks.dart';
import 'widgets/brickford_field.dart';
import 'widgets/ornament.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int index = 0;

  /// The tabs built so far. Home is built at once; the others are built when first visited, or by [_warm]
  /// while the reader is still on Home, so startup builds one screen instead of four and a notification
  /// rebuilds only the screens that exist.
  final _built = <int>{0};

  Timer? _warming;

  @override
  void initState() {
    super.initState();
    _warm(1);
  }

  @override
  void dispose() {
    _warming?.cancel();
    super.dispose();
  }

  void _warm(int i) {
    if (i > 3) return;
    _warming = Timer(Duration(milliseconds: i == 1 ? 1500 : 700), () {
      if (!mounted) return;
      if (_built.add(i)) setState(() {});
      _warm(i + 1);
    });
  }

  static const tabs = [
    (Glyphs.temple, 'Home'),
    (Glyphs.book, 'Learn'),
    (Glyphs.compass, 'Build'),
    (Glyphs.laurel, 'Profile'),
  ];

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      backgroundColor: Tokens.midnight,
      body: Stack(
        children: [
          Positioned.fill(
            child: IndexedStack(
              index: index,
              children: [
                const HomeScreen(),
                if (_built.contains(1)) const LearnScreen() else const SizedBox.shrink(),
                if (_built.contains(2)) const BuildScreen() else const SizedBox.shrink(),
                if (_built.contains(3)) const ProfileScreen() else const SizedBox.shrink(),
              ],
            ),
          ),
          // T-092: docked, paper under a gold rule, search as its fifth entry (it floated, with a round search button).
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: BrickfordBar(
              key: const ValueKey('brickford-tabs'),
              index: index,
              tabs: tabs,
              inset: bottom,
              onSearch: () => showSearchSheet(context),
              onSelect: (i) => setState(() {
                _built.add(i);
                index = i;
              }),
            ),
          ),
        ],
      ),
    );
  }
}

class BrickfordBar extends StatelessWidget {
  const BrickfordBar({super.key, required this.index, required this.tabs, required this.onSelect, required this.onSearch, this.inset = 0});
  final int index;
  final List<(String, String)> tabs;
  final ValueChanged<int> onSelect;
  final VoidCallback onSearch;

  /// The home indicator's height, under the bar's own.
  final double inset;

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: Material(
        color: Tokens.frost,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const DoubleRule(),
            SizedBox(
              height: Tokens.barHeight - 6,
              child: Row(
                children: [
                  for (var i = 0; i < tabs.length; i++)
                    Expanded(
                      child: BarTab(key: ValueKey('tab-${tabs[i].$2}'), glyph: tabs[i].$1, label: tabs[i].$2, selected: i == index, onTap: () => onSelect(i)),
                    ),
                  Expanded(child: BarTab(key: const ValueKey('brickford-search'), id: 'search', glyph: Glyphs.lens, label: 'Search', selected: false, onTap: onSearch)),
                ],
              ),
            ),
            SizedBox(height: inset),
          ],
        ),
      ),
    );
  }
}

class BarTab extends StatelessWidget {
  const BarTab({super.key, required this.glyph, required this.label, required this.selected, required this.onTap, this.id});
  final String glyph, label;
  final String? id;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Tokens.accent : Tokens.ink2;
    return Semantics(
      identifier: id ?? 'tab-$label',
      selected: selected,
      button: true,
      label: label,
      excludeSemantics: true,
      child: InkWell(
        splashColor: Colors.transparent,
        highlightColor: Tokens.accentWash,
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            EngravedGlyph(glyph, color: fg),
            const SizedBox(height: 2),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(label, maxLines: 1, style: caps(10.5, color: fg, weight: selected ? FontWeight.w700 : FontWeight.w600, spacing: 0.03).copyWith(fontSize: 11)),
            ),
            Container(width: 22, height: 2, margin: const EdgeInsets.only(top: 1), color: selected ? Tokens.ruleGold : Colors.transparent),
          ],
        ),
      ),
    );
  }
}

/// The Search entry's sheet: every lecture in the plan, by title or code.
Future<void> showSearchSheet(BuildContext context) {
  final m = AppScope.of(context);
  final all = [
    for (final c in m.data.courses)
      if (((c['units'] as List?) ?? const []).isNotEmpty) ...m.engine.flatLessons(c['id'] as String),
  ];
  final nav = Navigator.of(context);
  var q = '';
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: Tokens.sheet,
    showDragHandle: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: Tokens.sheetBorderRadius),
    // The sheet shrinks above the keyboard (viewInsets), so the results stay visible
    // instead of sliding under it.
    builder: (sheet) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.9,
        maxChildSize: 0.94,
        builder: (_, scroll) => StatefulBuilder(
          builder: (context, setState) {
            final needle = q.toLowerCase();
            final hits = needle.isEmpty
                ? const []
                : all.where((f) => '${f.code} ${f.l['t']}'.toLowerCase().contains(needle)).take(60).toList();
            return ListView(
              controller: scroll,
              physics: const BouncingScrollPhysics(),
              padding: EdgeInsets.fromLTRB(20.w, 0, 20.w, 28.h),
              children: [
                BrickfordField(
                  key: const ValueKey('search-field'),
                  icon: Icons.search,
                  hint: 'Search',
                  autofocus: true,
                  onChanged: (v) => setState(() => q = v.trim()),
                ),
                SizedBox(height: 14.h),
                for (final f in hits)
                  ItemBlock(
                    leading: LessonGlyph(m.markOf(f.key)),
                    subtitle: f.code,
                    title: '${f.l['t']}',
                    meta: f.l['min'] != null ? "${f.l['min']}m" : null,
                    onTap: () {
                      Navigator.of(sheet).pop();
                      nav.push(
                        MaterialPageRoute(
                          builder: (_) => LessonScreen(cid: f.cid, ui: f.ui, li: f.li),
                        ),
                      );
                    },
                  ),
              ],
            );
          },
        ),
      ),
    ),
  );
}
