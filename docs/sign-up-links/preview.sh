#!/bin/sh
# Refreshes only section 104’s screens in the local preview: sh docs/sign-up-links/preview.sh <design scratchpad> <temp dir>
set -e
G="$1"; T="$2"; cp docs/sign-up-links/pages115.cjs "$G/gen/pages115.cjs"
grep -q pages115 "$G/gen/build.cjs" || { cp "$G/gen/build.cjs" "$G/gen/build.cjs.bak115"; sed -i "/pages114.cjs/a pages.push(...require('./pages115.cjs')); // Section 104, sign-up links for staff" "$G/gen/build.cjs"; }
F="$G/ds/project/04-flows.md"; grep -q '^## 104\.' "$F" || { cp "$F" "$F.bak115"; printf '\n\n' >> "$F"; cat docs/sign-up-links/flows-104.md >> "$F"; }
rm -rf "$T/ds" "$T/harness"; mkdir -p "$T/ds"
(cd "$G" && node gen/build.cjs "$T/ds")
mkdir -p "$T/one/project/components"; rm -rf "$T/one/project/components/"*
cp "$G/ds/project/tokens.json" "$T/one/project/"
for d in "$T"/ds/project/components/SignUpLink*; do cp -r "$d" "$T/one/project/components/"; mkdir -p "$G/ds/project/components/$(basename "$d")"; cp "$d"/* "$G/ds/project/components/$(basename "$d")/"; done
(cd "$G" && node gen/harness.cjs "$T/one" "$T/harness")
for f in "$T"/harness/SignUpLink*.html; do sed -i -E 's/<style>html\{width:[0-9]+px\}<\/style>//' "$f"; cp "$f" "$G/harness/"; done
(cd "$G" && node gen/preview-index.cjs ds harness)
