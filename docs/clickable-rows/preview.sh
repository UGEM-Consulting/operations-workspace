#!/bin/sh
# Refreshes only section 103’s screens in the local preview: sh docs/clickable-rows/preview.sh <design scratchpad> <temp dir>
set -e
G="$1"; T="$2"; cp docs/clickable-rows/pages114.cjs "$G/gen/pages114.cjs"
grep -q pages114 "$G/gen/build.cjs" || { cp "$G/gen/build.cjs" "$G/gen/build.cjs.bak114"; sed -i "/pages113.cjs/a pages.push(...require('./pages114.cjs')); // Section 103, rows open their record" "$G/gen/build.cjs"; }
F="$G/ds/project/04-flows.md"; grep -q '^## 103\.' "$F" || { cp "$F" "$F.bak114"; printf '\n\n' >> "$F"; cat docs/clickable-rows/flows-103.md >> "$F"; }
rm -rf "$T/ds" "$T/harness"; mkdir -p "$T/ds"
(cd "$G" && node gen/build.cjs "$T/ds")
mkdir -p "$T/one/project/components"; rm -rf "$T/one/project/components/"*
cp "$G/ds/project/tokens.json" "$T/one/project/"
for d in "$T"/ds/project/components/RowsOpen*; do cp -r "$d" "$T/one/project/components/"; mkdir -p "$G/ds/project/components/$(basename "$d")"; cp "$d"/* "$G/ds/project/components/$(basename "$d")/"; done
(cd "$G" && node gen/harness.cjs "$T/one" "$T/harness")
for f in "$T"/harness/RowsOpen*.html; do sed -i -E 's/<style>html\{width:[0-9]+px\}<\/style>//' "$f"; cp "$f" "$G/harness/"; done
(cd "$G" && node gen/preview-index.cjs ds harness)
