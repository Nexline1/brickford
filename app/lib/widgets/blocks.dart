// Small shared pieces: frosted round buttons, chips, the
// separated item block with its trailing arrow (blueprint §5, Academics), the
// dark lecture card, the lesson glyph, the persistent badge (§5, Rhythm), a
// stat on the canvas, a progress bar, and the video thumbnail with its
// fallback tile.

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../engine/roman.dart';
import '../state/app_model.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import 'crest.dart';
import 'ornament.dart';

/// A square button with a gold edge, 44x44: over the video and in the branding row.
class FrostButton extends StatelessWidget {
  const FrostButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onPressed,
    this.dark = false,
    this.size = 44,
    this.id,
  });
  final IconData icon;
  final String tooltip;
  final VoidCallback onPressed;
  final bool dark;
  final double size;

  /// The semantics identifier (what a browser harness finds it by).
  final String? id;

  @override
  Widget build(BuildContext context) {
    final fill = dark ? Tokens.badge : Tokens.frost;
    final fg = dark ? Tokens.onMidnight : Tokens.ink;
    return Semantics(
      identifier: id,
      child: Tooltip(
        message: tooltip,
        // No live blur: the translucent fill and the hairline are the frosted look, and a
        // BackdropFilter would re-blur what is under it on every scrolled frame.
        child: Material(
          color: fill,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Tokens.radius), side: BorderSide(color: dark ? Tokens.coverRule : Tokens.ruleGold)),
          child: InkWell(
            onTap: onPressed,
            child: SizedBox(
              width: size,
              height: size,
              child: Icon(icon, size: size * 0.42, color: fg, semanticLabel: tooltip),
            ),
          ),
        ),
      ),
    );
  }
}

/// A ruled tab: spaced capitals over a hairline, a gold rule under the chosen one. 44 high, so it is a tap target.
class BrickChip extends StatelessWidget {
  const BrickChip({super.key, required this.label, required this.selected, required this.onTap, this.icon});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Tokens.ink : Tokens.ink2;
    return Material(
      color: selected ? Tokens.accentWash : Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Container(
          height: 44,
          padding: EdgeInsets.symmetric(horizontal: 13.w),
          alignment: Alignment.center,
          decoration: BoxDecoration(border: Border(bottom: BorderSide(color: selected ? Tokens.ruleGold : Tokens.hairline, width: selected ? 2.5 : 1))),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[Icon(icon, size: 16, color: fg), SizedBox(width: 6.w)],
              Text(label, style: caps(12.5, color: fg, weight: selected ? FontWeight.w700 : FontWeight.w600, spacing: 0.05)),
            ],
          ),
        ),
      ),
    );
  }
}

/// A horizontal chip row that scrolls when it is wider than the sheet.
class ChipRow extends StatelessWidget {
  const ChipRow({super.key, required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        physics: const BouncingScrollPhysics(),
        itemCount: children.length,
        separatorBuilder: (_, _) => const SizedBox.shrink(),
        itemBuilder: (_, i) => children[i],
      ),
    );
  }
}

/// The mark at the head of a row: a Roman numeral, a short code or a fine icon, unboxed; a filled [color] makes it a
/// small square seal (done, missed, an action). A one- or two-digit number is drawn in Roman and spoken as written.
class LeadTile extends StatelessWidget {
  const LeadTile({super.key, this.icon, this.text, this.color = Colors.transparent, this.fg = Tokens.accent});
  final IconData? icon;
  final String? text;
  final Color color, fg;

  @override
  Widget build(BuildContext context) {
    final t = text ?? '';
    final n = RegExp(r'^\d{1,2}$').hasMatch(t) ? int.parse(t) : null;
    final seal = color.a > 0 && color != Colors.white;
    return Container(
      width: 44,
      height: 44,
      alignment: Alignment.center,
      child: Container(
        width: seal ? 34 : 44,
        height: seal ? 34 : 44,
        alignment: Alignment.center,
        decoration: seal ? BoxDecoration(color: color, borderRadius: BorderRadius.circular(Tokens.radius)) : null,
        child: icon != null
            ? Icon(icon, size: seal ? 19 : 21, color: fg)
            : FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(n != null ? roman(n) : t, maxLines: 1, semanticsLabel: n != null ? t : null, style: caps(n != null ? 16 : 13, color: fg, spacing: 0.02)),
              ),
      ),
    );
  }
}

class ItemBlock extends StatelessWidget {
  const ItemBlock({super.key, this.leading, required this.title, this.subtitle, this.meta, this.onTap, this.below, this.id, this.subtitleLines = 1, this.numerals = false});

  final Widget? leading;
  final String title;
  final String? subtitle;
  final String? meta;
  final VoidCallback? onTap;
  final Widget? below;

  /// Draws the title's and subtitle's numbers in Roman (spoken plain); a part in {braces} stays plain.
  final bool numerals;

  /// How many lines the subtitle may take (a reading page lets a sentence run; a list row keeps one).
  final int subtitleLines;

  /// The semantics identifier (what a browser harness finds it by).
  final String? id;

  @override
  Widget build(BuildContext context) {
    // T-092: a line of the register, not a block: paper, with a hairline under it.
    return Semantics(
        identifier: id,
        child: Material(
        color: Colors.transparent,
        child: InkWell(
          highlightColor: Tokens.accentWash,
          splashColor: Colors.transparent,
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 64),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Tokens.hairline))),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 2.w, vertical: 11.h),
              child: Row(
                children: [
                  if (leading != null) ...[leading!, SizedBox(width: 12.w)],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          numerals ? romanize(title) : title,
                          semanticsLabel: numerals ? unbrace(title) : null,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: body(15, weight: FontWeight.w600, height: 1.22),
                        ),
                        if (subtitle != null) ...[
                          SizedBox(height: 2.h),
                          Text(
                            numerals ? romanize(subtitle!) : subtitle!,
                            semanticsLabel: numerals ? unbrace(subtitle!) : null,
                            maxLines: subtitleLines,
                            overflow: TextOverflow.ellipsis,
                            style: body(12, color: Tokens.ink2, weight: FontWeight.w500),
                          ),
                        ],
                        if (below != null) ...[SizedBox(height: 8.h), below!],
                      ],
                    ),
                  ),
                  if (meta != null) ...[
                    SizedBox(width: 8.w),
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: 110.w),
                      child: Text(
                      meta!,
                      textAlign: TextAlign.right,
                      style: body(12.5, color: Tokens.ink2, weight: FontWeight.w600),
                    )),
                  ],
                  if (onTap != null) ...[SizedBox(width: 8.w), const Icon(Icons.chevron_right, size: 18, color: Tokens.quiet)],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Not watched, watched with its quiz still open, cleared.
class LessonGlyph extends StatelessWidget {
  const LessonGlyph(this.mark, {super.key, this.size = 24, this.onDark = false});
  final LessonMark mark;
  final double size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final (icon, color, label) = switch (mark) {
      LessonMark.cleared => (Icons.check_circle, onDark ? Tokens.doneOnDark : Tokens.done, 'cleared'),
      LessonMark.watched => (Icons.timelapse, onDark ? const Color(0xFFEAA256) : Tokens.half, 'watched, quiz open'),
      LessonMark.none => (Icons.radio_button_unchecked, onDark ? Tokens.onMidnight2 : Tokens.quiet, 'not watched'),
    };
    return Icon(icon, color: color, size: size, semanticLabel: label);
  }
}

/// The video's own thumbnail (i.ytimg.com), or a clean tile when it cannot
/// load (offline, no id): the accent's dark wash with the course code.
class VideoThumb extends StatelessWidget {
  const VideoThumb({super.key, required this.videoId, this.code});
  final String? videoId;
  final String? code;

  @override
  Widget build(BuildContext context) {
    final tile = FallbackTile(code: code);
    final id = videoId;
    if (id == null) return tile;
    return Image.network(
      'https://i.ytimg.com/vi/$id/hqdefault.jpg',
      fit: BoxFit.cover,
      frameBuilder: (_, child, frame, sync) => frame == null && !sync ? tile : child,
      errorBuilder: (_, _, _) => tile,
    );
  }
}

class FallbackTile extends StatelessWidget {
  const FallbackTile({super.key, this.code});
  final String? code;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: const BoxDecoration(color: Tokens.card),
      child: Stack(
        children: [
          Positioned(
            right: 18,
            top: 14,
            child: Opacity(opacity: 0.8, child: Crest(height: 34, semantic: null)),
          ),
          if (code != null)
            Positioned(
              left: 14,
              bottom: 12,
              child: Text(
                code!,
                style: caps(12, color: Tokens.onMidnight2),
              ),
            ),
        ],
      ),
    );
  }
}

/// A lecture as an entry of the register (T-092): its numeral, its title over the course and block, its length, and the
/// mark when it is watched. [videoId] is kept for callers; the register shows no thumbnails.
class LectureCard extends StatelessWidget {
  const LectureCard({
    super.key,
    required this.title,
    this.code,
    this.minutes,
    this.videoId,
    required this.mark,
    required this.onTap,
    this.span,
    this.order,
  });
  final String title;
  final String? code;
  final Object? minutes;
  final String? videoId;
  final LessonMark mark;
  final VoidCallback onTap;
  final String? span;

  /// Its place in the list, from 1.
  final int? order;

  @override
  Widget build(BuildContext context) {
    final seen = mark != LessonMark.none;
    return ItemBlock(
      id: 'lecture',
      leading: seen || order == null ? SizedBox(width: 44, height: 44, child: Center(child: LessonGlyph(mark))) : LeadTile(text: '$order'),
      title: title,
      subtitle: [?code, if (span != null) 'part ${span!.replaceFirst('/', ' of ')}'].join(' · '),
      meta: minutes != null ? '$minutes min' : null,
      onTap: onTap,
    );
  }
}

/// A persistent badge on the canvas (§5, Rhythm): raised midnight, a gold hairline and a gold icon.
/// With [onTap] it is a button: the badge stays 36 high and its hit area is 44.
class RhythmBadge extends StatelessWidget {
  const RhythmBadge({super.key, required this.icon, required this.label, this.onTap, this.id});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final String? id;

  @override
  Widget build(BuildContext context) {
    final badge = Container(
      height: 36,
      padding: EdgeInsets.symmetric(horizontal: 12.w),
      decoration: BoxDecoration(
        color: Tokens.badge,
        borderRadius: BorderRadius.circular(Tokens.radius),
        border: Border.all(color: Tokens.coverRule),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 17, color: Tokens.gold),
          SizedBox(width: 6.w),
          Text(
            romanize(label), // spoken plain: the badge's own label
            style: caps(11.5, color: Tokens.onMidnight, spacing: 0.04),
          ),
        ],
      ),
    );
    if (onTap == null) return badge;
    return Semantics(
      identifier: id,
      button: true,
      label: label,
      excludeSemantics: true,
      child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: onTap, child: SizedBox(height: 44, child: Center(child: badge))),
    );
  }
}

/// An icon and a number on the canvas.
class Stat extends StatelessWidget {
  const Stat({super.key, required this.icon, required this.value, required this.semantic});
  final IconData icon;
  final String value;
  final String semantic;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: '$semantic $value',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 18, color: Tokens.gold),
          SizedBox(width: 5.w),
          Text(
            value,
            style: body(15, color: Tokens.onMidnight, weight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}

/// A big number over its total, on the canvas (Playfair numerals).
class BigCount extends StatelessWidget {
  const BigCount({super.key, required this.value, required this.total, this.valueKey, this.icon, this.semantic});
  final String value;
  final String total;
  final Key? valueKey;
  final IconData? icon;
  final String? semantic;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        if (icon != null) ...[Icon(icon, size: 28, color: Tokens.gold, semanticLabel: semantic), SizedBox(width: 8.w)],
        Text(value, key: valueKey, style: display(46)),
        SizedBox(width: 6.w),
        Text(
          '/ $total',
          style: body(15, color: Tokens.onMidnight2, weight: FontWeight.w600),
        ),
      ],
    );
  }
}

/// A ruled channel that fills with navy, and with gold once it is full.
class ProgressBar extends StatelessWidget {
  const ProgressBar(this.value, {super.key});
  final double value;

  @override
  Widget build(BuildContext context) {
    final v = value.clamp(0, 1).toDouble();
    return Container(
      padding: const EdgeInsets.all(1.5),
      decoration: BoxDecoration(border: Border.all(color: Tokens.ruleGold)),
      child: LinearProgressIndicator(
        value: v,
        minHeight: 5,
        backgroundColor: Tokens.sheet,
        valueColor: AlwaysStoppedAnimation(v >= 1 ? Tokens.ruleGold : Tokens.accent),
      ),
    );
  }
}

/// A section head: spaced capitals over a gold rule.
class SheetLabel extends StatelessWidget {
  const SheetLabel(this.icon, this.text, {super.key});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.only(top: 20.h, bottom: 2.h),
      padding: EdgeInsets.only(bottom: 7.h),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Tokens.ruleGold, width: 1.5))),
      child: Row(
        children: [
          Icon(icon, size: 16, color: Tokens.goldInk),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: caps(13.5, spacing: 0.06)),
          ),
        ],
      ),
    );
  }
}

/// The modal list sheet with a drag handle (the reference's "In this reel").
Future<void> showListSheet(BuildContext context, {required String title, required List<Widget> rows}) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: Tokens.sheet,
    showDragHandle: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: Tokens.sheetBorderRadius),
    builder: (_) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.62,
      maxChildSize: 0.92,
      builder: (_, scroll) => ListView(
        controller: scroll,
        physics: const BouncingScrollPhysics(),
        padding: EdgeInsets.fromLTRB(20.w, 0, 20.w, 28.h),
        children: [
          Text(
            title,
            textAlign: TextAlign.center,
            style: caps(16),
          ),
          SizedBox(height: 10.h),
          const StarRule(),
          SizedBox(height: 6.h),
          ...rows,
        ],
      ),
    ),
  );
}
