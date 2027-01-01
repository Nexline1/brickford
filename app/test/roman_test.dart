// T-092: Roman numerals, drawn only. The table is written out, not computed; ornament_test.dart holds the website's
// roman() equal to this one over every plan day.
import 'dart:io';

import 'package:app/engine/roman.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('roman: the table, and what stays plain', () {
    const t = {1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 9: 'IX', 10: 'X', 14: 'XIV', 19: 'XIX', 21: 'XXI', 40: 'XL', 44: 'XLIV', 49: 'XLIX', 68: 'LXVIII',
      90: 'XC', 99: 'XCIX', 388: 'CCCLXXXVIII', 400: 'CD', 444: 'CDXLIV', 500: 'D', 688: 'DCLXXXVIII', 730: 'DCCXXX', 900: 'CM', 1994: 'MCMXCIV', 3999: 'MMMCMXCIX'};
    t.forEach((n, r) => expect(roman(n), r));
    expect([roman(0), roman(-3), roman(4000)], ['0', '-3', '4000']);
    expect({for (var n = 1; n <= 730; n++) roman(n)}.length, 730, reason: 'every plan day reads differently');
  });

  test('romanize: numbers in braces stay plain, and the spoken text is the plain one', () {
    expect(romanize('Day 55 of 730'), 'Day LV of DCCXXX');
    expect(romanize('Week 11 · {27 Dec–1 Jan}'), 'Week XI · 27 Dec–1 Jan');
    expect(unbrace('Week 11 · {27 Dec–1 Jan}'), 'Week 11 · 27 Dec–1 Jan');
    expect(romanize('0 of 3 today'), '0 of III today');
    final t = romanText('Gate 4 — {16 papers}');
    expect((t.data, t.semanticsLabel), ('Gate IV — 16 papers', 'Gate 4 — 16 papers'));
  });

  test('a row that draws numerals keeps dates, names and other data in braces, so they stay plain', () {
    final row = RegExp(r"^\s*(title|subtitle): (.*),$");
    var rows = 0;
    for (final f in Directory('lib/screens').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
      final lines = f.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        if (!lines[i].contains('numerals: true')) continue;
        rows++;
        for (var j = (i - 6).clamp(0, i); j < i + 4 && j < lines.length; j++) {
          final m = row.firstMatch(lines[j]);
          if (m == null) continue;
          // What is left outside the braces may only be Week, Gate or Phase and its number.
          final bare = m[2]!.replaceAll(RegExp(r'\{~?\$\{?[^}]*\}?\}?( h)?\}'), '').replaceAll(RegExp(r"['\u2014\u00b7 {}]"), '');
          expect(bare, matches(RegExp(r'^((Week|Gate|Phase)\$.*)?$')), reason: '${f.path}:${j + 1} ${lines[j].trim()}');
        }
      }
    }
    expect(rows, greaterThanOrEqualTo(6));
  });
}
