import { review, isDue, previewInterval } from "./lib/fsrs.js";
import { getPoint, detectGrammar, wikiUrl, OPTS_PINYIN } from "./lib/grammar.js";

let typedCloze = false;
let listenRatio = 0.33;
chrome.storage.local.get({ typedCloze: false, listenRatio: 0.33 }).then((v) => {
  typedCloze = v.typedCloze;
  listenRatio = v.listenRatio;
});

const $ = (id) => document.getElementById(id);

let vocab = {};
let grammar = {};
let lines = {}; // sentence cards: lines cleared in a route, keyed by their text
let queue = []; // [{kind:'word', key} | {kind:'grammar', id} | {kind:'line', key}]
let cur = null; // current queue item + render state
let reviewedCount = 0;

// ---------- queue ----------

async function init() {
  ({ vocab = {}, grammar = {}, lines = {} } = await chrome.storage.local.get([
    "vocab",
    "grammar",
    "lines",
  ]));
  const now = Date.now();
  const words = Object.keys(vocab)
    .filter((w) => isDue(vocab[w].card, now))
    .sort(
      (a, b) =>
        (vocab[a].card?.due ?? vocab[a].added) -
        (vocab[b].card?.due ?? vocab[b].added)
    )
    .map((key) => ({ kind: "word", key }));
  // Grammar: sort so confusable-group members sit adjacent (interleaving
  // similar patterns is the known fix for 了/过-style confusion).
  const gram = Object.keys(grammar)
    .filter((id) => isDue(grammar[id].card, now))
    .sort((a, b) => {
      const ga = getPoint(a)?.group || `z${a}`;
      const gb = getPoint(b)?.group || `z${b}`;
      return ga === gb
        ? (grammar[a].card?.due ?? 0) - (grammar[b].card?.due ?? 0)
        : ga < gb
          ? -1
          : 1;
    })
    .map((id) => ({ kind: "grammar", id }));
  const sents = Object.keys(lines)
    .filter((k) => isDue(lines[k].card, now))
    .sort((a, b) => (lines[a].card?.due ?? lines[a].added) - (lines[b].card?.due ?? lines[b].added))
    .map((key) => ({ kind: "line", key }));
  // Zip the queues so grammar and sentence reviews break up word runs.
  queue = [];
  const n = Math.max(words.length, gram.length, sents.length);
  for (let i = 0; i < n; i++) {
    if (i < words.length) queue.push(words[i]);
    if (i < gram.length) queue.push(gram[i]);
    if (i < sents.length) queue.push(sents[i]);
  }
  next();
}

function next() {
  updateProgress();
  resetWrite();
  if (queue.length === 0) {
    finish();
    return;
  }
  cur = { ...queue[0], revealed: false, answered: null };
  if (cur.kind === "word") renderWordFront();
  else if (cur.kind === "line") renderLineFront();
  else renderGrammarFront();
}

function updateProgress() {
  $("progress").textContent = queue.length
    ? `${queue.length} to review · ${reviewedCount} done`
    : "";
}

function finish() {
  $("card").style.display = "none";
  $("done").style.display = "block";
  $("doneMsg").textContent = reviewedCount
    ? `All done — ${reviewedCount} review${reviewedCount === 1 ? "" : "s"} today. 加油！`
    : "Nothing due right now. Go read something!";
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

function hskBadge(lvl) {
  return lvl
    ? `<span class="hsk hsk-${lvl}">${lvl === 7 ? "HSK 7–9" : `HSK ${lvl}`}</span>`
    : "";
}

function toneColored(word, tones) {
  if (!tones || tones.length !== word.length) return esc(word);
  return [...word]
    .map((ch, i) => `<span class="t${tones[i] || 5}">${esc(ch)}</span>`)
    .join("");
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
    u.rate = 0.85 * rate;
    speechSynthesis.speak(u);
  } catch {
    /* no TTS */
  }
}

function speakText() {
  if (cur?.kind === "line") {
    const l = lines[cur.key];
    return speakAny(l.layers ? l.layers[cur.layer].zh : l.s);
  }
  speakAny(cur?.kind === "word" ? vocab[cur.key]?.word : cur?.exemplar?.s);
}
$("speak").addEventListener("click", speakText);

// Animated stroke order via hanzi-writer (character data fetched on demand;
// fails silently offline).
function strokeRow(word) {
  const wrap = document.createElement("div");
  wrap.style.cssText =
    "display:flex;gap:10px;justify-content:center;margin-top:14px";
  for (const ch of word) {
    if (!/[㐀-鿿]/.test(ch)) continue;
    const cell = document.createElement("div");
    cell.style.cssText =
      "width:90px;height:90px;border:1px solid #2c2d32;border-radius:8px";
    wrap.appendChild(cell);
    try {
      const writer = window.HanziWriter?.create(cell, ch, {
        width: 90,
        height: 90,
        padding: 6,
        strokeColor: "#e8e8ea",
        outlineColor: "#2c2d32",
        delayBetweenStrokes: 120,
      });
      writer?.loopCharacterAnimation();
    } catch {
      cell.remove();
    }
  }
  return wrap;
}

// ---------- word cards ----------

function leechBanner(card, onSuspend, onAnalyzer) {
  if (!card || (card.lapses || 0) < 5 || card.suspended) return null;
  const div = document.createElement("div");
  div.style.cssText =
    "background:#3a2d20;border:1px solid #a3793c;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:13px";
  div.innerHTML = `⚠️ Leech — failed ${card.lapses} times. `;
  const s = document.createElement("button");
  s.textContent = "Suspend";
  s.style.cssText = "width:auto;padding:4px 10px;font-size:12px;margin:0 6px";
  s.addEventListener("click", onSuspend);
  const a = document.createElement("button");
  a.textContent = "Rework in Analyzer";
  a.style.cssText = "width:auto;padding:4px 10px;font-size:12px";
  a.addEventListener("click", onAnalyzer);
  div.append(s, a);
  return div;
}

async function suspendCurrent() {
  const target = cur.kind === "word" ? vocab[cur.key] : grammar[cur.id];
  target.card = { ...(target.card || {}), suspended: true };
  await chrome.storage.local.set(cur.kind === "word" ? { vocab } : { grammar });
  queue.shift();
  next();
}

function sendCurrentToAnalyzer() {
  chrome.runtime.sendMessage({
    type: "openAnalyzer",
    payload:
      cur.kind === "word"
        ? { word: vocab[cur.key].word, sentence: null }
        : { sentence: cur.exemplar?.s, word: null },
  });
}

function renderWordFront() {
  const w = vocab[cur.key];
  // A configurable share of word reviews are listening cards.
  cur.listening = Math.random() < listenRatio;
  $("kind").textContent = cur.listening ? "🎧 listening" : "word";
  $("front").innerHTML = cur.listening
    ? `<div class="word" style="font-size:40px">🔊</div>
       <div class="small" style="margin-top:8px">What did you hear? (S replays)</div>`
    : `<div class="word">${toneColored(w.word, w.tones)}</div>${
        w.t && w.t !== w.word ? `<div class="trad">${esc(w.t)}</div>` : ""
      }`;
  $("hsk").innerHTML = cur.listening ? "" : hskBadge(w.hsk);
  $("choices").style.display = "none";
  $("answer").innerHTML =
    '<div class="controls"><button id="reveal">Show answer (Space)</button></div>';
  const banner = leechBanner(w.card, suspendCurrent, sendCurrentToAnalyzer);
  if (banner) $("answer").prepend(banner);
  $("answer").querySelector("#reveal").addEventListener("click", revealWord);
  $("grades").style.display = "none";
  $("writeToggle").style.display = "none";
  if (cur.listening) speakAny(w.word);
}

function revealWord() {
  if (cur.revealed) return;
  cur.revealed = true;
  const w = vocab[cur.key];
  const defs = (w.d || [])
    .slice(0, 6)
    .map((d) => `<div>• ${esc(d)}</div>`)
    .join("");
  const wordLine = cur.listening
    ? `<div class="word" style="font-size:44px">${toneColored(w.word, w.tones)}</div>${
        w.t && w.t !== w.word ? `<div class="trad" style="font-size:22px">${esc(w.t)}</div>` : ""
      }`
    : "";
  $("answer").innerHTML = `${wordLine}<div class="pinyin">${esc(w.p || "")}</div>
    <div class="defs">${defs}</div>`;
  const sb = document.createElement("button");
  sb.textContent = "✍️ strokes";
  sb.style.cssText =
    "width:auto;padding:5px 12px;font-size:12px;margin-top:10px;background:#2c2d32";
  sb.addEventListener("click", () => {
    sb.replaceWith(strokeRow(w.word));
  });
  $("answer").appendChild(sb);
  showGrades(w.card, [1, 2, 3, 4]);
}

// ---------- sentence cards ----------

// A line cleared in a route comes back as a sentence. When it has a build-up
// it returns the way it was learned: the core first, one layer per press,
// and only then the question of what the whole line means.
function markNewChars(prev, curText) {
  let j = 0;
  return [...curText]
    .map((ch) => {
      if (j < prev.length && prev[j] === ch) {
        j++;
        return esc(ch);
      }
      return prev ? `<span style="color:#f0c674">${esc(ch)}</span>` : esc(ch);
    })
    .join("");
}

function renderLineFront() {
  const l = lines[cur.key];
  cur.layer = 0;
  $("hsk").innerHTML = "";
  $("choices").style.display = "none";
  $("grades").style.display = "none";
  $("writeToggle").style.display = "none";
  drawLine();
}

function drawLine() {
  const l = lines[cur.key];
  const steps = l.layers;
  const last = !steps || cur.layer >= steps.length - 1;
  $("kind").textContent = steps ? `sentence · layer ${cur.layer + 1} of ${steps.length}` : "sentence";
  const text = steps ? steps[cur.layer].zh : l.s;
  const prev = steps && cur.layer ? steps[cur.layer - 1].zh : "";
  $("front").innerHTML = `<div class="word" style="font-size:${text.length > 22 ? 24 : 30}px;line-height:1.7">${markNewChars(prev, text)}</div>${
    l.title ? `<div class="small" style="margin-top:10px">from ${esc(l.title.slice(0, 60))}</div>` : ""
  }`;
  $("answer").innerHTML = `<div class="controls"><button id="reveal">${
    last ? "Show meaning (Space)" : "Add a layer (Space)"
  }</button></div>`;
  $("answer").querySelector("#reveal").addEventListener("click", advanceLine);
  speakAny(text);
}

function advanceLine() {
  if (cur.revealed) return;
  const l = lines[cur.key];
  if (l.layers && cur.layer < l.layers.length - 1) {
    cur.layer++;
    return drawLine();
  }
  cur.revealed = true;
  const steps = (l.layers || [])
    .map((st) => `<div><span style="color:#e8e8ea">${esc(st.zh)}</span> · ${esc(st.en || "")}</div>`)
    .join("");
  $("answer").innerHTML = `<div class="defs" style="font-size:16px;color:#e8e8ea">${esc(l.tx)}</div>${
    steps ? `<div class="defs" style="margin-top:10px;font-size:12.5px">${steps}</div>` : ""
  }`;
  showGrades(l.card, [1, 2, 3, 4]);
}

// ---------- grammar cards ----------

// Wiki points saved from the reference page (id "gw:…") have no detector;
// they review as recognition cards built from their stored wikiRef.
const CEFR_HSK = { A1: 1, A2: 2, B1: 3, B2: 5, C1: 6 };
function pointFor(id) {
  const p = getPoint(id);
  if (p) return p;
  // Patterns saved from the Claude deep scan carry their own metadata.
  const L = grammar[id]?.llm;
  if (L)
    return {
      id,
      name: L.name,
      zh: L.tpl || L.zh || "",
      level: L.level || 0,
      expl: L.expl || "",
      example: (grammar[id].examples?.[0] || {}).s || "",
      opts: null,
      wiki: null,
    };
  const w = grammar[id]?.wikiRef || {};
  return {
    id,
    name: w.name || id,
    zh: w.pattern || "",
    level: CEFR_HSK[w.level] || 0,
    expl: "From the Chinese Grammar Wiki — open the article for the full explanation.",
    example: w.example || "",
    opts: null,
    wiki: w.url || null,
  };
}

function pickExemplar(id) {
  const item = grammar[id];
  const point = pointFor(id);
  const pool = (item.examples || []).filter((e) => e.cue);
  if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
  const det = detectGrammar(point.example).find((g) => g.id === id);
  if (det) return { s: point.example, cue: det.cue };
  const any = (item.examples || [])[0];
  return any || { s: point.example, cue: null };
}

function renderGrammarFront() {
  const point = pointFor(cur.id);
  const ex = pickExemplar(cur.id);
  cur.exemplar = ex;
  $("kind").innerHTML = `<span class="g">⚡ grammar</span>`;
  $("hsk").innerHTML = hskBadge(point.level);
  $("grades").style.display = "none";
  $("writeToggle").style.display = "none";
  $("answer").innerHTML = "";
  const gBanner = leechBanner(
    grammar[cur.id].card,
    suspendCurrent,
    sendCurrentToAnalyzer
  );
  if (gBanner) $("answer").appendChild(gBanner);

  if (ex.pi && Math.random() < 0.5) {
    // Processing-Instruction comprehension: answering requires decoding the
    // structure, not just the words (the activity design that does the
    // teaching, per the PI literature).
    cur.mode = "pi";
    cur.correct = ex.pi.correct;
    $("front").innerHTML = `<div class="sentence">${esc(ex.s)}</div>
      <div class="small" style="margin-top:10px">${esc(ex.pi.q)}</div>`;
    renderChoices(shuffle([...new Set(ex.pi.options)]), (c) => c === ex.pi.correct);
  } else if (point.opts && ex.cue) {
    // Production cloze: pick (or type) the right form for the blank.
    cur.mode = "cloze";
    cur.correct = ex.cue.text;
    const sent =
      esc(ex.s.slice(0, ex.cue.index)) +
      `<span class="blank">&nbsp;</span>` +
      esc(ex.s.slice(ex.cue.index + ex.cue.len));
    if (typedCloze) {
      $("front").innerHTML = `<div class="sentence">${sent}</div>
        <div class="small" style="margin-top:10px">Type the missing word (hanzi or pinyin):</div>
        <div class="row" style="display:flex;gap:8px;justify-content:center;margin-top:10px">
          <input id="clozeInput" lang="zh" autocomplete="off" style="background:#1c1d21;color:#e8e8ea;border:1px solid #3a3b40;border-radius:8px;padding:8px 12px;font:18px/1.4 inherit;width:180px;text-align:center" />
          <button id="clozeCheck" class="g3" style="width:auto;padding:8px 16px">Check</button>
        </div>`;
      const input = $("front").querySelector("#clozeInput");
      const checkTyped = () => {
        if (cur.answered !== null) return;
        const raw = input.value.trim().toLowerCase().replace(/[\s']/g, "");
        if (!raw) return;
        const pinyinOk = (OPTS_PINYIN[cur.correct] || "").toLowerCase() === raw;
        answerGrammar(input, raw, raw === cur.correct || pinyinOk);
      };
      $("front").querySelector("#clozeCheck").addEventListener("click", checkTyped);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") checkTyped();
        e.stopPropagation(); // keep 1-4/S shortcuts from firing while typing
      });
      input.focus();
      $("choices").style.display = "none";
    } else {
      $("front").innerHTML = `<div class="sentence">${sent}</div>
        <div class="small" style="margin-top:10px">Which word completes the sentence?</div>`;
      const opts = [...new Set([ex.cue.text, ...point.opts])].slice(0, 4);
      renderChoices(shuffle(opts), (choice) => choice === cur.correct);
    }
  } else {
    // Recognition: name the pattern.
    cur.mode = "recognize";
    cur.correct = point.name;
    $("front").innerHTML = `<div class="sentence">${esc(ex.s)}</div>
      <div class="small" style="margin-top:10px">Which pattern does this sentence use?</div>`;
    const distractors = shuffle(
      ["把-construction", "Passive with 被", "Completed action with 了", "比 comparison", "是…的 emphasis", "连…都 (even…)"]
        .filter((n) => n !== point.name)
    ).slice(0, 3);
    renderChoices(shuffle([point.name, ...distractors]), (c) => c === point.name);
  }
}

function renderChoices(options, isCorrect) {
  const el = $("choices");
  el.innerHTML = "";
  el.style.display = "flex";
  for (const opt of options) {
    const btn = document.createElement("button");
    btn.className = "choice";
    btn.textContent = opt;
    btn.addEventListener("click", () => answerGrammar(btn, opt, isCorrect(opt)));
    el.appendChild(btn);
  }
}

function answerGrammar(btn, choice, correct) {
  if (cur.answered !== null) return;
  cur.answered = correct;
  btn.classList.add(correct ? "correct" : "wrong");
  if (!correct) {
    for (const b of $("choices").querySelectorAll("button")) {
      if (
        b.textContent === cur.correct ||
        (cur.mode === "recognize" && b.textContent === cur.correct)
      )
        b.classList.add("correct");
    }
  }
  const point = pointFor(cur.id);
  const ex = cur.exemplar;
  $("answer").innerHTML = `
    <div class="verdict ${correct ? "ok" : "no"}">${correct ? "正确! Correct" : "Not quite — the answer is " + esc(cur.correct)}</div>
    <div class="sentence" style="font-size:22px;margin-top:10px">${esc(ex.s)}</div>
    <div class="tpl">${esc(point.zh)}</div>
    <div class="expl">${esc(point.expl)}</div>
    ${
      (point.wiki || wikiUrl(point.id))
        ? `<div class="small" style="margin-top:8px"><a href="${point.wiki || wikiUrl(point.id)}" target="_blank" rel="noopener" style="color:#6fc3ff">Full article on the Chinese Grammar Wiki ↗</a></div>`
        : ""
    }`;
  cur.revealed = true;
  if (correct) {
    showGrades(grammar[cur.id].card, [2, 3, 4]);
  } else {
    showGrades(grammar[cur.id].card, [1]);
  }
  $("writeToggle").style.display = "inline-block";
}

function showGrades(card, allowed) {
  const grades = $("grades");
  grades.style.display = "flex";
  for (const btn of grades.querySelectorAll("button")) {
    const g = Number(btn.dataset.g);
    btn.style.display = allowed.includes(g) ? "inline-block" : "none";
    btn.querySelector(".iv").textContent = previewInterval(card, g);
  }
}

// ---------- grading ----------

async function grade(g) {
  if (!cur || !cur.revealed) return;
  if (cur.kind === "word") {
    const w = vocab[cur.key];
    w.card = review(w.card, g);
    await chrome.storage.local.set({ vocab });
  } else if (cur.kind === "line") {
    const l = lines[cur.key];
    l.card = review(l.card, g);
    await chrome.storage.local.set({ lines });
  } else {
    const item = grammar[cur.id];
    item.card = review(item.card, g);
    await chrome.storage.local.set({ grammar });
  }
  reviewedCount++;
  // Append to the review log (feeds the stats page and the streak).
  try {
    const { reviewLog = [] } = await chrome.storage.local.get("reviewLog");
    reviewLog.push({ t: Date.now(), kind: cur.kind, g });
    if (reviewLog.length > 5000) reviewLog.splice(0, reviewLog.length - 5000);
    await chrome.storage.local.set({ reviewLog });
  } catch {
    /* non-critical */
  }
  const item = queue.shift();
  if (g === 1) queue.push(item); // failed cards return this session
  next();
}

$("grades").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-g]");
  if (btn && btn.style.display !== "none") grade(Number(btn.dataset.g));
});

// ---------- writing practice (strongest-evidence feature) ----------

let lastFeedback = null;

function resetWrite() {
  $("write").style.display = "none";
  $("writeInput").value = "";
  $("feedback").innerHTML = "";
  $("writeReveal").style.display = "none";
  lastFeedback = null;
}

$("writeToggle").addEventListener("click", () => {
  const w = $("write");
  w.style.display = w.style.display === "block" ? "none" : "block";
  if (w.style.display === "block") $("writeInput").focus();
});

$("writeCheck").addEventListener("click", checkWriting);
$("writeReveal").addEventListener("click", () => {
  if (!lastFeedback) return;
  $("feedback").innerHTML += `
    <div class="corr" style="margin-top:8px">✓ ${esc(lastFeedback.corrected || "")}</div>
    <div style="margin-top:4px">${esc(lastFeedback.explanation || "")}</div>`;
  $("writeReveal").style.display = "none";
});

async function checkWriting() {
  const sentence = $("writeInput").value.trim();
  if (!sentence || cur.kind !== "grammar") return;
  const point = pointFor(cur.id);
  const { apiKey = "", feedbackModel = "claude-opus-5-5" } =
    await chrome.storage.local.get(["apiKey", "feedbackModel"]);
  const fb = $("feedback");

  if (!apiKey) {
    // No API key: self-check against model sentences.
    const examples = [point.example, ...(grammar[cur.id].examples || []).map((e) => e.s)]
      .slice(0, 3)
      .map((s) => `<div class="sentence" style="font-size:18px">${esc(s)}</div>`)
      .join("");
    fb.innerHTML = `<div class="small">No API key set (add one in the toolbar popup for AI feedback). Compare your sentence with these:</div>${examples}`;
    return;
  }

  fb.innerHTML = `<div class="small">Checking…</div>`;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2026-10-21",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: feedbackModel,
        max_tokens: 2000,
        output_config: { effort: "low" },
        messages: [
          {
            role: "user",
            content: `You are checking one sentence written by a Chinese learner practicing a specific grammar pattern. This is a constrained check: the target pattern is known, so judge only against it and basic grammaticality. Do not invent errors.

Target pattern: ${point.name} — ${point.zh}
Pattern note: ${point.expl}
Learner's sentence: ${sentence}

Respond with ONLY a JSON object, no markdown fences:
{"uses_pattern": true/false, "correct": true/false, "hint": "if not correct: a short nudge (max 15 words) that does NOT give the corrected sentence; empty string if correct", "corrected": "a corrected version of their sentence using the pattern", "explanation": "max 40 words on what to fix or, if correct, one small refinement"}`,
          },
        ],
      }),
    });
    if (!res.ok) {
      fb.innerHTML = `<div class="small">API error (${res.status}). Check your key in the toolbar popup.</div>`;
      return;
    }
    const data = await res.json();
    if (data.stop_reason === "refusal") {
      fb.innerHTML = `<div class="small">The model declined this request — try rephrasing.</div>`;
      return;
    }
    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .replace(/^```(json)?|```$/g, "")
      .trim();
    lastFeedback = JSON.parse(text);
    if (lastFeedback.correct) {
      fb.innerHTML = `<div class="verdict ok">正确! Natural use of the pattern.</div>
        <div style="margin-top:4px">${esc(lastFeedback.explanation || "")}</div>`;
    } else {
      // Retry-first: hint only; correction behind a second click.
      fb.innerHTML = `<div class="verdict no">${
        lastFeedback.uses_pattern ? "Close — not quite right." : "Try using the pattern " + esc(point.zh) + "."
      }</div>
        <div class="hint">Hint: ${esc(lastFeedback.hint || "check the word order")}</div>
        <div class="small" style="margin-top:6px">Edit your sentence and check again — or reveal the correction.</div>`;
      $("writeReveal").style.display = "inline-block";
    }
  } catch {
    fb.innerHTML = `<div class="small">Couldn't parse feedback — try again.</div>`;
  }
}

// ---------- keyboard ----------

document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "TEXTAREA") return;
  if (e.key === " ") {
    e.preventDefault();
    if (cur?.kind === "word") revealWord();
    else if (cur?.kind === "line") advanceLine();
  } else if (["1", "2", "3", "4"].includes(e.key)) {
    const btn = $("grades").querySelector(`button[data-g="${e.key}"]`);
    if (btn && btn.style.display !== "none" && $("grades").style.display !== "none")
      grade(Number(e.key));
  } else if (e.key === "w" || e.key === "W") {
    if ($("writeToggle").style.display !== "none" && cur?.revealed)
      $("writeToggle").click();
  } else if (e.key === "s" || e.key === "S") {
    speakText();
  }
});

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

init();
