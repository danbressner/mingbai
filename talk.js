// 对话 — voice/text conversation practice calibrated to the learner.
const $ = (id) => document.getElementById(id);

const OPENERS = [
  "你好！我是小明。今天过得怎么样？",
  "嗨！你吃饭了吗？今天吃了什么？",
  "你好你好！这个周末你想做什么？",
  "嗨！你最近在看什么有意思的东西吗？",
  "你好！今天天气怎么样？你喜欢这样的天气吗？",
  "嗨！你今天工作忙不忙？",
];

let messages = []; // [{role, content}] — what goes to the API
let busy = false;

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

let audioEl = null;
async function speakAny(text, rate = 1) {
  if (!text) return;
  try {
    const r = await chrome.runtime.sendMessage({ type: "tts", text, rate });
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
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("zh"));
    const voice = voices.find((v) => !v.localService) || voices[0];
    if (voice) u.voice = voice;
    u.rate = 0.9 * rate;
    speechSynthesis.speak(u);
  } catch {
    /* silent */
  }
}

function addBubble(role, text) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role === "user" ? "me" : "ai"}`;
  const b = document.createElement("div");
  b.className = "bubble";
  // The 💡 recast line gets its own styling.
  const parts = text.split(/\n(?=💡)/);
  b.innerHTML =
    esc(parts[0]).replace(/\n/g, "<br>") +
    (parts[1] ? `<div class="hint-line">${esc(parts[1])}</div>` : "");
  if (role === "assistant") {
    const tools = document.createElement("div");
    tools.className = "tools";
    const replay = document.createElement("a");
    replay.href = "#";
    replay.textContent = "🔊 replay";
    replay.addEventListener("click", (e) => {
      e.preventDefault();
      speakAny(mainSentence(text));
    });
    const slow = document.createElement("a");
    slow.href = "#";
    slow.textContent = "🐢 slow";
    slow.addEventListener("click", (e) => {
      e.preventDefault();
      speakAny(mainSentence(text), 0.62);
    });
    const anal = document.createElement("a");
    anal.href = "#";
    anal.textContent = "↗ analyze";
    anal.addEventListener("click", (e) => {
      e.preventDefault();
      chrome.runtime.sendMessage({
        type: "openAnalyzer",
        payload: { sentence: mainSentence(text), word: null, url: "对话" },
      });
    });
    tools.append(replay, slow, anal);
    b.appendChild(tools);
  }
  wrap.appendChild(b);
  $("thread").appendChild(wrap);
  $("thread").scrollTop = $("thread").scrollHeight;
}

function mainSentence(text) {
  return text.split(/\n?💡/)[0].trim();
}

function notice(text) {
  const d = document.createElement("div");
  d.className = "notice";
  d.textContent = text;
  $("thread").appendChild(d);
  $("thread").scrollTop = $("thread").scrollHeight;
}

async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  busy = true;
  $("input").value = "";
  addBubble("user", text);
  messages.push({ role: "user", content: text });
  $("typing").style.display = "block";
  let r = null;
  try {
    r = await chrome.runtime.sendMessage({ type: "chat", messages });
  } catch {
    /* ignore */
  }
  $("typing").style.display = "none";
  busy = false;
  if (!r || r.error) {
    messages.pop();
    notice(
      r?.error === "no-key"
        ? "Set an Anthropic API key in the toolbar popup to talk with 小明."
        : "小明没听清 — try again."
    );
    return;
  }
  messages.push({ role: "assistant", content: r.text });
  addBubble("assistant", r.text);
  speakAny(mainSentence(r.text));
}

function newTopic() {
  messages = [];
  $("thread").innerHTML = "";
  const opener = OPENERS[Math.floor(Math.random() * OPENERS.length)];
  messages.push({ role: "assistant", content: opener });
  addBubble("assistant", opener);
  speakAny(opener);
}

// ---- voice input (Chrome's built-in Mandarin recognition) ----

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let listening = false;

function stopRec() {
  listening = false;
  $("mic").classList.remove("live");
  try {
    rec?.stop();
  } catch {
    /* already stopped */
  }
}

$("mic").addEventListener("click", () => {
  if (!SR) {
    notice("Voice input isn't available in this browser — type instead.");
    return;
  }
  if (listening) {
    stopRec();
    return;
  }
  rec = new SR();
  rec.lang = "zh-CN";
  rec.interimResults = true;
  rec.continuous = false;
  listening = true;
  $("mic").classList.add("live");
  rec.addEventListener("result", (e) => {
    const text = [...e.results].map((res) => res[0].transcript).join("");
    $("input").value = text;
    if (e.results[e.results.length - 1].isFinal) {
      stopRec();
      send(text);
    }
  });
  rec.addEventListener("error", () => {
    stopRec();
    notice("Mic didn't work — check the microphone permission for this page.");
  });
  rec.addEventListener("end", stopRec);
  try {
    rec.start();
  } catch {
    stopRec();
  }
});

$("send").addEventListener("click", () => send($("input").value));
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") send($("input").value);
});
$("newTopic").addEventListener("click", newTopic);

newTopic();
