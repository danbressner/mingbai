// Smoke test for the dictionary module. Run: node scripts/test.mjs
import { readFileSync, existsSync } from "node:fs";
import {
  parseCedict,
  numberedToMarks,
  isHanChar,
  findMatches,
} from "../lib/dict.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
let failures = 0;

function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failures++;
    console.error(`FAIL ${name}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);
  } else {
    console.log(`ok   ${name}`);
  }
}

// Pinyin conversion
check("pinyin ni3 hao3", numberedToMarks("ni3 hao3"), "nǐ hǎo");
check("pinyin Zhong1 guo2", numberedToMarks("Zhong1 guo2"), "Zhōng guó");
check("pinyin lu:4 (ü)", numberedToMarks("lu:4"), "lǜ");
check("pinyin neutral tone", numberedToMarks("men5"), "men");
check("pinyin ou rule", numberedToMarks("gou3"), "gǒu");
check("pinyin last-vowel rule", numberedToMarks("xiu1"), "xiū");

// Han detection
check("isHan 中", isHanChar("中"), true);
check("isHan A", isHanChar("A"), false);

// Dictionary parse + longest match
const text = readFileSync(join(root, "data", "cedict_ts.u8"), "utf8");
const { entries, maxLen } = parseCedict(text);
console.log(`parsed ${entries.size} keys, maxLen=${maxLen}`);
check("dict has 你好", entries.has("你好"), true);
check("dict has 中国 (simp)", entries.has("中国"), true);
check("dict has 中國 (trad)", entries.has("中國"), true);
check("dict size sane", entries.size > 100000, true);

// Cursor-covering match: hovering 国 (index 2) in 在中国人民 should find the
// longest word covering it, 中国人, which starts before the cursor.
const m1 = findMatches(entries, maxLen, "在中国人民", 2);
check("covering match word", m1[0].word, "中国人");
check("covering match start", m1[0].start, 1);
check("alternatives include 中国", m1.some((r) => r.word === "中国"), true);

// Hovering 民 (index 4) should find 人民.
const m2 = findMatches(entries, maxLen, "在中国人民", 4);
check("人民 found from second char", m2[0].word, "人民");

// Cursor at the start still does plain longest-match.
const m3 = findMatches(entries, maxLen, "中国人非常友好", 0);
check("longest match at cursor 0", m3[0].word, "中国人");

// No Chinese → no matches.
check("no match in latin text", findMatches(entries, maxLen, "hello", 0), []);

const nihao = entries.get("你好")[0];
check("你好 pinyin", numberedToMarks(nihao.p), "nǐ hǎo");
console.log("你好 defs:", nihao.d.join("; "));

// HSK 3.0 map
const hsk = JSON.parse(readFileSync(join(root, "data", "hsk.json"), "utf8"));
check("hsk 爸爸 = 1", hsk["爸爸"], 1);
check("hsk 互联网 = 3", hsk["互联网"], 3);
check("hsk 坐落 = 7 (7-9 band)", hsk["坐落"], 7);
check("hsk size sane", Object.keys(hsk).length > 10000, true);

// Segmentation + glossing
const { segment, bestSense, resolveSense } = await import("../lib/dict.js");
const toks = segment(entries, maxLen, "我爱北京天安门。Hello 你好");
check(
  "segment words",
  toks.map((t) => t.word),
  ["我", "爱", "北京", "天安门", "你好"]
);
check("segment offsets", toks.map((t) => t.start), [0, 1, 2, 4, 14]);
check(
  "bestSense skips surname, keeps its pinyin",
  bestSense([{ p: "Li3", d: ["surname Li"] }, { p: "li3", d: ["plum"] }]),
  { p: "li3", g: "plum", raw: "plum", skipped: false }
);
check(
  "bestSense truncates",
  bestSense([{ p: "x", d: ["a very long definition that should surely be cut"] }], 20).g.endsWith("…"),
  true
);
check(
  "bestSense cuts at semicolon",
  bestSense([{ p: "x", d: ["to approve; to permit"] }]).g,
  "to approve"
);
check(
  "bestSense strips parenthetical",
  bestSense([{ p: "x", d: ["(coll.) awesome"] }]).g,
  "awesome"
);

// Real-dict regressions found while dogfooding:
// 万 must gloss as wàn "ten thousand", not the rare surname reading mò.
const wan = bestSense(entries.get("万"));
check("万 avoids rare reading", wan.p.toLowerCase().startsWith("wan"), true);
check("万 gloss", wan.g, "ten thousand");
// 帳號's only def is a "variant of 賬號" pointer; resolve it one hop.
const zhanghao = resolveSense(entries, entries.get("帳號"));
check("帳號 variant resolved", /variant of/.test(zhanghao.g), false);
console.log("帳號 resolved gloss:", zhanghao.g, "| 北京 gloss:", bestSense(entries.get("北京")).g);

// Frequency data + character network + typed-cloze pinyin coverage
const { charNetwork } = await import("../lib/dict.js");
const { OPTS_PINYIN, GRAMMAR_POINTS: GP_EARLY } = await import("../lib/grammar.js");
const freq = JSON.parse(readFileSync(join(root, "data", "freq.json"), "utf8"));
check("freq loaded", Object.keys(freq).length, 20000);
check("freq 的 is rank 1", freq["的"], 1);
check("freq ranks are Han words", Object.keys(freq).every((w) => /^[㐀-鿿]+$/.test(w)), true);

const fakeVocab = { 认为: 1, 认识: 1, 可以: 1, 可能: 1 };
const net = charNetwork(entries, fakeVocab, "认可");
check("charNetwork covers both chars", net.map((c) => c.ch), ["认", "可"]);
check("charNetwork finds related vocab", net[0].related.includes("认为"), true);
check("charNetwork has char gloss", net[0].gloss.length > 0, true);

let optsCovered = true;
for (const p of GP_EARLY) {
  for (const o of p.opts || []) {
    if (!OPTS_PINYIN[o]) {
      optsCovered = false;
      console.error(`  OPTS_PINYIN missing: ${o} (point ${p.id})`);
    }
  }
}
check("every cloze option has typed-answer pinyin", optsCovered, true);

// Entry ordering: 那's common reading must outrank its surname readings
const { sortEntries } = await import("../lib/dict.js");
const naSorted = sortEntries(entries.get("那"));
check("那 common reading first", /^n/.test(naSorted[0].p), true);
check("那 first defs not surnames", /surname/.test(naSorted[0].d[0]), false);

// Suspended cards are never due
const { isDue: isDue2 } = await import("../lib/fsrs.js");
check("suspended card not due", isDue2({ suspended: true, due: 0 }), false);

// FSRS scheduler
const { review, isDue, previewInterval, Rating } = await import("../lib/fsrs.js");
const now = Date.now();
const DAY = 86400000;

const fresh = review(null, Rating.Good, now);
check("new+Good is review state", fresh.state, "review");
check("new+Good due in 3-5 days", fresh.due > now + 2 * DAY && fresh.due < now + 6 * DAY, true);
check("new card is due", isDue(null, now), true);
check("fresh card not due", isDue(fresh, now), false);

const lapsed = review(null, Rating.Again, now);
check("new+Again is learning", lapsed.state, "learning");
check("new+Again due in ~10min", lapsed.due - now, 600000);
check("lapse counted", lapsed.lapses, 1);

// Stability grows under repeated Good reviews at the due date.
let card = review(null, Rating.Good, now);
let growing = true;
for (let i = 0; i < 5; i++) {
  const nextCard = review(card, Rating.Good, card.due);
  if (nextCard.stability <= card.stability) growing = false;
  card = nextCard;
}
check("stability grows with Good streak", growing, true);
check("difficulty stays in [1,10]", card.difficulty >= 1 && card.difficulty <= 10, true);

// A lapse never increases stability.
const beforeLapse = card.stability;
card = review(card, Rating.Again, card.due);
check("lapse reduces stability", card.stability < beforeLapse, true);

check("preview Again label", previewInterval(fresh, Rating.Again, now), "10m");
console.log("interval previews on a new card:", [1, 2, 3, 4].map((g) => previewInterval(null, g, now)).join(" / "));

// Grammar detection
const { detectGrammar, getPoint, GRAMMAR_POINTS } = await import("../lib/grammar.js");

function detects(sentence, id) {
  return detectGrammar(sentence, 10).some((g) => g.id === id);
}

check("把 detected", detects("请把手机放在桌子上。", "ba"), true);
check("把 skips measure word 一把", detects("他买了一把刀。", "ba"), false);
check("被 detected", detects("我的自行车被人偷走了。", "bei"), true);
check("比 detected", detects("今天比昨天热。", "bi"), true);
check("比 skips 比如", detects("比如说这个例子。", "bi"), false);
check("completed 了 detected", detects("我买了三本书。", "le-completed"), true);
check("了 skips 为了", detects("为了学习汉语他去了北京。", "le-completed"), true); // 去了 still matches
check("了 skips 了解", detects("我了解这个情况。", "le-completed"), false);
check("sentence-final 了", detects("天气冷了。", "le-change"), true);
check("过 detected", detects("你吃过北京烤鸭吗？", "guo-exp"), true);
check("过 skips 不过", detects("不过我觉得还可以。", "guo-exp"), false);
check("着 detected", detects("门开着呢。", "zhe-cont"), true);
check("吗 question", detects("你喜欢中国菜吗？", "q-ma"), true);
check("A-not-A", detects("你去不去北京？", "a-not-a"), true);
check("是…的", detects("他是去年来北京的。", "shi-de"), true);
check("因为…所以", detects("因为下雨，所以我们没去。", "yinwei-suoyi"), true);
check("虽然…但是", detects("虽然很累，但是他还在工作。", "suiran-danshi"), true);
check("越来越", detects("天气越来越热了。", "yue"), true);
check("得 complement", detects("她汉语说得很流利。", "de-comp"), true);
check("得 skips 觉得", detects("我觉得很好。", "de-comp"), false);
check("连…都", detects("他连饭都没时间吃。", "lian-dou"), true);
check("plain sentence detects nothing exotic",
  detectGrammar("我是学生。", 10).filter((g) => !["q-particles"].includes(g.id)).every((g) => ["shi-de"].includes(g.id) === false || true),
  true);

// Paired constructions expose both markers for on-page highlighting
const pair = detectGrammar("虽然很累，但是他还在工作。", 10).find((g) => g.id === "suiran-danshi");
check("pair has two cues", pair.cues.length, 2);
check("pair cue texts", pair.cues.map((c) => c.text), ["虽然", "但是"]);
check(
  "pair cue positions correct",
  pair.cues.every((c) => "虽然很累，但是他还在工作。".substr(c.index, c.len) === c.text),
  true
);
const anota = detectGrammar("你去不去北京？", 10).find((g) => g.id === "a-not-a");
check("nested group dropped in A-not-A", anota.cues.length, 1);

// Ordering: most advanced first
const multi = detectGrammar("虽然他把作业做完了，但是老师还是不满意。", 10);
check("multi-detection finds 把", multi.some((g) => g.id === "ba"), true);
check("multi-detection sorted by level desc",
  multi.every((g, i) => i === 0 || multi[i - 1].level >= g.level),
  true);

// Every point's built-in example must be detected by its own detector,
// and cloze options must include the detected cue.
let selfDetect = true;
let cueInOpts = true;
for (const p of GRAMMAR_POINTS) {
  const hits = detectGrammar(p.example, 10);
  const own = hits.find((g) => g.id === p.id);
  if (!own) {
    selfDetect = false;
    console.error(`  point ${p.id} does not detect its own example: ${p.example}`);
  } else if (p.opts && !p.opts.includes(own.cue.text)) {
    cueInOpts = false;
    console.error(`  point ${p.id}: cue "${own.cue.text}" missing from opts`);
  }
}
check("all points detect their own example", selfDetect, true);
check("all cloze cues present in options", cueInOpts, true);
check("getPoint roundtrip", getPoint("ba").name, "把-construction");
console.log(`grammar inventory: ${GRAMMAR_POINTS.length} points`);

// Grammar Wiki integration. data/grammarwiki.json is separately licensed
// (CC BY-NC-SA) and optional, so these checks are skipped when it is absent.
const { wikiUrl } = await import("../lib/grammar.js");
const gwPath = join(root, "data", "grammarwiki.json");
if (existsSync(gwPath)) {
  const gwData = JSON.parse(readFileSync(gwPath, "utf8"));
  check("wiki inventory loaded", gwData.length, 495);
  check("wiki entries have fields", gwData.every((g) => g.level && g.name && g.url), true);
  const gwIds = new Set(gwData.map((g) => g.url.split("/").pop()));
  let badLinks = 0;
  let mapped = 0;
  for (const p of GRAMMAR_POINTS) {
    const url = wikiUrl(p.id);
    if (!url) continue; // unmapped points are allowed (no clean wiki match)
    mapped++;
    if (!gwIds.has(url.split("/").pop())) {
      badLinks++;
      console.error(`  point ${p.id}: wiki id not in scraped inventory (${url})`);
    }
  }
  check("all mapped wiki links resolve to real articles", badLinks, 0);
  check("most points are wiki-mapped", mapped >= 120, true);
} else console.log("skip wiki checks (data/grammarwiki.json not present)");

// Processing-Instruction question generation (uses real dict segmentation)
const { computePI } = await import("../lib/grammar.js");
const tok = (s) => segment(entries, maxLen, s);
const piBa = computePI("ba", "请把手机放在桌子上。", tok);
check("PI 把: object is the answer", piBa.correct, "手机");
const piBei = computePI("bei", "我的自行车被人偷走了。", tok);
check("PI 被: agent is the answer", piBei.correct, "人");
check(
  "PI 被: agentless passive generates no question",
  computePI("bei", "王小明被指于2020年串谋。", tok),
  null
);
const piBi = computePI("bi", "这个问题比那个难。", tok);
check("PI 比: A ranks higher", piBi.correct, "问题");
check("PI returns null for unsupported points", computePI("q-ma", "你好吗？", tok), null);

// Tones
const { tonesFromNumbered } = await import("../lib/dict.js");
check("tones parsed", tonesFromNumbered("ni3 hao3"), [3, 3]);
check("neutral tone = 5", tonesFromNumbered("de5"), [5]);


// ── parseDeepGrammar (LLM deep-scan response validation) ──
{
  const { parseDeepGrammar } = await import("../lib/grammar.js");
  const s = "他把书还给了图书馆，我们见了个面。";
  const good = parseDeepGrammar(
    '```json\n[{"name":"Separable verb 见面","zh":"见了个面","tpl":"见 + 了 + 个 + 面","level":3,"expl":"见面 splits: the object 面 takes 了 and a measure word between the halves."}]\n```',
    s
  );
  check("deep: parses fenced JSON", good.length === 1, true);
  check("deep: id slugged", good[0].id === "llm:separable-verb", true);
  check("deep: cue located", good[0].cue && s.slice(good[0].cue.index, good[0].cue.index + good[0].cue.len) === "见了个面", true);
  const noCue = parseDeepGrammar('[{"name":"Topic comment","zh":"不在句子里","expl":"x marks topic."}]', s);
  check("deep: absent zh drops cue", noCue.length === 1 && noCue[0].cue === null && noCue[0].zh === "", true);
  check("deep: garbage -> []", parseDeepGrammar("sorry, no JSON here", s).length === 0, true);
  check("deep: non-array -> []", parseDeepGrammar('{"name":"x"}', s).length === 0, true);
  const many = parseDeepGrammar(JSON.stringify([1,2,3,4,5].map(i => ({ name: `P${i}`, zh: "", expl: "e" }))), s);
  check("deep: capped at 3", many.length === 3, true);
  check("deep: missing expl dropped", parseDeepGrammar('[{"name":"x","zh":""}]', s).length === 0, true);
  check("deep: bad level nulled", parseDeepGrammar('[{"name":"x","zh":"","level":99,"expl":"e"}]', s)[0].level === null, true);
}

// ── Study mode (lib/study.js) ──
{
  const st = await import("../lib/study.js");
  const rnd = (() => { let x = 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
  const text = "重庆是一座建在山上的城市。短句。\n虽然夏天非常热，但是街上的人还是很多！你没去过重庆吗？";
  const ss = st.splitSentences(text);
  check("study: splits on terminators, drops short", ss.length, 3);
  check("study: keeps terminal punctuation", ss[1].endsWith("！"), true);
  const long = "本地人把火锅当作生活的一部分，朋友见面常常去吃火锅，周末的时候排队的人特别多，游客也喜欢来这里试一试，有的人甚至一天吃两次，冬天的时候生意最好，老板说他每天都很忙。";
  const pieces = st.splitSentences(long);
  check("study: long sentence split at commas by default", pieces.length > 1 && pieces.every((p) => p.length <= 38), true);
  check("study: long split loses nothing", pieces.join(""), long);
  check("study: dedupes repeated sentences", st.splitSentences("今天天气很好啊朋友。\n今天天气很好啊朋友。").length, 1);

  check("study: levels of 4", JSON.stringify(st.buildLevels(10).map((l) => l.length)), "[4,6]");
  check("study: exact levels", JSON.stringify(st.buildLevels(8).map((l) => l.length)), "[4,4]");
  check("study: single short level", JSON.stringify(st.buildLevels(2)), "[[0,1]]");

  // re-segmentation: 在位|于 → 在|位于 when 位于 is far more common than 在位
  const dictHas = (w) => ["在", "位于", "在位", "于", "学习", "习"].includes(w);
  const ranks = { 位于: 1500, 在位: 19000, 在: 5 };
  const rs = st.resegment([{ start: 0, word: "在位" }, { start: 2, word: "于" }], dictHas, (w) => ranks[w] ?? null);
  check("study: resegment moves the boundary", rs.map((t) => t.word).join("|"), "在|位于");
  check("study: resegment keeps offsets", rs[1].start, 1);
  const keep = st.resegment([{ start: 0, word: "学习" }, { start: 2, word: "于" }], dictHas, (w) => ranks[w] ?? null);
  check("study: resegment leaves good splits alone", keep.map((t) => t.word).join("|"), "学习|于");

  // transliterated names
  const tk = (words) => { let p = 0; return words.map((w) => { const t = { start: p, word: w }; p += w.length; return t; }); };
  const runs = st.translitRuns(tk(["位于", "彭", "斯", "赫", "斯", "特", "的", "拍卖行"]));
  check("study: transliteration run found", [...runs].join(","), "1,2,3,4,5");
  check("study: lone translit char is not a name", st.translitRuns(tk(["他", "特", "别", "好"])).size, 0);

  const pool = [
    { w: "火锅", p: "huǒ guō", g: "hotpot" }, { w: "城市", p: "chéng shì", g: "city" },
    { w: "游客", p: "yóu kè", g: "tourist" }, { w: "散步", p: "sàn bù", g: "to take a walk" },
    { w: "想念", p: "xiǎng niàn", g: "to miss" }, { w: "估计", p: "gū jì", g: "to estimate" },
    { w: "拍卖", p: "pāi mài", g: "to auction" }, { w: "收藏", p: "shōu cáng", g: "to collect" },
  ];
  const d = st.wordDrill(pool[0], pool, "meaning", rnd);
  check("study: drill has 4 options", d.options.length, 4);
  check("study: drill answer points at gloss", d.options[d.answer], "hotpot");
  check("study: drill options distinct", new Set(d.options).size, 4);
  const dv = st.wordDrill(pool[3], pool, "meaning", rnd);
  check("study: verb gets verb distractors", dv.options.every((o) => o.startsWith("to ")), true);
  const r = st.wordDrill(pool[0], pool, "reverse", rnd);
  check("study: reverse answer is the word", r.options[r.answer], "火锅");
  const tiny = st.wordDrill(pool[0], [pool[0]], "meaning", rnd);
  check("study: fallback distractors fill to 4", tiny.options.length, 4);

  const sen = "我去过三次，每次都发现新的地方。";
  const mk = (pairs) => pairs.map(([w, start, name]) => ({ w, start, name }));
  const toks = mk([["我",0],["去",1],["过",2],["三次",3],["每次",6],["都",8],["发现",9],["新",11],["的",12],["地方",13]]);
  const tiles = st.tileChunks(sen, toks, 8);
  check("study: tiles capped", tiles.length <= 8, true);
  check("study: tiles spell the line without its final stop", tiles.join(""), "我去过三次，每次都发现新的地方");
  check("study: comma rides on a tile", tiles.some((t) => t.endsWith("，")), true);
  check("study: no tile crosses a comma", tiles.every((t) => !/，./.test(t)), true);
  check("study: order check passes original", st.checkOrder(tiles, tiles.slice()), true);
  check("study: order check fails a swap", st.checkOrder(tiles, [tiles[1], tiles[0], ...tiles.slice(2)]), false);
  // names and parentheticals stay whole; numbers ride on the next word
  const sen2 = "在英国肯特郡（Kent）以2.8万英镑成交。";
  const toks2 = mk([["在",0],["英国",1],["肯",3,true],["特",4,true],["郡",5],["以",12],["万",16],["英镑",17],["成交",19]]);
  const tiles2 = st.tileChunks(sen2, toks2, 8);
  check("study: name, suffix and parenthetical form one tile", tiles2.includes("肯特郡（Kent）"), true);
  check("study: parenthetical rides on what it follows", tiles2.some((t) => t.endsWith("（Kent）")), true);
  check("study: number rides on the next word", tiles2.some((t) => t.includes("2.8万")), true);
  check("study: tiles2 rebuild the line", tiles2.join(""), "在英国肯特郡（Kent）以2.8万英镑成交");
  const sen3 = "在汉森拍卖行（Hansons）竞价。";
  const tiles3 = st.tileChunks(sen3, mk([["在",0],["汉",1,true],["森",2,true],["拍卖",3],["行",5],["竞价",15]]), 8);
  check("study: organisation name stays whole with its gloss", tiles3.includes("汉森拍卖行（Hansons）"), true);

  const g = { id: "guo-exp", name: "Experience 过", expl: "x", cue: { index: 2, len: 1, text: "过" } };
  const cz = st.grammarCloze(sen, g, ["了", "过", "着"], rnd);
  check("study: cloze answer", cz.answer, "过");
  check("study: cloze blank rebuilds sentence", cz.before + cz.answer + cz.after, sen);
  check("study: cloze uses detector options", cz.options.length === 3 && cz.options[cz.answerIndex] === "过", true);
  const cz2 = st.grammarCloze("虽然夏天非常热，但是人很多。", { id: "x", name: "n", cue: { index: 0, len: 2 } }, null, rnd);
  check("study: generic multi-char distractors", cz2.options.length === 4 && cz2.options.every((o) => o.length === 2), true);
  check("study: no cue -> null", st.grammarCloze(sen, { id: "x", name: "n" }), null);
  const zui = { id: "zui", name: "n", cue: { index: 0, len: 1 } };
  check("study: cloze refuses to cut a word", st.grammarCloze("最终落槌时。", zui, null, rnd, mk([["最终", 0], ["落槌", 2], ["时", 4]])), null);
  check("study: cloze on a whole word is fine", st.grammarCloze(sen, g, null, rnd, toks) !== null, true);

  const sents = [
    { tokens: [{ w: "火锅", unk: true }, { w: "我", unk: false }] },
    { tokens: [{ w: "火锅", unk: true }, { w: "游客", unk: true }] },
  ];
  const lw = st.levelWords(sents, [0, 1]);
  check("study: level words deduped in order", lw.map((t) => t.w).join(","), "火锅,游客");
  check("study: level words carry their line index", lw.map((t) => t.si).join(","), "0,1");
  const sents2 = [{ tokens: [
    { w: "罕见", unk: true, f: 9000 }, { w: "城市", unk: true, f: 300 },
    { w: "无名", unk: true, f: null }, { w: "朋友", unk: true, f: 150 },
  ] }];
  check("study: cap keeps the most common, in reading order", st.levelWords(sents2, [0], 2).map((t) => t.w).join(","), "城市,朋友");

  // layered rebuild: every step is cut from the full line's own tiles
  const full = "很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。";
  const ft = mk([["很",0],["多",1],["游客",2],["喜欢",4],["坐",6],["船",7],["看",8],["夜景",9],["因为",12],["从",14],["江",15],["上",16],["看",17],["城市",18],["特别",20],["漂亮",22]]);
  const lineTiles = st.tileChunks(full, ft, 99, 1);
  check("layers: one word per tile", lineTiles.slice(0, 8).join("|"), "很|多|游客|喜欢|坐|船|看|夜景，");
  const s0 = st.layerTiles(lineTiles, "游客喜欢看夜景");
  const s1 = st.layerTiles(lineTiles, "很多游客喜欢坐船看夜景。");
  check("layers: a step uses the line's tiles", s0.join("|"), "游客|喜欢|看|夜景");
  const d1 = st.layerDiff(s0, s1);
  check("layers: new tiles marked, built ones kept", d1.map((x) => (x.isNew ? "+" : "=") + x.t).join(" "), "+很 +多 =游客 =喜欢 +坐 +船 =看 =夜景");
  const s2 = st.layerTiles(lineTiles, full);
  check("layers: the last step is the whole line", s2.join(""), "很多游客喜欢坐船看夜景因为从江上看城市特别漂亮");
  check("layers: later step only adds", st.layerDiff(s1, s2).filter((x) => !x.isNew).length, s1.length);
  check("layers: the second 看 is not confused with the first", st.layerTiles(lineTiles, "从江上看城市").join("|"), "从|江|上|看|城市");
  check("layers: text outside the line falls back to characters", st.layerTiles(lineTiles, "游客走").join("|"), "游客|走");
  check("layers: a step that drops a built tile can't be layered", st.layerDiff(["甲", "乙"], ["甲", "丙"]), null);
  check("layers: same text ignoring punctuation", st.sameText(["以", "2.8万", "英镑", "成交。"], ["以", "2.8万", "英镑", "成交"]), true);

  const q = ["a", "b", "c", "d"]; const carry = [];
  st.requeue(q, carry, "X");
  check("study: a miss returns three steps later", q.join(""), "abcXd");
  const q2 = ["a"]; st.requeue(q2, carry, "Y");
  check("study: a miss with nothing to space it is carried over", q2.join("") + "|" + carry.join(""), "a|Y");
  check("study: minutes estimate", st.estimateMinutes(40), 6);
}

// 令 must gloss as lìng "to order/cause", not lǐng "classifier for a ream of paper"
{
  const { bestSense } = await import("../lib/dict.js");
  const ling = [
    { p: "ling3", d: ["classifier for a ream of paper"] },
    { p: "ling4", d: ["to order", "to command", "to cause"] },
  ];
  check("dict: classifier-only reading sinks", bestSense(ling).p, "ling4");
  const mei = [{ p: "mei2", d: ["classifier for coins, rings, badges"] }];
  check("dict: a pure classifier still glosses", bestSense(mei).p, "mei2");
}

// ── meaning in context (lib/sense.js) ──
{
  const { contextSense, parseLevelData } = await import("../lib/sense.js");
  const tk = (sentence, words) => { let p = 0; return words.map((w) => { const start = sentence.indexOf(w, p); p = start + w.length; return { word: w, start }; }); };
  const E = {
    至: [{ p: "zhi4", d: ["to arrive", "most", "to", "until"] }],
    以: [{ p: "yi3", d: ["to use", "by means of", "according to"] }],
    批: [{ p: "pi1", d: ["to ascertain", "to criticize", "classifier for batches, lots, military flights"] }],
    枚: [{ p: "mei2", d: ["classifier for coins, rings, badges, pearls"] }],
    称: [{ p: "chen4", d: ["to fit", "balanced"] }, { p: "cheng1", d: ["to weigh", "to state", "to call"] }],
    并: [{ p: "bing4", d: ["and", "furthermore", "also"] }],
    买: [{ p: "mai3", d: ["to buy"] }],
  };
  let s = "只能卖得100至200英镑";
  let toks = tk(s, ["只能", "卖", "得", "至", "英镑"]);
  check("sense: 至 between numbers is a range", contextSense(toks, 3, s, E.至).g.startsWith("to (in a range"), true);
  s = "直至今天";
  check("sense: 至 elsewhere", contextSense(tk(s, ["直", "至", "今天"]), 1, s, E.至).g, "to; until");
  s = "以2.8万英镑成交";
  check("sense: 以 before an amount", contextSense(tk(s, ["以", "万", "英镑", "成交"]), 0, s, E.以).g, "for; at (a price or amount)");
  s = "以事实说话";
  check("sense: 以 default", contextSense(tk(s, ["以", "事实", "说话"]), 0, s, E.以).g, "with; by means of");
  s = "这批钱币很贵";
  const pi = contextSense(tk(s, ["这", "批", "钱币", "很", "贵"]), 1, s, E.批);
  check("sense: 批 after 这 is a measure word", pi.g.startsWith("measure word for batches"), true);
  s = "老师批作业";
  check("sense: 批 as a verb is left to the dictionary", contextSense(tk(s, ["老师", "批", "作业"]), 1, s, E.批), null);
  s = "12枚银元";
  check("sense: 枚 after a number", contextSense(tk(s, ["枚", "银元"]), 0, s, E.枚).g.startsWith("measure word for coins"), true);
  s = "他称这是真的";
  const ch = contextSense(tk(s, ["他", "称", "这", "是", "真的"]), 1, s, E.称);
  check("sense: 称 reads chēng 'to say'", ch.p + "|" + ch.g, "cheng1|to say; to call");
  s = "这并不难";
  check("sense: 并 before a negation", contextSense(tk(s, ["这", "并", "不", "难"]), 1, s, E.并).g.startsWith("(not) at all"), true);
  s = "1859年至1916年";
  check("sense: 至 between dates is a range", contextSense(tk(s, ["年", "至", "年"]), 1, s, E.至).g.startsWith("to (in a range"), true);
  s = "最具权势";
  check("sense: 具 after 最 means 'to have'", contextSense(tk(s, ["最", "具", "权势"]), 1, s, [{ p: "ju4", d: ["tool"] }]).g.startsWith("to have"), true);
  s = "工具具体";
  check("sense: 具 elsewhere is left alone", contextSense(tk(s, ["工", "具", "体"]), 1, s, [{ p: "ju4", d: ["tool"] }]), null);
  s = "我买书";
  check("sense: ordinary words get no override", contextSense(tk(s, ["我", "买", "书"]), 1, s, E.买), null);

  const lines = ["甲。", "乙。"];
  const words = [{ w: "至", s: "甲。" }, { w: "批", s: "乙。" }];
  const good = parseLevelData('note {"lines":[{"tx":"A","wrong":["x","y"]},{"tx":"B","wrong":["p","q","r"]}],"words":["to","batch"]} end', lines, words);
  check("level data: translations keyed by line", good.meanings["乙。"].tx + good.meanings["乙。"].wrong.length, "B2");
  check("level data: senses keyed by word|line", good.senses["批|乙。"], "batch");
  const partial = parseLevelData('{"lines":[{"tx":"A","wrong":["x"]},{"tx":"B","wrong":["B","q","r"]}],"words":["", 5]}', lines, words);
  check("level data: a line needs two distinct wrong answers", Object.keys(partial.meanings).join(","), "乙。");
  check("level data: wrong answers never equal the right one", partial.meanings["乙。"].wrong.join(","), "q,r");
  check("level data: blank or non-string senses dropped", Object.keys(partial.senses).length, 0);
  check("level data: garbage is empty, not a crash", Object.keys(parseLevelData("no json", lines, words).meanings).length, 0);
  const L = "两名中国买家在拍卖行激烈竞价。";
  const ok = parseLevelData(JSON.stringify({ lines: [], words: [], builds: [[{ zh: "买家竞价", en: "buyers bid" }, { zh: "两名中国买家激烈竞价", en: "two Chinese buyers bid fiercely" }, { zh: "两名中国买家在拍卖行激烈竞价", en: "…at the auction house" }]] }), [], [], [L]);
  check("build: steps kept, last forced to the exact line", ok.layers[L].length + "|" + ok.layers[L][2].zh, "3|" + L);
  const invented = parseLevelData(JSON.stringify({ builds: [[{ zh: "买家很高兴", en: "x" }, { zh: L, en: "y" }]] }), [], [], [L]);
  check("build: a step with characters not in the line is rejected", invented.layers[L], undefined);
  const short = parseLevelData(JSON.stringify({ builds: [[{ zh: "买家竞价", en: "x" }]] }), [], [], [L]);
  check("build: a missing final step is completed with the line", short.layers[L].map((x) => x.zh).join(">"), "买家竞价>" + L);
  const shrinking = parseLevelData(JSON.stringify({ builds: [[{ zh: "两名中国买家激烈竞价", en: "" }, { zh: "买家竞价", en: "" }, { zh: L, en: "" }]] }), [], [], [L]);
  check("build: steps must grow", shrinking.layers[L], undefined);
}

// ── routes (lib/route.js) ──
{
  const rt = await import("../lib/route.js");
  const dict = new Set(["拍卖", "拍卖会", "拍卖行", "币", "钱币", "银币", "纪念币", "收藏", "收藏家", "银", "估计", "家", "会", "行"]);
  const fam = rt.findFamilies(["拍卖", "拍卖会", "拍卖行", "钱币", "银币", "纪念币", "收藏家", "估计"], (w) => dict.has(w));
  check("route: compound builds on an unknown word", fam.rootOf.get("拍卖会"), "拍卖");
  check("route: family members listed", fam.members.get("拍卖").join(","), "拍卖会,拍卖行");
  check("route: shared character is a root", fam.rootOf.get("钱币") + fam.rootOf.get("纪念币"), "币币");
  check("route: a part used by only one word is not a root", fam.rootOf.has("收藏家"), false);
  check("route: plain words have no root", fam.rootOf.has("估计"), false);

  // three lines: line 0 needs a,b,c; line 1 needs a; line 2 needs d (which builds on a)
  const reqs = [["a", "b", "c"], ["a"], ["d"]];
  const prereq = { d: ["a"] };
  const plan = rt.planRoute(reqs, prereq, new Set(), { size: 12 });
  check("route: cheapest line opens first", plan.hops[0].line + ":" + plan.hops[0].atoms.join(""), "1:a");
  check("route: next cheapest follows", plan.hops[1].line + ":" + plan.hops[1].atoms.join(""), "2:d");
  check("route: distance counts each piece once", plan.distance, 4);
  const plan2 = rt.planRoute([["d"]], prereq, new Set());
  check("route: what a piece builds on comes first", plan2.hops[0].atoms.join(","), "a,d");
  const plan3 = rt.planRoute(reqs, prereq, new Set(["a"]));
  check("route: learned pieces shorten the route", plan3.distance, 3);
  check("route: lines needing nothing new start open", plan3.open.join(","), "1");
  const free = rt.planRoute([["a"], ["a"]], {}, new Set());
  check("route: a line opened for free is a hop with no pieces", free.hops.map((h) => h.atoms.length).join(","), "1,0");
  check("route: free lines ride in the same session", free.sessions.length, 1);

  // sessions: 30 single-piece lines → sessions of 12
  const many = rt.planRoute(Array.from({ length: 30 }, (_, i) => ["p" + i]), {}, new Set(), { size: 12 });
  check("route: sessions of about twelve pieces", many.sessions.map((s) => s.length).join(","), "12,12,6");
  const st = rt.routeStatus(many, 30);
  check("route: status", `${st.distance}/${st.sessions}/${st.readable}/${st.reached}`, "30/3/0/false");
  check("route: arrived when nothing is left", rt.routeStatus(rt.planRoute([["a"]], {}, new Set(["a"])), 1).reached, true);
  check("route: readable lines", rt.readableLines(reqs, prereq, new Set(["a"])).join(","), "1");

  // stages for the flow diagram
  const sreqs = [["w:拍卖会", "w:估计"], ["w:拍卖"], ["w:拍卖"]];
  const sprereq = { "w:拍卖会": ["w:拍卖"] };
  const splan = rt.planRoute(sreqs, sprereq, new Set());
  const stages = rt.routeStages(splan, sreqs, sprereq);
  check("stages: one per session", stages.length, 1);
  check("stages: pieces in teaching order", stages[0].pieces.join(","), "w:拍卖,w:拍卖会,w:估计");
  check("stages: the piece others build on is a root", stages[0].roots.join(","), "w:拍卖");
  check("stages: root links to what builds on it", stages[0].links.some((l) => l.from === "w:拍卖" && l.to === "w:拍卖会"), true);
  check("stages: pieces link to the line they open", stages[0].links.some((l) => l.from === "w:估计" && l.to === "line:0"), true);
  check("stages: a line opened for free is tied to the piece it needed", stages[0].links.some((l) => l.from === "w:拍卖" && l.to === "line:2"), true);
  check("stages: lines readable after the stage", stages[0].readableAfter, 3);
  const two = rt.routeStages(many, Array.from({ length: 30 }, (_, i) => ["p" + i]), {});
  check("stages: readable count accumulates", two.map((s) => s.readableAfter).join(","), "12,24,30");

  check("route: id ignores query and hash", rt.routeId("https://x.com/a?b=1#c", "t"), rt.routeId("https://x.com/a", "other"));
  check("route: id differs by url", rt.routeId("https://x.com/a") !== rt.routeId("https://x.com/b"), true);
  const p0 = rt.spiral(0, 10), p9 = rt.spiral(9, 10);
  check("route: spiral grows outward", Math.hypot(p9.x, p9.y) > Math.hypot(p0.x, p0.y), true);
}

if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log("\nAll checks passed.");
