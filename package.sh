#!/usr/bin/env bash
# Bundle Host Block for store upload / sideload.
# Usage:
#   ./package.sh zip          → host-block.zip  (Chrome Web Store, Edge, manual)
#   ./package.sh firefox      → host-block-firefox.zip  (AMO source zip)
#   ./package.sh safari       → regenerate Xcode wrapper under ./safari
#   ./package.sh all          → zip + firefox + safari
set -euo pipefail
cd "$(dirname "$0")"

NAME="host-block"
FILES=(manifest.json background.js popup.html popup.js icons)

zip_ext() {
  local out="$1"
  rm -f "$out"
  zip -r -X "$out" "${FILES[@]}" -x "*.DS_Store" "*/.DS_Store"
  echo "Wrote $out ($(du -h "$out" | awk '{print $1}'))"
}

cmd_zip() {
  zip_ext "${NAME}.zip"
}

cmd_firefox() {
  # Same payload as Chrome; AMO accepts a zip of the extension root.
  zip_ext "${NAME}-firefox.zip"
  echo "Upload ${NAME}-firefox.zip at https://addons.mozilla.org/developers/"
}

cmd_safari() {
  local xcode="${DEVELOPER_DIR:-}"
  if [[ -z "$xcode" ]]; then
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
  xcrun safari-web-extension-packager \
    --app-name "Host Block" \
    --bundle-identifier app.local.host-block \
    --swift --no-prompt --force --no-open \
    --project-location ./safari \
    .
  echo "Xcode project: ./safari/Host Block/Host Block.xcodeproj"
  echo "Open → scheme Host Block (macOS) → set your Team → Run → enable in Safari Settings"
}

case "${1:-}" in
  zip) cmd_zip ;;
  firefox) cmd_firefox ;;
  safari) cmd_safari ;;
  all) cmd_zip; cmd_firefox; cmd_safari ;;
  *)
    echo "Usage: $0 {zip|firefox|safari|all}" >&2
    exit 1
    ;;
esac
