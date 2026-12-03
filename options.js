const $ = (id) => document.getElementById(id);

const TOGGLES = ["highlightKnown", "glossMode", "zebra", "docked", "typedCloze", "llmGrammar"];
const SELECTS = ["dwellMs", "hskLevel", "listenRatio", "feedbackModel", "ttsVoice"];
const KEYS = ["apiKey", "ttsKey"];
const NUMERIC = new Set(["dwellMs", "hskLevel", "listenRatio"]);

async function init() {
  const defaults = {
    highlightKnown: true, glossMode: false, zebra: false, docked: false,
    typedCloze: false, llmGrammar: false, dwellMs: 260, hskLevel: 0, listenRatio: 0.33,
    feedbackModel: "claude-opus-5-5", ttsVoice: "cmn-CN-Wavenet-A",
    apiKey: "", ttsKey: "",
  };
  const v = await chrome.storage.local.get(defaults);
  for (const id of TOGGLES) $(id).checked = v[id];
  for (const id of SELECTS) $(id).value = String(v[id]);
  for (const id of KEYS) $(id).value = v[id];

  const { vocab = {}, grammar = {} } = await chrome.storage.local.get(["vocab", "grammar"]);
  $("counts").textContent = `${Object.keys(vocab).length} words · ${Object.keys(grammar).length} grammar patterns in your reviews`;
}

for (const id of TOGGLES)
  $(id).addEventListener("change", (e) => chrome.storage.local.set({ [id]: e.target.checked }));
for (const id of SELECTS)
  $(id).addEventListener("change", (e) =>
    chrome.storage.local.set({ [id]: NUMERIC.has(id) ? Number(e.target.value) : e.target.value })
  );
for (const id of KEYS)
  $(id).addEventListener("change", (e) => chrome.storage.local.set({ [id]: e.target.value.trim() }));

$("ttsTest").addEventListener("click", async () => {
  const r = await chrome.runtime.sendMessage({ type: "tts", text: "你好，我是明白。", rate: 1 });
  if (r?.b64) new Audio("data:audio/mp3;base64," + r.b64).play();
  else {
    const u = new SpeechSynthesisUtterance("你好，我是明白。");
    u.lang = "zh-CN";
    speechSynthesis.speak(u);
  }
});

$("exportTsv").addEventListener("click", async () => {
  const { vocab = {} } = await chrome.storage.local.get("vocab");
  const words = Object.values(vocab).sort((a, b) => a.added - b.added);
  const tsv = words
    .map((w) => [w.word, w.t || w.word, w.p, (w.d || []).join("; ")].join("\t"))
    .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([tsv], { type: "text/tab-separated-values" }));
  a.download = "mingbai-vocab.tsv";
  a.click();
  URL.revokeObjectURL(a.href);
});

$("backup").addEventListener("click", async () => {
  const data = await chrome.storage.local.get([
    "vocab", "grammar", "lines", "routes", "seen", "reviewLog", "compLog", "readLog", "detStats", "studyLog",
    "enabled", "highlightKnown", "glossMode", "zebra", "docked", "typedCloze",
    "llmGrammar", "dwellMs", "hskLevel", "listenRatio", "feedbackModel", "ttsVoice",
  ]); // API keys deliberately excluded from backups
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ app: "mingbai", version: 1, date: new Date().toISOString(), data })], {
      type: "application/json",
    })
  );
  a.download = `mingbai-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$("restoreBtn").addEventListener("click", () => $("restoreFile").click());
$("restoreFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (parsed.app !== "mingbai" || !parsed.data) throw new Error("bad file");
    const words = Object.keys(parsed.data.vocab || {}).length;
    const pats = Object.keys(parsed.data.grammar || {}).length;
    if (
      !confirm(
        `Restore backup from ${parsed.date?.slice(0, 10)}? This replaces your current data with ${words} words and ${pats} grammar patterns.`
      )
    )
      return;
    await chrome.storage.local.set(parsed.data);
    init();
  } catch {
    alert("Couldn't read that backup file.");
  }
  e.target.value = "";
});

init();
