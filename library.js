const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const params = new URLSearchParams(location.search);
// Dev hook for the capture rig: ?still=1 holds the load event until drawn.
if (params.get("still") === "1") {
  const hold = new Image();
  hold.src = "http://localhost:8124/delay";
  hold.style.display = "none";
  document.body.appendChild(hold);
}

let D = { words: [], chars: [], patterns: [], sentences: [] };
const ui = { tab: params.get("tab") || "words", status: "all", q: "", hsk: "", from: "", sort: "new", sel: null };

const TABS = [
  ["words", "Words"],
  ["chars", "Characters"],
  ["patterns", "Grammar"],
  ["sentences", "Sentences"],
];
const STATUS = [
  ["all", "All"],
  ["due", "Due now"],
  ["new", "New"],
  ["learning", "Learning"],
  ["mature", "Mature"],
  ["leech", "Leeches"],
];
const SORTS = [
  ["new", "Newest first"],
  ["old", "Oldest first"],
  ["pinyin", "By pinyin"],
  ["strong", "Best known first"],
  ["weak", "Least known first"],
];

// Pinyin without tone marks or spaces, for tolerant search ("lìwù" ~ "liwu").
const plain = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ü/g, "v")
    .replace(/\s+/g, "")
    .toLowerCase();

function toneColored(w, tones) {
  return [...w].map((ch, i) => `<span class="t${(tones || [])[i] || 5}">${esc(ch)}</span>`).join("");
}

const DAY = 86400000;
function when(t) {
  if (!t) return "—";
  const d = Math.round((t - Date.now()) / DAY);
  if (d <= 0) return "now";
  return d === 1 ? "tomorrow" : d < 30 ? `in ${d} days` : `in ${Math.round(d / 30)} mo`;
}
const ago = (t) => {
  if (!t) return "";
  const d = Math.floor((Date.now() - t) / DAY);
  return d === 0 ? "today" : d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString();
};
const strength = (x) => Math.min(1, (x.stab || 0) / 30);

// ── filtering ────────────────────────────────────────────

function haystack(x, tab) {
  if (tab === "words") return [x.w, x.t, plain(x.p), (x.d || []).join(" ").toLowerCase()];
  if (tab === "chars") return [x.ch, plain(x.p), (x.g || "").toLowerCase(), x.parts || "", x.words.join(" ")];
  if (tab === "patterns") return [x.name.toLowerCase(), x.zh, (x.expl || "").toLowerCase(), x.examples.join(" ")];
  return [x.s, (x.tx || "").toLowerCase(), (x.title || "").toLowerCase()];
}

function visible() {
  const tab = ui.tab;
  let items = D[tab] || [];
  const q = ui.q.trim();
  if (q) {
    const ql = q.toLowerCase();
    const qp = plain(q);
    items = items.filter((x) => haystack(x, tab).some((h) => h && (h.includes(q) || h.includes(ql) || (qp && h.includes(qp)))));
  }
  if (ui.status !== "all" && tab !== "chars")
    items = items.filter((x) => (ui.status === "due" ? x.isDue : x.state === ui.status));
  if (ui.hsk && (tab === "words" || tab === "chars"))
    items = items.filter((x) => (ui.hsk === "none" ? !x.hsk : String(x.hsk) === ui.hsk));
  if (ui.hsk && tab === "patterns") items = items.filter((x) => ui.hsk !== "none" && String(x.level) === ui.hsk);
  if (ui.from && tab === "words") items = items.filter((x) => x.from === ui.from);
  if (ui.from && tab === "sentences") items = items.filter((x) => x.title === ui.from);
  const key = (x) => plain(x.p || x.name || x.s || "");
  const by = {
    new: (a, b) => b.added - a.added,
    old: (a, b) => a.added - b.added,
    pinyin: (a, b) => key(a).localeCompare(key(b)),
    strong: (a, b) => (b.stab || 0) - (a.stab || 0),
    weak: (a, b) => (a.stab || 0) - (b.stab || 0),
  }[ui.sort];
  return [...items].sort(by);
}

// ── rendering ────────────────────────────────────────────

function renderControls() {
  $("tabs").innerHTML =
    TABS.map(([id, label]) => `<button class="tab${ui.tab === id ? " on" : ""}" data-tab="${id}">${label}<b>${(D[id] || []).length}</b></button>`).join("") +
    (ui.tab === "chars"
      ? ""
      : `<span class="sep"></span>` +
        STATUS.map(([id, label]) => `<button class="chip${ui.status === id ? " on" : ""}" data-status="${id}">${label}</button>`).join(""));
  $("tabs").querySelectorAll("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      ui.tab = b.dataset.tab;
      ui.sel = null;
      render();
    })
  );
  $("tabs").querySelectorAll("[data-status]").forEach((b) =>
    b.addEventListener("click", () => {
      ui.status = b.dataset.status;
      render();
    })
  );
  $("hsk").innerHTML =
    `<option value="">Any HSK level</option>` +
    [1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}"${ui.hsk === String(n) ? " selected" : ""}>HSK ${n === 7 ? "7–9" : n}</option>`).join("") +
    `<option value="none"${ui.hsk === "none" ? " selected" : ""}>Not in HSK</option>`;
  const sources = [...new Set([...D.words.map((w) => w.from), ...D.sentences.map((s) => s.title)].filter(Boolean))];
  $("from").innerHTML =
    `<option value="">Any article</option>` +
    sources.map((s) => `<option value="${esc(s)}"${ui.from === s ? " selected" : ""}>${esc(s.length > 26 ? s.slice(0, 25) + "…" : s)}</option>`).join("");
  $("from").style.display = sources.length && (ui.tab === "words" || ui.tab === "sentences") ? "" : "none";
  $("hsk").style.display = ui.tab === "sentences" ? "none" : "";
  $("sort").innerHTML = SORTS.filter(([id]) => ui.tab !== "chars" || !["strong", "weak"].includes(id))
    .map(([id, label]) => `<option value="${id}"${ui.sort === id ? " selected" : ""}>${label}</option>`)
    .join("");
}

function tileHtml(x, tab, i) {
  const delay = `style="animation-delay:${Math.min(i, 40) * 14}ms"`;
  const marks =
    tab === "chars"
      ? ""
      : `${x.state === "leech" ? `<span class="dot leech" title="leech"></span>` : x.isDue ? `<span class="dot due" title="due for review"></span>` : ""}`;
  const meter = tab === "chars" ? "" : `<div class="meter"><i style="width:${Math.max(4, strength(x) * 100)}%"></i></div>`;
  if (tab === "words")
    return `<button class="tile${ui.sel === x.w ? " sel" : ""}" data-key="${esc(x.w)}" ${delay}>${marks}
      <div class="w han">${toneColored(x.w, x.tones)}</div><div class="p">${esc(x.p)}</div>
      <div class="g">${esc((x.d || [])[0] || "")}</div>${meter}</button>`;
  if (tab === "chars")
    return `<button class="tile c${ui.sel === x.ch ? " sel" : ""}" data-key="${esc(x.ch)}" ${delay}>
      <div class="w han">${toneColored(x.ch, x.tones)}</div><div class="p">${esc(x.p)}</div>
      <div class="g">${esc(x.g)}</div><div class="n">in ${x.words.length} of your words</div></button>`;
  if (tab === "patterns")
    return `<button class="tile${ui.sel === x.id ? " sel" : ""}" data-key="${esc(x.id)}" ${delay}>${marks}
      <div class="name">⚡ ${esc(x.name)}</div><div class="zh han">${esc(x.zh)}</div>
      <div class="g">${esc(x.expl)}</div>${meter}</button>`;
  return `<button class="tile${ui.sel === x.s ? " sel" : ""}" data-key="${esc(x.s)}" ${delay}>${marks}
    <div class="line han">${esc(x.s)}</div><div class="tx">${esc(x.tx)}</div>
    <div class="n">${x.layers ? `${x.layers.length} layers · ` : ""}${esc(x.title ? x.title.slice(0, 30) : "")}</div>${meter}</button>`;
}

function renderGrid() {
  const items = visible();
  const grid = $("grid");
  grid.className = "grid" + (ui.tab === "chars" ? " chars" : ui.tab === "patterns" || ui.tab === "sentences" ? " wide" : "");
  const total = (D[ui.tab] || []).length;
  $("count").textContent = total ? `${items.length} of ${total} shown` : "";
  if (!total) {
    grid.innerHTML = `<div class="none">${
      {
        words: "No words yet. Words you learn in a route, or save with <b>A</b> while reading, appear here.",
        chars: "No characters yet. They are collected from the words you learn.",
        patterns: "No grammar patterns yet. Patterns you learn in a route, or save with <b>G</b>, appear here.",
        sentences: "No sentences yet. Lines you clear in a route (with an Anthropic key set) are kept here, with their layers.",
      }[ui.tab]
    }</div>`;
    return;
  }
  grid.innerHTML = items.length
    ? items.map((x, i) => tileHtml(x, ui.tab, i)).join("")
    : `<div class="none">Nothing matches. Try fewer filters.</div>`;
  grid.querySelectorAll(".tile").forEach((b) =>
    b.addEventListener("click", () => {
      ui.sel = b.dataset.key;
      grid.querySelectorAll(".tile").forEach((t) => t.classList.toggle("sel", t === b));
      renderDetail();
    })
  );
}

let audioEl = null;
async function speak(text) {
  if (!text) return;
  try {
    const r = await chrome.runtime.sendMessage({ type: "tts", text, rate: 1 });
    if (r?.b64) {
      if (audioEl) audioEl.pause();
      audioEl = new Audio("data:audio/mp3;base64," + r.b64);
      audioEl.play();
      return;
    }
  } catch {
    /* fall back */
  }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.85;
    speechSynthesis.speak(u);
  } catch {
    /* no TTS */
  }
}

function stateHtml(x) {
  return `<h4>How well you know it</h4><div class="state">
    <div><b>${esc(x.state)}</b><span>status</span></div>
    <div><b>${x.stab ? x.stab + " d" : "—"}</b><span>memory strength</span></div>
    <div><b>${esc(x.state === "new" ? "now" : when(x.due))}</b><span>next review</span></div>
    <div><b>${x.reps}</b><span>reviews</span></div>
    <div><b>${x.lapses}</b><span>times forgotten</span></div>
    <div><b>${esc(ago(x.added))}</b><span>learned</span></div>
  </div>`;
}

function go(tab, key) {
  ui.tab = tab;
  ui.sel = key;
  ui.q = "";
  $("q").value = "";
  ui.status = "all";
  render();
  document.querySelector(".tile.sel")?.scrollIntoView({ block: "center" });
}

function renderDetail() {
  const box = $("detail");
  const tab = ui.tab;
  const idKey = { words: "w", chars: "ch", patterns: "id", sentences: "s" }[tab];
  const x = (D[tab] || []).find((i) => i[idKey] === ui.sel);
  if (!x) {
    box.innerHTML = `<div class="hint">Pick anything on the left to see where you met it, what it's made of, and how well you know it.</div>`;
    return;
  }
  let html = "";
  if (tab === "words") {
    const at = x.ctx ? x.ctx.indexOf(x.w) : -1;
    const charPills = [...new Set(x.w)]
      .map((ch) => D.chars.find((c) => c.ch === ch))
      .filter(Boolean)
      .map((c) => `<button class="pill han" data-go="chars" data-key="${esc(c.ch)}">${esc(c.ch)}<small>${esc(c.g)}</small></button>`)
      .join("");
    const family = D.words
      .filter((o) => o.w !== x.w && [...x.w].some((ch) => o.w.includes(ch)))
      .slice(0, 14)
      .map((o) => `<button class="pill han" data-go="words" data-key="${esc(o.w)}">${esc(o.w)}<small>${esc((o.d || [])[0] || "")}</small></button>`)
      .join("");
    html = `<div class="big han">${toneColored(x.w, x.tones)}</div><div class="dpy">${esc(x.p)}</div>
      <div class="dsub">${x.t ? `traditional ${esc(x.t)} · ` : ""}${x.hsk ? `HSK ${x.hsk === 7 ? "7–9" : x.hsk}` : "not in HSK"}</div>
      <div class="tools"><button class="icon" id="hear">🔊 hear it</button><button class="icon" id="strokes">✍️ strokes</button></div>
      <div class="strokes" id="strokeRow"></div>
      <h4>Meaning</h4><div class="defs">${(x.d || []).map((d) => `<div>• ${esc(d)}</div>`).join("")}</div>
      ${
        x.ctx
          ? `<h4>Where you met it</h4><div class="ctx han">${
              at === -1 ? esc(x.ctx) : `${esc(x.ctx.slice(0, at))}<mark>${esc(x.w)}</mark>${esc(x.ctx.slice(at + x.w.length))}`
            }</div>${x.from ? `<div class="dsub">${esc(x.from)}</div>` : ""}`
          : ""
      }
      ${charPills ? `<h4>Made of</h4><div class="pills">${charPills}</div>` : ""}
      ${family ? `<h4>Words you know that share a character</h4><div class="pills">${family}</div>` : ""}
      ${stateHtml(x)}`;
  } else if (tab === "chars") {
    const pills = x.words
      .map((w) => D.words.find((o) => o.w === w))
      .filter(Boolean)
      .map((o) => `<button class="pill han" data-go="words" data-key="${esc(o.w)}">${esc(o.w)}<small>${esc((o.d || [])[0] || "")}</small></button>`)
      .join("");
    html = `<div class="big han">${toneColored(x.ch, x.tones)}</div><div class="dpy">${esc(x.p)}</div>
      <div class="dsub">${x.hsk ? `HSK ${x.hsk === 7 ? "7–9" : x.hsk} as a word` : "not an HSK word by itself"}</div>
      <div class="tools"><button class="icon" id="hear">🔊 hear it</button><button class="icon" id="strokes">✍️ strokes</button></div>
      <div class="strokes" id="strokeRow"></div>
      <h4>Meaning</h4><div class="defs"><div>• ${esc(x.g || "—")}</div></div>
      ${x.parts ? `<h4>Built from</h4><div class="defs"><div class="han" style="font-size:16px">${esc(x.parts)}</div></div>` : ""}
      <h4>Your words with this character</h4><div class="pills">${pills}</div>`;
  } else if (tab === "patterns") {
    html = `<div class="big s" style="color:#e0a271">⚡ ${esc(x.name)}</div>
      <div class="dpy han" style="color:#d8dae0">${esc(x.zh)}</div>
      <div class="dsub">${x.level ? `HSK ${x.level}` : ""}</div>
      <h4>What it does</h4><div class="defs"><div>${esc(x.expl || "—")}</div></div>
      ${x.examples.length ? `<h4>Sentences you found it in</h4>${x.examples.map((e) => `<div class="ctx han" style="margin-bottom:8px">${esc(e)}</div>`).join("")}` : ""}
      ${stateHtml(x)}`;
  } else {
    html = `<div class="big s han">${esc(x.s)}</div>
      <div class="dsub" style="font-size:14px;color:#cfd0d4;font-style:italic;margin-top:8px">${esc(x.tx)}</div>
      <div class="tools"><button class="icon" id="hear">🔊 hear it</button></div>
      ${
        x.layers
          ? `<h4>From the core out</h4>${x.layers.map((l) => `<div class="layer"><div class="z han">${esc(l.zh)}</div><div class="e">${esc(l.en)}</div></div>`).join("")}`
          : ""
      }
      ${x.title ? `<h4>From</h4><div class="defs"><div>${esc(x.title)}</div></div>` : ""}
      ${stateHtml(x)}`;
  }
  box.innerHTML = html;
  const text = x.w || x.ch || x.s;
  box.querySelector("#hear")?.addEventListener("click", () => speak(text));
  box.querySelector("#strokes")?.addEventListener("click", () => {
    const row = box.querySelector("#strokeRow");
    if (row.childElementCount) return;
    for (const ch of x.w || x.ch) {
      const cell = document.createElement("div");
      row.appendChild(cell);
      try {
        window.HanziWriter?.create(cell, ch, {
          width: 92, height: 92, padding: 6, strokeColor: "#e8e8ea", outlineColor: "#2c2d32",
          strokeAnimationSpeed: 1.4, delayBetweenStrokes: 90,
        })?.loopCharacterAnimation();
      } catch {
        cell.remove();
      }
    }
  });
  box.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go, b.dataset.key)));
}

function render() {
  renderControls();
  renderGrid();
  renderDetail();
}

$("q").addEventListener("input", (e) => {
  ui.q = e.target.value;
  renderGrid();
});
$("hsk").addEventListener("change", (e) => {
  ui.hsk = e.target.value;
  renderGrid();
});
$("from").addEventListener("change", (e) => {
  ui.from = e.target.value;
  renderGrid();
});
$("sort").addEventListener("change", (e) => {
  ui.sort = e.target.value;
  renderGrid();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== $("q")) {
    e.preventDefault();
    $("q").focus();
  }
});

(async function init() {
  try {
    const r = await chrome.runtime.sendMessage({ type: "libraryData" });
    if (r && !r.error) D = r;
  } catch {
    /* empty library */
  }
  if (params.get("sel")) ui.sel = params.get("sel");
  render();
})();
