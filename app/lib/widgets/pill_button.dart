// The one action (T-092: a navy plate with a gold line inside its edge; it was a pill, radius 16), elevation 0 in
// every state (styleFrom alone would lift it +2 on hover and +6 on press).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../theme/theme.dart';
import '../theme/tokens.dart';

enum PillTone { primary, quiet, done, dark }

class PillButton extends StatelessWidget {
  const PillButton({super.key, required this.label, this.icon, this.onPressed, this.tone = PillTone.primary, this.expand = true, this.id});

  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final PillTone tone;
  final bool expand;

  /// The semantics identifier (what a browser harness finds it by).
  final String? id;

  static ButtonStyle styleFor(PillTone tone) {
    final (bg, fg) = switch (tone) {
      PillTone.primary => (Tokens.primary, Tokens.onPrimary),
      PillTone.quiet => (Tokens.fieldFill, Tokens.accent),
      PillTone.done => (Tokens.done, Tokens.onAccent),
      PillTone.dark => (Tokens.card, Tokens.onMidnight),
    };
    return ElevatedButton.styleFrom(
      backgroundColor: bg,
      foregroundColor: fg,
      disabledBackgroundColor: Tokens.accentWash,
      disabledForegroundColor: Tokens.ink2,
      shadowColor: Colors.transparent,
      minimumSize: const Size(44, 52),
      padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 14.h),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(Tokens.radius))),
    ).copyWith(
      elevation: const WidgetStatePropertyAll(0),
      side: tone == PillTone.quiet ? const WidgetStatePropertyAll(BorderSide(color: Tokens.ruleGold)) : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    // The reference's action label: uppercase, letter-spaced.
    final text = Text(
      label.toUpperCase(),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: caps(13.5, color: null, spacing: 0.1),
    );
    final button = ElevatedButton(
      style: styleFor(tone),
      onPressed: onPressed,
      child: Row(
        mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (icon != null) ...[Icon(icon, size: 20), SizedBox(width: 10.w)],
          Flexible(child: text),
        ],
      ),
    );
    final plate = tone == PillTone.quiet
        ? button
        : Stack(
            fit: StackFit.passthrough,
            children: [
              button,
              Positioned.fill(
                child: IgnorePointer(
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: DecoratedBox(decoration: BoxDecoration(border: Border.all(color: onPressed == null ? Tokens.hairline : Tokens.coverRule))),
                  ),
                ),
              ),
            ],
          );
    final sized = expand ? SizedBox(width: double.infinity, child: plate) : plate;
    return id == null ? sized : Semantics(identifier: id, child: sized);
  }
}
