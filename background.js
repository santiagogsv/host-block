/* Host Block — domain lists → dynamic DNR */
const b = globalThis.browser ?? globalThis.chrome;
const dnr = b.declarativeNetRequest;

// HaGeZi mini lists have no domains/ build — use wildcard onlydomains (plain domain lines)
const LISTS = {
  light: { file: "light", label: "Light" },
  normal: { file: "multi", label: "Normal" },
  pro: { file: "pro", label: "Pro" },
  proplus: { file: "pro.plus", label: "Pro++" },
  ultimate: { file: "ultimate", label: "Ultimate" },
  promini: { file: "pro.mini-onlydomains", dir: "wildcard", label: "Pro mini" },
  proplusmini: { file: "pro.plus.mini-onlydomains", dir: "wildcard", label: "Pro++ mini" },
  ultimatemini: { file: "ultimate.mini-onlydomains", dir: "wildcard", label: "Ultimate mini" },
};

const PER_RULE = 250;
const CHUNK = 4000;
const SAFARI_MAX_DOMAINS = 150_000; // WebKit content-blocker budget
const ALARM = "hostBlockAutoUpdate";
const DAY_MS = 86_400_000;
const DAY_MIN = 1440;

// Include main_frame to block direct navigations; omit object/csp_report because Safari rejects the batch
const TYPES = [
  "main_frame",
  "sub_frame",
  "stylesheet",
  "script",
  "image",
  "font",
  "xmlhttprequest",
  "ping",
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

const isSafari = () => /Apple/.test(navigator.vendor || "");
const maxDyn = () =>
  dnr.MAX_NUMBER_OF_DYNAMIC_RULES || dnr.MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES || 30_000;
const err = (e) => (e && (e.message || e.statusText)) || String(e || "error");
const store = {
  get: (keys) => b.storage.local.get(keys),
  set: (obj) => b.storage.local.set(obj),
};
const progress = (step, detail = "", pct = null) => {
  b.runtime.sendMessage({ type: "updateProgress", step, detail, pct }).catch(() => {});
};

function listMeta(id) {
  const key = LISTS[id] ? id : "light";
  const { file, label, dir = "domains" } = LISTS[key];
  const path = `${dir}/${file}.txt`;
  return {
    id: key,
    label,
    urls: [
      `https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/${path}`,
      `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/${path}`,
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

async function dnrUpdate(opts) {
  try {
    await dnr.updateDynamicRules(opts);
  } catch (e) {
    throw new Error("DNR update failed: " + err(e));
  }
}

async function replaceRules(add, onProg) {
  const remove = (await dnr.getDynamicRules()).map((r) => r.id);

  // Single atomic swap when both sides fit one call (keeps old rules if add fails)
  if (add.length <= CHUNK && remove.length <= CHUNK) {
    const opts = {};
    if (remove.length) opts.removeRuleIds = remove;
    if (add.length) opts.addRules = add;
    await dnrUpdate(opts);
    onProg?.(1, 1);
    return;
  }

  const total = Math.ceil(remove.length / CHUNK) + Math.ceil(add.length / CHUNK) || 1;
  let n = 0;
  for (let i = 0; i < remove.length; i += CHUNK) {
    await dnrUpdate({ removeRuleIds: remove.slice(i, i + CHUNK) });
    onProg?.(++n, total);
  }
  for (let i = 0; i < add.length; i += CHUNK) {
    await dnrUpdate({ addRules: add.slice(i, i + CHUNK) });
    onProg?.(++n, total);
  }
}

async function fetchText(urls) {
  let last;
  for (let i = 0; i < urls.length; i++) {
    try {
      progress("download", "Downloading…", 10 + i * 10);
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

let updateInFlight = null;
const UPDATE_IN_PROGRESS = "Update already in progress";

async function withUpdateLock(work) {
  if (updateInFlight) throw new Error(UPDATE_IN_PROGRESS);
  const task = Promise.resolve().then(work);
  updateInFlight = task;
  try {
    return await task;
  } finally {
    updateInFlight = null;
  }
}

function updateList(listId) {
  return withUpdateLock(() => doUpdateList(listId));
}

async function doUpdateList(listId) {
  const m = await store.get(defaults);
  const { id, label, urls } = listMeta(listId || m.listId || "light");
  progress("start", `Updating ${label}…`, 0);

  const text = await fetchText(urls);
  progress("parse", "Parsing…", 40);
  const { domains, version } = parseList(text);
  if (!domains.length) throw new Error(`No domains in ${label}`);

  progress("parse", `${domains.length.toLocaleString()} domains`, 50);
  if (isSafari() && domains.length > SAFARI_MAX_DOMAINS) {
    throw new Error(
      `Safari allows ~${SAFARI_MAX_DOMAINS.toLocaleString()} domains (this list: ${domains.length.toLocaleString()}). Use Light.`
    );
  }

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
  if (updateInFlight) return;
  try {
    await updateList();
  } catch (e) {
    await store.set({ lastError: "Auto-update failed: " + err(e) });
  }
}

function recover() {
  return withUpdateLock(async () => {
    if ((await dnr.getDynamicRules()).length) return;
    const { domains = [] } = await store.get({ domains: [] });
    if (!domains.length) return;
    const rules = pack(domains);
    await replaceRules(rules);
    await store.set({ ruleCount: rules.length, domainCount: domains.length, lastError: null });
  });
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

b.runtime.onInstalled.addListener(boot);
b.runtime.onStartup.addListener(boot);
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
        lists: Object.entries(LISTS).flatMap(([id, v]) => {
          const item = { id, label: v.label };
          return id === "promini" ? [{ separator: true }, item] : [item];
        }),
        lastUpdated: m.lastUpdated,
        domainCount: m.domainCount || 0,
        ruleCount: m.ruleCount || 0,
        listVersion: m.listVersion,
        lastError: m.lastError,
      };
    }
    if (msg?.type === "updateList") {
      try {
        return { ok: true, ...(await updateList(msg.listId)) };
      } catch (e) {
        const error = err(e);
        if (error !== UPDATE_IN_PROGRESS) await store.set({ lastError: error });
        return { ok: false, error };
      }
    }
    return null;
  })()
    .then(respond)
    .catch((e) => respond({ ok: false, error: err(e) }));
  return true;
});
