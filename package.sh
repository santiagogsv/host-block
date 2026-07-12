#!/usr/bin/env bash
# Bundle Host Block for store upload / sideload.
# All outputs go under ./dist (gitignored).
#
# Usage:
#   ./package.sh          → clean dist/ and write dist/host-block.zip
set -euo pipefail
cd "$(dirname "$0")"

NAME="host-block"
DIST="dist"
FILES=(manifest.json background.js popup.html popup.js icons)

ensure_dist() {
  mkdir -p "$DIST"
}

clean_dist() {
  rm -rf "$DIST"
  ensure_dist
}

build() {
  local out="$DIST/${NAME}.zip"
  clean_dist
  zip -r -X "$out" "${FILES[@]}" -x "*.DS_Store" "*/.DS_Store"
  echo "Wrote $out ($(du -h "$out" | awk '{print $1}'))"
}

if [[ $# -ne 0 ]]; then
  echo "Usage: $0" >&2
  exit 1
fi

build
