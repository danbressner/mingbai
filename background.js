import {
  parseCedict,
  numberedToMarks,
  findMatches,
  segment,
  resolveSense,
  sortEntries,
  tonesFromNumbered,
  nameSpans,
  charNetwork,
  partsLabel,
} from "./lib/dict.js";
import { isDue } from "./lib/fsrs.js";
import { detectGrammar, getPoint, computePI, parseDeepGrammar } from "./lib/grammar.js";
import { splitSentences, resegment, translitRuns } from "./lib/study.js";
import { contextSense, parseLevelData } from "./lib/sense.js";
import { findFamilies, planRoute, routeStatus, routeId } from "./lib/route.js";

let dictPromise = null;

function getDict() {
  if (!dictPromise) {
    dictPromise = (async () => {
      const [cedictRes, hskRes, freqRes, idsRes] = await Promise.all([
        fetch(chrome.runtime.getURL("data/cedict_ts.u8")),
        fetch(chrome.runtime.getURL("data/hsk.json")),
        fetch(chrome.runtime.getURL("data/freq.json")),
        fetch(chrome.runtime.getURL("data/ids.json")),
      ]);
      const { entries, maxLen } = parseCedict(await cedictRes.text());
      const hsk = await hskRes.json();
      const freq = await freqRes.json();
      const ids = await idsRes.json();
      return { entries, maxLen, hsk, freq, ids };
    })();
  }
  return dictPromise;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === "lookup")
        sendResponse(await lookup(msg.text, msg.cursor ?? 0, msg.sentence));
      else if (msg.type === "saveWord") sendResponse(await saveWord(msg.entry));
      else if (msg.type === "gloss") sendResponse(await glossTexts(msg.texts));
      else if (msg.type === "saveGrammar")
        sendResponse(await saveGrammar(msg.id, msg.sentence, msg.meta));
      else if (msg.type === "deepGrammar")
        sendResponse(await deepGrammar(msg.sentence));
      else if (msg.type === "study")
        sendResponse(await studyBuild(msg.text, msg.title, msg.url, msg.noOpen));
      else if (msg.type === "studyMeanings")
        sendResponse(await studyMeanings(msg.sentences, msg.words, msg.parts));
      else if (msg.type === "studyQuiz") sendResponse(await genQuiz(msg.text));
      else if (msg.type === "studyFinish") sendResponse(await studyFinish(msg.result));
      else if (msg.type === "routeOpen") sendResponse(await routeOpen(msg.id));
      else if (msg.type === "routeLearn") sendResponse(await routeLearn(msg.words, msg.patterns, msg.line));
      else if (msg.type === "libraryData") sendResponse(await libraryData());
      else if (msg.type === "routeProgress") sendResponse(await routeProgress(msg.id, msg.status));
      else if (msg.type === "mapData") sendResponse(await mapData());
      else if (msg.type === "routePlan") sendResponse(await routePlan(msg.id));
      else if (msg.type === "analyze")
        sendResponse(await analyze(msg.texts, msg.passive, msg.host));
      else if (msg.type === "translate")
        sendResponse(await translate(msg.sentence));
      else if (msg.type === "lens")
        sendResponse(await lens(msg.sentence, msg.skipTx));
      else if (msg.type === "segmentTexts")
        sendResponse(await segmentTexts(msg.texts));
      else if (msg.type === "openAnalyzer")
        sendResponse(await openAnalyzer(msg.payload));
      else if (msg.type === "tts") sendResponse(await tts(msg.text, msg.rate));
      else if (msg.type === "chat") sendResponse(await chat(msg.messages));
      else if (msg.type === "quiz")
        sendResponse(await quiz(msg.text, msg.title, msg.url));
      else sendResponse(null);
    } catch (err) {
      sendResponse({ error: String(err) });
    }
  })();
  return true; // keep the message channel open for the async response
});

// Find the words covering the character at `cursor` within `text` (a window
// of page text around the hovered character) and decorate them with
// saved-status and HSK level. `start` lets the content script highlight the
// exact matched range on the page.
async function lookup(text, cursor, sentence) {
  const { entries, maxLen, hsk, freq, ids } = await getDict();
  const { vocab = {}, grammar = {} } = await chrome.storage.local.get([
    "vocab",
    "grammar",
  ]);
  const grammarHits = sentence
    ? detectGrammar(sentence).map((g) => ({ ...g, saved: Boolean(grammar[g.id]) }))
    : [];
  if (sentence) recordHitRate(grammarHits.length > 0);
  const words = findMatches(entries, maxLen, text, cursor).map(({ start, word }) => {
    const es = sortEntries(entries.get(word));
    return {
      word,
      start,
      saved: Boolean(vocab[word] || vocab[es[0].s] || vocab[es[0].t]),
      hsk: hsk[word] ?? hsk[es[0].s] ?? null,
      freq: freq[word] ?? freq[es[0].s] ?? null,
      gloss: resolveSense(entries, es, 34)?.g || es[0].d[0] || "",
      chars:
        word.length > 1
          ? charNetwork(entries, vocab, word).map((c) => ({
              ...c,
              p: c.p ? numberedToMarks(c.p) : c.p,
              parts: partsLabel(ids[c.ch], c.ch),
            }))
          : [],
      entries: es.map((e) => ({
        t: e.t,
        s: e.s,
        p: numberedToMarks(e.p),
        tones: tonesFromNumbered(e.p),
        d: e.d,
      })),
    };
  });
  if (words.length && !words[0].saved) recordSeen(words[0]); // fire and forget
  return { words, grammar: grammarHits };
}

// Detector-coverage telemetry (local only): what share of sentences the user
// actually hovers contain ≥1 detectable grammar pattern.
let hitBuf = { seen: 0, hit: 0 };
function recordHitRate(hit) {
  hitBuf.seen++;
  if (hit) hitBuf.hit++;
  if (hitBuf.seen >= 20) {
    const flush = hitBuf;
    hitBuf = { seen: 0, hit: 0 };
    chrome.storage.local
      .get("detStats")
      .then(({ detStats = { seen: 0, hit: 0 } }) => {
        detStats.seen += flush.seen;
        detStats.hit += flush.hit;
        return chrome.storage.local.set({ detStats });
      })
      .catch(() => {});
  }
}

// Track repeated lookups of unsaved words — the strongest "worth learning"
// signal there is. Surfaced as one-click suggestions in the toolbar popup.
async function recordSeen(w) {
  try {
    const { seen = {} } = await chrome.storage.local.get("seen");
    const e = w.entries[0];
    const prev = seen[w.word] || { c: 0 };
    seen[w.word] = {
      c: prev.c + 1,
      t: e.t,
      s: e.s,
      p: e.p,
      tones: e.tones,
      d: e.d.slice(0, 3),
      hsk: w.hsk,
      freq: w.freq,
      last: Date.now(),
    };
    const keys = Object.keys(seen);
    if (keys.length > 2000) {
      keys
        .sort((a, b) => seen[a].c - seen[b].c || seen[a].last - seen[b].last)
        .slice(0, keys.length - 1500)
        .forEach((k) => delete seen[k]);
    }
    await chrome.storage.local.set({ seen });
  } catch {
    /* non-critical */
  }
}

// Sentence-lens data: full segmentation with per-token pinyin, the grammar
// hits (with all marker positions), and a translation (cached / key-gated).
async function lens(sentence, skipTx = false) {
  const { entries, maxLen, hsk } = await getDict();
  const {
    vocab = {},
    grammar: gStore = {},
    llmGrammar = false,
    apiKey = "",
  } = await chrome.storage.local.get(["vocab", "grammar", "llmGrammar", "apiKey"]);
  const tokens = segment(entries, maxLen, sentence).map((t) => {
    const es = sortEntries(entries.get(t.word));
    return {
      w: t.word,
      start: t.start,
      p: numberedToMarks(es[0].p),
      tones: tonesFromNumbered(es[0].p),
      d: es[0].d.slice(0, 4),
      t: es[0].t,
      s: es[0].s,
      hsk: hsk[t.word] ?? hsk[es[0].s] ?? null,
      saved: Boolean(vocab[t.word] || vocab[es[0].s] || vocab[es[0].t]),
    };
  });
  const grammar = detectGrammar(sentence, 3).map((g) => ({
    ...g,
    saved: Boolean(gStore[g.id]),
  }));
  const tx = skipTx ? {} : await translate(sentence);
  return {
    tokens,
    grammar,
    tx: tx.tx || null,
    // The content lens offers a Claude deep scan only when the detectors
    // came up empty and the user has opted in with a key configured.
    deepEligible: grammar.length === 0 && llmGrammar && Boolean(apiKey),
  };
}

// Opt-in deep grammar scan: one cached Claude call per sentence, used when
// the regex detectors find nothing (separable verbs, topic-comment, serial
// verbs, reduplication — the patterns a regex can't carve out).
async function deepGrammar(sentence) {
  if (!sentence) return { error: "no-sentence" };
  const { apiKey = "", feedbackModel = "claude-opus-5-5", deepGramCache = {} } =
    await chrome.storage.local.get(["apiKey", "feedbackModel", "deepGramCache"]);
  if (deepGramCache[sentence]) return { patterns: deepGramCache[sentence], cached: true };
  if (!apiKey) return { error: "no-key" };
  const found = detectGrammar(sentence, 10).map((g) => g.name);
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
        max_tokens: 1200,
        output_config: { effort: "low" },
        messages: [
          {
            role: "user",
            content:
              `You are a Chinese grammar tutor. ${
                found.length
                  ? `A pattern detector already found: ${found.join(", ")}.`
                  : "A pattern detector found no constructions."
              } Sentence:\n\n${sentence}\n\n` +
              "Identify up to 3 ADDITIONAL grammatical constructions a learner should notice. " +
              "Focus on what regex detectors miss: separable verbs (离合词), topic-comment structure, " +
              "serial verb constructions, pivot sentences, reduplication, measure-word choices, aspect nuance. " +
              "Skip plain vocabulary.\n\n" +
              'Reply with ONLY a JSON array, no prose: [{"name":"English name under 50 chars",' +
              '"zh":"the exact characters in the sentence that mark it (must appear verbatim, else empty string)",' +
              '"tpl":"template like 走来走去 or V一V","level":3,' +
              '"expl":"one sentence for a learner, under 140 chars"}] ' +
              "Reply [] if nothing noteworthy remains.",
          },
        ],
      }),
    });
    if (!res.ok) return { error: `api-${res.status}` };
    const data = await res.json();
    if (data.stop_reason === "refusal") return { error: "refused" };
    const raw = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");
    const patterns = parseDeepGrammar(raw, sentence);
    const keys = Object.keys(deepGramCache);
    if (keys.length > 200) delete deepGramCache[keys[0]];
    deepGramCache[sentence] = patterns;
    await chrome.storage.local.set({ deepGramCache });
    return { patterns };
  } catch {
    return { error: "network" };
  }
}

// The Analyzer: a standalone popup window where queued sentences/words get
// dissected and the user decides what enters SRS.
async function openAnalyzer(payload) {
  if (payload && (payload.sentence || payload.word)) {
    const { analysisQueue = [] } = await chrome.storage.local.get("analysisQueue");
    const dup = analysisQueue.some(
      (q) =>
        (payload.sentence && q.sentence === payload.sentence) ||
        (!payload.sentence && q.word === payload.word)
    );
    if (!dup) {
      analysisQueue.unshift({ ...payload, added: Date.now() });
      if (analysisQueue.length > 50) analysisQueue.pop();
      await chrome.storage.local.set({ analysisQueue });
    }
  }
  const { analyzerWin } = await chrome.storage.session.get("analyzerWin");
  if (analyzerWin != null) {
    try {
      await chrome.windows.update(analyzerWin, { focused: true });
      return { ok: true };
    } catch {
      /* window was closed; open a new one */
    }
  }
  const win = await chrome.windows.create({
    url: chrome.runtime.getURL("analysis.html"),
    type: "popup",
    width: 640,
    height: 780,
  });
  await chrome.storage.session.set({ analyzerWin: win.id });
  return { ok: true };
}

// Token spans for the zebra word-boundary view.
async function segmentTexts(texts) {
  const { entries, maxLen } = await getDict();
  return texts.map((t) =>
    segment(entries, maxLen, t).map((k) => [k.start, k.word.length])
  );
}

// Sentence translation with a small persistent cache (never re-translate).
async function translate(sentence) {
  if (!sentence) return { error: "no-sentence" };
  const { apiKey = "", feedbackModel = "claude-opus-5-5", txCache = {} } =
    await chrome.storage.local.get(["apiKey", "feedbackModel", "txCache"]);
  if (txCache[sentence]) return { tx: txCache[sentence] };
  if (!apiKey) return { error: "no-key" };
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
        max_tokens: 1000,
        output_config: { effort: "low" },
        messages: [
          {
            role: "user",
            content: `Translate this Chinese sentence into natural English. Reply with only the translation, nothing else.\n\n${sentence}`,
          },
        ],
      }),
    });
    if (!res.ok) return { error: `api-${res.status}` };
    const data = await res.json();
    if (data.stop_reason === "refusal") return { error: "refused" };
    const tx = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!tx) return { error: "empty" };
    const keys = Object.keys(txCache);
    if (keys.length > 200) delete txCache[keys[0]];
    txCache[sentence] = tx;
    await chrome.storage.local.set({ txCache });
    return { tx };
  } catch {
    return { error: "network" };
  }
}

async function saveGrammar(id, sentence, meta = null) {
  // Patterns from the Claude deep scan carry their own metadata; they have
  // no detector, so examples store the scan's cue and PI comes from llmPI.
  if (id.startsWith("llm:")) {
    if (!meta || !meta.name || !meta.expl) return { error: "missing pattern data" };
    const { grammar = {} } = await chrome.storage.local.get("grammar");
    const item = grammar[id] || {
      added: Date.now(),
      card: null,
      examples: [],
      llm: {
        name: meta.name,
        zh: meta.zh || "",
        tpl: meta.tpl || "",
        level: meta.level || null,
        expl: meta.expl,
      },
    };
    if (sentence && !item.examples.some((e) => e.s === sentence)) {
      item.examples.push({ s: sentence, cue: meta.cue || null, pi: null });
      if (item.examples.length > 10) item.examples.shift();
      llmPI({ name: meta.name, expl: meta.expl }, sentence, id).catch(() => {});
    }
    grammar[id] = item;
    await chrome.storage.local.set({ grammar });
    return { ok: true, count: Object.keys(grammar).length };
  }
  const point = getPoint(id);
  if (!point) return { error: "unknown grammar point" };
  const { grammar = {} } = await chrome.storage.local.get("grammar");
  const item = grammar[id] || { added: Date.now(), card: null, examples: [] };
  if (sentence && !item.examples.some((e) => e.s === sentence)) {
    const det = detectGrammar(sentence, 10).find((g) => g.id === id);
    const { entries, maxLen } = await getDict();
    const pi = computePI(id, sentence, (s) => segment(entries, maxLen, s));
    const example = { s: sentence, cue: det ? det.cue : null, pi };
    item.examples.push(example);
    if (item.examples.length > 10) item.examples.shift();
    // No deterministic PI template for this pattern → generate one with the
    // LLM (fire-and-forget; the example is updated in place when it lands).
    if (!pi) llmPI(point, sentence, id).catch(() => {});
  }
  grammar[id] = item;
  await chrome.storage.local.set({ grammar });
  return { ok: true, count: Object.keys(grammar).length };
}

// Page difficulty analysis: vocabulary coverage + grammar-level profile.
// `passive` analyses come from ordinary browsing (auto-logged, throttled per
// host); explicit 📊 analyses always log.
async function analyze(texts, passive = false, host = "") {
  const { entries, maxLen, hsk } = await getDict();
  const { vocab = {}, hskLevel = 0 } = await chrome.storage.local.get([
    "vocab",
    "hskLevel",
  ]);
  const known = vocabForms(vocab);
  let total = 0;
  let knownCount = 0;
  const pointCounts = {};
  let maxGrammarLevel = 0;
  for (const text of texts) {
    for (const t of segment(entries, maxLen, text)) {
      total++;
      const es = entries.get(t.word);
      const lvl = hsk[t.word] ?? hsk[es[0].s] ?? null;
      if (
        known.has(t.word) ||
        es.some((e) => known.has(e.s) || known.has(e.t)) ||
        (lvl && lvl <= hskLevel)
      )
        knownCount++;
    }
    for (const s of text.split(/[。！？!?；;\n]/)) {
      if (s.length < 4) continue;
      for (const g of detectGrammar(s, 5)) {
        pointCounts[g.id] = (pointCounts[g.id] || 0) + 1;
        if (g.level > maxGrammarLevel) maxGrammarLevel = g.level;
      }
    }
  }
  const topPoints = Object.entries(pointCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => {
      const p = getPoint(id);
      return { id, name: p.name, level: p.level, count };
    });
  const result = {
    totalWords: total,
    coverage: total ? knownCount / total : 0,
    maxGrammarLevel,
    topPoints,
  };
  // Comprehension log: every analysis becomes a data point on the
  // "the Chinese internet is getting easier" chart. Passive analyses are
  // throttled to one per host per 6 hours so a browsing session doesn't
  // flood the chart with near-duplicates.
  if (total >= 50) {
    try {
      const { compLog = [], readLog = {} } = await chrome.storage.local.get([
        "compLog",
        "readLog",
      ]);
      const now = Date.now();
      const throttled =
        passive &&
        compLog.some(
          (c) => c.host === host && c.passive && now - c.t < 6 * 3600000
        );
      if (!throttled) {
        compLog.push({ t: now, coverage: result.coverage, words: total, host, passive });
        if (compLog.length > 1000) compLog.splice(0, compLog.length - 1000);
      }
      // Reading volume: Han characters encountered, bucketed per day.
      const day = new Date(now).toISOString().slice(0, 10);
      const chars = texts.reduce(
        (n, t) => n + (t.match(/[㐀-鿿]/g) || []).length,
        0
      );
      readLog[day] = (readLog[day] || 0) + chars;
      const days = Object.keys(readLog).sort();
      if (days.length > 365) for (const d of days.slice(0, days.length - 365)) delete readLog[d];
      await chrome.storage.local.set({ compLog, readLog });
    } catch {
      /* non-critical */
    }
  }
  return result;
}

// ---- Neural TTS (Google Cloud, bring-your-own-key) with audio cache ----

async function tts(text, rate = 1) {
  const { ttsKey = "", ttsVoice = "cmn-CN-Wavenet-A", ttsCache = {} } =
    await chrome.storage.local.get(["ttsKey", "ttsVoice", "ttsCache"]);
  if (!ttsKey) return { error: "no-key" };
  const cacheable = text.length <= 40;
  const key = `${ttsVoice}|${rate}|${text}`;
  if (cacheable && ttsCache[key]) return { b64: ttsCache[key] };
  try {
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": ttsKey,
      },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "cmn-CN", name: ttsVoice },
        audioConfig: { audioEncoding: "MP3", speakingRate: rate },
      }),
    });
    if (!res.ok) return { error: `api-${res.status}` };
    const data = await res.json();
    if (!data.audioContent) return { error: "empty" };
    if (cacheable) {
      const keys = Object.keys(ttsCache);
      if (keys.length > 400) delete ttsCache[keys[0]];
      ttsCache[key] = data.audioContent;
      await chrome.storage.local.set({ ttsCache });
    }
    return { b64: data.audioContent };
  } catch {
    return { error: "network" };
  }
}

// Processing-Instruction question via LLM for patterns without a
// deterministic template. Constrained task: the pattern is known; the model
// only writes a comprehension question that requires decoding it.
async function llmPI(point, sentence, id) {
  const { apiKey = "", feedbackModel = "claude-opus-5-5" } =
    await chrome.storage.local.get(["apiKey", "feedbackModel"]);
  if (!apiKey) return;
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
      max_tokens: 1000,
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: `This Chinese sentence uses the grammar pattern "${point.name}" (${point.zh}): ${point.expl}

Sentence: ${sentence}

Write ONE comprehension question (in English) that a learner can only answer correctly by decoding what this pattern contributes to the meaning — not by word knowledge alone. 2-3 answer options, exactly one correct. If no such question is possible for this sentence, respond with the word null.

Respond with ONLY JSON, no fences:
{"q": "question", "options": ["...", "..."], "correct": "the correct option verbatim"}`,
        },
      ],
    }),
  });
  if (!res.ok) return;
  const data = await res.json();
  if (data.stop_reason === "refusal") return;
  const raw = (data.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .replace(/^```(json)?|```$/g, "")
    .trim();
  if (!raw || raw === "null") return;
  let pi;
  try {
    pi = JSON.parse(raw);
  } catch {
    return;
  }
  if (!pi?.q || !Array.isArray(pi.options) || !pi.options.includes(pi.correct)) return;
  const { grammar = {} } = await chrome.storage.local.get("grammar");
  const ex = grammar[id]?.examples?.find((e) => e.s === sentence);
  if (!ex) return;
  ex.pi = { q: pi.q, options: pi.options.slice(0, 3), correct: pi.correct };
  await chrome.storage.local.set({ grammar });
}

// ---- 对话: conversation partner calibrated to the learner ----

async function chat(messages) {
  const {
    apiKey = "",
    feedbackModel = "claude-opus-5-5",
    hskLevel = 0,
    vocab = {},
    grammar: gStore = {},
  } = await chrome.storage.local.get([
    "apiKey",
    "feedbackModel",
    "hskLevel",
    "vocab",
    "grammar",
  ]);
  if (!apiKey) return { error: "no-key" };
  const patterns = Object.keys(gStore)
    .map((id) => {
      const p = getPoint(id);
      return p ? `${p.zh} (${p.name})` : null;
    })
    .filter(Boolean)
    .slice(0, 12);
  const recentWords = Object.values(vocab)
    .sort((a, b) => (b.added || 0) - (a.added || 0))
    .slice(0, 25)
    .map((w) => w.word);
  const system = `You are 小明, a warm, patient Mandarin conversation partner inside a Chinese-learning browser extension. The learner reads the Chinese internet with your help.

Learner profile:
- Self-assessed level: ${hskLevel ? `HSK ${hskLevel}` : "beginner (HSK 1-2)"}; ${Object.keys(vocab).length} saved words.
- Recently saved words (weave them in when natural): ${recentWords.join("、") || "none yet"}
- Grammar patterns they are studying (use one occasionally, not every turn): ${patterns.join("; ") || "basic patterns"}

Rules:
- Reply ONLY in simplified Chinese characters. No pinyin, no English, unless the learner explicitly asks.
- Keep every reply SHORT: one or two simple sentences, then one easy follow-up question.
- Stay at or slightly above the learner's level; introduce at most one new word per reply.
- If the learner's message contains an error, respond to its MEANING naturally first, then add one final line starting with 💡 giving just the corrected sentence.
- Be concrete and personal: ask about their day, food, plans, opinions. Never lecture about grammar unless asked.`;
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
        max_tokens: 1000,
        output_config: { effort: "low" },
        system,
        messages: messages.slice(-20),
      }),
    });
    if (!res.ok) return { error: `api-${res.status}` };
    const data = await res.json();
    if (data.stop_reason === "refusal") return { error: "refused" };
    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    return text ? { text } : { error: "empty" };
  } catch {
    return { error: "network" };
  }
}

// ---- Article comprehension quiz (LLM-generated, lands in the Analyzer) ----

// Generates comprehension questions for an article; shared by the popup's
// "Quiz me" (delivered to the Analyzer) and Study mode's final round.
async function genQuiz(text) {
  const { apiKey = "", feedbackModel = "claude-opus-5-5" } =
    await chrome.storage.local.get(["apiKey", "feedbackModel"]);
  if (!apiKey) return { error: "no-key" };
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
        max_tokens: 3000,
        output_config: { effort: "low" },
        messages: [
          {
            role: "user",
            content: `A Chinese learner just read this article. Write 3 multiple-choice comprehension questions about its CONTENT (not vocabulary definitions). Questions and options in English; each question quotes the key Chinese phrase it hinges on.

Article text (may be truncated):
${String(text || "").slice(0, 6000)}

Respond with ONLY a JSON array, no markdown fences:
[{"q": "question", "zh": "the Chinese phrase it hinges on", "options": ["A", "B", "C"], "answer": 0, "why": "max 20 words"}]`,
          },
        ],
      }),
    });
    if (!res.ok) return { error: `api-${res.status}` };
    const data = await res.json();
    if (data.stop_reason === "refusal") return { error: "refused" };
    const raw = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .replace(/^```(json)?|```$/g, "")
      .trim();
    const questions = JSON.parse(raw);
    if (!Array.isArray(questions) || !questions.length) return { error: "empty" };
    return { questions };
  } catch {
    return { error: "parse" };
  }
}

async function quiz(text, title, url) {
  const r = await genQuiz(text);
  if (r.error) return r;
  const { analysisQueue = [] } = await chrome.storage.local.get("analysisQueue");
  analysisQueue.unshift({ type: "quiz", questions: r.questions, title, url, added: Date.now() });
  if (analysisQueue.length > 50) analysisQueue.pop();
  await chrome.storage.local.set({ analysisQueue });
  return openAnalyzer(null);
}

// ── Study mode ──────────────────────────────────────────────────────────
// Turns article text into a session: sentences with tokens (flagged unknown
// against the user's vocab + HSK level) and detected grammar, stored for the
// study page to play through level by level.
// Rough count of the most frequent words a learner at each HSK level can be
// assumed to know even when the word isn't on the HSK list (一个, 这些).
const KNOWN_RANK = { 1: 500, 2: 1300, 3: 2300, 4: 3300, 5: 4400, 6: 5500, 7: 11000 };

// nameSpans is tuned for gloss mode, where a false "name" only hides a gloss.
// In Study mode a false name hides a word from the lesson, so be stricter:
// keep a span only if it is three or more characters (surname + two) and
// contains no numeral or function word (戴|一|顶 is "wearing a", not a person).
const NOT_IN_NAMES = new Set("一二三四五六七八九十两几百千万亿个的了是在不有这那也都和与及".split(""));
function studyNames(personal, segs) {
  const out = new Set();
  let span = [];
  const flush = () => {
    const chars = span.reduce((n, t) => n + t.word.length, 0);
    const clean = span.slice(1).every((t) => ![...t.word].some((ch) => NOT_IN_NAMES.has(ch)));
    if (chars >= 3 && clean) span.forEach((t) => out.add(t.start));
    span = [];
  };
  for (const t of segs) {
    const prev = span[span.length - 1];
    if (personal.has(t.start) && (!prev || prev.start + prev.word.length === t.start)) span.push(t);
    else {
      flush();
      if (personal.has(t.start)) span.push(t);
    }
  }
  flush();
  return out;
}

// Analyse an article's lines against what the learner knows and plan the
// route to reading it: tokens per line, the pieces (words, word-family roots,
// grammar patterns) still missing, what builds on what, and the order that
// opens lines soonest. Used to build a session, to reopen a saved
// destination, and to recompute every destination's distance for the map.
async function analyzeRoute(raw, title, url) {
  const { entries, maxLen, hsk, freq } = await getDict();
  const { vocab = {}, grammar: gStore = {}, hskLevel = 0, apiKey = "" } = await chrome.storage.local.get([
    "vocab",
    "grammar",
    "hskLevel",
    "apiKey",
  ]);
  const known = vocabForms(vocab);
  const rank = (w) => freq[w] ?? null;
  // A compound off the HSK list still counts as known when every character
  // in it is itself a word at or below the learner's level (一个, 到了).
  const transparent = (w) =>
    w.length >= 2 && [...w].every((ch) => hsk[ch] && hsk[ch] <= hskLevel);
  const knowsWord = (word, es) => {
    const lvl = hsk[word] ?? hsk[es[0].s] ?? null;
    const f = rank(word) ?? rank(es[0].s);
    return (
      known.has(word) ||
      es.some((e) => known.has(e.s) || known.has(e.t)) ||
      Boolean(lvl && lvl <= hskLevel) ||
      (lvl == null && hskLevel > 0 && ((f != null && f <= KNOWN_RANK[hskLevel]) || transparent(word)))
    );
  };
  let total = 0;
  let knownCount = 0;
  const sentences = raw.map((s) => {
    const segs = resegment(segment(entries, maxLen, s), (w) => entries.has(w), rank);
    const personal = studyNames(nameSpans(segs, s, entries, hsk), segs);
    const translit = translitRuns(segs);
    const tokens = segs.map((t, i) => {
      const es = sortEntries(entries.get(t.word));
      const sense = resolveSense(entries, es, 44);
      // Function words and measure words get their meaning from context;
      // everything else takes the dictionary's best sense.
      const inContext = contextSense(segs, i, s, es, 44);
      const pinyin = (inContext && inContext.p) || (sense ? sense.p : es[0].p);
      const isKnown = knowsWord(t.word, es);
      // Personal names, transliterated foreign names and proper nouns
      // (capitalised pinyin in CC-CEDICT) are not vocabulary to drill.
      const name = personal.has(t.start) || translit.has(i) || /^[A-Z]/.test(pinyin);
      const g = inContext ? inContext.g : sense ? sense.g : es[0].d[0] || "";
      total++;
      if (isKnown || name) knownCount++;
      return {
        w: t.word,
        start: t.start,
        p: numberedToMarks(pinyin),
        tones: tonesFromNumbered(pinyin),
        g,
        d: es[0].d.slice(0, 4),
        t: es[0].t,
        s: es[0].s,
        hsk: hsk[t.word] ?? hsk[es[0].s] ?? null,
        f: rank(t.word) ?? rank(es[0].s),
        name,
        unk: !isKnown && !name && Boolean(g),
      };
    });
    const grammar = detectGrammar(s, 3).map((g) => {
      const point = getPoint(g.id) || {};
      return {
        id: g.id,
        name: g.name,
        zh: g.zh,
        expl: g.expl,
        level: point.level || 0,
        cue: g.cue || (g.cues || [])[0] || null,
        opts: point.opts || null,
      };
    });
    return { s, tokens, grammar };
  });

  // ── pieces ──
  const atoms = {};
  sentences.forEach((sen, si) => {
    for (const t of sen.tokens)
      if (t.unk && !atoms["w:" + t.w]) atoms["w:" + t.w] = { ...t, id: "w:" + t.w, kind: "word", si };
  });
  const prereq = {};
  const unknownWords = Object.values(atoms).map((a) => a.w);
  const fam = findFamilies(unknownWords, (w) => entries.has(w));
  for (const [word, root] of fam.rootOf) {
    const member = atoms["w:" + word];
    member.root = root;
    if (atoms["w:" + root]) prereq[member.id] = ["w:" + root];
    else {
      let es = sortEntries(entries.get(root));
      if (knowsWord(root, es)) continue; // builds on something already known
      // A block takes the reading it has inside the word built on it:
      // 价 in 价格 is jià "price", not jiè "messenger".
      const at = word.indexOf(root);
      const syl = (sortEntries(entries.get(word))[0].p || "").toLowerCase().split(/\s+/);
      const want = syl.slice(at, at + root.length).join(" ");
      const matching = es.filter((e) => e.p.toLowerCase() === want);
      if (matching.length) es = matching;
      const sense = resolveSense(entries, es, 44);
      const pinyin = sense ? sense.p : es[0].p;
      if (/^[A-Z]/.test(pinyin) || !(sense ? sense.g : es[0].d[0])) continue;
      atoms["w:" + root] = {
        id: "w:" + root,
        kind: "word",
        w: root,
        p: numberedToMarks(pinyin),
        tones: tonesFromNumbered(pinyin),
        g: sense ? sense.g : es[0].d[0],
        d: es[0].d.slice(0, 4),
        t: es[0].t,
        s: es[0].s,
        hsk: hsk[root] ?? null,
        f: rank(root),
        si: member.si,
        rootOnly: true, // not a word in the text itself: taught because others build on it
      };
      prereq[member.id] = ["w:" + root];
    }
  }
  for (const [root, words] of fam.members) if (atoms["w:" + root]) atoms["w:" + root].members = words;

  const knowsPattern = (g) => Boolean(gStore[g.id]) || (g.level && hskLevel && g.level <= hskLevel);
  sentences.forEach((sen, si) => {
    for (const g of sen.grammar)
      if (!knowsPattern(g) && g.cue && !atoms["g:" + g.id])
        atoms["g:" + g.id] = { ...g, id: "g:" + g.id, pid: g.id, kind: "grammar", si };
  });

  const reqs = sentences.map((sen) => {
    const ids = new Set();
    for (const t of sen.tokens) if (t.unk) ids.add("w:" + t.w);
    for (const g of sen.grammar) if (atoms["g:" + g.id]) ids.add("g:" + g.id);
    return [...ids];
  });
  const plan = planRoute(reqs, prereq, new Set());
  return {
    v: 3,
    routeId: routeId(url, title),
    title: title || "",
    url: url || "",
    built: Date.now(),
    hasKey: Boolean(apiKey),
    coverage: total ? knownCount / total : 0,
    sentences,
    atoms,
    reqs,
    prereq,
    plan,
    status: routeStatus(plan, sentences.length),
  };
}

// Remember an article as a destination. Its lines are kept so the distance
// can be recomputed later, as other articles teach pieces it shares.
async function saveRoute(session, raw) {
  const { routes = {} } = await chrome.storage.local.get("routes");
  const prev = routes[session.routeId];
  routes[session.routeId] = {
    id: session.routeId,
    title: session.title,
    url: session.url,
    text: raw, // the article's lines (status.lines is only their count)
    added: prev?.added || Date.now(),
    last: Date.now(),
    first: prev?.first ?? session.status.distance, // distance when first opened
    seen: prev?.seen ?? session.status.distance, // distance the map last showed
    ...session.status,
  };
  const ids = Object.keys(routes).sort((a, b) => routes[a].last - routes[b].last);
  for (let i = 0; i < ids.length - 30; i++) delete routes[ids[i]];
  await chrome.storage.local.set({ routes });
}

async function studyBuild(text, title, url, noOpen = false) {
  const raw = splitSentences(text).slice(0, 48);
  if (raw.length < 3) return { error: "too-short" };
  const session = await analyzeRoute(raw, title, url);
  await chrome.storage.local.set({ studySession: session });
  await saveRoute(session, raw);
  if (!noOpen) await chrome.tabs.create({ url: chrome.runtime.getURL("study.html") });
  return { ok: true, sentences: session.sentences.length, ...session.status };
}

// Reopen a saved destination from the map.
async function routeOpen(id) {
  const { routes = {} } = await chrome.storage.local.get("routes");
  const r = routes[id];
  if (!r) return { error: "unknown route" };
  const session = await analyzeRoute(r.text, r.title, r.url);
  await chrome.storage.local.set({ studySession: session });
  await saveRoute(session, r.text);
  return { ok: true, ...session.status };
}

// Pieces learned in a session go into the review deck. That is what makes
// them count as known everywhere else, including the next article.
async function routeLearn(words, patterns, line) {
  let nWords = 0;
  let nPatterns = 0;
  // The line itself becomes a sentence card when there is something to check
  // it against (a translation, from the Claude-backed session data).
  if (line && line.s && line.tx) {
    const { lines = {} } = await chrome.storage.local.get("lines");
    if (!lines[line.s]) {
      lines[line.s] = {
        s: line.s,
        tx: line.tx,
        layers: Array.isArray(line.layers) && line.layers.length >= 2 ? line.layers : null,
        title: line.title || "",
        url: line.url || "",
        added: Date.now(),
        card: null,
      };
      const keys = Object.keys(lines);
      for (let i = 0; i < keys.length - 600; i++) delete lines[keys[i]];
      await chrome.storage.local.set({ lines });
    }
  }
  const { vocab = {} } = await chrome.storage.local.get("vocab");
  for (const w of words || []) {
    if (!w || !w.word || vocab[w.word]) continue;
    await saveWord(w);
    nWords++;
  }
  for (const p of patterns || []) {
    const res = await saveGrammar(p.id, p.sentence);
    if (res && res.ok) nPatterns++;
  }
  return { ok: true, words: nWords, patterns: nPatterns };
}

async function routeProgress(id, status) {
  const { routes = {} } = await chrome.storage.local.get("routes");
  if (!routes[id]) return { error: "unknown route" };
  Object.assign(routes[id], status || {}, { last: Date.now() });
  await chrome.storage.local.set({ routes });
  return { ok: true };
}

// The full plan for one saved destination, for the route diagram. Read-only:
// it does not replace the session being studied.
async function routePlan(id) {
  const { routes = {} } = await chrome.storage.local.get("routes");
  const r = routes[id];
  if (!r || !Array.isArray(r.text)) return { error: "unknown route" };
  const session = await analyzeRoute(r.text, r.title, r.url);
  return { ...session, first: r.first ?? session.status.distance };
}

// Everything the library shows: saved words (with the characters they are
// made of), grammar patterns and sentence cards.
async function libraryData() {
  const { entries, hsk, ids } = await getDict();
  const { vocab = {}, grammar = {}, lines = {} } = await chrome.storage.local.get(["vocab", "grammar", "lines"]);
  const now = Date.now();
  const state = (card) =>
    !card ? "new" : card.suspended ? "suspended" : (card.lapses || 0) >= 5 ? "leech" : (card.stability || 0) >= 21 ? "mature" : "learning";
  const cardInfo = (card) => ({
    state: state(card),
    due: card ? card.due || 0 : 0,
    isDue: isDue(card, now),
    stab: card ? Math.round((card.stability || 0) * 10) / 10 : 0,
    reps: card ? card.reps || 0 : 0,
    lapses: card ? card.lapses || 0 : 0,
  });
  const words = Object.values(vocab).map((v) => ({
    w: v.word,
    t: v.t && v.t !== v.word ? v.t : "",
    p: v.p || "",
    tones: v.tones || [],
    d: v.d || [],
    hsk: v.hsk ?? null,
    added: v.added || 0,
    ctx: v.ctx || "",
    from: v.from || "",
    ...cardInfo(v.card),
  }));
  // characters: every Han character in the saved words
  const chars = {};
  for (const v of words)
    for (const ch of new Set(v.w)) {
      if (!/[\u3400-\u9fff]/.test(ch)) continue;
      (chars[ch] ||= { ch, words: [] }).words.push(v.w);
    }
  for (const c of Object.values(chars)) {
    const es = entries.get(c.ch);
    if (es) {
      const sorted = sortEntries(es);
      const sense = resolveSense(entries, sorted, 40);
      c.p = numberedToMarks(sense ? sense.p : sorted[0].p);
      c.tones = tonesFromNumbered(sense ? sense.p : sorted[0].p);
      c.g = sense ? sense.g : sorted[0].d[0] || "";
    } else {
      c.p = "";
      c.tones = [];
      c.g = "";
    }
    c.hsk = hsk[c.ch] ?? null;
    c.parts = ids[c.ch] ? partsLabel(ids[c.ch], c.ch) : "";
    c.added = Math.min(...c.words.map((w) => vocab[w]?.added || now));
  }
  const patterns = Object.entries(grammar).map(([id, g]) => {
    const p = getPoint(id) || {};
    return {
      id,
      name: p.name || g.llm?.name || g.wikiRef?.name || id,
      zh: p.zh || g.llm?.tpl || g.wikiRef?.pattern || "",
      expl: p.expl || g.llm?.expl || "",
      level: p.level || g.llm?.level || 0,
      examples: (g.examples || []).map((e) => e.s).slice(0, 4),
      added: g.added || 0,
      ...cardInfo(g.card),
    };
  });
  const sentences = Object.values(lines).map((l) => ({
    s: l.s,
    tx: l.tx || "",
    layers: l.layers || null,
    title: l.title || "",
    added: l.added || 0,
    ...cardInfo(l.card),
  }));
  return { words, chars: Object.values(chars), patterns, sentences };
}

// Everything the map draws: the pieces learned so far, and every saved
// destination with its distance recomputed against current knowledge.
async function mapData() {
  const { vocab = {}, grammar = {}, routes = {}, studyLog = [], hskLevel = 0 } = await chrome.storage.local.get([
    "vocab",
    "grammar",
    "routes",
    "studyLog",
    "hskLevel",
  ]);
  const out = [];
  for (const r of Object.values(routes)) {
    if (!Array.isArray(r.text)) continue;
    const session = await analyzeRoute(r.text, r.title, r.url);
    const was = r.seen ?? r.distance;
    Object.assign(r, session.status);
    out.push({
      id: r.id,
      title: r.title,
      url: r.url,
      added: r.added,
      last: r.last,
      first: r.first ?? r.distance,
      was, // what the map showed last time, for the move-in animation
      ...session.status,
    });
    r.seen = session.status.distance;
  }
  await chrome.storage.local.set({ routes });
  return {
    words: Object.values(vocab).map((v) => ({
      w: v.word,
      p: v.p || "",
      g: (v.d || [])[0] || "",
      added: v.added || 0,
      stab: v.card?.stability || 0,
    })),
    patterns: Object.entries(grammar).map(([id, g]) => ({
      id,
      name: (getPoint(id) || {}).name || g.llm?.name || g.wikiRef?.name || id,
      added: g.added || 0,
    })),
    routes: out.sort((a, b) => b.last - a.last),
    sessions: studyLog.length,
    hskLevel,
  };
}

// One call per session. For each line: a natural translation plus two
// plausible-but-wrong ones, so the meaning check is a real choice. For each
// unfamiliar word: what it means in that line. For each long line: how it is
// built up from its bare core, so the learner meets the skeleton first.
// Everything is cached.
async function studyMeanings(sentences, words, parts = "abc") {
  // `parts` picks what to ask for: a = translations, b = word meanings,
  // c = build-ups. The session page asks for a+b first (fast, needed at
  // once) and c separately, so long build-up output doesn't hold it up.
  const list = (sentences || []).slice(0, 14);
  const wlist = parts.includes("b") ? (words || []).slice(0, 60) : [];
  const {
    apiKey = "",
    feedbackModel = "claude-opus-5-5",
    studyTxCache = {},
    studySenseCache = {},
    studyLayerCache = {},
  } = await chrome.storage.local.get([
    "apiKey",
    "feedbackModel",
    "studyTxCache",
    "studySenseCache",
    "studyLayerCache",
  ]);
  const meanings = {};
  const senses = {};
  const layers = {};
  const missS = [];
  const missW = [];
  const missB = [];
  const hanLen = (s) => (s.match(/[㐀-鿿]/g) || []).length;
  for (const s of list) {
    if (studyTxCache[s]) meanings[s] = studyTxCache[s];
    else if (parts.includes("a")) missS.push(s);
    if (hanLen(s) >= 8) {
      if (studyLayerCache[s]) layers[s] = studyLayerCache[s];
      else if (parts.includes("c")) missB.push(s);
    }
  }
  for (const w of wlist) {
    const key = `${w.w}|${w.s}`;
    if (studySenseCache[key]) senses[key] = studySenseCache[key];
    else missW.push(w);
  }
  if (!missS.length && !missW.length && !missB.length) return { meanings, senses, layers };
  if (!apiKey) return { meanings, senses, layers, error: "no-key" };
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
        max_tokens: 6000,
        output_config: { effort: "low" },
        messages: [
          {
            role: "user",
            content:
              "A learner is studying lines from a Chinese news article.\n\n" +
              (missS.length
                ? "PART A. For each numbered line, give a natural English translation and two WRONG " +
                  "translations that a learner who misread the grammar or a key word might choose " +
                  "(similar length and tone, clearly different meaning).\n" +
                  missS.map((s, i) => `A${i + 1}. ${s}`).join("\n") +
                  "\n\n"
                : "") +
              (missW.length
                ? "PART B. For each word, give what it means IN THAT LINE in one to five English words " +
                  "(the sense used there, not the dictionary's first sense).\n" +
                  missW.map((w, i) => `B${i + 1}. ${w.w} — in: ${w.s}`).join("\n") +
                  "\n\n"
                : "") +
              (missB.length
                ? "PART C. For each line, show how it is built up, in 2 to 4 steps (2 is enough for a short line). Step 1 is the bare core " +
                  "(who did what), each later step adds back one layer of detail, and the final step is the " +
                  "complete line exactly as written. Every step must be made only of words from the line, in " +
                  "the line's own order, and must be grammatical Chinese on its own. Give a short English " +
                  "gloss for each step.\n" +
                  missB.map((s, i) => `C${i + 1}. ${s}`).join("\n") +
                  "\n\n"
                : "") +
              'Reply with ONLY JSON, no prose: {"lines":[{"tx":"correct","wrong":["wrong 1","wrong 2"]}],' +
              '"words":["meaning"],"builds":[[{"zh":"core","en":"gloss"},{"zh":"complete line","en":"gloss"}]]} ' +
              "with each array in the order given (use an empty array for a part that was not asked).",
          },
        ],
      }),
    });
    if (!res.ok) return { meanings, senses, layers, error: `api-${res.status}` };
    const data = await res.json();
    const raw = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");
    const parsed = parseLevelData(raw, missS, missW, missB);
    Object.assign(meanings, parsed.meanings);
    Object.assign(senses, parsed.senses);
    Object.assign(layers, parsed.layers);
    // Two of these calls can be in flight at once (a+b and c). Merge into
    // the caches as they are now, not as they were when this call started.
    const fresh = await chrome.storage.local.get(["studyTxCache", "studySenseCache", "studyLayerCache"]);
    const caches = {
      studyTxCache: { ...(fresh.studyTxCache || {}), ...parsed.meanings },
      studySenseCache: { ...(fresh.studySenseCache || {}), ...parsed.senses },
      studyLayerCache: { ...(fresh.studyLayerCache || {}), ...parsed.layers },
    };
    for (const cache of Object.values(caches)) {
      const keys = Object.keys(cache);
      for (let i = 0; i < keys.length - 500; i++) delete cache[keys[i]];
    }
    await chrome.storage.local.set(caches);
    return { meanings, senses, layers };
  } catch {
    return { meanings, senses, layers, error: "network" };
  }
}

// End of a session: what the learner missed goes into reviews, and the
// session is logged for stats.
async function studyFinish(result) {
  const r = result || {};
  let words = 0;
  let patterns = 0;
  for (const w of r.missedWords || []) {
    const { vocab = {} } = await chrome.storage.local.get("vocab");
    if (vocab[w.word]) continue;
    await saveWord(w);
    words++;
  }
  for (const p of r.missedPatterns || []) {
    const res = await saveGrammar(p.id, p.sentence);
    if (res && res.ok) patterns++;
  }
  const { studyLog = [] } = await chrome.storage.local.get("studyLog");
  studyLog.push({
    t: Date.now(),
    url: r.url || "",
    title: r.title || "",
    sentences: r.sentences || 0,
    firstTry: r.firstTry || 0,
    steps: r.steps || 0,
    ms: r.ms || 0,
    words,
    patterns,
  });
  if (studyLog.length > 200) studyLog.shift();
  await chrome.storage.local.set({ studyLog });
  return { ok: true, words, patterns };
}

function vocabForms(vocab) {
  const forms = new Set();
  for (const w of Object.values(vocab)) {
    for (const f of [w.word, w.s, w.t]) if (f) forms.add(f);
  }
  return forms;
}

// For each text, return the "unknown" words (not in the user's vocab and
// above their HSK level) with pinyin and a short gloss, for inline annotation.
async function glossTexts(texts) {
  const { entries, maxLen, hsk } = await getDict();
  const { vocab = {}, hskLevel = 0 } = await chrome.storage.local.get([
    "vocab",
    "hskLevel",
  ]);
  const known = vocabForms(vocab);
  return texts.map((text) => {
    const tokens = segment(entries, maxLen, text);
    const names = nameSpans(tokens, text, entries, hsk);
    return tokens
      .filter((t) => {
        if (names.has(t.start)) return false; // likely personal name
        if (known.has(t.word)) return false;
        const es = entries.get(t.word);
        if (es.some((e) => known.has(e.s) || known.has(e.t))) return false;
        const lvl = hsk[t.word] ?? hsk[es[0].s] ?? null;
        return !(lvl && lvl <= hskLevel);
      })
      .map((t) => {
        const es = entries.get(t.word);
        const sense = resolveSense(entries, es);
        const inContext = contextSense(tokens, tokens.indexOf(t), text, sortEntries(es), 18);
        return {
          start: t.start,
          word: t.word,
          p: numberedToMarks((inContext && inContext.p) || (sense ? sense.p : es[0].p)),
          // inline glosses are tiny: drop the parenthetical note
          g: inContext ? inContext.g.replace(/\s*[(:].*$/, "") : sense ? sense.g : "",
        };
      });
  });
}

async function saveWord(entry) {
  const { vocab = {}, seen = {} } = await chrome.storage.local.get([
    "vocab",
    "seen",
  ]);
  vocab[entry.word] = { ...entry, added: Date.now() };
  if (seen[entry.word]) {
    delete seen[entry.word];
    await chrome.storage.local.set({ vocab, seen });
  } else {
    await chrome.storage.local.set({ vocab });
  }
  return { ok: true, count: Object.keys(vocab).length };
}

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd === "toggle-lookup") {
    const { enabled = true } = await chrome.storage.local.get("enabled");
    await chrome.storage.local.set({ enabled: !enabled });
  } else if (cmd === "toggle-gloss") {
    const { glossMode = false } = await chrome.storage.local.get("glossMode");
    await chrome.storage.local.set({ glossMode: !glossMode });
  }
});

// ---- Due-count badge on the toolbar icon ----

async function updateBadge() {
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
  await chrome.action.setBadgeBackgroundColor({ color: "#2f6fed" });
  await chrome.action.setBadgeText({ text: due > 0 ? String(due) : "" });
  maybeNudge(due);
}

// At most one notification per 20h, daytime only, when reviews pile up.
async function maybeNudge(due) {
  if (due < 10) return;
  const hour = new Date().getHours();
  if (hour < 9 || hour >= 22) return;
  const { lastNudge = 0 } = await chrome.storage.local.get("lastNudge");
  if (Date.now() - lastNudge < 20 * 3600000) return;
  await chrome.storage.local.set({ lastNudge: Date.now() });
  try {
    await chrome.notifications.create("mingbai-due", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: `明白 · ${due} cards due`,
      message: "A few minutes of review keeps the streak alive. 加油！",
    });
  } catch {
    /* notifications unavailable */
  }
}

chrome.notifications.onClicked.addListener((id) => {
  if (id === "mingbai-due") {
    chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
    chrome.notifications.clear(id);
  }
});

chrome.alarms.create("badge", { periodInMinutes: 60 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "badge") updateBadge();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.vocab || changes.grammar || changes.lines)) updateBadge();
});
updateBadge();
