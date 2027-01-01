#!/bin/bash
# T-093: each fault is put into its own copy of the repo's files and the gate must fail (exit 1). The working tree is never touched.
# usage: plants.sh <scratch dir>
R=$(cd "$(dirname "$0")/../../.." && pwd); W=$1; export TZ=America/Los_Angeles
plant() { # name gate file sed-expression expected-text
  local d=$W/plant-$1; rm -rf "$d"; mkdir -p "$d"
  (cd "$R" && tar cf - platform tools data docs loop/specs/T-067-plan-v2 loop/specs/T-054* app/lib sw.js loop/design 2>/dev/null) | tar xf - -C "$d"
  sed -i -E "$4" "$d/$3"; cmp -s "$d/$3" "$R/$3" && { echo "NOT PLANTED $1"; return; }
  (cd "$d" && node tools/verify-$2.js > out.txt 2>&1); local x=$?
  if [ $x -ne 0 ] && grep "FAIL" "$d/out.txt" | grep -q "$5"; then echo "caught   $1 (exit $x)"; else echo "MISSED   $1 (exit $x)"; fi
}
export -f plant; export R W
plant start-moved   logic platform/js/app.js 's/V3_START = "2027-01-03"/V3_START = "2027-01-04"/' "as locked" &
plant repacked      logic platform/js/app.js 's/out\.filter\(e => e\.k !== CARRIED\.key\)/out/' "already watched" &
plant start-date    logic platform/data/curriculum.js 's/DAR\.START_DATE = "2026-10-16"/DAR.START_DATE = "2026-10-18"/' "as locked" &
wait
plant gate-months   logic platform/data/curriculum.js '0,/months: 9/s/months: 9/months: 10/' "as locked" &
plant any-saturday  logic platform/js/app.js 's/if \(iso !== CARRIED\.date \|\| /if (!isRestDay(iso) || /' "on no other day" &
plant unwatched     logic platform/js/app.js 's/iso !== CARRIED\.date \|\| !\(S\.lessons\[CARRIED\.key\] \|\| \{\}\)\.done/iso !== CARRIED.date/' "not otherwise" &
wait
plant no-tick       design platform/js/app.js 's/if \(carried\) mark = "dfull";//' "T-093" &
wait
