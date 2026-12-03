import { isDue } from "./lib/fsrs.js";

const SITES = [
  { n: "Chinese Reading Practice", d: "Short graded texts with notes", u: "https://chinesereadingpractice.com/", lvl: "easy" },
  { n: "Mandarin Bean", d: "Graded lessons with audio", u: "https://mandarinbean.com/", lvl: "easy" },
  { n: "HSK Reading", d: "Practice texts sorted by HSK level", u: "https://hskreading.com/", lvl: "easy" },
  { n: "The Chairman's Bao archive", d: "Graded news articles", u: "https://www.thechairmansbao.com/blog/", lvl: "mid" },
  { n: "知乎日报", d: "Zhihu Daily — curated Q&A highlights", u: "https://daily.zhihu.com/", lvl: "mid" },
  { n: "故事FM", d: "Real people's stories (with transcripts)", u: "https://storyfm.cn/", lvl: "mid" },
  { n: "少数派", d: "Tech & productivity writing, clean prose", u: "https://sspai.com/", lvl: "mid" },
  { n: "知乎", d: "Q&A on everything — native level", u: "https://www.zhihu.com/explore", lvl: "hard" },
  { n: "澎湃新闻", d: "The Paper — serious news", u: "https://www.thepaper.cn/", lvl: "hard" },
  { n: "BBC News 中文", d: "World news in simplified Chinese", u: "https://www.bbc.com/zhongwen/simp", lvl: "hard" },
  { n: "维基百科", d: "Chinese Wikipedia — pick any topic", u: "https://zh.wikipedia.org/", lvl: "hard" },
  { n: "36氪", d: "Startup & tech news", u: "https://36kr.com/", lvl: "hard" },
];

const $ = (id) => document.getElementById(id);
const DAY = 86400000;
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

async function init() {
  const hour = new Date().getHours();
  $("greet").textContent =
    hour < 6 ? "夜深了…" : hour < 12 ? "早上好！" : hour < 18 ? "下午好！" : "晚上好！";
  $("date").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const { vocab = {}, grammar = {}, lines = {}, reviewLog = [], hskLevel = 0 } =
    await chrome.storage.local.get(["vocab", "grammar", "lines", "reviewLog", "hskLevel"]);
  const now = Date.now();
  const due =
    Object.values(vocab).filter((w) => isDue(w.card, now)).length +
    Object.values(grammar).filter((g) => isDue(g.card, now)).length +
    Object.values(lines).filter((l) => isDue(l.card, now)).length;
  $("due").textContent = String(due);
  if (due === 0) $("reviewCta").classList.remove("primary");

  const days = new Set(reviewLog.map((r) => dayKey(r.t)));
  let streak = 0;
  for (let i = 0; ; i++) {
    if (days.has(dayKey(now - i * DAY))) streak++;
    else if (i === 0) continue;
    else break;
  }
  $("streak").textContent = String(streak);

  // Order sites so the band nearest the user's level comes first.
  const band = hskLevel >= 5 ? "hard" : hskLevel >= 3 ? "mid" : "easy";
  const order = { [band]: 0, mid: 1, easy: 2, hard: 2 };
  const sites = [...SITES].sort(
    (a, b) => (order[a.lvl] ?? 1) - (order[b.lvl] ?? 1)
  );
  $("sites").innerHTML = sites
    .map(
      (s) => `<a class="site" href="${s.u}">
        <span class="lvl lvl-${s.lvl}">${s.lvl === "easy" ? "learner" : s.lvl === "mid" ? "intermediate" : "native"}</span>
        <div class="n">${s.n}</div><div class="d">${s.d}</div></a>`
    )
    .join("");
}

init();
