import { isDue } from "./lib/fsrs.js";

const $ = (id) => document.getElementById(id);

const PILLS = { pillGloss: "glossMode", pillZebra: "zebra", pillDock: "docked" };

async function init() {
  const { enabled = true, glossMode = false, zebra = false, docked = false } =
    await chrome.storage.local.get(["enabled", "glossMode", "zebra", "docked"]);
  $("enabled").checked = enabled;
  const state = { glossMode, zebra, docked };
  for (const [pid, key] of Object.entries(PILLS))
    $(pid).classList.toggle("on", state[key]);
  renderCounts();
  renderSuggestions();
}

async function renderCounts() {
  const { vocab = {}, grammar = {}, lines = {} } = await chrome.storage.local.get([
    "vocab",
    "grammar",
    "lines",
  ]);
  const now = Date.now();
  const due =
    Object.values(vocab).filter((w) => isDue(w.card, now)).length +
    Object.values(grammar).filter((g) => isDue(g.card, now)).length +
    Object.values(lines).filter((l) => isDue(l.card, now)).length;
  $("review").textContent = due > 0 ? `▶ Review ${due} due cards` : "▶ Review";
  $("countLine").textContent = `${Object.keys(vocab).length} words · ${
    Object.keys(grammar).length
  } patterns · A saves · G patterns · P pins · W analyzer`;
}

$("enabled").addEventListener("change", (e) =>
  chrome.storage.local.set({ enabled: e.target.checked })
);

for (const [pid, key] of Object.entries(PILLS)) {
  $(pid).addEventListener("click", async () => {
    const cur = (await chrome.storage.local.get({ [key]: false }))[key];
    await chrome.storage.local.set({ [key]: !cur });
    $(pid).classList.toggle("on", !cur);
  });
}

$("gear").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("review").addEventListener("click", () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("review.html") })
);
$("grammarRef").addEventListener("click", () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("grammar.html") })
);
$("stats").addEventListener("click", () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("stats.html") })
);
$("talk").addEventListener("click", () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("talk.html") })
);
$("map").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("map.html") }));
$("library").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("library.html") }));
$("analyzer").addEventListener("click", () =>
  chrome.runtime.sendMessage({ type: "openAnalyzer", payload: null })
);

$("analyze").addEventListener("click", async () => {
  const box = $("analysis");
  box.style.display = "block";
  box.textContent = "Analyzing…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const stats = await chrome.tabs.sendMessage(tab.id, { type: "analyzePage" });
    if (!stats || !stats.totalWords) {
      box.textContent = "No Chinese text found on this page.";
      return;
    }
    const pct = Math.round(stats.coverage * 100);
    const verdict =
      pct >= 98
        ? "🟢 Comfortable — ideal for extensive reading"
        : pct >= 95
          ? "🟡 Sweet spot — learn-while-reading territory"
          : pct >= 90
            ? "🟠 Challenging — expect frequent lookups"
            : "🔴 Hard — consider an easier page";
    const points = (stats.topPoints || []).map((p) => `${p.name} ×${p.count}`).join(", ");
    box.innerHTML =
      `<b>${pct}% of words known</b> (${stats.totalWords} words)<br>${verdict}<br>` +
      (stats.maxGrammarLevel
        ? `Grammar up to <b>HSK ${stats.maxGrammarLevel}</b>${points ? `: ${points}` : ""}`
        : "No tracked grammar patterns detected.");
  } catch {
    box.textContent = "Couldn't analyze — reload the page and try again.";
  }
});

$("study").addEventListener("click", async () => {
  const box = $("analysis");
  box.textContent = "Breaking the article down…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const r = await chrome.tabs.sendMessage(tab.id, { type: "studyPage" });
    if (r?.ok) window.close();
    else if (r?.error === "too-short") box.textContent = "Not enough Chinese text here to study.";
    else box.textContent = "Couldn't build a session from this page.";
  } catch {
    box.textContent = "Couldn't reach this page — reload it and try again.";
  }
});

$("quiz").addEventListener("click", async () => {
  const box = $("analysis");
  box.style.display = "block";
  box.textContent = "Generating quiz… it will open in the Analyzer.";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const r = await chrome.tabs.sendMessage(tab.id, { type: "quizPage" });
    if (r?.error === "no-key") box.textContent = "Set an Anthropic API key in ⚙️ Settings first.";
    else if (r?.error === "too-short") box.textContent = "Not enough Chinese text here for a quiz.";
    else if (r?.ok) box.textContent = "Quiz ready — check the Analyzer window.";
    else box.textContent = "Couldn't generate a quiz here.";
  } catch {
    box.textContent = "Couldn't reach this page — reload it and try again.";
  }
});

async function renderSuggestions() {
  const { seen = {}, vocab = {} } = await chrome.storage.local.get(["seen", "vocab"]);
  const candidates = Object.entries(seen)
    .filter(([w, s]) => s.c >= 3 && !vocab[w])
    .sort((a, b) => b[1].c - a[1].c || (a[1].freq || 99999) - (b[1].freq || 99999))
    .slice(0, 4);
  $("suggestWrap").style.display = candidates.length ? "block" : "none";
  const ul = $("suggest");
  ul.innerHTML = "";
  for (const [word, s] of candidates) {
    const li = document.createElement("li");
    const add = document.createElement("button");
    add.textContent = "+";
    add.style.cssText = "width:26px;padding:3px 0;margin-right:8px;font-size:14px";
    add.addEventListener("click", async () => {
      const { vocab: v = {}, seen: sn = {} } = await chrome.storage.local.get(["vocab", "seen"]);
      v[word] = { word, t: s.t, s: s.s, p: s.p, tones: s.tones, d: s.d, hsk: s.hsk, added: Date.now() };
      delete sn[word];
      await chrome.storage.local.set({ vocab: v, seen: sn });
      renderSuggestions();
      renderCounts();
    });
    const w = document.createElement("span");
    w.className = "w";
    w.textContent = word;
    const pin = document.createElement("span");
    pin.className = "p";
    pin.textContent = s.p;
    const d = document.createElement("span");
    d.className = "d";
    d.textContent = `${s.c}× · ${(s.d || []).slice(0, 1).join("")}`;
    li.append(add, w, pin, d);
    ul.appendChild(li);
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.vocab || changes.grammar) renderCounts();
  if (changes.seen || changes.vocab) renderSuggestions();
});

init();
