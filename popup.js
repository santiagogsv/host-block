const b = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const send = (msg) => b.runtime.sendMessage(msg);

const STEP_ORDER = ["download", "parse", "pack", "apply", "save", "done"];

const fmt = (ms) =>
  ms
    ? new Date(ms).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "never";

const hostOf = (url) => {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.replace(/^www\./i, "").toLowerCase() || null;
  } catch {
    return null;
  }
};

function showErr(text) {
  $("err").hidden = !text;
  $("err").textContent = text || "";
}

function fillLists(lists, selected) {
  const sel = $("list");
  sel.innerHTML = "";
  for (const { id, label } of lists || []) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = label;
    if (id === selected) o.selected = true;
    sel.appendChild(o);
  }
}

function paint(s) {
  $("meta").textContent = [
    `List: ${s.listLabel || s.listId || "—"}`,
    `Updated: ${fmt(s.lastUpdated)}`,
    s.listVersion ? `Version: ${s.listVersion}` : null,
    `Domains: ${s.domainCount || 0}`,
    `DNR rules: ${s.ruleCount || 0} (max ${s.maxDynamicRules || "?"})`,
  ]
    .filter(Boolean)
    .join("\n");
  showErr(s.lastError || "");
}

function setProgress(p) {
  const box = $("progress");
  const bar = $("pbar");
  const fill = $("pfill");
  const detail = $("pdetail");
  const steps = $("psteps");

  if (!p || !p.step) {
    box.classList.remove("on");
    return;
  }

  box.classList.add("on");
  detail.textContent = p.detail || p.step;

  if (p.pct == null || p.step === "start") {
    bar.classList.add("indeterminate");
    fill.style.width = "40%";
  } else {
    bar.classList.remove("indeterminate");
    fill.style.width = Math.max(0, Math.min(100, p.pct)) + "%";
  }

  const idx = STEP_ORDER.indexOf(p.step === "start" ? "download" : p.step);
  const failed = p.step === "error";

  for (const li of steps.querySelectorAll("li")) {
    li.classList.remove("active", "done", "fail");
    const si = STEP_ORDER.indexOf(li.dataset.step);
    if (failed) {
      if (si <= Math.max(0, idx)) li.classList.add("fail");
    } else if (p.step === "done") {
      li.classList.add("done");
    } else if (si < idx) {
      li.classList.add("done");
    } else if (si === idx || (p.step === "start" && si === 0)) {
      li.classList.add("active");
    }
  }

  if (failed) {
    detail.textContent = p.detail || "Update failed";
    bar.classList.remove("indeterminate");
    fill.style.width = "100%";
    fill.style.background = "#a33";
  } else {
    fill.style.background = "#4a8";
  }
}

// Live steps from background while Update runs
b.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "updateProgress") setProgress(msg);
});

async function main() {
  const [tab] = await b.tabs.query({ active: true, currentWindow: true });
  const host = tab ? hostOf(tab.url || "") : null;
  let s;
  try {
    s = await send({ type: "getStatus" });
  } catch (e) {
    $("meta").textContent = "Background unavailable";
    showErr(String(e.message || e));
    return;
  }
  if (!s) {
    $("meta").textContent = "Background unavailable";
    return;
  }

  fillLists(s.lists, s.listId || "light");
  paint(s);
  $("enabled").checked = !!s.enabled;
  $("auto").checked = !!s.autoUpdate;
  $("host").textContent = host || "not a website";
  const allow = $("allow");
  allow.disabled = !host;
  allow.checked = !!(host && (s.allowlist || []).includes(host));

  $("list").onchange = async () => {
    const res = await send({ type: "setListId", listId: $("list").value });
    if (res && res.ok === false) showErr(res.error);
  };

  $("enabled").onchange = async () => {
    const res = await send({ type: "setEnabled", enabled: $("enabled").checked });
    if (res && res.ok === false) {
      showErr(res.error);
      $("enabled").checked = !$("enabled").checked;
      return;
    }
    showErr("");
    paint(await send({ type: "getStatus" }));
  };

  $("auto").onchange = async () => {
    const res = await send({ type: "setAutoUpdate", enabled: $("auto").checked });
    if (res && res.ok === false) {
      showErr(res.error);
      $("auto").checked = !$("auto").checked;
      return;
    }
    showErr("");
    paint(await send({ type: "getStatus" }));
  };

  allow.onchange = async () => {
    if (!host) return;
    const res = await send({ type: "setAllow", host, on: allow.checked });
    if (res && res.ok === false) {
      showErr(res.error);
      allow.checked = !allow.checked;
      return;
    }
    showErr("");
    paint(await send({ type: "getStatus" }));
  };

  $("update").onclick = async () => {
    const btn = $("update");
    btn.disabled = true;
    btn.classList.add("spin");
    showErr("");
    setProgress({ step: "start", detail: "Starting…", pct: 0 });
    $("list").disabled = true;
    $("enabled").disabled = true;
    $("auto").disabled = true;
    allow.disabled = true;

    try {
      await send({ type: "setListId", listId: $("list").value });
      const res = await send({ type: "updateList" });
      if (!res?.ok) {
        setProgress({ step: "error", detail: res?.error || "Update failed" });
        showErr(res?.error || "Update failed");
      } else {
        setProgress({
          step: "done",
          detail: `Done — ${(res.domainCount || 0).toLocaleString()} domains`,
          pct: 100,
        });
        await new Promise((r) => setTimeout(r, 600));
        setProgress(null);
      }
      paint(await send({ type: "getStatus" }));
    } catch (e) {
      const msg = String(e.message || e);
      setProgress({ step: "error", detail: msg });
      showErr(msg);
    } finally {
      btn.disabled = false;
      btn.classList.remove("spin");
      $("list").disabled = false;
      $("enabled").disabled = false;
      $("auto").disabled = false;
      allow.disabled = !host;
    }
  };
}

main().catch((e) => {
  $("meta").textContent = String(e);
  showErr(String(e.message || e));
});
