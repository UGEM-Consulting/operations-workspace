#!/bin/sh
# Refreshes only section 98's screens in the local preview: sh docs/load-recovery/preview.sh <design scratchpad> <temp dir>
set -e
G="$1"; T="$2"; cp docs/load-recovery/pages109.cjs "$G/gen/pages109.cjs"
grep -q pages109 "$G/gen/build.cjs" || { cp "$G/gen/build.cjs" "$G/gen/build.cjs.bak109"; sed -i "/pages108.cjs/a pages.push(...require('./pages109.cjs')); // Section 98, load recovery" "$G/gen/build.cjs"; }
rm -rf "$T/ds" "$T/harness"; mkdir -p "$T/ds"
(cd "$G" && node gen/build.cjs "$T/ds")
mkdir -p "$T/one/project/components"; rm -rf "$T/one/project/components/"*
cp "$G/ds/project/tokens.json" "$T/one/project/"
for d in "$T"/ds/project/components/LoadRecovery*; do cp -r "$d" "$T/one/project/components/"; mkdir -p "$G/ds/project/components/$(basename "$d")"; cp "$d"/* "$G/ds/project/components/$(basename "$d")/"; done
(cd "$G" && node gen/harness.cjs "$T/one" "$T/harness")
for f in "$T"/harness/LoadRecovery*.html; do sed -i -E 's/<style>html\{width:[0-9]+px\}<\/style>//' "$f"; cp "$f" "$G/harness/"; done
(cd "$G" && node gen/preview-index.cjs ds harness)
