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

All artifacts land in **`dist/`** (gitignored — regenerate anytime).

```bash
chmod +x package.sh   # once

./package.sh zip       # dist/host-block-chrome.zip
./package.sh firefox   # dist/host-block-firefox.zip
./package.sh safari    # dist/safari/… Xcode project
./package.sh all       # all of the above
./package.sh clean     # remove dist/
```

| Output | Use |
|--------|-----|
| `dist/host-block-chrome.zip` | Chrome Web Store, Edge Add-ons, sideload |
| `dist/host-block-firefox.zip` | [Firefox AMO](https://addons.mozilla.org/developers/) |
| `dist/safari/Host Block/Host Block.xcodeproj` | Safari App Store / TestFlight / local Run |

### Chrome Web Store / Edge Add-ons

```bash
./package.sh zip
# upload dist/host-block-chrome.zip
```

[Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) · [Partner Center](https://partner.microsoft.com/dashboard) (Edge)

### Firefox Add-ons (AMO)

```bash
./package.sh firefox
# upload dist/host-block-firefox.zip
```

1. https://addons.mozilla.org/developers/ → *Submit a New Add-on*  
2. Before listing: use a real `browser_specific_settings.gecko.id` (not `@local`) if required  
3. Source is self-contained (no compile step)

### Safari (App Store / TestFlight)

```bash
# Optional if Xcode isn’t the active developer dir:
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

./package.sh safari
open "dist/safari/Host Block/Host Block.xcodeproj"
```

Resources are **copied** into the Xcode project (only manifest/JS/HTML/icons). Re-run `./package.sh safari` after web source changes, then rebuild in Xcode.

**Auto-signing** (so you don’t re-pick Team after every package):

```bash
# Option A — one-time local file (gitignored)
cp .signing.example .signing
# edit .signing → DEVELOPMENT_TEAM=YourTeamID

# Option B — environment
export DEVELOPMENT_TEAM=YourTeamID

# Option C — nothing: uses Xcode’s last-selected team if set
./package.sh safari   # prints Signing: DEVELOPMENT_TEAM=…
```

Team ID: Xcode → Settings → Accounts → your team, or  
`defaults read com.apple.dt.Xcode IDEProvisioningTeamManagerLastSelectedTeamID`

1. Open **`dist/safari/...`** (not a top-level `./safari`)  
2. Scheme **Host Block (macOS)** (or iOS) → Run (Team should already be set)  
3. Archive → App Store Connect when publishing  
4. Safari → Settings → Extensions → enable **Host Block**  

Unsigned/ad-hoc: Safari → **Develop** → *Allow Unsigned Extensions* (resets when Safari quits).

**Without a Mac:** [App Store Connect Safari Web Extension Packager](https://developer.apple.com/documentation/safariservices/packaging-and-distributing-safari-web-extensions-with-app-store-connect) — upload the same web resources from the repo root.

### Version bump

Edit `version` in `manifest.json` before packaging. Xcode app version is separate (`MARKETING_VERSION` / General tab).

## Privacy

No analytics. Network only when updating lists (jsDelivr / GitHub raw).  
`data_collection_permissions: none`. Blocking is DNR-only — no page access; grey Safari toolbar icon is normal.
