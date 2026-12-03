// Picking a word's meaning from its context, without a model.
//
// A dictionary's first sense is often wrong for the sentence at hand, and the
// worst offenders are a small set of single-character function words that
// news prose uses constantly (至, 以, 于, 称 …) plus measure words (批, 枚).
// These rules cover those two groups; everything else falls back to the
// dictionary sense. Pure, so it is unit-testable.

const NUMERAL = /[0-9０-９一二两三四五六七八九十百千万亿几数半多]/;
const DETERMINER = /[这那每各某该此本首另]/;
const NEGATION = /[不没未非无]/;

// word → { p: numbered pinyin, g: default meaning, rules: [[test, meaning]] }
// A test gets { prevCh, nextCh, prev, next } (adjacent characters / tokens).
const FUNCTION_WORDS = {
  至: {
    p: "zhi4",
    g: "to; until",
    rules: [
      [
        (c) => (NUMERAL.test(c.prevCh) || /[年月日时点岁%％]/.test(c.prevCh)) && NUMERAL.test(c.nextCh),
        "to (in a range: 100至200)",
      ],
    ],
  },
  以: {
    p: "yi3",
    g: "with; by means of",
    rules: [[(c) => NUMERAL.test(c.nextCh), "for; at (a price or amount)"]],
  },
  于: {
    p: "yu2",
    g: "in; at; to",
    rules: [[(c) => NUMERAL.test(c.nextCh), "in; on (a date)"]],
  },
  令: { p: "ling4", g: "to make; to cause" },
  称: { p: "cheng1", g: "to say; to call" },
  便: { p: "bian4", g: "then (formal 就)" },
  则: { p: "ze2", g: "then; whereas" },
  即: { p: "ji2", g: "namely; that is" },
  其: { p: "qi2", g: "its; their; his; her" },
  该: { p: "gai1", g: "this; the (one just mentioned)" },
  并: {
    p: "bing4",
    g: "and; also",
    rules: [[(c) => NEGATION.test(c.nextCh), "(not) at all: stresses the 不/没 after it"]],
  },
  而: { p: "er2", g: "and; but; while" },
  所: { p: "suo3", g: "that which (所 + verb)" },
  之: { p: "zhi1", g: "of (formal 的); it" },
  将: { p: "jiang1", g: "will; (formal 把)" },
  曾: { p: "ceng2", g: "once; previously" },
  及: { p: "ji2", g: "and; as well as" },
  与: { p: "yu3", g: "and; with" },
  为: { p: "wei2", g: "as; to be; for" },
  可: { p: "ke3", g: "can; may" },
  仅: { p: "jin3", g: "only" },
  均: { p: "jun1", g: "all; each" },
  已: { p: "yi3", g: "already" },
  未: { p: "wei4", g: "not yet; not" },
  此: { p: "ci3", g: "this" },
  亦: { p: "yi4", g: "also" },
  据: { p: "ju4", g: "according to" },
  由: { p: "you2", g: "by; from" },
  自: { p: "zi4", g: "from; since" },
  约: {
    p: "yue1",
    g: "about; approximately",
  },
  达: {
    p: "da2",
    g: "to reach",
    rules: [[(c) => NUMERAL.test(c.nextCh), "to reach (an amount)"]],
  },
  逾: { p: "yu2", g: "to exceed; more than" },
  // no default: elsewhere 具 is a noun or measure word and the dictionary is right
  具: { p: "ju4", g: null, rules: [[(c) => /[最更极颇很深]/.test(c.prevCh), "to have; to possess (最具 = the most …)"]] },
  余: {
    p: "yu2",
    g: "remaining; more than",
    rules: [[(c) => NUMERAL.test(c.prevCh), "more than; -odd (after a number)"]],
  },
};

function shorten(s, n) {
  s = s.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…";
}

/**
 * Meaning of token `i` in its sentence, or null when no rule applies.
 * `tokens` are [{ word, start }]; `entries` are the word's dictionary entries
 * [{ p, d: [defs] }]. Returns { g, p } (p is numbered pinyin, or null to keep
 * the dictionary's).
 */
export function contextSense(tokens, i, sentence, entries, maxChars = 44) {
  const t = tokens[i];
  if (!t) return null;
  const end = t.start + t.word.length;
  const prev = tokens[i - 1] && tokens[i - 1].start + tokens[i - 1].word.length === t.start ? tokens[i - 1] : null;
  const next = tokens[i + 1] && tokens[i + 1].start === end ? tokens[i + 1] : null;
  const ctx = {
    prevCh: sentence[t.start - 1] || "",
    nextCh: sentence[end] || "",
    prev,
    next,
  };

  // 1. Measure words: after a number or determiner, a word that can be a
  //    classifier is one (这批钱币, 12枚, 一场拍卖会).
  if (t.word.length === 1 && (NUMERAL.test(ctx.prevCh) || DETERMINER.test(ctx.prevCh))) {
    for (const e of entries || []) {
      const def = e.d.find((d) => /^classifier for /.test(d));
      if (def)
        return {
          g: shorten(`measure word for ${def.replace(/^classifier for /, "")}`, maxChars),
          p: e.p,
        };
    }
  }

  // 2. Function words with curated meanings.
  const fw = FUNCTION_WORDS[t.word];
  if (fw) {
    for (const [test, g] of fw.rules || []) if (test(ctx)) return { g, p: fw.p };
    if (fw.g) return { g: fw.g, p: fw.p };
  }
  return null;
}

/**
 * Parse the per-session model response: `lines` (translation + two wrong
 * ones), `words` (meaning in context) and `builds` (how a long line is built
 * up from its core), each in the order asked for.
 *
 * A build is 2–4 steps of { zh, en }. Every step must use only characters
 * from the line, and the last step is forced to be the complete line, so a
 * bad answer can never show the learner text that isn't in the article.
 *
 * Returns { meanings: {line: {tx, wrong}}, senses: {"word|line": meaning},
 * layers: {line: [{zh, en}]} }.
 */
export function parseLevelData(raw, lines, words, buildLines = []) {
  const meanings = {};
  const senses = {};
  const layers = {};
  if (typeof raw !== "string") return { meanings, senses, layers };
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a === -1 || b <= a) return { meanings, senses, layers };
  let obj;
  try {
    obj = JSON.parse(raw.slice(a, b + 1));
  } catch {
    return { meanings, senses, layers };
  }
  (lines || []).forEach((s, i) => {
    const m = (obj.lines || [])[i];
    if (!m || typeof m.tx !== "string" || !m.tx.trim() || !Array.isArray(m.wrong)) return;
    const wrong = [...new Set(m.wrong.filter((w) => typeof w === "string" && w.trim() && w !== m.tx))].slice(0, 2);
    if (wrong.length < 2) return;
    meanings[s] = { tx: m.tx.trim(), wrong };
  });
  (words || []).forEach((w, i) => {
    const g = (obj.words || [])[i];
    if (typeof g !== "string" || !g.trim()) return;
    senses[`${w.w}|${w.s}`] = g.trim().slice(0, 60);
  });
  const LOOSE = /[\s…，。、；：！？“”‘’（）().,;:!?-]/;
  (buildLines || []).forEach((line, i) => {
    const steps = (obj.builds || [])[i];
    if (!Array.isArray(steps)) return;
    const clean = [];
    for (const st of steps.slice(0, 4)) {
      if (!st || typeof st.zh !== "string" || !st.zh.trim()) return;
      const zh = st.zh.trim();
      if (![...zh].every((ch) => line.includes(ch) || LOOSE.test(ch))) return;
      clean.push({ zh, en: typeof st.en === "string" ? st.en.trim().slice(0, 160) : "" });
    }
    if (!clean.length) return;
    const strip = (x) => x.replace(/[\s。！？!?；;…]+$/g, "");
    if (strip(clean[clean.length - 1].zh) !== strip(line)) clean.push({ zh: line, en: "" });
    else clean[clean.length - 1].zh = line;
    if (clean.length < 2) return;
    // each step should add something
    for (let k = 1; k < clean.length; k++) if (clean[k].zh.length <= clean[k - 1].zh.length) return;
    layers[line] = clean.slice(-4);
  });
  return { meanings, senses, layers };
}
