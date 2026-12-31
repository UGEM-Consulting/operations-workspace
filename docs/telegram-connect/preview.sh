#!/bin/sh
# Refreshes only section 105’s screens in the local preview: sh docs/telegram-connect/preview.sh <design scratchpad> <temp dir>
set -e
G="$1"; T="$2"; cp docs/telegram-connect/pages116.cjs "$G/gen/pages116.cjs"
grep -q pages116 "$G/gen/build.cjs" || { cp "$G/gen/build.cjs" "$G/gen/build.cjs.bak116"; sed -i "/pages115.cjs/a pages.push(...require('./pages116.cjs')); // Section 105, connect Telegram" "$G/gen/build.cjs"; }
F="$G/ds/project/04-flows.md"; grep -q '^## 105\.' "$F" || { cp "$F" "$F.bak116"; printf '\n\n' >> "$F"; cat docs/telegram-connect/flows-105.md >> "$F"; }
rm -rf "$T/ds" "$T/harness"; mkdir -p "$T/ds"
(cd "$G" && node gen/build.cjs "$T/ds")
mkdir -p "$T/one/project/components"; rm -rf "$T/one/project/components/"*
cp "$G/ds/project/tokens.json" "$T/one/project/"
for d in "$T"/ds/project/components/TgConnect*; do cp -r "$d" "$T/one/project/components/"; mkdir -p "$G/ds/project/components/$(basename "$d")"; cp "$d"/* "$G/ds/project/components/$(basename "$d")/"; done
(cd "$G" && node gen/harness.cjs "$T/one" "$T/harness")
for f in "$T"/harness/TgConnect*.html; do sed -i -E 's/<style>html\{width:[0-9]+px\}<\/style>//' "$f"; cp "$f" "$G/harness/"; done
(cd "$G" && node gen/preview-index.cjs ds harness)
