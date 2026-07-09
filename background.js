/* Host Block — domain lists → dynamic DNR */
const b = globalThis.browser ?? globalThis.chrome;
const dnr = b.declarativeNetRequest;

const LISTS = {
  light: { file: "light", label: "Light" },
  normal: { file: "multi", label: "Normal" },
  pro: { file: "pro", label: "Pro" },
  proplus: { file: "pro.plus", label: "Pro++" },
  ultimate: { file: "ultimate", label: "Ultimate" },
};

const PER_RULE = 250;
const CHUNK = 4000;
const ALARM = "hostBlockAutoUpdate";
const DAY_MS = 864e5;
const DAY_MIN = 1440;

// Must set explicitly — DNR omits main_frame when resourceTypes is unset
const TYPES = [
  "main_frame",
  "sub_frame",
  "stylesheet",
  "script",
  "image",
  "font",
  "object",
  "xmlhttprequest",
  "ping",
  "csp_report",
  "media",
  "websocket",
  "other",
];

const defaults = {
  listId: "light",
  lastUpdated: null,
  domainCount: 0,
  ruleCount: 0,
  listVersion: null,
  lastError: null,
};

const maxDyn = () => dnr.MAX_NUMBER_OF_DYNAMIC_RULES || 30000;
const err = (e) => (e && (e.message || e.statusText)) || String(e || "error");

const store = {
  get: (keys) => b.storage.local.get(keys),
  set: (obj) => b.storage.local.set(obj),
};

const progress = (step, detail, pct) => {
  b.runtime.sendMessage({ type: "updateProgress", step, detail: detail || "", pct: pct ?? null }).catch(() => {});
};

function listMeta(id) {
  const key = LISTS[id] ? id : "light";
  const { file, label } = LISTS[key];
  return {
    id: key,
    label,
    urls: [
      `https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/domains/${file}.txt`,
      `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/domains/${file}.txt`,
    ],
  };
}

function parseList(text) {
  if (!text?.trim()) throw new Error("Downloaded list is empty");
  const set = new Set();
  let version = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] === "#" || line[0] === "!") {
      if (line.startsWith("# Version:")) version = line.slice(10).trim();
      continue;
    }
    const d = line.toLowerCase();
    if (d.length > 2 && d.length < 254 && d.includes(".") && !/[\/\s:]/.test(d)) set.add(d);
  }
  return { domains: [...set], version };
}

function pack(domains) {
  if (!domains.length) return [];
  const cap = Math.max(1, maxDyn() - 5);
  const size = Math.max(Math.ceil(domains.length / cap), Math.min(PER_RULE, domains.length));
  const rules = [];
  for (let i = 0, id = 1; i < domains.length; i += size, id++) {
    if (id > cap) throw new Error(`List too large (${domains.length} domains). Try Light.`);
    rules.push({
      id,
      priority: 1,
      action: { type: "block" },
      condition: { requestDomains: domains.slice(i, i + size), resourceTypes: TYPES },
    });
  }
  return rules;
}

async function replaceRules(add, onProg) {
  const cur = await dnr.getDynamicRules();
  const remove = cur.map((r) => r.id);
  const total = Math.ceil(remove.length / CHUNK) + Math.ceil(add.length / CHUNK) || 1;
  let n = 0;
  try {
    for (let i = 0; i < remove.length; i += CHUNK) {
      await dnr.updateDynamicRules({ removeRuleIds: remove.slice(i, i + CHUNK), addRules: [] });
      onProg?.(++n, total);
    }
    for (let i = 0; i < add.length; i += CHUNK) {
      await dnr.updateDynamicRules({ removeRuleIds: [], addRules: add.slice(i, i + CHUNK) });
      onProg?.(++n, total);
    }
  } catch (e) {
    throw new Error("DNR update failed: " + err(e));
  }
}

async function fetchText(urls) {
  let last;
  for (let i = 0; i < urls.length; i++) {
    try {
      progress("download", `Downloading…`, 10 + i * 10);
      const r = await fetch(urls[i]);
      if (!r.ok) {
        last = `HTTP ${r.status}`;
        continue;
      }
      const text = await r.text();
      if (!text.trim()) {
        last = "empty";
        continue;
      }
      progress("download", `Downloaded ${Math.round(text.length / 1024)} KB`, 35);
      return text;
    } catch (e) {
      last = err(e);
    }
  }
  throw new Error("Download failed: " + last);
}

async function updateList(listId) {
  const m = await store.get(defaults);
  const { id, label, urls } = listMeta(listId || m.listId || "light");
  progress("start", `Updating ${label}…`, 0);

  const text = await fetchText(urls);
  progress("parse", "Parsing…", 40);
  const { domains, version } = parseList(text);
  if (!domains.length) throw new Error(`No domains in ${label}`);

  progress("parse", `${domains.length.toLocaleString()} domains`, 50);
  progress("pack", "Building rules…", 55);
  const rules = pack(domains);
  progress("pack", `${rules.length} rules`, 60);

  await replaceRules(rules, (done, total) =>
    progress("apply", `Applying ${done}/${total}…`, 60 + (30 * done) / total)
  );

  const lastUpdated = Date.now();
  progress("save", "Saving…", 95);
  await store.set({
    domains,
    listId: id,
    listLabel: label,
    listVersion: version,
    lastUpdated,
    domainCount: domains.length,
    ruleCount: rules.length,
    lastError: null,
  });
  progress("done", `Done — ${domains.length.toLocaleString()} domains`, 100);

  return {
    domainCount: domains.length,
    ruleCount: rules.length,
    lastUpdated,
    listVersion: version,
    listId: id,
    listLabel: label,
  };
}

async function maybeAutoUpdate() {
  const m = await store.get(defaults);
  if (m.lastUpdated && Date.now() - m.lastUpdated < DAY_MS) return;
  try {
    await updateList();
  } catch (e) {
    await store.set({ lastError: "Auto-update failed: " + err(e) });
  }
}

async function recover() {
  const cur = await dnr.getDynamicRules();
  if (cur.length) return;
  const { domains = [], domainCount = 0 } = await store.get({ domains: [], domainCount: 0 });
  if (!domains.length && !domainCount) return;
  const rules = pack(domains);
  await replaceRules(rules);
  await store.set({ ruleCount: rules.length, domainCount: domains.length, lastError: null });
}

let booting = null;
function boot() {
  if (booting) return booting;
  booting = (async () => {
    if (b.alarms) await b.alarms.create(ALARM, { periodInMinutes: DAY_MIN });
    try {
      await recover();
    } catch (e) {
      await store.set({ lastError: "Recover failed: " + err(e) });
    }
    await maybeAutoUpdate();
  })().finally(() => {
    booting = null;
  });
  return booting;
}

b.runtime.onInstalled.addListener(() => boot());
b.runtime.onStartup.addListener(() => boot());
if (b.alarms) {
  b.alarms.onAlarm.addListener((a) => {
    if (a?.name === ALARM) maybeAutoUpdate();
  });
}
boot();

b.runtime.onMessage.addListener((msg, _s, respond) => {
  (async () => {
    if (msg?.type === "getStatus") {
      const m = await store.get(defaults);
      const id = m.listId || "light";
      return {
        listId: id,
        listLabel: (LISTS[id] || LISTS.light).label,
        lists: Object.entries(LISTS).map(([k, v]) => ({ id: k, label: v.label })),
        lastUpdated: m.lastUpdated,
        domainCount: m.domainCount || 0,
        ruleCount: m.ruleCount || 0,
        listVersion: m.listVersion,
        lastError: m.lastError,
        maxDynamicRules: maxDyn(),
      };
    }
    if (msg?.type === "updateList") {
      try {
        return { ok: true, ...(await updateList(msg.listId)) };
      } catch (e) {
        const error = err(e);
        await store.set({ lastError: error });
        progress("error", error, null);
        return { ok: false, error };
      }
    }
    return null;
  })()
    .then(respond)
    .catch((e) => respond({ ok: false, error: err(e) }));
  return true;
});
