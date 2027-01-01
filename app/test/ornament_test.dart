// T-092: what the phone app and the website both draw is the same on both: the tab bar's temple and book, and every
// Roman numeral a plan day can need.
import 'dart:convert';
import 'dart:io';

import 'package:app/engine/roman.dart';
import 'package:app/widgets/ornament.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('the website tab bar draws the same temple and book', () {
    final html = File('../platform/index.html').readAsStringSync();
    final bar = html.substring(html.indexOf('id="tabbar"'));
    for (final g in [Glyphs.temple, Glyphs.book]) {
      expect(bar.contains('viewBox="0 0 24 24"') && bar.contains('d="$g"'), isTrue);
    }
  });

  test('every glyph is a path the painter can read', () {
    for (final g in [Glyphs.temple, Glyphs.book, Glyphs.compass, Glyphs.laurel, Glyphs.lens]) {
      final b = glyphPath(g).getBounds();
      expect(b.left >= 0 && b.top >= 0 && b.right <= 24 && b.bottom <= 24, isTrue, reason: '$b');
    }
  });

  test('roman() is the website\'s roman() for 0 to 730 and past its range', () {
    final js = File('../platform/js/app.js').readAsStringSync();
    final i = js.indexOf('  function roman(n) {'), fn = js.substring(i, js.indexOf('\n  }\n', i) + 4);
    final ns = [for (var n = 0; n <= 730; n++) n, 3999, 4000];
    final r = Process.runSync('node', ['-e', '$fn\nconsole.log(JSON.stringify(${jsonEncode(ns)}.map(n => String(roman(n)))))']);
    expect(r.exitCode, 0, reason: '${r.stderr}');
    expect((jsonDecode(r.stdout as String) as List).cast<String>(), [for (final n in ns) roman(n)]);
    expect([4, 9, 14, 40, 55, 388, 730].map(roman), ['IV', 'IX', 'XIV', 'XL', 'LV', 'CCCLXXXVIII', 'DCCXXX']);
  });
}
