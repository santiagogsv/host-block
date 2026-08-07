# host-block

Minimal **Manifest V3** host/domain blocker via **declarativeNetRequest**.

- List tiers: Light → Ultimate (change triggers update)  
- ↻ manual refresh · auto-updates daily  
- No bundled list · local storage only  
- One Manifest V3 package for **Firefox**, **Chrome**, and **Safari**

Default lists: [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) (GPL-3.0). Not affiliated.

| Browser | List tiers | Notes |
|---------|------------|--------|
| Firefox | Light → Ultimate | Dual `background.scripts` |
| Chrome 121+ | Light → Ultimate | `service_worker`; ~30k dynamic DNR rules |
| Safari | **Light only** | ~150k content-blocker domain budget; uses the standard MV3 package |

## Dev install

| Browser | Steps |
|---------|--------|
| **Firefox** | `about:debugging` → *This Firefox* → *Load Temporary Add-on* → `manifest.json` |
| **Chrome / Edge** | `chrome://extensions` → *Developer mode* → *Load unpacked* → this folder |
| **Safari (current beta)** | Settings → Advanced → *Show features for web developers* → Developer → *Add Temporary Extension…* → unpack `dist/host-block.zip` (allow unsigned if prompted) |

## Package for publish

All artifacts land in **`dist/`** (gitignored — regenerate anytime).

```bash
chmod +x package.sh   # once

./package.sh           # cleans dist/ and writes dist/host-block.zip (Chrome / Edge / Firefox / Safari)
```

| Output | Use |
|--------|-----|
| `dist/host-block.zip` | Chrome Web Store, Edge Add-ons, Firefox AMO, Safari local testing, and Xcode Cloud |

### Chrome Web Store / Edge Add-ons

```bash
./package.sh
# upload dist/host-block.zip
```

[Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) · [Partner Center](https://partner.microsoft.com/dashboard) (Edge)

### Firefox Add-ons (AMO)

```bash
./package.sh
# upload dist/host-block.zip
```

1. https://addons.mozilla.org/developers/ → *Submit a New Add-on*  
2. Before listing: use a real `browser_specific_settings.gecko.id` (not `@local`) if required  
3. Source is self-contained (no compile step)

### Safari

Safari’s current beta supports the Manifest V3 web-extension standard directly. Build the shared ZIP with `./package.sh`, then use `dist/host-block.zip` for local testing and Xcode Cloud packaging. No local Xcode project generation or code-signing setup is required.

### Version bump

Edit `version` in `manifest.json` before packaging.

## Privacy

No analytics. Network only when updating lists (the official GitHub raw URL).
`data_collection_permissions: none`. Blocking is DNR-only — no page access; grey Safari toolbar icon is normal.
