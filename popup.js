const b = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const send = (m) => b.runtime.sendMessage(m);
const num = (n) => Number(n || 0).toLocaleString();

const fmt = (ms) =>
  ms
    ? new Date(ms).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "never";

const showErr = (t) => {
  $("err").hidden = !t;
  $("err").textContent = t || "";
};

function paint(s) {
  $("m-list").textContent = s.listLabel || "—";
  $("m-updated").textContent = fmt(s.lastUpdated);
  $("m-version").textContent = s.listVersion || "—";
  $("m-domains").textContent = num(s.domainCount);
  $("m-rules").textContent = `${num(s.ruleCount)} / ${s.maxDynamicRules != null ? num(s.maxDynamicRules) : "?"}`;
  showErr(s.lastError || "");
}

function setProgress(p) {
  const box = $("progress");
  if (!p?.step) {
    box.classList.remove("on");
    return;
  }
  box.classList.add("on");
  $("pdetail").textContent = p.detail || p.step;
  const bar = $("pbar");
  const fill = $("pfill");
  if (p.pct == null || p.step === "start") {
    bar.classList.add("indeterminate");
    fill.style.width = "40%";
  } else {
    bar.classList.remove("indeterminate");
    fill.style.width = Math.min(100, Math.max(0, p.pct)) + "%";
  }
}

b.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "updateProgress") setProgress(msg);
});

async function main() {
  let busy = false;
  let prevList = null;
  const sel = $("list");
  const btn = $("update");

  let s;
  try {
    s = await send({ type: "getStatus" });
  } catch (e) {
    $("m-list").textContent = "unavailable";
    showErr(String(e.message || e));
    return;
  }
  if (!s) return;

  for (const item of s.lists || []) {
    if (item.separator) {
      const o = new Option("────────", "");
      o.disabled = true;
      sel.add(o);
      continue;
    }
    sel.add(new Option(item.label, item.id, false, item.id === s.listId));
  }
  prevList = sel.value;
  paint(s);

  const setBusy = (on) => {
    busy = on;
    btn.disabled = on;
    btn.classList.toggle("spin", on);
    sel.disabled = on;
  };

  async function runUpdate() {
    if (busy) return;
    setBusy(true);
    showErr("");
    setProgress({ step: "start", detail: "Starting…", pct: 0 });

    try {
      const res = await send({ type: "updateList", listId: sel.value });
      setProgress(null);
      if (!res?.ok) {
        sel.value = prevList;
        showErr(res?.error || "Update failed");
      } else {
        prevList = sel.value;
      }
      paint(await send({ type: "getStatus" }));
    } catch (e) {
      setProgress(null);
      sel.value = prevList;
      showErr(String(e.message || e));
    } finally {
      setBusy(false);
    }
  }

  sel.onchange = () => {
    if (sel.value && sel.value !== prevList) runUpdate();
  };
  btn.onclick = runUpdate;
}

main().catch((e) => {
  $("m-list").textContent = "error";
  showErr(String(e.message || e));
});
