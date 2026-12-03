// Pure logic for Study mode: turning an article into levels of drills.
// No chrome.* or DOM here, so all of it is unit-testable.

const HAN = /[㐀-鿿]/g;
const PUNCT_ONLY = /^[\s\p{P}\p{S}]+$/u;
const CLAUSE_END = /[，,、：:；;。！？!?]$/;
const TERMINAL = /[。！？!?；;…]+[」』”’）)]*$/;

function hanCount(s) {
  return (s.match(HAN) || []).length;
}

/**
 * Split article text into study-sized lines: sentences of 6+ Han characters,
 * with long ones broken at commas so no line exceeds maxLen.
 */
export function splitSentences(text, maxLen = 38) {
  const out = [];
  const seen = new Set();
  for (const para of String(text || "").split(/\n+/)) {
    const parts = para.match(/[^。！？!?；;]+[。！？!?；;]*[」』”’）)]*/g) || [];
    for (let s of parts) {
      s = s.trim();
      if (hanCount(s) < 6) continue;
      for (const piece of s.length > maxLen ? splitLong(s, maxLen) : [s]) {
        if (hanCount(piece) < 4 || seen.has(piece)) continue;
        seen.add(piece);
        out.push(piece);
      }
    }
  }
  return out;
}

// Break an over-long sentence at commas into pieces of at most maxLen.
function splitLong(s, maxLen) {
  const clauses = s.match(/[^，,、：:]+[，,、：:]?/g) || [s];
  const out = [];
  let cur = "";
  for (const c of clauses) {
    if (cur && (cur + c).length > maxLen) {
      out.push(cur);
      cur = c;
    } else cur += c;
  }
  if (cur) out.push(cur);
  // a short tail reads better attached to the previous piece
  if (out.length > 1 && hanCount(out[out.length - 1]) < 6)
    out.splice(out.length - 2, 2, out[out.length - 2] + out[out.length - 1]);
  return out;
}

/** Index ranges for levels of `size` lines; a tiny last level is merged. */
export function buildLevels(n, size = 4) {
  const levels = [];
  for (let i = 0; i < n; i += size)
    levels.push(Array.from({ length: Math.min(size, n - i) }, (_, k) => i + k));
  if (levels.length > 1 && levels[levels.length - 1].length < 3)
    levels[levels.length - 2].push(...levels.pop());
  return levels;
}

export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Greedy longest-match segmentation sometimes swallows the first character of
 * the next word (在位|于 for 在|位于). When a multi-character token is followed
 * by a single character, and moving the boundary one character left yields
 * two dictionary words of which the second is clearly more common than the
 * original token, re-split. `has(word)` → in dictionary; `rank(word)` →
 * frequency rank or null.
 */
export function resegment(tokens, has, rank) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (
      b &&
      a.word.length >= 2 &&
      b.word.length === 1 &&
      b.start === a.start + a.word.length
    ) {
      const head = a.word.slice(0, -1);
      const tail = a.word.slice(-1) + b.word;
      const rTail = rank(tail);
      const rA = rank(a.word);
      if (has(head) && has(tail) && rTail != null && (rA == null || rTail * 4 < rA)) {
        out.push({ start: a.start, word: head }, { start: a.start + head.length, word: tail });
        i++;
        continue;
      }
    }
    out.push(a);
  }
  return out;
}

// Characters that carry sound, not meaning, in transliterated foreign names.
const TRANSLIT = new Set(
  "阿艾安奥巴贝比彼波博布查达戴丹德迪蒂丁杜顿多厄尔恩法凡菲费芬弗福盖甘戈格根古哈海汉赫亨胡华霍基吉加杰金卡凯坎考科克肯库夸拉莱兰劳勒雷里利莉丽林琳卢鲁路伦罗洛马玛迈麦曼梅门蒙米密明莫姆穆娜纳南内尼妮宁纽努诺欧帕派潘佩皮普奇乔切琼丘萨塞赛桑瑟森沙莎山舍申圣施史舒斯思丝司苏索塔泰坦汤唐陶特腾提田廷图托瓦万威韦维温文沃乌吴西希锡夏肖谢辛休雅亚扬耶伊因英尤于约赞泽扎詹珍朱卓兹彭".split(
    ""
  )
);

/**
 * Token indexes that belong to a transliterated foreign name: runs of two or
 * more adjacent single-character tokens drawn from the transliteration set
 * (彭|斯|赫|斯|特, 肯|特). Returns a Set of indexes into `tokens`.
 */
export function translitRuns(tokens) {
  const out = new Set();
  let run = [];
  const flush = () => {
    if (run.length >= 2) run.forEach((i) => out.add(i));
    run = [];
  };
  tokens.forEach((t, i) => {
    const prev = tokens[i - 1];
    const adjacent = prev && prev.start + prev.word.length === t.start;
    if (t.word.length === 1 && TRANSLIT.has(t.word)) {
      if (run.length && !adjacent) flush();
      run.push(i);
    } else flush();
  });
  flush();
  return out;
}

const FALLBACK_GLOSS = ["to rest", "river", "suddenly", "expensive", "to borrow", "window"];
const FALLBACK_HANZI = ["窗户", "突然", "河流", "休息", "便宜", "借"];

function pickDistinct(pool, exclude, n, rnd) {
  const out = [];
  for (const c of shuffle(pool, rnd)) {
    if (exclude.has(c) || out.includes(c)) continue;
    out.push(c);
    if (out.length === n) break;
  }
  return out;
}

const isVerbGloss = (g) => /^to /.test(g);

/**
 * Multiple-choice drill for one word. `kind` is "meaning" (hanzi → gloss) or
 * "reverse" (gloss → hanzi). Distractors come from the article's other words,
 * preferring ones that look alike in kind (verb glosses with verb glosses,
 * same-length words) so the answer can't be found by elimination.
 */
export function wordDrill(word, pool, kind = "meaning", rnd = Math.random) {
  const key = kind === "meaning" ? "g" : "w";
  const correct = word[key];
  const others = [];
  const seen = new Set([word.w]);
  for (const p of pool) {
    if (seen.has(p.w) || p.g === word.g) continue;
    seen.add(p.w);
    others.push(p);
  }
  const alike = others.filter((p) =>
    kind === "meaning" ? isVerbGloss(p.g) === isVerbGloss(word.g) : p.w.length === word.w.length
  );
  let wrong = pickDistinct(alike.map((p) => p[key]), new Set([correct]), 3, rnd);
  if (wrong.length < 3)
    wrong = wrong.concat(
      pickDistinct(others.map((p) => p[key]), new Set([correct, ...wrong]), 3 - wrong.length, rnd)
    );
  if (wrong.length < 3) {
    const fb = kind === "meaning" ? FALLBACK_GLOSS : FALLBACK_HANZI;
    wrong = wrong.concat(pickDistinct(fb, new Set([correct, ...wrong]), 3 - wrong.length, rnd));
  }
  const options = shuffle([correct, ...wrong], rnd);
  return { kind, w: word.w, p: word.p, g: word.g, options, answer: options.indexOf(correct) };
}

/**
 * Cut a sentence into tiles for the rebuild drill. Tokens are dictionary
 * segments [{w, start, name?}]. Rules: whole words only; a name (several
 * `name` tokens in a row, plus a following parenthetical like （Kent）) is one
 * tile; numbers ride on the word after them; commas ride on the tile before
 * them; the sentence-final punctuation is dropped so it can't give the last
 * tile away. Tiles hold about `budget` characters (1 = one word per tile),
 * growing until at most `max` tiles remain.
 */
export function tileChunks(sentence, tokens, max = 8, budget = 4) {
  const units = []; // { text, solo } — solo units are never merged with others
  let pendingPrefix = "";
  let pos = 0;
  const pushGap = (gap) => {
    if (!gap) return;
    if (/^[（(]/.test(gap) && units.length) {
      // a parenthetical gloss belongs to what it follows
      const close = gap.search(/[）)]/);
      const paren = close === -1 ? gap : gap.slice(0, close + 1);
      // The gloss covers the whole name before it: 肯特|郡（Kent） and
      // 汉森|拍卖|行（Hansons Auctioneers） each become one tile.
      for (let pulls = 0; pulls < 2 && units.length >= 2; pulls++) {
        const last = units[units.length - 1];
        const prev = units[units.length - 2];
        if (!(prev.solo || last.text.length <= 1) || (prev.text + last.text).length > 7) break;
        units.pop();
        prev.text += last.text;
      }
      units[units.length - 1].text += paren;
      units[units.length - 1].solo = true;
      return pushGap(gap.slice(paren.length));
    }
    if (PUNCT_ONLY.test(gap)) {
      if (units.length) units[units.length - 1].text += gap.replace(/\s+/g, "");
      return;
    }
    // digits / Latin: lead-in punctuation stays behind, the rest prefixes the next word
    const m = /^([\s\p{P}\p{S}]*)(.*?)([\s\p{P}\p{S}]*)$/u.exec(gap);
    if (m[1] && units.length) units[units.length - 1].text += m[1].replace(/\s+/g, "");
    if (m[3]) units.push({ text: m[2] + m[3].replace(/\s+/g, ""), solo: false });
    else pendingPrefix += m[2];
  };
  tokens.forEach((t, i) => {
    if (t.start > pos) pushGap(sentence.slice(pos, t.start));
    const prev = tokens[i - 1];
    const last = units[units.length - 1];
    if (t.name && prev && prev.name && prev.start + prev.w.length === t.start && last && !pendingPrefix)
      last.text += t.w;
    else {
      units.push({ text: pendingPrefix + t.w, solo: Boolean(t.name) });
      pendingPrefix = "";
    }
    pos = t.start + t.w.length;
  });
  pushGap(sentence.slice(pos));
  if (pendingPrefix) units.push({ text: pendingPrefix, solo: false });
  if (units.length) units[units.length - 1].text = units[units.length - 1].text.replace(TERMINAL, "");

  const group = (budget) => {
    const out = [];
    let cur = "";
    for (const u of units) {
      if (!u.text) continue;
      if (u.solo) {
        if (cur) out.push(cur);
        out.push(u.text);
        cur = "";
        continue;
      }
      if (cur && (cur.length + u.text.length > budget || CLAUSE_END.test(cur))) {
        out.push(cur);
        cur = "";
      }
      cur += u.text;
    }
    if (cur) out.push(cur);
    return out;
  };
  let tiles = group(budget);
  for (let b = budget + 1; tiles.length > max && b < 40; b++) tiles = group(b);
  return tiles;
}

/** True when the picked tiles spell the same string as the original order. */
export function checkOrder(original, picked) {
  return original.join("") === picked.join("");
}

const SINGLE_POOL = ["了", "过", "着", "的", "得", "地", "把", "被", "就", "才", "也", "都"];
const MULTI_POOL = ["因为", "所以", "虽然", "但是", "如果", "不但", "而且", "只要", "除了", "为了"];

/**
 * Fill-the-blank on a detected grammar cue. `pointOpts` are the detector's
 * confusable options when it has them. When `tokens` is given, the cue must
 * line up with whole words (blanking 最 out of 最终 teaches nothing). Returns
 * null when there is no usable cue.
 */
export function grammarCloze(sentence, g, pointOpts = null, rnd = Math.random, tokens = null) {
  const cue = g.cue || (g.cues || [])[0];
  if (!cue || !cue.len) return null;
  const answer = sentence.slice(cue.index, cue.index + cue.len);
  if (!answer) return null;
  if (tokens) {
    const end = cue.index + cue.len;
    const cuts = tokens.some((t) => {
      const tEnd = t.start + t.w.length;
      return (t.start < cue.index && tEnd > cue.index) || (t.start < end && tEnd > end);
    });
    if (cuts) return null;
  }
  let options;
  if (pointOpts && pointOpts.includes(answer)) options = pointOpts.slice(0, 4);
  else {
    const pool = answer.length === 1 ? SINGLE_POOL : MULTI_POOL;
    options = [answer, ...pickDistinct(pool, new Set([answer]), 3, rnd)];
  }
  options = shuffle(options, rnd);
  return {
    id: g.id,
    name: g.name,
    expl: g.expl || "",
    before: sentence.slice(0, cue.index),
    after: sentence.slice(cue.index + cue.len),
    answer,
    options,
    answerIndex: options.indexOf(answer),
  };
}

/**
 * The words a level drills: its unknown words, most common first (by
 * frequency rank `f`; unranked words last), capped, then put back in reading
 * order so the drills follow the text. Each carries `si`, the index of the
 * line it first appears in.
 */
export function levelWords(sentences, idxs, cap = 6) {
  const seen = new Set();
  const all = [];
  for (const i of idxs)
    for (const t of sentences[i].tokens)
      if (t.unk && !seen.has(t.w)) {
        seen.add(t.w);
        all.push({ t: { ...t, si: i }, order: all.length });
      }
  return all
    .slice()
    .sort((a, b) => (a.t.f ?? 1e9) - (b.t.f ?? 1e9) || a.order - b.order)
    .slice(0, cap)
    .sort((a, b) => a.order - b.order)
    .map((x) => x.t);
}

/**
 * Put a missed step back into the queue at least `gap` steps away. With too
 * little left in the queue to space it, it goes to `carry`, which the caller
 * feeds into the next round.
 */
export function requeue(queue, carry, step, gap = 3) {
  if (queue.length >= gap) queue.splice(gap, 0, step);
  else carry.push(step);
}

/** Rough minutes for a number of steps (about 9 seconds each). */
export function estimateMinutes(steps) {
  return Math.max(1, Math.round((steps * 9) / 60));
}

const stripPunct = (s) => s.replace(/[\s\p{P}\p{S}]/gu, "");

/**
 * Tiles for one step of a sentence build-up, taken from the full line's own
 * tiles so that every step is cut the same way (a piece built in one step is
 * the same piece in the next). `lineTiles` are the full line's tiles in
 * order; `zh` is the step's text, made of words from the line in order.
 * Text that matches no tile (rare) becomes single-character tiles.
 */
export function layerTiles(lineTiles, zh) {
  const text = stripPunct(zh);
  const out = [];
  let pos = 0;
  let from = 0;
  while (pos < text.length) {
    let hit = -1;
    for (let k = from; k < lineTiles.length; k++) {
      const t = stripPunct(lineTiles[k]);
      if (t && text.startsWith(t, pos)) {
        hit = k;
        break;
      }
    }
    if (hit === -1) {
      out.push(text[pos]);
      pos++;
    } else {
      out.push(stripPunct(lineTiles[hit]));
      pos += stripPunct(lineTiles[hit]).length;
      from = hit + 1;
    }
  }
  return out;
}

/**
 * Which tiles of a build-up step are new. `prev` and `cur` are tile arrays;
 * comparison ignores punctuation. Returns [{ t, isNew }] for `cur`, or null
 * when `prev` is not contained in `cur` in order (the step can't be shown as
 * "add to what you built").
 */
export function layerDiff(prev, cur) {
  let j = 0;
  const out = cur.map((t) => {
    if (j < prev.length && stripPunct(prev[j]) === stripPunct(t)) {
      j++;
      return { t, isNew: false };
    }
    return { t, isNew: true };
  });
  return j === prev.length ? out : null;
}

/** True when two tile sequences spell the same text, ignoring punctuation. */
export function sameText(a, b) {
  return stripPunct(a.join("")) === stripPunct(b.join(""));
}
