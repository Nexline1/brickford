#!/usr/bin/env bash
# T-090 plant runner (T-084's shape). Each plant edits one file in place, runs one gate, and must see it
# exit 1 with a T-090 / T-084 check (or the named one) among its FAILs. The file is restored from a copy
# taken first, on every exit path, and compared byte for byte (cmp); a restore that does not compare
# identical stops the script (exit 3). sha256 of every planted file is printed before and after.
# Usage: loop/specs/T-090-restart-dec18/plants.sh [name ...]      outputs: verification/plant-NAME.txt
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="$(dirname "$0")/verification"; mkdir -p "$OUT"
APP="$ROOT/platform/js/app.js"; CSS="$ROOT/platform/css/style.css"; DART="$ROOT/app/lib/engine/engine.dart"; PD="$ROOT/tools/plan-dates.js"
export TZ=America/Los_Angeles PATH="/opt/flutter/bin:$PATH"
BAK=""; TARGET=""; CHILD=""; MISSED=0
echo "plants against $ROOT ($(cd "$ROOT" && git rev-parse --short HEAD))"
sums() { for f in "$APP" "$CSS" "$DART" "$PD"; do echo "  $(sha256sum "$f" | cut -c1-64)  ${f#$ROOT/}"; done; }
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

plant() {  # name file "command" old new expect   (old must occur exactly once in file; expect: a regex one FAIL line must match)
  local name="$1" file="$2" cmd="$3" old="$4" new="$5" expect="$6"
  TARGET="$file"; BAK="$(mktemp)"; cp "$file" "$BAK"
  python3 - "$file" "$old" "$new" <<'PY' || { echo "PLANT $name: pattern not found exactly once"; restore; MISSED=$((MISSED + 1)); return 2; }
import sys; p, a, b = sys.argv[1:4]; s = open(p).read()
if s.count(a) != 1: sys.exit(1)
open(p, "w").write(s.replace(a, b))
PY
  echo "== plant $name -> $cmd"
  (cd "$ROOT" && exec timeout 3000 bash -c "$cmd") > "$OUT/plant-$name.txt" 2>&1 &
  CHILD=$!; wait "$CHILD"; local rc=$?; CHILD=""
  restore
  grep -E "^  FAIL|^PASS|FAILED|\[E\]|Some tests failed" "$OUT/plant-$name.txt" | cut -c1-260 | head -8
  local hit=0; grep -E "$expect" "$OUT/plant-$name.txt" >/dev/null && hit=1
  echo "  exit $rc, expected failure $( [ $hit -eq 1 ] && echo seen || echo 'NOT SEEN' ) ($( [ $rc -ne 0 ] && [ $hit -eq 1 ] && echo 'caught, as required' || echo 'NOT CAUGHT' ))"
  { [ $rc -ne 0 ] && [ $hit -eq 1 ]; } || MISSED=$((MISSED + 1))
  echo "exit $rc" >> "$OUT/plant-$name.txt"
}
# The fill's two scales (the sweep's --w and the resting transform), both pinned to 0.
FROZEN_OLD=$(cat <<'X'
<i style="--w:' + f + "; transform:scaleX(" + f + ');"></i>
X
)
FROZEN_NEW=$(cat <<'X'
<i style="--w:0; transform:scaleX(0);"></i>
X
)
LOGIC="node tools/verify-logic.js"; DESIGN="node tools/verify-design.js"; FLOWS="node tools/verify-flows.js"
want="${*:-paused-schedules pack-from-cut owed-paused-trusted drop-a-lecture sim-packs-from-cut no-gold fill-unweighted plan-count-off paused-seal render-writes fill-frozen count-left-label dart-paused-schedules}"
for n in $want; do case "$n" in
  # verify-logic. The paused window schedules again (Frontier items: v3 has no row there).
  paused-schedules) plant "$n" "$APP" "$LOGIC" '    if (isPaused(iso)) return [];' '' 'FAIL  T-090: every study day' ;;
  # Packing from the 30 Nov cutover again: the restart is undone.
  pack-from-cut) plant "$n" "$APP" "$LOGIC" 'for (let day = start; day < planDays(); day++) {' 'for (let day = cut; day < planDays(); day++) {' 'FAIL  T-084 / T-090: Plan v3.s lines start' ;;
  # A date frozen in the paused window trusted: Monty Hall frozen 1 Dec reads 13 days late on 20 Dec.
  owed-paused-trusted) plant "$n" "$APP" "$LOGIC" ' && !isPaused(sf) ? sf : iso;' ' ? sf : iso;' 'FAIL  T-090: a lecture frozen on 1 Dec' ;;
  # One lecture dropped from a line (the owner: "don't drop").
  drop-a-lecture) plant "$n" "$APP" "$LOGIC" 'if (seen.has(k) || !v2Schedulable(f.l)) return;' 'if (seen.has(k) || !v2Schedulable(f.l) || k === "math110.1.4") return;' 'FAIL  T-084 / T-090: each line' ;;
  # The simulation packs from the cutover: the app and plan-dates.js disagree.
  sim-packs-from-cut) plant "$n" "$PD" "$LOGIC" 'start = app.startIdx != null ? app.startIdx : cut;' 'start = cut;' 'FAIL  T-084: every v3 day equals' ;;
  # verify-design. Full is not gold.
  no-gold) plant "$n" "$CSS" "$DESIGN" '.bar.gold > i { background: var(--gold); }' '' 'FAIL  T-090 .*all three cleared' ;;
  # A lecture spanning two days counts whole on each day.
  fill-unweighted) plant "$n" "$APP" "$DESIGN" 'const w = it => 1 / (it.spanN || 1);' 'const w = it => 1;' 'FAIL  T-090 390px: on Sun 20 Dec' ;;
  # The plan total off by one.
  plan-count-off) plant "$n" "$APP" "$DESIGN" 'return { n, of: _planKeys.length, last:' 'return { n, of: _planKeys.length + 1, last:' 'FAIL  T-090 .*the plan line' ;;
  # A paused day treated as an ordinary empty day: Calibration row and the seal button come back.
  paused-seal) plant "$n" "$APP" "$DESIGN" '      (paused
        // T-090' '      (false
        // T-090' 'FAIL  T-090 .*Thu 17 Dec \(paused\)' ;;
  # Drawing the bar saves (a render that writes).
  render-writes) plant "$n" "$APP" "$DESIGN" '    const pp = planProgress();
    const plan =' '    const pp = planProgress(); save();
    const plan =' 'FAIL  T-090 .*writes nothing' ;;
  # The fill drawn empty whatever the state (the rule is there, the pixels do not move).
  fill-frozen) plant "$n" "$APP" "$DESIGN" "$FROZEN_OLD" "$FROZEN_NEW" 'FAIL  T-090 .*moves the fill' ;;
  # verify-flows: the count gone from the bar's label (it is read there since T-090).
  count-left-label) plant "$n" "$APP" "$FLOWS" 'const label = n + " / " + sched.length + " today"' 'const label = n + " of " + sched.length' 'FAIL  \(c\) the dashboard shows a count for today' ;;
  # The Dart engine schedules the paused window again: flutter test fails.
  dart-paused-schedules) plant "$n" "$DART" "cd app && flutter test test/plan_v3_test.dart" '    if (isPaused(iso)) return [];
' '' 'Some tests failed' ;;
  *) echo "unknown plant $n"; MISSED=$((MISSED + 1)) ;;
esac; done
echo "sha256 after:"; sums
echo "$MISSED plant(s) not caught"
[ $MISSED -eq 0 ]
