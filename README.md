# host-block

Minimal **Manifest V3** host/domain blocker via **declarativeNetRequest** (dynamic rules).

Default lists are public multi-tier DNS domain blocklists (Light → Ultimate). Not affiliated with any list author; attribution: [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) (GPL-3.0).

- **No bundled list** — fetch on first update / auto-update  
- **List picker** — Light, Normal, Pro, Pro++, Ultimate  
- **↻** manual refresh · **Auto-update daily** (default on, ≤1× / 24h)  
- **Blocking on/off** · **Allow this site**  
- Firefox-first; modern Chrome best-effort  

## Install

| Browser | |
|---------|--|
| **Firefox** | `about:debugging` → Load Temporary Add-on → `manifest.json` |
| **Chrome** | `chrome://extensions` → Load unpacked → this folder |

## Use

1. Open popup · pick list strength  
2. ↻ or wait for auto-update  
3. Allow this site if needed  

## Privacy

No analytics. List download only on update. `storage.local` only. Firefox `data_collection_permissions`: `none`.

## Files

```
manifest.json
background.js
popup.html / popup.js
icons/
```
