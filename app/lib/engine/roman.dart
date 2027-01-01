// T-092: Roman numerals, for drawing only (app.js roman). Engines and stored values stay plain numbers; a screen
// draws romanText, whose spoken label is the plain number. 0, a negative and anything over 3999 stay as they are.
import 'package:flutter/widgets.dart';

String roman(int n) {
  if (n < 1 || n > 3999) return '$n';
  const v = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
  const r = ['M', 'CM', 'D', 'CD', 'C', 'XC', 'L', 'XL', 'X', 'IX', 'V', 'IV', 'I'];
  final out = StringBuffer();
  for (var i = 0; i < v.length; i++) {
    while (n >= v[i]) {
      out.write(r[i]);
      n -= v[i];
    }
  }
  return out.toString();
}

/// "Day 55 of 730" drawn as "Day LV of DCCXXX" and spoken as written. [plain] carries the numbers; the ones to draw
/// plain (minutes, dates) go in braces: "Week 12 · {27 Dec–1 Jan}".
String romanize(String plain) => plain.splitMapJoin(
      RegExp(r'\{[^}]*\}|\d+'),
      onMatch: (m) => m[0]!.startsWith('{') ? m[0]!.substring(1, m[0]!.length - 1) : roman(int.parse(m[0]!)),
    );
String unbrace(String plain) => plain.replaceAll(RegExp(r'[{}]'), '');

Text romanText(String plain, {Key? key, TextStyle? style, int? maxLines, TextOverflow? overflow, TextAlign? textAlign}) =>
    Text(romanize(plain), key: key, style: style, maxLines: maxLines, overflow: overflow, textAlign: textAlign, semanticsLabel: unbrace(plain));
