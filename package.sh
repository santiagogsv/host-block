#!/usr/bin/env bash
# Bundle Host Block for store upload / sideload.
# All outputs go under ./dist (gitignored).
#
# Usage:
#   ./package.sh zip      → dist/host-block-chrome.zip       (Chrome / Edge)
#   ./package.sh firefox  → dist/host-block-firefox.zip      (AMO)
#   ./package.sh safari   → dist/safari/… Xcode project
#   ./package.sh all      → zip + firefox + safari
#   ./package.sh clean    → remove dist/
set -euo pipefail
cd "$(dirname "$0")"

NAME="host-block"
DIST="dist"
FILES=(manifest.json background.js popup.html popup.js icons)

ensure_dist() {
  mkdir -p "$DIST"
}

zip_ext() {
  local out="$1"
  ensure_dist
  rm -f "$out"
  zip -r -X "$out" "${FILES[@]}" -x "*.DS_Store" "*/.DS_Store"
  echo "Wrote $out ($(du -h "$out" | awk '{print $1}'))"
}

cmd_zip() {
  zip_ext "$DIST/${NAME}-chrome.zip"
}

cmd_firefox() {
  zip_ext "$DIST/${NAME}-firefox.zip"
  echo "Upload $DIST/${NAME}-firefox.zip at https://addons.mozilla.org/developers/"
}

cmd_safari() {
  if [[ -z "${DEVELOPER_DIR:-}" ]]; then
    if [[ -d /Applications/Xcode-beta.app ]]; then
      export DEVELOPER_DIR=/Applications/Xcode-beta.app/Contents/Developer
    elif [[ -d /Applications/Xcode.app ]]; then
      export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
    fi
  fi
  if ! xcrun --find safari-web-extension-packager &>/dev/null; then
    echo "error: safari-web-extension-packager not found (need Xcode 16+ / 27+)" >&2
    exit 1
  fi
  ensure_dist
  xcrun safari-web-extension-packager \
    --app-name "Host Block" \
    --bundle-identifier app.local.host-block \
    --swift --no-prompt --force --no-open \
    --project-location "$DIST/safari" \
    .
  echo "Xcode project: $DIST/safari/Host Block/Host Block.xcodeproj"
  echo "Open → scheme Host Block (macOS) → set your Team → Run → enable in Safari Settings"
}

cmd_clean() {
  rm -rf "$DIST"
  echo "Removed $DIST/"
}

case "${1:-}" in
  zip) cmd_zip ;;
  firefox) cmd_firefox ;;
  safari) cmd_safari ;;
  all) cmd_zip; cmd_firefox; cmd_safari ;;
  clean) cmd_clean ;;
  *)
    echo "Usage: $0 {zip|firefox|safari|all|clean}" >&2
    exit 1
    ;;
esac
