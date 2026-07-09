# host-block

Minimal **Manifest V3** host/domain blocker via **declarativeNetRequest**.

- List tiers: Light → Ultimate (change triggers update)  
- ↻ manual refresh · auto-updates daily  
- No bundled list · local storage only  

Default lists: public multi-tier DNS blocklists ([hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists), GPL-3.0). Not affiliated.

## Install

| Browser | |
|---------|--|
| **Firefox** | `about:debugging` → Load Temporary Add-on → `manifest.json` |
| **Chrome** | `chrome://extensions` → Load unpacked → this folder |

## Privacy

No analytics. Network only when updating the list. `data_collection_permissions: none`.
