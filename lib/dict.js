// Pure dictionary utilities shared by the service worker and Node tests.

// Parse CC-CEDICT text into a Map keyed by both simplified and traditional
// forms. Each value is an array of entries { t, s, p, d }.
export function parseCedict(text) {
  const entries = new Map();
  let maxLen = 1;
  const lineRe = /^(\S+)\s(\S+)\s\[([^\]]*)\]\s\/(.+)\/\s*$/;
  for (const line of text.split("\n")) {
    if (!line || line[0] === "#") continue;
    const m = lineRe.exec(line);
    if (!m) continue;
    const [, trad, simp, pinyin, defs] = m;
    const entry = { t: trad, s: simp, p: pinyin, d: defs.split("/") };
    addKey(entries, simp, entry);
    if (trad !== simp) addKey(entries, trad, entry);
    if (simp.length > maxLen) maxLen = simp.length;
  }
  return { entries, maxLen: Math.min(maxLen, 12) };
}

function addKey(map, key, entry) {
  const arr = map.get(key);
  if (arr) arr.push(entry);
  else map.set(key, [entry]);
}

const TONE_MARKS = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  "ü": ["ǖ", "ǘ", "ǚ", "ǜ"],
};

// Convert CC-CEDICT numbered pinyin ("Zhong1 guo2", "lu:4 se4") to tone marks.
export function numberedToMarks(pinyin) {
  return pinyin
    .split(/\s+/)
    .map(convertSyllable)
    .join(" ");
}

function convertSyllable(syl) {
  const m = /^([A-Za-zÜü:]+)([1-5])$/.exec(syl);
  if (!m) return syl.replace(/u:/g, "ü").replace(/U:/g, "Ü");
  let base = m[1]
    .replace(/u:/g, "ü")
    .replace(/U:/g, "Ü")
    .replace(/v/g, "ü")
    .replace(/V/g, "Ü");
  const tone = Number(m[2]);
  if (tone === 5) return base;

  const lower = base.toLowerCase();
  let idx = -1;
  if (lower.includes("a")) idx = lower.indexOf("a");
  else if (lower.includes("e")) idx = lower.indexOf("e");
  else if (lower.includes("ou")) idx = lower.indexOf("o");
  else {
    for (let i = lower.length - 1; i >= 0; i--) {
      if ("iouü".includes(lower[i])) {
        idx = i;
        break;
      }
    }
  }
  if (idx === -1) return base;

  const ch = base[idx];
  const isUpper = ch !== ch.toLowerCase();
  const marked = TONE_MARKS[ch.toLowerCase()][tone - 1];
  return (
    base.slice(0, idx) +
    (isUpper ? marked.toUpperCase() : marked) +
    base.slice(idx + 1)
  );
}

// Find dictionary matches in `text` for the character at index `cursor`.
// Primary result: the longest word that *covers* the cursor character, even
// when it starts before it (hovering 国 in 中国人 finds 中国人). Then shorter
// covering words as alternatives. Returns [{ start, word }] (≤ limit).
export function findMatches(entries, maxLen, text, cursor = 0, limit = 3) {
  let best = null;
  const minStart = Math.max(0, cursor - maxLen + 1);
  for (let start = minStart; start <= cursor; start++) {
    for (let len = Math.min(maxLen, text.length - start); len > cursor - start; len--) {
      if (entries.has(text.slice(start, start + len))) {
        if (!best || len > best.len) best = { start, len };
        break; // longest match at this start found
      }
    }
  }
  if (!best) return [];
  const out = [{ start: best.start, word: text.slice(best.start, best.start + best.len) }];
  for (let len = best.len - 1; len >= 1 && out.length < limit; len--) {
    for (
      let start = Math.max(0, cursor - len + 1);
      start <= cursor && out.length < limit;
      start++
    ) {
      if (start + len > text.length) continue;
      const sub = text.slice(start, start + len);
      if (!entries.has(sub) || out.some((r) => r.word === sub)) continue;
      out.push({ start, word: sub });
    }
  }
  return out;
}

// Greedy longest-match segmentation of a whole string into dictionary words.
// Returns [{ start, word }]; characters with no dictionary entry are skipped.
export function segment(entries, maxLen, text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    if (!isHanChar(text[i])) {
      i++;
      continue;
    }
    let len = Math.min(maxLen, text.length - i);
    for (; len >= 1; len--) {
      if (entries.has(text.slice(i, i + len))) break;
    }
    if (len >= 1) {
      tokens.push({ start: i, word: text.slice(i, i + len) });
      i += len;
    } else {
      i++;
    }
  }
  return tokens;
}

// Pick the best (entry, definition) pair for a short inline annotation.
// Definitions that are useless as glosses (cross-references, surnames, rare
// readings like 万[mo4] "used in 万俟") are deprioritized, as are entries
// whose pinyin starts uppercase (proper nouns / rare name readings), so 万
// glosses as "wàn · ten thousand" rather than "mò · used in 万俟".
// Returns { p, g, raw, skipped } — p is the pinyin of the CHOSEN entry.
const GLOSS_SKIP =
  /^(variant of |old variant of |used in |surname |CL:|see also |see [A-Z一-鿿]|abbr\. for |\(onom\.\)|\(archaic\)|classifier for )/;

export function bestSense(entriesArr, maxChars = 18) {
  let best = null;
  entriesArr.forEach((e, ei) => {
    const proper = /^[A-Z]/.test(e.p);
    e.d.forEach((def, di) => {
      const skipped = GLOSS_SKIP.test(def);
      const score = (skipped ? 4 : 0) + (proper ? 2 : 0) + (ei * 10 + di) * 0.001;
      if (!best || score < best.score) best = { e, def, score, skipped };
    });
  });
  if (!best) return null;
  return {
    p: best.e.p,
    g: shortenGloss(best.def, maxChars),
    raw: best.def,
    skipped: best.skipped,
  };
}

// Order a word's entries so common senses come first: entries whose pinyin
// starts uppercase (proper nouns / rare readings) or whose definitions are all
// cross-references sink to the bottom. 那 → nà "that" before Nā "surname".
export function sortEntries(entriesArr) {
  const score = (e) => {
    const allSkip = e.d.every((def) => GLOSS_SKIP.test(def));
    return (allSkip ? 2 : 0) + (/^[A-Z]/.test(e.p) ? 1 : 0);
  };
  return [...entriesArr].sort((a, b) => score(a) - score(b));
}

// bestSense, but when the only definitions are "variant of X" pointers,
// follow the pointer one hop and gloss the canonical word instead.
export function resolveSense(entries, entriesArr, maxChars = 18) {
  const sense = bestSense(entriesArr, maxChars);
  if (!sense || !sense.skipped) return sense;
  const m = /variant of ([^\s[]+)/.exec(sense.raw);
  if (m) {
    for (const form of m[1].split("|")) {
      const target = entries.get(form);
      if (target) {
        const resolved = bestSense(target, maxChars);
        if (resolved && !resolved.skipped) return { ...resolved, p: sense.p };
      }
    }
  }
  return sense;
}

function shortenGloss(s, n) {
  s = s.split(";")[0]; // first sense only: "to approve; to permit" → "to approve"
  const stripped = s.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (stripped) s = stripped;
  return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…";
}

// Likely personal-name spans: a single-char surname token followed by 1-2
// single-char tokens (or one rare 2-char token) whose combination is not
// itself a dictionary word. Returns a Set of token start offsets to skip
// when glossing (names gloss hilariously badly: 黄之锋-style names → "yellow / possessive
// particle / point of a spear").
const SURNAMES = new Set(
  "王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤".split("")
);

export function nameSpans(tokens, text, entries, hsk = {}) {
  const skip = new Set();
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.word.length !== 1 || !SURNAMES.has(t.word)) continue;
    const parts = [t];
    let end = t.start + 1;
    let j = k + 1;
    while (j < tokens.length && tokens[j].start === end && parts.length < 3) {
      const w = tokens[j];
      if (w.word.length === 1) {
        parts.push(w);
        end += 1;
        j++;
      } else if (w.word.length === 2 && parts.length === 1) {
        // surname + 2-char given name, only when the given name is a rare
        // word (no HSK level) and the 3-char combo isn't a dictionary word
        if (!(hsk[w.word] ?? null) && !entries.has(t.word + w.word)) {
          parts.push(w);
          end += 2;
          j++;
        }
        break;
      } else break;
    }
    if (parts.length >= 2 && !entries.has(text.slice(t.start, end))) {
      for (const p of parts) skip.add(p.start);
      k = j - 1;
    }
  }
  return skip;
}

// Meanings of common components/radicals, for decomposition display.
export const RADICAL_GLOSS = {
  讠: "speech", 氵: "water", 亻: "person", 扌: "hand", 口: "mouth", 心: "heart",
  忄: "heart", 日: "sun", 月: "moon", 女: "woman", 子: "child", 宀: "roof",
  广: "shelter", 木: "tree", 艹: "grass", 虫: "insect", 贝: "money", 钅: "metal",
  饣: "food", 纟: "thread", 土: "earth", 火: "fire", 灬: "fire", 王: "jade",
  目: "eye", 石: "stone", 禾: "grain", 衤: "clothing", 礻: "spirit", 疒: "sickness",
  雨: "rain", 页: "head", 走: "walk", 辶: "movement", 足: "foot", 车: "vehicle",
  马: "horse", 鸟: "bird", 鱼: "fish", 犭: "animal", 门: "door", 人: "person",
  刀: "knife", 刂: "knife", 力: "strength", 又: "hand", 大: "big", 小: "small",
  山: "mountain", 巾: "cloth", 弓: "bow", 彳: "step", 手: "hand", 攵: "action",
  斤: "axe", 方: "direction", 欠: "lack", 止: "stop", 父: "father", 牛: "cow",
  田: "field", 白: "white", 皮: "skin", 米: "rice", 耳: "ear", 自: "self",
  舟: "boat", 言: "speech", 身: "body", 金: "metal", 隹: "bird", 革: "leather",
  骨: "bone", 食: "food", 鬼: "ghost", 羊: "sheep", 老: "old", 肉: "meat",
  见: "see", 西: "west", 酉: "wine", 里: "village", 青: "green", 水: "water",
  天: "sky", 立: "stand", 工: "work", 一: "one", 十: "ten",
};

// Human-readable component string from an IDS decomposition:
// "⿰讠人" → "讠 speech + 人 person". IDS operators (U+2FF0–U+2FFB) are layout
// markers, not components.
export function partsLabel(decomp, selfChar = "") {
  if (!decomp) return "";
  const comps = [...decomp].filter((ch) => {
    const code = ch.codePointAt(0);
    return !(code >= 0x2ff0 && code <= 0x2ffb) && ch !== selfChar && isHanChar(ch);
  });
  if (!comps.length) return "";
  return comps
    .map((ch) => (RADICAL_GLOSS[ch] ? `${ch} ${RADICAL_GLOSS[ch]}` : ch))
    .join(" + ");
}

// Character network: for each character of `word`, its own meaning plus other
// words in the user's vocabulary that share it — how Chinese vocab compounds.
export function charNetwork(entries, vocab, word) {
  const out = [];
  const seen = new Set();
  for (const ch of word) {
    if (seen.has(ch) || !isHanChar(ch)) continue;
    seen.add(ch);
    const es = entries.get(ch);
    const sense = es ? bestSense(es, 22) : null;
    const related = Object.keys(vocab)
      .filter((w) => w !== word && w.includes(ch))
      .sort((a, b) => a.length - b.length)
      .slice(0, 3);
    if (sense || related.length)
      out.push({
        ch,
        p: sense ? sense.p : "",
        gloss: sense ? sense.g : "",
        related,
      });
  }
  return out;
}

// Tone numbers (1-5) per syllable from CC-CEDICT numbered pinyin.
export function tonesFromNumbered(pinyin) {
  return pinyin.split(/\s+/).map((syl) => {
    const m = /([1-5])$/.exec(syl);
    return m ? Number(m[1]) : 5;
  });
}

// True if the character is in the main CJK unified ideograph ranges.
export function isHanChar(ch) {
  if (!ch) return false;
  const code = ch.codePointAt(0);
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0xf900 && code <= 0xfaff)
  );
}
