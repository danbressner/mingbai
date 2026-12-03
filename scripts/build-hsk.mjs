// Build data/hsk.json (word -> HSK 3.0 level) from the Pleco-derived
// wordlist at data/hsk30-wordlist.txt (MIT, github.com/elkmovie/hsk30).
// Levels 1-6 are the numbered bands; 7 stands for the combined 7-9 band.
// Run: node scripts/build-hsk.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const text = readFileSync(join(root, "data", "hsk30-wordlist.txt"), "utf8");

const LEVEL_HEADERS = {
  "一级词汇表": 1,
  "二级词汇表": 2,
  "三级词汇表": 3,
  "四级词汇表": 4,
  "五级词汇表": 5,
  "六级词汇表": 6,
  "七一九级词汇表": 7,
};

const map = {};
let level = 0;
for (const raw of text.split("\n")) {
  const line = raw.trim();
  if (!line || line.startsWith("#")) continue;
  if (LEVEL_HEADERS[line]) {
    level = LEVEL_HEADERS[line];
    continue;
  }
  if (!level) continue;
  const m = /^\d+\s+(.+)$/.exec(line);
  if (!m) continue;
  // Strip annotations like 白（形）; register variants split by ｜ (e.g. 爸爸｜爸).
  const word = m[1].replace(/（[^）]*）/g, "").trim();
  for (const variant of word.split("｜")) {
    const w = variant.trim();
    // Keep the lowest (easiest) level if a word appears in multiple bands.
    if (w && !(w in map)) map[w] = level;
  }
}

writeFileSync(join(root, "data", "hsk.json"), JSON.stringify(map));
const counts = {};
for (const lvl of Object.values(map)) counts[lvl] = (counts[lvl] || 0) + 1;
console.log(`wrote data/hsk.json: ${Object.keys(map).length} words`, counts);
