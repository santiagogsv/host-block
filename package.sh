#!/usr/bin/env bash
# Bundle Host Block into dist/host-block.zip.
set -euo pipefail

[[ $# -eq 0 ]] || { echo "Usage: $0" >&2; exit 1; }

cd "$(dirname "$0")"

readonly DIST="dist"
readonly OUT="$DIST/host-block.zip"
readonly -a FILES=(manifest.json background.js popup.html popup.js icons)

rm -rf "$DIST"
mkdir -p "$DIST"
zip -r -X "$OUT" "${FILES[@]}" -x "*.DS_Store" "*/.DS_Store"
echo "Wrote $OUT ($(du -h "$OUT" | awk '{print $1}'))"
