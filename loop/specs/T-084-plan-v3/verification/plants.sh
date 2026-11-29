#!/usr/bin/env bash
# T-084 plant runner (the T-067 shape). Each plant edits one file in place, runs one gate, and must
# see it exit 1. The file is restored from a copy taken first, on every exit path, and compared byte
# for byte (cmp); a restore that does not compare identical stops the script (exit 3). sha256 of
# every planted file is printed before the first plant and after the last.
# The four the spec names come first (floor-120, maths-from-130-0-6, drop-all-tracks, arrival-18);
# the rest prove the other T-084 checks can fail.
# Usage: loop/specs/T-084-plan-v3/verification/plants.sh [name ...]
set -u
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
OUT="$(dirname "$0")"
APP="$ROOT/platform/js/app.js"; CUR="$ROOT/platform/data/curriculum.js"; DART="$ROOT/app/lib/engine/engine.dart"
BAK=""; TARGET=""; CHILD=""; MISSED=0
echo "plants against $ROOT ($(cd "$ROOT" && git rev-parse --short HEAD))"
sums() { for f in "$APP" "$CUR" "$DART"; do echo "  $(sha256sum "$f" | cut -c1-64)  ${f#$ROOT/}"; done; }
echo "sha256 before:"; sums
restore() {
  if [ -n "$BAK" ] && [ -f "$BAK" ]; then
    cp "$BAK" "$TARGET"
    if cmp -s "$BAK" "$TARGET"; then echo "  restored ${TARGET#$ROOT/} (cmp identical)"; rm -f "$BAK"; BAK=""
    else echo "  RESTORE FAILED: $TARGET differs from its copy $BAK (kept)"; BAK=""; exit 3; fi
  fi
}
trap 'restore' EXIT
trap 'restore; [ -n "$CHILD" ] && kill "$CHILD" 2>/dev/null; exit 130' INT TERM HUP

plant() {  # name file gate old new [gate args]   (old must occur exactly once in file)
  local name="$1" file="$2" gate="$3" old="$4" new="$5" args="${6:-}"
  TARGET="$file"; BAK="$(mktemp)"; cp "$file" "$BAK"
  python3 - "$file" "$old" "$new" <<'PY' || { echo "PLANT $name: pattern not found exactly once"; restore; MISSED=$((MISSED + 1)); return 2; }
import sys; p, a, b = sys.argv[1:4]; s = open(p).read()
if s.count(a) != 1: sys.exit(1)
open(p, "w").write(s.replace(a, b))
PY
  echo "== plant $name -> node tools/verify-$gate.js $args"
  (cd "$ROOT" && exec timeout 3000 node "tools/verify-$gate.js" $args) > "$OUT/plant-$name.txt" 2>&1 &
  CHILD=$!; wait "$CHILD"; local rc=$?; CHILD=""
  restore
  grep -E "^  FAIL|^PASS|invariant\(s\) FAILED|checks FAILED" "$OUT/plant-$name.txt" | cut -c1-260 | head -8
  echo "  exit $rc ($( [ $rc -eq 1 ] && echo 'caught, as required' || echo 'NOT CAUGHT' ))"
  [ $rc -eq 1 ] || MISSED=$((MISSED + 1))
  echo "exit $rc" >> "$OUT/plant-$name.txt"
}

want="${*:-floor-120 maths-from-130-0-6 drop-all-tracks arrival-18 cap-ignored frozen-date-trusted optional-day-missed dart-floor}"
for n in $want; do case "$n" in
  # The floor dropped to 120: days of two hours pass for the owner's 2.5.
  floor-120) plant "$n" "$APP" logic 'const V3_FLOOR = 150, V3_CAP = 180' 'const V3_FLOOR = 120, V3_CAP = 180' ;;
  # Maths starts at math130.0.6: Monty Hall is skipped.
  maths-from-130-0-6) plant "$n" "$APP" logic 'if (seen.has(k) || !v2Schedulable(f.l)) return;' 'if (seen.has(k) || !v2Schedulable(f.l) || k === "math130.0.5") return;' ;;
  # The 5-29 Nov drop extended to every track: those days lose their AI / Build and Storytelling too.
  drop-all-tracks) plant "$n" "$APP" logic 'const v3Dropped = (iso, track) => track === "Theory" && iso >= V3_MATH_FROM' 'const v3Dropped = (iso, track) => iso >= V3_MATH_FROM' ;;
  # Arrival back to 18 months: the gates sum to 33, the plan is 1003 study days.
  arrival-18) plant "$n" "$CUR" logic 'months: 9, req: "Employed' 'months: 18, req: "Employed' ;;
  # The cap ignored (240): days run past 180 when a day in [150, 180] exists.
  cap-ignored) plant "$n" "$APP" logic 'const V3_FLOOR = 150, V3_CAP = 180' 'const V3_FLOOR = 150, V3_CAP = 240' ;;
  # A maths date frozen on 5-29 Nov trusted again: Monty Hall is owed from 5 Nov on 1 Dec.
  frozen-date-trusted) plant "$n" "$APP" logic '&& !v3Dropped(sf, it.track) ? sf : iso;' '? sf : iso;' ;;
  # A day whose only lecture is optional (Fri 20 Nov) reads by activity again, not completed.
  optional-day-missed) plant "$n" "$APP" logic 'if (real.length && !sched.length) return "completed";' '' ;;
  # The Dart floor 165: the Flutter plan no longer equals app.js on v3 days.
  dart-floor) plant "$n" "$DART" app 'static const int V3_FLOOR = 150' 'static const int V3_FLOOR = 165' --no-plants ;;
  *) echo "unknown plant $n"; MISSED=$((MISSED + 1)) ;;
esac; done
echo "sha256 after:"; sums
echo "$MISSED plant(s) not caught"
[ $MISSED -eq 0 ]
