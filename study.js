import {
  shuffle, wordDrill, tileChunks, checkOrder, grammarCloze, requeue, estimateMinutes,
  layerTiles, layerDiff, sameText,
} from "./lib/study.js";
import { readableLines } from "./lib/route.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Dev hook for the headless capture rig: ?auto=1 answers every step
// correctly; &stop=N pauses before step N so a screenshot can be taken.
const params = new URLSearchParams(location.search);
const AUTO = params.get("auto") === "1";
const STOP = params.has("stop") ? Number(params.get("stop")) : Infinity;
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;

if (AUTO) {
  // Holds the load event (scripts/delay_server.py) so a headless screenshot
  // waits for the autoplay to reach its stop point.
  const hold = new Image();
  hold.src = "http://localhost:8124/delay" + (STOP === Infinity ? "?s=14" : "");
  hold.style.display = "none";
  document.body.appendChild(hold);
}

let S = null; // the route built by the background: lines, pieces, plan
let sessionIdx = 0; // which of plan.sessions is being played
let queue = [];
let carry = []; // (kept for requeue's signature; misses stay inside the session queue)
let stepNo = 0;
let primary = null; // the button Enter should press
let optionButtons = [];
let onBackspace = null;
let speakTarget = "";
let audioEl = null;
let tStart = Date.now();

const learned = new Set(); // piece ids learned since this page opened
const sess = { total: 0, done: 0, firstTry: 0, scored: 0, combo: 0, best: 0, pieces: 0, piecesDone: 0 };
const sentStatus = []; // "clean" | "retry" per line studied
const meanings = {}; // line -> { tx, wrong }
const senses = {}; // "word|line" -> meaning in that line
const layers = {}; // line -> [{ zh, en }] build-up from the core
let quizPromise = null;
let layerReq = null; // the build-ups request, while it is in flight
let distanceAtStart = 0;

// ── small helpers ────────────────────────────────────────

function toneColored(w, tones, stagger = false) {
  return [...w]
    .map(
      (ch, i) =>
        `<span class="t${(tones || [])[i] || 5}"${stagger ? ` style="animation-delay:${i * 90}ms"` : ""}>${esc(ch)}</span>`
    )
    .join("");
}

async function speak(text, rate = 1) {
  if (!text || AUTO) return;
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

function countUp(el, to, suffix = "", dur = 900, from = 0) {
  if (!el) return;
  if (CALM || AUTO) return void (el.textContent = to + suffix);
  const t0 = performance.now();
  (function tick(t) {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))) + suffix;
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
}

function toast(text) {
  if (AUTO) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1750);
}

function confetti(amount = 110) {
  if (CALM || AUTO) return;
  const cv = $("confetti");
  const ctx = cv.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  const colors = ["#f0c674", "#7ed98a", "#6fc3ff", "#e0a271", "#c08ae0", "#ffffff"];
  const parts = Array.from({ length: amount }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 220,
    y: innerHeight * 0.38,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 13 - 4,
    w: 5 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    r: Math.random() * 6.28,
    vr: (Math.random() - 0.5) * 0.4,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const t0 = performance.now();
  (function frame(t) {
    const age = (t - t0) / 1000;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.36;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age / 2.2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (age < 2.2) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(t0);
}

const lineOf = (i) => S.sentences[i].s;
// Meaning of a word piece: the sense used in its line when Claude has
// supplied one, otherwise the rule-based or dictionary gloss.
const glossOf = (a) => (a.rootOnly ? a.g : senses[`${a.w}|${lineOf(a.si)}`] || a.g);
const readable = () => readableLines(S.reqs, S.prereq, learned);
const distanceNow = () => Object.keys(S.atoms).filter((id) => !learned.has(id)).length;
const sessionsLeft = () =>
  S.plan.sessions.slice(sessionIdx).filter((s) => s.some((k) => S.plan.hops[k].atoms.some((id) => !learned.has(id)))).length;

// ── the article as fog ───────────────────────────────────

function fogHtml({ fresh = -1, tall = false } = {}) {
  const open = new Set(readable());
  return `<div class="fog han${tall ? " tall" : ""}">${S.sentences
    .map((s, i) => {
      const cls = i === fresh ? "locked" : open.has(i) ? `clear${sentStatus[i] === "retry" ? " retry" : ""}` : "locked";
      return `<span class="${cls}" data-i="${i}">${esc(s.s)}</span>`;
    })
    .join("")}</div>`;
}

// ── planning a session ───────────────────────────────────

function planSession(k) {
  const steps = [];
  for (const hi of S.plan.sessions[k]) {
    const hop = S.plan.hops[hi];
    const atoms = hop.atoms.map((id) => S.atoms[id]).filter((a) => a && !learned.has(a.id));
    const words = atoms.filter((a) => a.kind === "word");
    const patterns = atoms.filter((a) => a.kind === "grammar");
    for (const a of atoms) steps.push({ type: a.kind === "word" ? "learn" : "glearn", a });
    for (const a of shuffle(words)) steps.push({ type: "word", kind: "meaning", a });
    const second = shuffle([
      ...words.map((a) => ({ type: "word", kind: "reverse", a })),
      ...patterns
        .map((a) => {
          const sen = S.sentences[a.si];
          const cz = grammarCloze(sen.s, a, a.opts, Math.random, sen.tokens);
          return cz ? { type: "cloze", a, i: a.si, cz } : null;
        })
        .filter(Boolean),
    ]);
    steps.push(...second);
    const sen = S.sentences[hop.line];
    steps.push({ type: "read", i: hop.line });
    if (atoms.length) {
      const tiles = tileChunks(sen.s, sen.tokens);
      if (tiles.length >= 3) steps.push({ type: "build", i: hop.line, tiles });
    }
    steps.push({ type: "meaning", i: hop.line });
    steps.push({ type: "unlock", i: hop.line, atoms });
  }
  return steps.map((s) => ({ ...s, first: true }));
}

// ── chrome ───────────────────────────────────────────────

function renderTop() {
  $("top").style.display = "";
  $("title").textContent = S.title || S.url;
  const n = S.plan.sessions.length;
  $("lvl").innerHTML = n ? `Session <b>${Math.min(sessionIdx + 1, n)}</b>/${n}` : "";
  $("count").textContent = `${readable().length}/${S.sentences.length} lines`;
  const combo = $("combo");
  const txt = sess.combo >= 3 ? `🔥 ${sess.combo}` : "";
  if (combo.textContent !== txt) {
    combo.textContent = txt;
    combo.classList.remove("bump");
    void combo.offsetWidth;
    if (txt) combo.classList.add("bump");
  }
  $("bar").style.width = `${sess.total ? (100 * sess.done) / sess.total : 0}%`;
  $("round").innerHTML = sess.pieces
    ? `<span class="${sess.piecesDone < sess.pieces ? "on" : "done"}">${sess.piecesDone}/${sess.pieces} pieces</span><span>${distanceNow()} to go on this article</span>`
    : "";
}

function card(kind, inner) {
  primary = null;
  optionButtons = [];
  onBackspace = null;
  speakTarget = "";
  stage.innerHTML = `<div class="card"><div class="kind">${esc(kind)}</div>${inner}</div>`;
  return stage.firstElementChild;
}

function setPrimary(btn) {
  primary = btn;
}

// Records the outcome of a step. Misses come back at least three steps later.
function settle(step, correct, scored = true) {
  if (step.first) sess.done++;
  if (scored) {
    if (step.first) {
      sess.scored++;
      if (correct) sess.firstTry++;
    }
    if (correct) {
      sess.combo++;
      sess.best = Math.max(sess.best, sess.combo);
      if (sess.combo % 5 === 0) toast(`🔥 ${sess.combo} in a row`);
    } else {
      sess.combo = 0;
      if (step.i != null) sentStatus[step.i] = "retry";
      if (step.type !== "quiz") {
        requeue(queue, carry, { ...step, first: false }, Math.min(3, queue.length));
        if (carry.length) queue.push(...carry.splice(0));
      }
    }
  }
  renderTop();
}

function continueRow(el, label = "Continue", onClick = next) {
  const row = document.createElement("div");
  row.className = "row";
  const b = document.createElement("button");
  b.className = "act";
  b.textContent = label;
  b.addEventListener("click", onClick);
  row.appendChild(b);
  el.appendChild(row);
  setPrimary(b);
  b.focus();
  return b;
}

// Shared multiple-choice wiring. With `hold`, a correct answer waits for
// Continue too (used where there is something to read afterwards).
function choices(el, options, answerIdx, { hz = false, col = false, hold = false, after } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "opts" + (col ? " col" : "");
  const fb = document.createElement("div");
  fb.className = "fb";
  let answered = false;
  options.forEach((o, k) => {
    const b = document.createElement("button");
    b.className = "opt" + (hz ? " hz han" : "");
    b.style.animationDelay = `${80 + k * 60}ms`;
    b.innerHTML = `<span class="n">${k + 1}</span><span>${esc(o)}</span>`;
    b.addEventListener("click", () => {
      if (answered) return;
      answered = true;
      const correct = k === answerIdx;
      optionButtons.forEach((x) => {
        x.disabled = true;
        x.style.animationDelay = "0ms";
      });
      b.classList.add(correct ? "ok" : "bad");
      optionButtons[answerIdx].classList.add("ok");
      after(correct, fb);
      if (correct && !hold) setTimeout(next, AUTO ? 25 : 800);
      else {
        const c = continueRow(el);
        if (AUTO && stepNo < STOP) setTimeout(() => c.click(), 25);
      }
    });
    optionButtons.push(b);
    wrap.appendChild(b);
  });
  el.append(wrap, fb);
  return { pick: (k) => optionButtons[k].click() };
}

// A line laid out word by word, glosses under the words the learner doesn't
// know. Clicking a word shows its pinyin and definitions in `detail`.
function readerHtml(sen, { delay = true } = {}) {
  let html = "";
  let pos = 0;
  let k = 0;
  const plain = (s) => (s.trim() ? `<span class="rt plain"><span class="p"></span><span class="h">${esc(s)}</span></span>` : "");
  sen.tokens.forEach((t, ti) => {
    if (t.start > pos) html += plain(sen.s.slice(pos, t.start));
    const g = t.name
      ? t.w.length >= 2 && t.g && !/^\(/.test(t.g) ? t.g : "name"
      : t.unk ? senses[`${t.w}|${sen.s}`] || t.g : "";
    html += `<button class="rt${t.unk ? " unk" : ""}${t.name ? " name" : ""}" data-ti="${ti}"${
      delay ? ` style="animation-delay:${Math.min(k++ * 35, 700)}ms"` : ""
    }><span class="p">${esc(t.p)}</span><span class="h han">${esc(t.w)}</span><span class="g">${esc(
      g.length > 22 ? g.slice(0, 21) + "…" : g
    )}</span></button>`;
    pos = t.start + t.w.length;
  });
  if (pos < sen.s.length) html += plain(sen.s.slice(pos));
  return html;
}

function wireReader(el, sen) {
  const detail = el.querySelector(".detail");
  el.querySelectorAll(".rt[data-ti]").forEach((b) =>
    b.addEventListener("click", () => {
      const t = sen.tokens[+b.dataset.ti];
      detail.innerHTML = `<b class="han">${esc(t.w)}</b> · ${esc(t.p)}${t.hsk ? ` · HSK ${t.hsk === 7 ? "7–9" : t.hsk}` : ""}<br>${esc(
        t.name ? "A name." : t.d.join("; ")
      )}`;
      speak(t.w);
    })
  );
  const pin = el.querySelector("#pin");
  pin?.addEventListener("click", () => {
    pin.classList.toggle("on");
    el.querySelector(".reader").classList.toggle("pinyin");
  });
}

// Which characters of `cur` are new relative to `prev` (prev is a
// subsequence of cur when Claude followed the brief; extras count as new).
function markNew(prev, cur) {
  let j = 0;
  return [...cur].map((ch) => {
    if (j < prev.length && prev[j] === ch) {
      j++;
      return { ch, isNew: false };
    }
    return { ch, isNew: true };
  });
}

// ── steps ────────────────────────────────────────────────

function renderLearn(step) {
  const a = step.a;
  const line = lineOf(a.si);
  const at = line.indexOf(a.w);
  const ctx =
    at === -1 ? esc(line) : `${esc(line.slice(0, at))}<mark>${esc(a.w)}</mark>${esc(line.slice(at + a.w.length))}`;
  const meaning = glossOf(a);
  const rootAtom = a.root ? S.atoms["w:" + a.root] : null;
  const chip = a.rootOnly
    ? `<div class="chip">a building block: you'll meet it inside <b>${esc((a.members || []).join("、"))}</b></div>`
    : a.root
      ? `<div class="chip">built on <b>${esc(a.root)}</b>${rootAtom ? ` (${esc(rootAtom.g)})` : ""}</div>`
      : a.members
        ? `<div class="chip">also opens <b>${esc(a.members.join("、"))}</b></div>`
        : "";
  const el = card(
    `New piece ${sess.piecesDone + 1} of ${sess.pieces}`,
    `<div class="prompt"><div class="big han">${toneColored(a.w, a.tones, true)}</div><div class="py">${esc(a.p)}</div>
       <div class="meaning">${esc(meaning)}</div>${
         meaning.toLowerCase() !== a.g.toLowerCase() ? `<div class="here">in this article · dictionary: ${esc(a.g)}</div>` : ""
       }${chip}</div>
     <div class="context han">${ctx}</div>
     <div class="tools"><button class="icon" id="hear">🔊 hear it</button><button class="icon" id="strokes">✍️ strokes</button></div>
     <div class="strokes" id="strokeRow" style="display:none"></div>`
  );
  speakTarget = a.w;
  el.querySelector("#hear").addEventListener("click", () => speak(a.w));
  el.querySelector("#strokes").addEventListener("click", () => {
    const row = el.querySelector("#strokeRow");
    if (row.childElementCount) return;
    row.style.display = "";
    for (const ch of a.w) {
      const cell = document.createElement("div");
      row.appendChild(cell);
      try {
        window.HanziWriter?.create(cell, ch, {
          width: 84, height: 84, padding: 6, strokeColor: "#e8e8ea", outlineColor: "#2c2d32",
          strokeAnimationSpeed: 1.4, delayBetweenStrokes: 90,
        })?.loopCharacterAnimation();
      } catch {
        cell.remove();
      }
    }
  });
  speak(a.w);
  const go = continueRow(el, "Got it", () => {
    sess.piecesDone++;
    settle(step, true, false);
    next();
  });
  return () => go.click();
}

function renderGLearn(step) {
  const a = step.a;
  const line = lineOf(a.si);
  const c = a.cue;
  const ctx = c
    ? `${esc(line.slice(0, c.index))}<mark>${esc(line.slice(c.index, c.index + c.len))}</mark>${esc(line.slice(c.index + c.len))}`
    : esc(line);
  const el = card(
    `New pattern · piece ${sess.piecesDone + 1} of ${sess.pieces}`,
    `<div class="prompt"><div class="gloss-q">⚡ ${esc(a.name)}</div><div class="tpl han">${esc(a.zh || "")}</div></div>
     <div class="expl">${esc(a.expl)}</div>
     <div class="context han">${ctx}</div>
     <div class="tools"><button class="icon" id="hear">🔊 hear the line</button></div>`
  );
  speakTarget = line;
  el.querySelector("#hear").addEventListener("click", () => speak(line));
  const go = continueRow(el, "Got it", () => {
    sess.piecesDone++;
    settle(step, true, false);
    next();
  });
  return () => go.click();
}

function renderWord(step) {
  const a = step.a;
  const pool = Object.values(S.atoms).filter((x) => x.kind === "word");
  const d = wordDrill({ w: a.w, p: a.p, g: glossOf(a) }, pool, step.kind);
  const meaning = step.kind === "meaning";
  const el = card(
    meaning ? "Pick the meaning" : "Pick the word",
    meaning
      ? `<div class="prompt"><div class="big han">${toneColored(d.w, a.tones, true)}</div><div class="py">${esc(d.p)}</div></div>
         <div class="tools"><button class="icon" id="hear">🔊 hear it</button></div>`
      : `<div class="prompt"><div class="gloss-q">${esc(d.g)}</div><div class="sub">Which word means this?</div></div>`
  );
  if (meaning) {
    speakTarget = d.w;
    el.querySelector("#hear").addEventListener("click", () => speak(d.w));
    speak(d.w);
  }
  const c = choices(el, d.options, d.answer, {
    hz: !meaning,
    after: (correct, fb) => {
      settle(step, correct);
      fb.innerHTML = correct
        ? `<div><span class="good">✓</span> <span class="han">${esc(d.w)}</span> ${esc(d.p)} · ${esc(d.g)}</div>`
        : `<div><span class="miss">✗</span> <span class="han">${esc(d.w)}</span> ${esc(d.p)} means “${esc(d.g)}”. You'll see it again in a few steps.</div>`;
      if (!meaning) speak(d.w);
    },
  });
  return () => c.pick(d.answer);
}

async function renderRead(step) {
  const sen = S.sentences[step.i];
  // The build-ups load in the background; if this line is reached before
  // they land, give them a few seconds before reading it whole.
  if (layerReq && !layers[sen.s] && !AUTO) {
    card(`Read · line ${step.i + 1} of ${S.sentences.length}`, `<div class="prompt"><div class="gloss-q">Breaking the line into layers…</div></div>`);
    await Promise.race([layerReq, new Promise((r) => setTimeout(r, 9000))]);
  }
  const steps = layers[sen.s];
  const done = (el) =>
    continueRow(el, "I've read it", () => {
      settle(step, true, false);
      next();
    });
  const full = (kind) => {
    const el = card(
      kind,
      `<div class="reader" id="reader">${readerHtml(sen)}</div>
       <div class="detail">Underlined words are new. Tap any word for its pinyin and meaning.</div>
       <div class="tools"><button class="icon" id="hear">🔊 hear it</button><button class="icon" id="pin">拼 pinyin</button></div>`
    );
    speakTarget = sen.s;
    wireReader(el, sen);
    el.querySelector("#hear").addEventListener("click", () => speak(sen.s));
    speak(sen.s);
    return done(el);
  };
  if (!steps) {
    const go = full(`Read · line ${step.i + 1} of ${S.sentences.length}`);
    return () => go.click();
  }
  // A long line: meet its core first, then add one layer at a time.
  let k = 0;
  const el = card(
    `Read · line ${step.i + 1} of ${S.sentences.length} · from the core out`,
    `<div class="layer han" id="layer"></div><div class="layer-en" id="en"></div>
     <div class="dots" id="dots">${steps.map(() => "<i></i>").join("")}</div>
     <div class="tools"><button class="icon" id="hear">🔊 hear it</button></div>`
  );
  const layerEl = el.querySelector("#layer");
  const enEl = el.querySelector("#en");
  const dots = [...el.querySelectorAll("#dots i")];
  const show = () => {
    const prev = k ? steps[k - 1].zh : "";
    let d = 0;
    layerEl.innerHTML = markNew(prev, steps[k].zh)
      .map((x) => (x.isNew && k ? `<span class="new" style="animation-delay:${d++ * 22}ms">${esc(x.ch)}</span>` : esc(x.ch)))
      .join("");
    enEl.textContent = steps[k].en || "";
    dots.forEach((dot, i) => dot.classList.toggle("on", i <= k));
    speakTarget = steps[k].zh;
    speak(steps[k].zh);
  };
  el.querySelector("#hear").addEventListener("click", () => speak(steps[k].zh));
  show();
  let go;
  const adv = continueRow(el, "Add a layer", () => {
    if (k < steps.length - 1) {
      k++;
      show();
      if (k === steps.length - 1) adv.textContent = "See every word";
      return;
    }
    go = full(`Read · line ${step.i + 1} of ${S.sentences.length} · the whole line`);
  });
  return () => {
    // dev autoplay: step through every layer, then the full line
    for (let n = 0; n < steps.length && !go; n++) adv.click();
    go?.click();
  };
}

// A long line is rebuilt the way it was read: the core first, then each
// layer's new pieces are slotted in around what is already built.
function renderLayeredBuild(step, stages) {
  const sen = S.sentences[step.i];
  let k = 0;
  let failed = false;
  let tray = []; // [{ t, locked }]
  let bank = []; // [{ t }]
  let held = null; // index into bank of the tile picked up
  const el = card(
    "Rebuild the line · layer by layer",
    `<div class="sub" id="lsub"></div>
     <div class="dots" id="dots">${stages.map(() => "<i></i>").join("")}</div>
     <div class="slots han" id="slots"></div><div class="bank han" id="bank"></div>
     <div class="fb" id="fb"></div>
     <div class="row"><button class="act" id="check" disabled>Check</button></div>
     <div class="hint">Tap a piece, then tap where it goes. Tap a placed piece to take it back.</div>`
  );
  speakTarget = sen.s;
  const slotsEl = el.querySelector("#slots");
  const bankEl = el.querySelector("#bank");
  const check = el.querySelector("#check");
  const fb = el.querySelector("#fb");
  const sub = el.querySelector("#lsub");
  const dots = [...el.querySelectorAll("#dots i")];

  const load = () => {
    const diff = k ? layerDiff(stages[k - 1].tiles, stages[k].tiles) : null;
    if (diff) {
      tray = diff.filter((x) => !x.isNew).map((x) => ({ t: x.t, locked: true }));
      bank = shuffle(diff.filter((x) => x.isNew).map((x) => ({ t: x.t })));
    } else {
      tray = [];
      bank = shuffle(stages[k].tiles.map((t) => ({ t })));
      if (bank.length > 1 && checkOrder(stages[k].tiles, bank.map((x) => x.t))) bank.reverse();
    }
    held = null;
    sub.innerHTML = k
      ? `Layer ${k + 1} of ${stages.length}: <b style="color:#e8e8ea">${esc(stages[k].en || "add the new pieces")}</b>`
      : `Start with the core: <b style="color:#e8e8ea">${esc(stages[0].en || "the bare sentence")}</b>`;
    dots.forEach((d, i) => d.classList.toggle("on", i <= k));
    fb.innerHTML = "";
    draw(true);
  };

  const draw = (fresh = false) => {
    slotsEl.className = "slots han" + (held != null ? " placing" : "");
    slotsEl.innerHTML = "";
    bankEl.innerHTML = "";
    const gap = (pos) => {
      const g = document.createElement("button");
      g.className = "gap";
      g.setAttribute("aria-label", "place here");
      g.addEventListener("click", () => {
        if (held == null) return;
        tray.splice(pos, 0, { t: bank[held].t, locked: false });
        bank.splice(held, 1);
        held = bank.length === 1 ? 0 : null; // the last piece stays in hand
        draw();
      });
      return g;
    };
    slotsEl.appendChild(gap(0));
    tray.forEach((x, pos) => {
      const b = document.createElement("button");
      b.className = "tile" + (x.locked ? " locked" : " placed") + (fresh && x.locked ? " pop" : "");
      b.textContent = x.t;
      if (!x.locked)
        b.addEventListener("click", () => {
          tray.splice(pos, 1);
          bank.push({ t: x.t });
          held = null;
          draw();
        });
      slotsEl.appendChild(b);
      slotsEl.appendChild(gap(pos + 1));
    });
    bank.forEach((x, i) => {
      const b = document.createElement("button");
      b.className = "tile" + (held === i ? " held" : "") + (fresh ? " pop" : "");
      if (fresh) b.style.animationDelay = `${i * 60}ms`;
      b.textContent = x.t;
      b.addEventListener("click", () => {
        held = held === i ? null : i;
        // with an empty tray there is only one place it can go
        if (held != null && !tray.length) {
          tray.push({ t: x.t, locked: false });
          bank.splice(i, 1);
          held = null;
        }
        draw();
      });
      bankEl.appendChild(b);
    });
    check.disabled = bank.length > 0;
  };

  check.addEventListener("click", () => {
    if (check.dataset.done) return next();
    if (sameText(tray.map((x) => x.t), stages[k].tiles)) {
      if (k < stages.length - 1) {
        k++;
        speak(stages[k - 1].zh);
        load();
        return;
      }
      settle(step, !failed);
      slotsEl.className = "slots han ok";
      slotsEl.innerHTML = `<div class="solved">${esc(sen.s)}</div>`;
      bankEl.innerHTML = "";
      sub.textContent = "The whole line.";
      fb.innerHTML = `<div><span class="good">✓</span> ${failed ? "Got there. It will come back once more." : "Built from the core out."}</div>`;
      check.textContent = "Continue";
      check.dataset.done = "1";
      speak(sen.s);
    } else {
      failed = true;
      slotsEl.classList.add("bad");
      const want = stages[k].tiles;
      [...slotsEl.querySelectorAll(".tile")].forEach((b, pos) => {
        if (!sameText([tray[pos].t], [want[pos] || ""])) b.classList.add("wrong");
      });
      fb.innerHTML = `<div><span class="miss">Not yet.</span> Tap a red piece to take it back, then place it again.</div>`;
    }
  });
  setPrimary(check);
  load();
  return () => {
    // dev autoplay: jump to the solved final layer
    k = stages.length - 1;
    tray = stages[k].tiles.map((t) => ({ t, locked: false }));
    bank = [];
    draw();
    check.click();
    check.click();
  };
}

function renderBuild(step) {
  const sen = S.sentences[step.i];
  const steps = layers[sen.s];
  if (steps && steps.length >= 2) {
    // cut the full line once, one word per piece; every step reuses those
    // pieces (pairing small words up produced wrong groupings like 上看)
    const lineTiles = tileChunks(sen.s, sen.tokens, 99, 1);
    const stages = steps.map((st) => ({ ...st, tiles: layerTiles(lineTiles, st.zh) }));
    // only worth layering when every step is a real puzzle piece and none is huge
    if (stages.every((st) => st.tiles.length >= 1) && stages[stages.length - 1].tiles.length <= 16)
      return renderLayeredBuild(step, stages);
  }
  const original = step.tiles;
  let bank = shuffle(original.map((t, k) => ({ t, k })));
  if (checkOrder(original, bank.map((x) => x.t))) bank.reverse();
  let slots = [];
  let failed = false;
  let firstDraw = true;
  const el = card(
    "Rebuild the line",
    `<div class="sub">You just read it. Put the pieces back in order.</div>
     <div class="tools"><button class="icon" id="hear">🔊 hear it</button></div>
     <div class="slots han" id="slots"></div><div class="bank han" id="bank"></div>
     <div class="fb" id="fb"></div>
     <div class="row"><button class="act" id="check" disabled>Check</button></div>
     <div class="hint"><kbd>⌫</kbd> removes the last piece · <kbd>Enter</kbd> checks</div>`
  );
  speakTarget = sen.s;
  el.querySelector("#hear").addEventListener("click", () => speak(sen.s));
  const slotsEl = el.querySelector("#slots");
  const bankEl = el.querySelector("#bank");
  const check = el.querySelector("#check");
  const fb = el.querySelector("#fb");

  // Tiles glide between the tray and the bank (FLIP: measure, re-render, animate back).
  const draw = () => {
    const before = new Map();
    el.querySelectorAll(".tile").forEach((b) => before.set(b.dataset.k, b.getBoundingClientRect()));
    slotsEl.className = "slots han";
    slotsEl.innerHTML = "";
    bankEl.innerHTML = "";
    const make = (x, onClick, pos) => {
      const b = document.createElement("button");
      b.className = "tile" + (firstDraw ? " pop" : "");
      if (firstDraw) b.style.animationDelay = `${pos * 55}ms`;
      b.dataset.k = x.k;
      b.textContent = x.t;
      b.addEventListener("click", onClick);
      return b;
    };
    slots.forEach((x, pos) =>
      slotsEl.appendChild(
        make(x, () => {
          slots.splice(pos, 1);
          bank.push(x);
          draw();
        }, pos)
      )
    );
    bank.forEach((x, pos) =>
      bankEl.appendChild(
        make(x, () => {
          bank.splice(pos, 1);
          slots.push(x);
          draw();
        }, pos)
      )
    );
    check.disabled = bank.length > 0;
    if (!firstDraw && !CALM)
      el.querySelectorAll(".tile").forEach((b) => {
        const was = before.get(b.dataset.k);
        if (!was) return;
        const now = b.getBoundingClientRect();
        const dx = was.left - now.left;
        const dy = was.top - now.top;
        if (dx || dy)
          b.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
            duration: 260,
            easing: "cubic-bezier(.22,1,.36,1)",
          });
      });
    firstDraw = false;
  };
  onBackspace = () => {
    if (!slots.length || check.dataset.done) return;
    bank.push(slots.pop());
    draw();
  };
  check.addEventListener("click", () => {
    if (check.dataset.done) return next();
    if (checkOrder(original, slots.map((x) => x.t))) {
      settle(step, !failed);
      slotsEl.classList.add("ok");
      slotsEl.innerHTML = `<div class="solved">${esc(sen.s)}</div>`;
      bankEl.innerHTML = "";
      fb.innerHTML = `<div><span class="good">✓</span> ${
        failed ? "Got there. It will come back once more." : step.first ? "First try." : "That's it."
      }</div>`;
      check.textContent = "Continue";
      check.dataset.done = "1";
      onBackspace = null;
      speak(sen.s);
    } else {
      failed = true;
      slotsEl.classList.add("bad");
      [...slotsEl.children].forEach((b, pos) => {
        if (slots[pos].t !== original[pos]) b.classList.add("wrong");
      });
      fb.innerHTML = `<div><span class="miss">Not yet.</span> The red pieces are out of place. Tap one to send it back.</div>`;
    }
  });
  setPrimary(check);
  draw();
  return () => {
    slots = original.map((t, k) => ({ t, k }));
    bank = [];
    draw();
    check.click(); // checks
    check.click(); // continues
  };
}

// The help shown after a miss or "Show me": every word glossed, pinyin on,
// and the translation when one is available.
function showHelp(el, sen) {
  const m = meanings[sen.s];
  const box = document.createElement("div");
  box.innerHTML = `<div class="reader pinyin">${readerHtml(sen, { delay: false })}</div>
    <div class="detail"></div>${m ? `<div class="tx">“${esc(m.tx)}”</div>` : ""}`;
  el.querySelector(".sentence")?.remove();
  el.insertBefore(box, el.querySelector(".opts, .row, .sub"));
  wireReader(box, sen);
}

async function renderMeaning(step) {
  const sen = S.sentences[step.i];
  // Translations for the session are requested when it starts; give a slow
  // response a moment before falling back to self-rating.
  if (S.hasKey && !meanings[sen.s] && !AUTO) {
    card("Meaning check", `<div class="sentence han">${esc(sen.s)}</div><div class="sub">Preparing the choices…</div>`);
    for (let k = 0; k < 16 && !meanings[sen.s]; k++) await new Promise((r) => setTimeout(r, 400));
  }
  const m = meanings[sen.s];
  if (m) {
    const opts = shuffle([m.tx, ...m.wrong]);
    const ans = opts.indexOf(m.tx);
    const el = card("Meaning check · what does it say?", `<div class="sentence han">${esc(sen.s)}</div>`);
    speakTarget = sen.s;
    const c = choices(el, opts, ans, {
      col: true,
      after: (correct, fb) => {
        settle(step, correct);
        if (correct) fb.innerHTML = `<div><span class="good">✓</span> Exactly.</div>`;
        else {
          fb.innerHTML = `<div><span class="miss">✗</span> Here it is word by word. This line comes back in a few steps.</div>`;
          showHelp(el, sen);
        }
      },
    });
    return () => c.pick(ans);
  }
  // No key (or no response): self-rate, with real help behind "Show me".
  const el = card(
    "Meaning check · no help this time",
    `<div class="sentence han">${esc(sen.s)}</div>
     <div class="sub">Can you say what this line means?</div>
     <div class="row"><button class="act ghost" id="no">Show me</button><button class="act" id="yes">Got it</button></div>
     <div class="hint">With an Anthropic key in Settings this becomes a choice between three translations.</div>`
  );
  speakTarget = sen.s;
  const yes = el.querySelector("#yes");
  yes.addEventListener("click", () => {
    settle(step, true);
    next();
  });
  el.querySelector("#no").addEventListener("click", () => {
    settle(step, false);
    el.querySelector(".kind").textContent = "Meaning check · word by word";
    el.querySelector(".sub").textContent = "Every word, with pinyin. This line comes back in a few steps.";
    el.querySelector(".hint")?.remove();
    const row = el.querySelector(".row");
    showHelp(el, sen);
    row.innerHTML = "";
    const b = document.createElement("button");
    b.className = "act";
    b.textContent = "Continue";
    b.addEventListener("click", next);
    row.appendChild(b);
    setPrimary(b);
  });
  setPrimary(yes);
  return () => yes.click();
}

function renderCloze(step) {
  const cz = step.cz;
  const el = card(
    "Grammar · fill the blank",
    `<div class="sentence han">${esc(cz.before)}<span class="blank" id="blank">&nbsp;</span>${esc(cz.after)}</div>`
  );
  speakTarget = lineOf(step.i);
  const blank = el.querySelector("#blank");
  const c = choices(el, cz.options, cz.answerIndex, {
    hz: true,
    hold: true, // the explanation is the point; never skip past it
    after: (correct, fb) => {
      settle(step, correct);
      blank.textContent = cz.answer;
      blank.classList.add(correct ? "ok" : "shown");
      fb.innerHTML = `<div><span class="${correct ? "good" : "miss"}">${correct ? "✓" : "✗"}</span> <b>⚡ ${esc(cz.name)}</b><br>${esc(cz.expl)}</div>`;
    },
  });
  return () => c.pick(cz.answerIndex);
}

// The payoff: the line just studied clears on the article, and its pieces
// are saved so they count as known everywhere from now on.
function renderUnlock(step) {
  const before = readable().length;
  for (const a of step.atoms) learned.add(a.id);
  if (!sentStatus[step.i]) sentStatus[step.i] = "clean";
  const after = readable().length;
  const words = step.atoms
    .filter((a) => a.kind === "word")
    .map((a) => ({
      word: a.w, t: a.t, s: a.s, p: a.p, tones: a.tones, d: a.d, hsk: a.hsk,
      ctx: a.rootOnly ? "" : lineOf(a.si),
      from: S.title || "",
    }));
  const patterns = step.atoms.filter((a) => a.kind === "grammar").map((a) => ({ id: a.pid, sentence: lineOf(a.si) }));
  const text = lineOf(step.i);
  const line = meanings[text]
    ? { s: text, tx: meanings[text].tx, layers: layers[text] || null, title: S.title || "", url: S.url || "" }
    : null;
  if (words.length || patterns.length || line)
    chrome.runtime.sendMessage({ type: "routeLearn", words, patterns, line }).catch(() => {});
  saveStatus();
  const el = card(
    after - before > 1 ? `${after - before} lines cleared` : "Line cleared",
    `<div class="nums">
       <div><b id="n1">${before}</b><span>of ${S.sentences.length} lines readable</span></div>
       <div><b id="n2">${distanceNow() + step.atoms.length}</b><span>pieces to go</span></div>
     </div>
     ${fogHtml({ fresh: step.i })}`
  );
  countUp(el.querySelector("#n1"), after, "", 700, before);
  countUp(el.querySelector("#n2"), distanceNow(), "", 700, distanceNow() + step.atoms.length);
  const span = el.querySelector(`.fog span[data-i="${step.i}"]`);
  // keep the cleared line in view, then lift the fog on it
  const fog = el.querySelector(".fog");
  if (span) fog.scrollTop = Math.max(0, span.offsetTop - 90);
  const lift = () => {
    span?.classList.remove("locked");
    span?.classList.add("clear", "fresh");
  };
  if (CALM || AUTO) lift();
  else setTimeout(lift, 250);
  settle(step, true, false);
  const go = continueRow(el, "Continue");
  return () => go.click();
}

function renderQuiz(step) {
  const q = step.q;
  const el = card(
    `Final question ${step.n} of ${step.of}`,
    `<div class="prompt"><div class="gloss-q" style="font-size:21px">${esc(q.q)}</div>
     ${q.zh ? `<div class="sub han" style="font-size:17px;color:#f0c674">${esc(q.zh)}</div>` : ""}</div>`
  );
  const c = choices(el, q.options, q.answer, {
    col: true,
    hold: true,
    after: (correct, fb) => {
      settle(step, correct);
      fb.innerHTML = `<div><span class="${correct ? "good" : "miss"}">${correct ? "✓" : "✗"}</span> ${esc(q.why || "")}</div>`;
    },
  });
  return () => c.pick(q.answer);
}

// ── flow ─────────────────────────────────────────────────

function saveStatus() {
  const left = distanceNow();
  chrome.runtime
    .sendMessage({
      type: "routeProgress",
      id: S.routeId,
      status: {
        distance: left,
        sessions: sessionsLeft(),
        readable: readable().length,
        lines: S.sentences.length,
        reached: left === 0,
      },
    })
    .catch(() => {});
}

// One request per session: translations for the meaning checks, what every
// unfamiliar word means in its line, and how each long line is built up.
function fetchSessionData(lineIdxs) {
  if (!S.hasKey) return Promise.resolve();
  const words = [];
  const seen = new Set();
  for (const i of lineIdxs)
    for (const t of S.sentences[i].tokens)
      if (t.unk && !seen.has(t.w + "|" + i)) {
        seen.add(t.w + "|" + i);
        words.push({ w: t.w, s: lineOf(i) });
      }
  const take = (r) => {
    Object.assign(meanings, r?.meanings || {});
    Object.assign(senses, r?.senses || {});
    Object.assign(layers, r?.layers || {});
  };
  const sentences = lineIdxs.map(lineOf);
  // Build-ups are the slow part and aren't needed until the first line is
  // read, so they load on their own while the session gets going.
  layerReq = chrome.runtime
    .sendMessage({ type: "studyMeanings", sentences, words: [], parts: "c" })
    .then(take)
    .catch(() => {})
    .finally(() => (layerReq = null));
  return chrome.runtime
    .sendMessage({ type: "studyMeanings", sentences, words: words.slice(0, 60), parts: "ab" })
    .then(take)
    .catch(() => {});
}

async function beginSession() {
  tStart = Date.now();
  distanceAtStart = distanceNow();
  const lineIdxs = S.plan.sessions[sessionIdx].map((k) => S.plan.hops[k].line);
  const data = fetchSessionData(lineIdxs);
  if (S.hasKey) {
    // Cards should open with the right meanings and the build-ups, so give
    // the request a few seconds; anything later still fills in as it lands.
    card(
      `Session ${sessionIdx + 1}`,
      `<div class="prompt"><div class="gloss-q">Working out what each word means here…</div>
       <div class="sub">One request for the whole session. It is cached afterwards.</div></div>`
    );
    await Promise.race([data, new Promise((r) => setTimeout(r, AUTO ? 3000 : 20000))]);
  }
  const isLast = sessionIdx === S.plan.sessions.length - 1;
  if (isLast && S.hasKey && !quizPromise)
    quizPromise = chrome.runtime
      .sendMessage({ type: "studyQuiz", text: S.sentences.map((s) => s.s).join("\n") })
      .catch(() => null);
  queue = planSession(sessionIdx);
  Object.assign(sess, {
    total: queue.length,
    done: 0,
    firstTry: 0,
    scored: 0,
    pieces: queue.filter((s) => s.type === "learn" || s.type === "glearn").length,
    piecesDone: 0,
  });
  next();
}

async function next() {
  if (!queue.length) return sessionDone();
  const step = queue.shift();
  stepNo++;
  renderTop();
  const render = {
    learn: renderLearn,
    glearn: renderGLearn,
    word: renderWord,
    read: renderRead,
    build: renderBuild,
    meaning: renderMeaning,
    cloze: renderCloze,
    unlock: renderUnlock,
    quiz: renderQuiz,
  }[step.type];
  const auto = await render(step);
  window.__mbAuto = auto; // dev: lets a test driver answer the current step correctly
  if (AUTO && stepNo < STOP) setTimeout(auto, 25);
}

function ringHtml(pct, label) {
  const r = 64;
  const c = 2 * Math.PI * r;
  return `<div class="ring"><svg width="150" height="150" viewBox="0 0 150 150">
    <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#2f6fed"/><stop offset="1" stop-color="#7ed98a"/></linearGradient></defs>
    <circle class="track" cx="75" cy="75" r="${r}"/>
    <circle class="arc" id="arc" cx="75" cy="75" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-to="${c * (1 - pct / 100)}"/>
  </svg><div class="num"><span id="ringNum">0%</span><small>${esc(label)}</small></div></div>`;
}

function animateRing(el, pct) {
  const arc = el.querySelector("#arc");
  requestAnimationFrame(() => requestAnimationFrame(() => (arc.style.strokeDashoffset = arc.dataset.to)));
  countUp(el.querySelector("#ringNum"), pct, "%", 1100);
}

let quizDone = false;

let logged = -1;

async function sessionDone() {
  renderTop();
  saveStatus();
  if (logged !== sessionIdx)
    chrome.runtime
    .sendMessage({
      type: "studyFinish",
      result: {
        url: S.url,
        title: S.title,
        sentences: readable().length,
        firstTry: sess.firstTry,
        steps: sess.done,
        ms: Date.now() - tStart,
      },
    })
    .catch(() => {});
  logged = sessionIdx;
  const left = distanceNow();
  if (left === 0) return arrive();
  const pct = Math.round((100 * readable().length) / S.sentences.length);
  const nextIdx = sessionIdx + 1;
  const nextPieces =
    nextIdx < S.plan.sessions.length
      ? S.plan.sessions[nextIdx].reduce((n, k) => n + S.plan.hops[k].atoms.filter((id) => !learned.has(id)).length, 0)
      : 0;
  const el = card(
    `Session ${sessionIdx + 1} done`,
    `${ringHtml(pct, "of the article readable")}
     <div class="nums">
       <div><b>${distanceAtStart}</b><span>pieces to go, before</span></div><div class="arrow">→</div>
       <div><b id="n2">${distanceAtStart}</b><span>now</span></div>
     </div>
     <div class="sub">${sessionsLeft()} session${sessionsLeft() === 1 ? "" : "s"} from reading the whole thing. What you learned is in your reviews and counts on every other article from now on.</div>
     ${fogHtml()}
     <div class="row">
       <button class="act ghost" id="map">See the route</button>
       ${nextIdx < S.plan.sessions.length ? `<button class="act gold" id="go">Next session · ${nextPieces} pieces</button>` : ""}
     </div>
     <div class="hint">Stopping here is fine: the route picks up from this point whenever you come back.</div>`
  );
  animateRing(el, pct);
  countUp(el.querySelector("#n2"), left, "", 900, distanceAtStart);
  confetti(70);
  el.querySelector("#map").addEventListener("click", () => (location.href = "map.html?id=" + encodeURIComponent(S.routeId)));
  const go = el.querySelector("#go");
  go?.addEventListener("click", () => {
    sessionIdx = nextIdx;
    beginSession();
  });
  setPrimary(go || el.querySelector("#map"));
  if (AUTO && stepNo < STOP && go) setTimeout(() => go.click(), 25);
}

// Every line is clear. With a key, a few comprehension questions first.
async function arrive() {
  if (quizPromise && !quizDone && !AUTO) {
    quizDone = true;
    card("One last thing", `<div class="prompt"><div class="gloss-q">Writing a few questions about the article…</div></div>`);
    const r = await Promise.race([quizPromise, new Promise((res) => setTimeout(() => res(null), 12000))]);
    const qs = (r?.questions || []).filter((q) => q && Array.isArray(q.options) && Number.isInteger(q.answer));
    if (qs.length) {
      queue = qs.map((q, k) => ({ type: "quiz", q, n: k + 1, of: qs.length, first: true }));
      sess.total += qs.length;
      return next(); // an empty queue comes back here through sessionDone
    }
  }
  $("bar").style.width = "100%";
  const pct = sess.scored ? Math.round((100 * sess.firstTry) / sess.scored) : 100;
  const el = card(
    "You've arrived",
    `<div class="hero"><h1>${esc(S.title || "This article")}</h1>
       <div class="sub">Every line is readable. Go and read it for real.</div></div>
     ${ringHtml(pct, "first try, this session")}
     <div class="article han">${S.sentences.map((s) => `<span>${esc(s.s)}</span>`).join("")}</div>
     <div class="row">
       <button class="act ghost" id="map">See the route</button>
       ${S.url ? `<button class="act gold" id="back">Read the article</button>` : ""}
       <button class="act" id="rev">Review now</button>
     </div>`
  );
  $("round").innerHTML = "";
  $("lvl").textContent = "Arrived";
  animateRing(el, pct);
  el.querySelectorAll(".article span").forEach((sp, i) => {
    const cls = sentStatus[i] === "retry" ? "s-retry" : "s-clean";
    if (CALM || AUTO) sp.classList.add(cls);
    else setTimeout(() => sp.classList.add(cls), 400 + i * 90);
  });
  confetti(170);
  el.querySelector("#map").addEventListener("click", () => (location.href = "map.html?id=" + encodeURIComponent(S.routeId)));
  el.querySelector("#rev").addEventListener("click", () => (location.href = "review.html"));
  el.querySelector("#back")?.addEventListener("click", () => (location.href = S.url));
}

// The destination card: how far this article is, and the article under fog.
function intro() {
  const st = S.status;
  const total = S.sentences.length;
  if (st.reached) return arriveAlready();
  const first = S.plan.sessions[0] || [];
  const firstPieces = first.reduce((n, k) => n + S.plan.hops[k].atoms.length, 0);
  const firstSteps = planSession(0).length;
  const families = Object.values(S.atoms).filter((a) => a.members && a.members.length).length;
  const el = card(
    "Destination",
    `<div class="hero"><h1>${esc(S.title || "This article")}</h1>
       <div class="sub">You already know about ${Math.round(S.coverage * 100)}% of the words here.</div></div>
     <div class="tiles" style="grid-template-columns:repeat(3,1fr)">
       <div><b id="i1">0</b><span>pieces to learn</span></div>
       <div><b id="i2">0</b><span>session${st.sessions === 1 ? "" : "s"} away</span></div>
       <div><b id="i3">0</b><span>of ${total} lines readable now</span></div>
     </div>
     ${fogHtml()}
     <div class="sub" style="margin-top:16px">A piece is a word or a grammar pattern you don't have yet${
       families ? `; ${families} of them open several words at once` : ""
     }. Each session teaches about a dozen, in the order that clears the most lines, and you read every line as it clears.</div>
     <div class="row">
       <button class="act ghost" id="map">See the route</button>
       <button class="act gold" id="go">Start session 1 · ${firstPieces} pieces · about ${estimateMinutes(firstSteps)} min</button>
     </div>
     <div class="hint"><kbd>1</kbd>–<kbd>4</kbd> answer · <kbd>Enter</kbd> continue · <kbd>S</kbd> hear it${
       S.hasKey ? "" : " · add an Anthropic key in Settings for meanings in context, sentence build-ups and real meaning checks"
     }</div>`
  );
  countUp(el.querySelector("#i1"), st.distance);
  countUp(el.querySelector("#i2"), st.sessions);
  countUp(el.querySelector("#i3"), st.readable);
  el.querySelector("#map").addEventListener("click", () => (location.href = "map.html?id=" + encodeURIComponent(S.routeId)));
  const go = el.querySelector("#go");
  go.addEventListener("click", beginSession);
  setPrimary(go);
  if (AUTO && STOP > 0) setTimeout(() => go.click(), 25);
}

function arriveAlready() {
  const el = card(
    "Within reach",
    `<div class="hero"><h1>${esc(S.title || "This article")}</h1>
       <div class="sub">Nothing left to learn here: every line is made of pieces you already have.</div></div>
     ${fogHtml({ tall: true })}
     <div class="row">
       <button class="act ghost" id="map">See the route</button>
       ${S.url ? `<button class="act gold" id="back">Read the article</button>` : ""}
     </div>`
  );
  el.querySelector("#map").addEventListener("click", () => (location.href = "map.html?id=" + encodeURIComponent(S.routeId)));
  el.querySelector("#back")?.addEventListener("click", () => (location.href = S.url));
  setPrimary(el.querySelector("#back") || el.querySelector("#map"));
}

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[1-4]$/.test(e.key) && optionButtons[+e.key - 1] && !optionButtons[+e.key - 1].disabled) {
    optionButtons[+e.key - 1].click();
    e.preventDefault();
  } else if (e.key === "Enter" && primary && !primary.disabled) {
    primary.click();
    e.preventDefault();
  } else if (e.key === "Backspace" && onBackspace) {
    onBackspace();
    e.preventDefault();
  } else if (e.key.toLowerCase() === "s" && speakTarget) speak(speakTarget);
});

(async function init() {
  const { studySession } = await chrome.storage.local.get("studySession");
  if (!studySession || !(studySession.sentences || []).length || studySession.v !== 3) {
    stage.innerHTML = `<div class="empty">No article loaded. Open a Chinese article and press <b>🎮 Study this page</b> in the Mingbai popup.</div>`;
    return;
  }
  S = studySession;
  renderTop();
  $("round").innerHTML = "";
  intro();
})();
