/* Host Block — multi-tier domain lists → dynamic DNR. Rules persist. */
const b = globalThis.browser ?? globalThis.chrome;
const dnr = b.declarativeNetRequest;

const LISTS = {
  light: { file: "light", label: "Light" },
  normal: { file: "multi", label: "Normal" },
  pro: { file: "pro", label: "Pro" },
  proplus: { file: "pro.plus", label: "Pro++" },
  ultimate: { file: "ultimate", label: "Ultimate" },
};

const ALLOW_BASE = 100000;
const MAX_ALLOW = 200;
const PREFER_PER_RULE = 250;
const CHUNK = 3000;
const ALARM = "hostBlockAutoUpdate";
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_MIN = 24 * 60;

const defaults = {
  enabled: true,
  autoUpdate: true,
  listId: "light",
  lastUpdated: null,
  domainCount: 0,
  ruleCount: 0,
  listVersion: null,
  allowlist: [],
  lastError: null,
};

const norm = (h) =>
  String(h || "")
    .replace(/^www\./i, "")
    .toLowerCase()
    .replace(/\.$/, "");

const maxDyn = () => {
  const n = dnr.MAX_NUMBER_OF_DYNAMIC_RULES;
  return typeof n === "number" && n > 0 ? n : 30000;
};

const maxBlock = () => Math.max(1, maxDyn() - MAX_ALLOW - 5);

function errMsg(e, fallback = "Unknown error") {
  if (!e) return fallback;
  if (typeof e === "string") return e;
  return e.message || e.statusText || String(e) || fallback;
}

async function setError(message) {
  await b.storage.local.set({ lastError: message || null });
}

/** Live update progress for the open popup (and storage for display). */
async function progress(step, detail, pct) {
  const updateProgress = {
    step,
    detail: detail || "",
    pct: pct == null ? null : pct,
    at: Date.now(),
  };
  try {
    await b.storage.local.set({ updateProgress });
  } catch {
    /* ignore */
  }
  try {
    await b.runtime.sendMessage({ type: "updateProgress", ...updateProgress });
  } catch {
    /* popup closed or no listener */
  }
}

async function clearProgress() {
  try {
    await b.storage.local.remove("updateProgress");
  } catch {
    /* ignore */
  }
  try {
    await b.runtime.sendMessage({ type: "updateProgress", step: null });
  } catch {
    /* ignore */
  }
}

function listUrls(listId) {
  const spec = LISTS[listId] || LISTS.light;
  const f = spec.file;
  return {
    id: LISTS[listId] ? listId : "light",
    label: spec.label,
    primary: `https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/domains/${f}.txt`,
    alt: `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/domains/${f}.txt`,
  };
}

function parseList(text) {
  if (text == null || !String(text).trim()) {
    throw new Error("Downloaded list is empty");
  }
  const set = new Set();
  let version = null;
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] === "#" || line[0] === "!") {
      if (line.startsWith("# Version:")) version = line.slice(10).trim();
      continue;
    }
    const d = line.toLowerCase();
    if (d.length < 3 || d.length > 253) continue;
    if (/[\/\s:]/.test(d)) continue;
    if (!/^[a-z0-9._-]+$/.test(d) || !d.includes(".")) continue;
    set.add(d);
  }
  return { domains: [...set], version };
}

function packBlock(domains) {
  if (!domains.length) return [];
  const cap = maxBlock();
  const minPer = Math.ceil(domains.length / cap);
  if (!Number.isFinite(minPer) || minPer < 1) {
    throw new Error("Invalid pack size (browser DNR limit?)");
  }
  const size = Math.max(minPer, Math.min(PREFER_PER_RULE, domains.length));
  const rules = [];
  let covered = 0;
  for (let i = 0, id = 1; i < domains.length; i += size, id++) {
    if (id > cap) {
      throw new Error(
        `List too large for this browser: ${domains.length} domains need more than ${cap} DNR rules ` +
          `(max dynamic rules ≈ ${maxDyn()}). Try a smaller list (e.g. Light).`
      );
    }
    const batch = domains.slice(i, i + size);
    covered += batch.length;
    rules.push({
      id,
      priority: 1,
      action: { type: "block" },
      condition: { requestDomains: batch },
    });
  }
  if (covered !== domains.length) {
    throw new Error(
      `Packing incomplete: covered ${covered} of ${domains.length} domains`
    );
  }
  return rules;
}

function packAllow(list) {
  const rules = [];
  let i = 0;
  for (const host of list || []) {
    if (i >= MAX_ALLOW) break;
    const h = norm(host);
    if (!h) continue;
    rules.push({
      id: ALLOW_BASE + i++,
      priority: 100,
      action: { type: "allowAllRequests" },
      condition: {
        initiatorDomains: [h, "www." + h],
        resourceTypes: ["main_frame", "sub_frame"],
      },
    });
  }
  return rules;
}

async function meta(patch) {
  if (patch) {
    await b.storage.local.set(patch);
    return patch;
  }
  return b.storage.local.get(defaults);
}

async function domains() {
  const { domains: d } = await b.storage.local.get({ domains: [] });
  return d;
}

async function updateDnr({ remove = [], add = [] }, onProgress) {
  try {
    const nRem = remove.length;
    const nAdd = add.length;
    let done = 0;
    const total = Math.max(1, Math.ceil(nRem / CHUNK) + Math.ceil(nAdd / CHUNK));

    for (let i = 0; i < nRem; i += CHUNK) {
      await dnr.updateDynamicRules({
        removeRuleIds: remove.slice(i, i + CHUNK),
        addRules: [],
      });
      done++;
      if (onProgress) onProgress("clearing old rules", done, total);
    }
    for (let i = 0; i < nAdd; i += CHUNK) {
      await dnr.updateDynamicRules({
        removeRuleIds: [],
        addRules: add.slice(i, i + CHUNK),
      });
      done++;
      if (onProgress) onProgress("installing rules", done, total);
    }
  } catch (e) {
    const msg = errMsg(e);
    throw new Error(
      `DNR update failed: ${msg}. ` +
        (msg.toLowerCase().includes("limit") || msg.includes("1003")
          ? "Rule limit or invalid rules — try a smaller list."
          : "Browser rejected rules (size/limit/permissions).")
    );
  }
}

async function existing() {
  try {
    return await dnr.getDynamicRules();
  } catch (e) {
    throw new Error("Cannot read DNR rules: " + errMsg(e));
  }
}

const isBlock = (r) => r.id < ALLOW_BASE;
const isAllow = (r) => r.id >= ALLOW_BASE;

async function installAll(enabled) {
  const m = await meta();
  const on = enabled ?? m.enabled;
  const d = on ? await domains() : [];
  const block = on ? packBlock(d) : [];
  const allow = packAllow(m.allowlist);
  const all = block.concat(allow);
  const cur = await existing();
  await updateDnr({ remove: cur.map((r) => r.id), add: all });
  await meta({
    ruleCount: all.length,
    domainCount: d.length || m.domainCount || 0,
    lastError: null,
  });
  return { ruleCount: all.length, domainCount: d.length || m.domainCount || 0 };
}

async function setEnabled(on) {
  await meta({ enabled: !!on });
  const cur = await existing();
  if (!on) {
    await updateDnr({ remove: cur.filter(isBlock).map((r) => r.id), add: [] });
    await meta({ ruleCount: cur.filter(isAllow).length, lastError: null });
    return;
  }
  const d = await domains();
  if (!d.length) {
    throw new Error("No list loaded. Press Update lists first.");
  }
  const block = packBlock(d);
  await updateDnr({
    remove: cur.filter(isBlock).map((r) => r.id),
    add: block,
  });
  await meta({
    ruleCount: block.length + cur.filter(isAllow).length,
    domainCount: d.length,
    lastError: null,
  });
}

async function setAllow(host, on) {
  const h = norm(host);
  if (!h) throw new Error("Invalid host");
  const m = await meta();
  let allowlist = m.allowlist || [];
  if (on) {
    if (!allowlist.includes(h)) allowlist = allowlist.concat(h);
    if (allowlist.length > MAX_ALLOW) {
      throw new Error(`Allowlist full (max ${MAX_ALLOW} sites)`);
    }
  } else {
    allowlist = allowlist.filter((x) => x !== h);
  }
  await meta({ allowlist });
  const cur = await existing();
  const add = packAllow(allowlist);
  await updateDnr({
    remove: cur.filter(isAllow).map((r) => r.id),
    add,
  });
  await meta({
    ruleCount: cur.filter(isBlock).length + add.length,
    lastError: null,
  });
  return { allowlist };
}

async function setListId(listId) {
  if (!LISTS[listId]) throw new Error("Unknown list: " + listId);
  await meta({ listId });
  return { listId };
}

async function fetchListText(primary, alt) {
  let last = null;
  const sources = [
    { url: primary, name: "jsDelivr" },
    { url: alt, name: "GitHub" },
  ];
  for (const { url, name } of sources) {
    try {
      await progress("download", `Downloading from ${name}…`, 10);
      const r = await fetch(url);
      if (!r.ok) {
        last = new Error(`HTTP ${r.status} from ${name}`);
        await progress("download", `${name} failed (HTTP ${r.status}), trying fallback…`, 12);
        continue;
      }
      await progress("download", `Reading ${name} response…`, 25);
      const text = await r.text();
      if (!text || !text.trim()) {
        last = new Error(`Empty body from ${name}`);
        continue;
      }
      const kb = Math.round(text.length / 1024);
      await progress("download", `Downloaded ${kb} KB from ${name}`, 35);
      return { text, listSource: url };
    } catch (e) {
      last = e;
      await progress("download", `${name} error: ${errMsg(e)}`, 12);
    }
  }
  throw new Error(
    "Could not download list (network or permission). " +
      "Tried jsDelivr and GitHub. " +
      errMsg(last, "")
  );
}

async function updateList() {
  const m = await meta();
  const { id, label, primary, alt } = listUrls(m.listId || "light");

  await progress("start", `Starting update: ${label}`, 0);

  const { text, listSource } = await fetchListText(primary, alt);

  await progress("parse", "Parsing domain list…", 40);
  const { domains: d, version } = parseList(text);
  if (!d.length) {
    throw new Error(
      `No valid domains in ${label} list (parse produced 0). File may have changed format.`
    );
  }
  await progress(
    "parse",
    `Parsed ${d.length.toLocaleString()} domains` +
      (version ? ` (v ${version})` : ""),
    50
  );

  await progress("pack", "Building DNR rules…", 55);
  const rules = packBlock(d);
  const allow = packAllow(m.allowlist);
  const toInstall = m.enabled ? rules.concat(allow) : allow;
  await progress(
    "pack",
    `Built ${rules.length} block rules` +
      (allow.length ? ` + ${allow.length} allow` : "") +
      (m.enabled ? "" : " (blocking off — allow rules only)"),
    60
  );

  const cur = await existing();
  try {
    await updateDnr(
      { remove: cur.map((r) => r.id), add: toInstall },
      async (phase, done, total) => {
        const pct = 60 + Math.round((done / total) * 30);
        await progress(
          "apply",
          `Applying DNR: ${phase} (${done}/${total})…`,
          pct
        );
      }
    );
  } catch (e) {
    throw new Error(
      `${errMsg(e)} List “${label}” (${d.length} domains → ${rules.length} rules). ` +
        `Browser max ≈ ${maxDyn()} dynamic rules.`
    );
  }
  await progress("apply", "DNR rules applied", 92);

  const lastUpdated = Date.now();
  await progress("save", "Saving to local storage…", 95);
  try {
    await b.storage.local.set({
      domains: d,
      listId: id,
      lastUpdated,
      listVersion: version,
      listSource,
      listLabel: label,
      domainCount: d.length,
      ruleCount: toInstall.length,
      lastError: null,
    });
  } catch (e) {
    throw new Error(
      "Rules installed but saving list failed (storage full?): " + errMsg(e)
    );
  }

  await progress(
    "done",
    `Done: ${label} — ${d.length.toLocaleString()} domains, ${toInstall.length} rules`,
    100
  );

  return {
    domainCount: d.length,
    ruleCount: toInstall.length,
    lastUpdated,
    listVersion: version,
    listId: id,
    listLabel: label,
  };
}

async function recoverIfNeeded() {
  try {
    const cur = await existing();
    if (cur.length) return;
    const m = await meta();
    if (!m.domainCount && !(await domains()).length) return;
    await installAll(m.enabled);
  } catch (e) {
    await setError("Recover rules failed: " + errMsg(e));
  }
}

function autoOn(m) {
  return m.autoUpdate !== false; // default on
}

async function ensureAlarm(enabled) {
  if (!b.alarms) return;
  if (enabled) {
    // periodInMinutes: first fire after one period; startup/install also check
    await b.alarms.create(ALARM, { periodInMinutes: DAY_MIN });
  } else {
    await b.alarms.clear(ALARM);
  }
}

/** Battery-friendly: skip if auto off or list younger than 24h. */
async function maybeAutoUpdate(reason) {
  const m = await meta();
  if (!autoOn(m)) return { skipped: true, reason: "off" };
  if (m.lastUpdated && Date.now() - m.lastUpdated < DAY_MS) {
    return { skipped: true, reason: "fresh" };
  }
  try {
    await progress("start", `Auto-update (${reason})…`, 0);
    const result = await updateList();
    return { ok: true, ...result };
  } catch (e) {
    const error = "Auto-update failed: " + errMsg(e);
    await setError(error);
    await progress("error", error, null);
    return { ok: false, error };
  }
}

async function setAutoUpdate(on) {
  const autoUpdate = !!on;
  await meta({ autoUpdate });
  await ensureAlarm(autoUpdate);
  if (autoUpdate) {
    // Run soon if stale (don't wait full 24h for first period)
    maybeAutoUpdate("enabled").catch(() => {});
  }
  return { autoUpdate };
}

async function boot() {
  const m = await meta();
  await ensureAlarm(autoOn(m));
  await recoverIfNeeded();
  await maybeAutoUpdate("startup");
}

b.runtime.onInstalled.addListener(() => {
  boot().catch(() => {});
});

b.runtime.onStartup.addListener(() => {
  boot().catch(() => {});
});

if (b.alarms) {
  b.alarms.onAlarm.addListener((a) => {
    if (a && a.name === ALARM) maybeAutoUpdate("alarm").catch(() => {});
  });
}

boot().catch(() => {});

b.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  (async () => {
    if (!msg?.type) return null;
    if (msg.type === "getStatus") {
      const m = await meta();
      const id = m.listId || "light";
      const age = m.lastUpdated ? Date.now() - m.lastUpdated : null;
      return {
        enabled: m.enabled,
        autoUpdate: autoOn(m),
        listId: id,
        listLabel: (LISTS[id] || LISTS.light).label,
        lists: Object.entries(LISTS).map(([k, v]) => ({ id: k, label: v.label })),
        lastUpdated: m.lastUpdated,
        domainCount: m.domainCount || 0,
        ruleCount: m.ruleCount || 0,
        listVersion: m.listVersion,
        allowlist: m.allowlist || [],
        lastError: m.lastError,
        maxDynamicRules: maxDyn(),
        listFresh: age != null && age < DAY_MS,
      };
    }
    if (msg.type === "setAutoUpdate") {
      try {
        return { ok: true, ...(await setAutoUpdate(!!msg.enabled)) };
      } catch (e) {
        return { ok: false, error: errMsg(e) };
      }
    }
    if (msg.type === "setListId") {
      try {
        return { ok: true, ...(await setListId(msg.listId)) };
      } catch (e) {
        return { ok: false, error: errMsg(e) };
      }
    }
    if (msg.type === "updateList") {
      try {
        const result = { ok: true, ...(await updateList()) };
        // keep "done" visible briefly; popup clears progress UI
        return result;
      } catch (e) {
        const error = errMsg(e);
        await setError(error);
        await progress("error", error, null);
        return { ok: false, error };
      }
    }
    if (msg.type === "setEnabled") {
      try {
        await setEnabled(!!msg.enabled);
        return { ok: true };
      } catch (e) {
        const error = errMsg(e);
        await setError(error);
        return { ok: false, error };
      }
    }
    if (msg.type === "setAllow") {
      try {
        return { ok: true, ...(await setAllow(msg.host, msg.on)) };
      } catch (e) {
        const error = errMsg(e);
        await setError(error);
        return { ok: false, error };
      }
    }
    return null;
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: errMsg(e) }));
  return true;
});
