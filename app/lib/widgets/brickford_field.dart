// The input (T-092): a leaf with a hairline edge, navy while focused, a quiet prefix icon, explicit padding.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../theme/theme.dart';
import '../theme/tokens.dart';

class BrickfordField extends StatelessWidget {
  const BrickfordField({
    super.key,
    required this.icon,
    this.hint,
    this.controller,
    this.onChanged,
    this.onSubmitted,
    this.autofocus = false,
    this.obscure = false,
    this.keyboardType,
    this.minLines,
    this.maxLines = 1,
    this.id,
  });

  final IconData icon;
  final String? hint;
  final TextEditingController? controller;
  final ValueChanged<String>? onChanged, onSubmitted;
  final bool autofocus;

  /// A secret: dots, no suggestions, no autocorrect.
  final bool obscure;
  final TextInputType? keyboardType;

  /// A multi-line field (the Treasury's offer): grows between [minLines] and [maxLines].
  final int? minLines, maxLines;

  /// The semantics identifier (what a browser harness finds it by).
  final String? id;

  // T-092: a ruled box on the paper; the rule turns navy while it is being written in.
  static const _rule = OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(Tokens.radius)), borderSide: BorderSide(color: Tokens.hairline));
  static const _focus = OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(Tokens.radius)), borderSide: BorderSide(color: Tokens.accent, width: 1.5));

  @override
  Widget build(BuildContext context) {
    final field = TextField(
      controller: controller,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
      autofocus: autofocus,
      obscureText: obscure,
      keyboardType: keyboardType,
      minLines: minLines,
      maxLines: maxLines,
      enableSuggestions: !obscure,
      autocorrect: !obscure,
      style: fieldStyle(body(15)),
      decoration: InputDecoration(
        filled: true,
        fillColor: Tokens.fieldFill,
        hintText: hint,
        hintStyle: fieldStyle(body(15, color: Tokens.ink2)),
        prefixIcon: Icon(icon, color: Tokens.quiet),
        contentPadding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 16.h),
        border: _rule,
        enabledBorder: _rule,
        focusedBorder: _focus,
        disabledBorder: _rule,
        errorBorder: _rule,
        focusedErrorBorder: _focus,
      ),
    );
    return id == null ? field : Semantics(identifier: id, child: field);
  }
}
