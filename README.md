# host-block

Minimal **Manifest V3** host/domain blocker via **declarativeNetRequest**.

- List tiers: Light → Ultimate (change triggers update)  
- ↻ manual refresh · auto-updates daily  
- No bundled list · local storage only  
- One source tree for **Firefox**, **Chrome**, and **Safari**

Default lists: [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) (GPL-3.0). Not affiliated.

| Browser | List tiers | Notes |
|---------|------------|--------|
| Firefox | Light → Ultimate | Dual `background.scripts` |
| Chrome 121+ | Light → Ultimate | `service_worker`; ~30k dynamic DNR rules |
| Safari | **Light only** | ~150k content-blocker domain budget |

## Dev install

| Browser | Steps |
|---------|--------|
| **Firefox** | `about:debugging` → *This Firefox* → *Load Temporary Add-on* → `manifest.json` |
| **Chrome / Edge** | `chrome://extensions` → *Developer mode* → *Load unpacked* → this folder |
| **Safari 17+ / 27** | Settings → Advanced → *Show features for web developers* → Developer → *Add Temporary Extension…* → this folder (allow unsigned if prompted) |

## Package for publish

```bash
chmod +x package.sh   # once

./package.sh zip       # host-block.zip
./package.sh firefox   # host-block-firefox.zip
./package.sh safari    # regenerate ./safari Xcode project
./package.sh all       # all of the above
```

Or run the commands by hand:

### Chrome Web Store / Edge Add-ons

```bash
zip -r -X host-block.zip \
  manifest.json background.js popup.html popup.js icons \
  -x "*.DS_Store" "*/.DS_Store"
```

Upload `host-block.zip` at [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) or [Partner Center](https://partner.microsoft.com/dashboard) (Edge).

### Firefox Add-ons (AMO)

```bash
zip -r -X host-block-firefox.zip \
  manifest.json background.js popup.html popup.js icons \
  -x "*.DS_Store" "*/.DS_Store"
```

1. https://addons.mozilla.org/developers/ → *Submit a New Add-on*  
2. Upload `host-block-firefox.zip`  
3. Before store listing: set a real `browser_specific_settings.gecko.id` (not `@local`) if required  
4. Source is self-contained (no build step)

### Safari (App Store / TestFlight)

Safari ships extensions inside a containing app (Xcode 16+ / 27+):

```bash
# Point at Xcode if needed
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
# or: /Applications/Xcode-beta.app/Contents/Developer

xcrun safari-web-extension-packager \
  --app-name "Host Block" \
  --bundle-identifier app.yourorg.host-block \
  --swift --no-prompt --force \
  --project-location ./safari \
  .
```

Then:

1. Open `safari/Host Block/Host Block.xcodeproj`  
2. Scheme **Host Block (macOS)** (or iOS) · set **Signing Team** yourself  
3. Product → Archive → Distribute App → App Store Connect  
4. Or run locally → Safari → Settings → Extensions → enable **Host Block**  

Unsigned/ad-hoc builds: Safari → **Develop** → *Allow Unsigned Extensions* (resets when Safari quits).

**Without a Mac:** [App Store Connect → Safari Web Extension Packager](https://developer.apple.com/documentation/safariservices/packaging-and-distributing-safari-web-extensions-with-app-store-connect) — upload the same web resources (manifest + JS/HTML/icons).

### Version bump

Edit `version` in `manifest.json` before packaging. Xcode app version is separate (`MARKETING_VERSION` / General tab).

## Privacy

No analytics. Network only when updating lists (jsDelivr / GitHub raw).  
`data_collection_permissions: none`. Blocking is DNR-only — no page access; grey Safari toolbar icon is normal.
