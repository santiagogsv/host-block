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
  const fill = $("pfill");
  const bar = $("pbar");
  if (!p?.step) {
    box.classList.remove("on");
    return;
  }
  box.classList.add("on");
  $("pdetail").textContent = p.detail || p.step;
  const fail = p.step === "error";
  if (p.pct == null || p.step === "start") {
    bar.classList.add("indeterminate");
    fill.style.width = "40%";
  } else {
    bar.classList.remove("indeterminate");
    fill.style.width = Math.min(100, Math.max(0, p.pct)) + "%";
  }
  fill.style.background = fail ? "#a33" : "#4a8";
}

b.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "updateProgress") setProgress(msg);
});

async function main() {
  let busy = false;
  let prevList = null;

  let s;
  try {
    s = await send({ type: "getStatus" });
  } catch (e) {
    $("m-list").textContent = "unavailable";
    showErr(String(e.message || e));
    return;
  }
  if (!s) return;

  const sel = $("list");
  for (const { id, label } of s.lists || []) {
    sel.add(new Option(label, id, false, id === s.listId));
  }
  prevList = sel.value;
  paint(s);

  async function runUpdate() {
    if (busy) return;
    busy = true;
    const btn = $("update");
    btn.disabled = true;
    btn.classList.add("spin");
    sel.disabled = true;
    showErr("");
    setProgress({ step: "start", detail: "Starting…", pct: 0 });

    try {
      const res = await send({ type: "updateList", listId: sel.value });
      if (!res?.ok) {
        setProgress({ step: "error", detail: res?.error || "Failed" });
        showErr(res?.error || "Update failed");
      } else {
        prevList = sel.value;
        setProgress({
          step: "done",
          detail: `Done — ${num(res.domainCount)} domains`,
          pct: 100,
        });
        await new Promise((r) => setTimeout(r, 400));
        setProgress(null);
      }
      paint(await send({ type: "getStatus" }));
    } catch (e) {
      const msg = String(e.message || e);
      setProgress({ step: "error", detail: msg });
      showErr(msg);
    } finally {
      busy = false;
      btn.disabled = false;
      btn.classList.remove("spin");
      sel.disabled = false;
    }
  }

  sel.onchange = () => {
    if (sel.value !== prevList) runUpdate();
  };
  $("update").onclick = runUpdate;
}

main().catch((e) => {
  $("m-list").textContent = "error";
  showErr(String(e.message || e));
});
