// T-092: the Old University ornaments, drawn: the gold double rule a page opens with, the crest's four-point star on
// a rule, the leather's grain, and the five engraved glyphs of the tab bar (the temple and the book are the website's
// tab bar's too, in platform/index.html; app/test/ornament_test.dart holds them equal).
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// Two gold lines, the lower one fine: the head of a page.
class DoubleRule extends StatelessWidget {
  const DoubleRule({super.key, this.color = Tokens.ruleGold});
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox(
        height: 6,
        width: double.infinity,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Container(height: 2.5, color: color), const SizedBox(height: 2.5), Container(height: 1, color: color)]),
      );
}

/// A hairline with the crest's star in the middle. At most once on a screen.
class StarRule extends StatelessWidget {
  const StarRule({super.key, this.color = Tokens.ruleGold, this.width});
  final Color color;
  final double? width;
  @override
  Widget build(BuildContext context) => SizedBox(height: 14, width: width ?? double.infinity, child: CustomPaint(painter: _StarRule(color)));
}

class _StarRule extends CustomPainter {
  _StarRule(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size s) {
    final y = s.height / 2, x = s.width / 2, p = Paint()..color = color;
    canvas.drawRect(Rect.fromLTRB(0, y - 0.5, x - 12, y + 0.5), p);
    canvas.drawRect(Rect.fromLTRB(x + 12, y - 0.5, s.width, y + 0.5), p);
    canvas.drawPath(starPath(Offset(x, y), 6.5), p);
  }

  @override
  bool shouldRepaint(_StarRule old) => old.color != color;
}

Path starPath(Offset c, double r) => Path()
  ..moveTo(c.dx, c.dy - r)
  ..quadraticBezierTo(c.dx + r * 0.16, c.dy - r * 0.16, c.dx + r, c.dy)
  ..quadraticBezierTo(c.dx + r * 0.16, c.dy + r * 0.16, c.dx, c.dy + r)
  ..quadraticBezierTo(c.dx - r * 0.16, c.dy + r * 0.16, c.dx - r, c.dy)
  ..quadraticBezierTo(c.dx - r * 0.16, c.dy - r * 0.16, c.dx, c.dy - r)
  ..close();

/// The cover: solid leather with a faint pebble grain. Painted once, in its own layer; the same seed every time.
class Leather extends StatelessWidget {
  const Leather({super.key, this.child});
  final Widget? child;
  @override
  Widget build(BuildContext context) => Stack(
        fit: StackFit.passthrough,
        children: [
          const Positioned.fill(child: RepaintBoundary(child: CustomPaint(painter: _Grain()))),
          ?child,
        ],
      );
}

class _Grain extends CustomPainter {
  const _Grain();
  @override
  void paint(Canvas canvas, Size s) {
    final rnd = math.Random(7), light = Paint()..color = const Color(0x0AFFFFFF), dark = Paint()..color = const Color(0x1F000000);
    final n = math.min(1400, (s.width * s.height / 90).round());
    for (var i = 0; i < n; i++) {
      final o = Offset(rnd.nextDouble() * s.width, rnd.nextDouble() * s.height), r = 0.5 + rnd.nextDouble() * 0.9;
      canvas.drawCircle(o, r, dark);
      canvas.drawCircle(o.translate(-0.5, -0.6), r * 0.7, light);
    }
  }

  @override
  bool shouldRepaint(_Grain old) => false;
}

/// The engraved glyphs, 24x24, stroked. M, L, C and Z only.
abstract final class Glyphs {
  static const temple = 'M3 9 L12 3.5 L21 9 Z M5.5 9 L5.5 18 M9.8 9 L9.8 18 M14.2 9 L14.2 18 M18.5 9 L18.5 18 M4 18 L20 18 M3 20.5 L21 20.5';
  static const book = 'M12 6.2 C10 4.8 6.5 4.5 3 5 L3 18.6 C6.5 18.1 10 18.4 12 19.8 C14 18.4 17.5 18.1 21 18.6 L21 5 C17.5 4.5 14 4.8 12 6.2 Z M12 6.2 L12 19.8 M5.6 8.6 C7.2 8.5 8.6 8.7 9.8 9.2 M5.6 12 C7.2 11.9 8.6 12.1 9.8 12.6 M18.4 8.6 C16.8 8.5 15.4 8.7 14.2 9.2 M18.4 12 C16.8 11.9 15.4 12.1 14.2 12.6';
  static const compass = 'M12 2.6 C13.2 2.6 14 3.4 14 4.6 C14 5.8 13.2 6.6 12 6.6 C10.8 6.6 10 5.8 10 4.6 C10 3.4 10.8 2.6 12 2.6 Z M11.2 6.5 L5.5 20.8 M12.8 6.5 L18.5 20.8 M7.2 15.2 C10 17.6 14 17.6 16.8 15.2';
  static const laurel = 'M12 20.8 C6.6 19.4 4.2 13.6 6 5.4 M12 20.8 C17.4 19.4 19.8 13.6 18 5.4 M6 8.2 C3.8 7.6 3 5.8 3.4 3.8 C5.6 4.4 6.6 6 6 8.2 Z M5.3 12.6 C3 12.6 1.8 11 1.8 8.9 C4.1 9 5.4 10.4 5.3 12.6 Z M6.6 16.6 C4.4 17.2 2.7 16.1 2.1 14.1 C4.3 13.6 6 14.6 6.6 16.6 Z M18 8.2 C20.2 7.6 21 5.8 20.6 3.8 C18.4 4.4 17.4 6 18 8.2 Z M18.7 12.6 C21 12.6 22.2 11 22.2 8.9 C19.9 9 18.6 10.4 18.7 12.6 Z M17.4 16.6 C19.6 17.2 21.3 16.1 21.9 14.1 C19.7 13.6 18 14.6 17.4 16.6 Z';
  static const lens = 'M10.2 3.4 C14 3.4 17 6.4 17 10.2 C17 14 14 17 10.2 17 C6.4 17 3.4 14 3.4 10.2 C3.4 6.4 6.4 3.4 10.2 3.4 Z M15.2 15.2 L21 21 M6.2 10.2 C6.2 8 8 6.2 10.2 6.2';
}

Path glyphPath(String d) {
  final p = Path(), t = RegExp(r'[MLCZ]|-?\d+(?:\.\d+)?').allMatches(d).map((m) => m[0]!).toList();
  var i = 0;
  double n() => double.parse(t[i++]);
  while (i < t.length) {
    switch (t[i++]) {
      case 'M': p.moveTo(n(), n());
      case 'L': p.lineTo(n(), n());
      case 'C': p.cubicTo(n(), n(), n(), n(), n(), n());
      case 'Z': p.close();
      default: throw FormatException('glyph path: $d');
    }
  }
  return p;
}

class EngravedGlyph extends StatelessWidget {
  const EngravedGlyph(this.d, {super.key, this.size = 24, required this.color});
  final String d;
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: size, child: CustomPaint(painter: _Engraved(d, color)));
}

class _Engraved extends CustomPainter {
  _Engraved(this.d, this.color);
  final String d;
  final Color color;
  @override
  void paint(Canvas canvas, Size s) {
    canvas.scale(s.width / 24);
    canvas.drawPath(glyphPath(d), Paint()..color = color..style = PaintingStyle.stroke..strokeWidth = 1.35..strokeJoin = StrokeJoin.round..strokeCap = StrokeCap.round);
  }

  @override
  bool shouldRepaint(_Engraved old) => old.d != d || old.color != color;
}
