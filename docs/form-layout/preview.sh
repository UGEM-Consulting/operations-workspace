#!/bin/sh
# Refreshes only section 101’s screens in the local preview: sh docs/form-layout/preview.sh <design scratchpad> <temp dir>
set -e
G="$1"; T="$2"; cp docs/form-layout/pages112.cjs "$G/gen/pages112.cjs"
grep -q pages112 "$G/gen/build.cjs" || { cp "$G/gen/build.cjs" "$G/gen/build.cjs.bak112"; sed -i "/pages111.cjs/a pages.push(...require('./pages112.cjs')); // Section 101, one layout for long forms" "$G/gen/build.cjs"; }
rm -rf "$T/ds" "$T/harness"; mkdir -p "$T/ds"
(cd "$G" && node gen/build.cjs "$T/ds")
mkdir -p "$T/one/project/components"; rm -rf "$T/one/project/components/"*
cp "$G/ds/project/tokens.json" "$T/one/project/"
for d in "$T"/ds/project/components/LongForm*; do cp -r "$d" "$T/one/project/components/"; mkdir -p "$G/ds/project/components/$(basename "$d")"; cp "$d"/* "$G/ds/project/components/$(basename "$d")/"; done
(cd "$G" && node gen/harness.cjs "$T/one" "$T/harness")
for f in "$T"/harness/LongForm*.html; do sed -i -E 's/<style>html\{width:[0-9]+px\}<\/style>//' "$f"; cp "$f" "$G/harness/"; done
(cd "$G" && node gen/preview-index.cjs ds harness)
