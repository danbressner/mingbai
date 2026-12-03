// Dev seeding utility for demo captures and manual testing. Presets:
//   ?preset=full   rich data: vocab, due grammar cloze, logs, analyzer queue
//   ?preset=gloss  full + gloss mode on (HSK 3 level)
//   ?preset=zebra  full + zebra on, gloss off
//   ?preset=clean  wipe everything
const out = (t) => (document.getElementById("out").textContent = t);
const DAY = 86400000;
const now = Date.now();

const WORDS = [
  // word, trad, pinyin, tones, defs, hsk, freq-ish recency
  ["聊天", "聊天", "liáo tiān", [2, 1], ["to chat; to gossip"], 6],
  ["礼物", "禮物", "lǐ wù", [3, 4], ["gift; present"], 2],
  ["梦", "夢", "mèng", [4], ["dream"], 3],
  ["写信", "寫信", "xiě xìn", [3, 4], ["to write a letter"], 2],
  ["公园", "公園", "gōng yuán", [1, 2], ["park"], 1],
  ["咖啡", "咖啡", "kā fēi", [1, 1], ["coffee"], 1],
  ["天气", "天氣", "tiān qì", [1, 4], ["weather"], 1],
  ["散步", "散步", "sàn bù", [4, 4], ["to take a walk"], 3],
  ["认可", "認可", "rèn kě", [4, 3], ["to approve; approval"], 3],
  ["坚持", "堅持", "jiān chí", [1, 2], ["to persist; to persevere"], 4],
  ["探监", "探監", "tàn jiān", [4, 1], ["to visit a prisoner"], null],
  ["繁体", "繁體", "fán tǐ", [2, 3], ["traditional (characters)"], null],
];

function makeVocab() {
  const vocab = {};
  WORDS.forEach(([w, t, p, tones, d, hsk], i) => {
    vocab[w] = {
      word: w, t, s: w, p, tones, d, hsk,
      added: now - (20 - i) * DAY,
      // mature cards, none due today (so the review shot opens on grammar)
      card: {
        stability: 12 + i * 3, difficulty: 5, reps: 4 + (i % 5), lapses: i % 2,
        state: "review", last: now - 2 * DAY, due: now + (2 + i) * DAY,
      },
    };
  });
  return vocab;
}

function makeGrammar() {
  const s1 = "醒来以后，小王写信给朋友，说会把这个梦当作一份礼物。";
  return {
    ba: {
      added: now - 6 * DAY,
      card: { stability: 2, difficulty: 6, reps: 2, lapses: 0, state: "review", last: now - 3 * DAY, due: now - 1 * DAY },
      examples: [
        { s: s1, cue: { index: s1.indexOf("把"), len: 1, text: "把" }, pi: { q: "In this 把 sentence, what gets acted on?", options: ["这个梦", "小王"], correct: "这个梦" } },
        { s: "请把手机放在桌子上。", cue: { index: 1, len: 1, text: "把" }, pi: { q: "In this 把 sentence, what gets acted on?", options: ["手机", "桌子"], correct: "手机" } },
      ],
    },
    "suiran-danshi": {
      added: now - 4 * DAY,
      card: null, // new → due
      examples: [{ s: "虽然很累，但是他还在工作。", cue: { index: 0, len: 2, text: "虽然" } }],
    },
  };
}

function makeLogs() {
  const reviewLog = [];
  const compLog = [];
  const readLog = {};
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now - i * DAY);
    const key = day.toISOString().slice(0, 10);
    const n = 6 + Math.round(10 * Math.abs(Math.sin(i * 1.7)));
    for (let k = 0; k < n; k++)
      reviewLog.push({ t: now - i * DAY + k * 60000, kind: k % 4 ? "word" : "grammar", g: k % 5 ? 3 : 1 });
    readLog[key] = 800 + Math.round(2400 * Math.abs(Math.sin(i * 1.3)));
    compLog.push({ t: now - i * DAY, coverage: 0.71 + (13 - i) * 0.014 + (i % 3) * 0.008, words: 900, host: "example.com", passive: true });
  }
  return { reviewLog, compLog, readLog, detStats: { seen: 180, hit: 117 } };
}

const STUDY_ARTICLE = `重庆是一座建在山上的城市，两条大江在这里汇合。
到了晚上，江边的高楼都亮起来，整个城市像一片灯的海洋。
很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。
虽然夏天非常热，但是街上的人还是很多。
本地人把火锅当作生活的一部分，朋友见面常常去吃火锅。
火锅越辣越受欢迎，不过第一次吃的人最好点微辣。
吃完以后，大家沿着江边散步，一边走一边聊天。
老人们坐在茶馆里喝茶下棋，孩子们在广场上跑来跑去。
这座城市的交通很特别，轻轨甚至从居民楼里穿过去。
如果你没去过重庆，一定要找机会去看看。
我去过三次，每次都发现新的地方。
离开的时候，我已经开始想念那里的味道了。`;

const MAP_ARTICLE_2 = `周末的早上，菜市场里特别热闹。
卖菜的阿姨把新鲜的蔬菜摆得整整齐齐。
很多老人喜欢一边买菜一边聊天。
虽然超市更方便，但是这里的菜更便宜。
如果你来得早，还能买到刚从江里打上来的鱼。
本地人把逛菜市场当作生活的一部分。
我每次去都会买一些水果带回家。`;
const MAP_ARTICLE_3 = `最近几年，越来越多的年轻人开始喜欢露营。
他们周末开车去郊外，在草地上搭帐篷。
到了晚上，大家围着火堆聊天，看星星。
虽然露营的装备不便宜，但是很多人觉得值得。
有人说，露营让他们暂时离开了城市的压力。
专家认为，这种生活方式反映了年轻人对自然的向往。
如果天气不好，露营的体验就会差很多。
不过，随着露营的人越来越多，环境问题也引起了关注。`;

const PRESETS = {
  full: { glossMode: false, zebra: false },
  gloss: { glossMode: true, zebra: false },
  zebra: { glossMode: false, zebra: true },
  study: { glossMode: false, zebra: false },
  map: { glossMode: false, zebra: false },
};

async function run() {
  const preset = new URLSearchParams(location.search).get("preset") || "full";
  if (preset === "clean") {
    await chrome.storage.local.clear();
    out("cleared");
    document.title = "seeded:clean";
    return;
  }
  const flags = PRESETS[preset] || PRESETS.full;
  await chrome.storage.local.set({
    vocab: makeVocab(),
    grammar: makeGrammar(),
    seen: {
      探望: { c: 4, t: "探望", s: "探望", p: "tàn wàng", tones: [4, 4], d: ["to visit (someone)"], hsk: 5, freq: 8200, last: now },
      书信: { c: 3, t: "書信", s: "书信", p: "shū xìn", tones: [1, 4], d: ["letter; correspondence"], hsk: null, freq: 9100, last: now },
    },
    analysisQueue: [
      { sentence: "醒来以后，小王写信给朋友，说会把这个梦当作一份礼物。", word: "礼物", url: "https://example.com/article", added: now - 3600000 },
      // zero detector hits (pivot construction) → shows the deep-scan button
      { sentence: "我同事教我做上海菜。", url: "https://example.com/article", added: now - 7200000 },
    ],
    ...makeLogs(),
    enabled: true,
    highlightKnown: true,
    hskLevel: 3,
    listenRatio: 0,
    typedCloze: false,
    dwellMs: 260,
    docked: false,
    hintsCollapsed: false,
    ...flags,
  });
  if (preset === "study") {
    // Build a Study-mode session from a sample article (no tab is opened).
    const r = await chrome.runtime.sendMessage({
      type: "study",
      text: STUDY_ARTICLE,
      title: "重庆的夜晚 — sample article",
      url: "",
      noOpen: true,
    });
    out(`seeded: study (${r?.sentences || 0} sentences)`);
    document.title = "seeded:study";
    return;
  }
  if (preset === "map") {
    // A learner a few weeks in: one article reached, two under way.
    const mk = async (text, title, url) =>
      chrome.runtime.sendMessage({ type: "study", text, title, url, noOpen: true });
    await chrome.storage.local.set({ routes: {}, studyLog: Array.from({ length: 7 }, (_, i) => ({ t: now - i * DAY })) });
    await mk(STUDY_ARTICLE, "重庆的夜晚", "https://example.com/chongqing");
    await mk(MAP_ARTICLE_2, "周末的菜市场", "https://example.com/market");
    await mk(MAP_ARTICLE_3, "为什么年轻人喜欢露营", "https://example.com/camping");
    // learn everything in the first article and some of the second
    const { studySession } = await chrome.storage.local.get("studySession");
    const { routes } = await chrome.storage.local.get("routes");
    const learnFrom = async (id, share) => {
      const r = await chrome.runtime.sendMessage({ type: "routeOpen", id });
      const { studySession: S } = await chrome.storage.local.get("studySession");
      const ids = S.plan.hops.flatMap((h) => h.atoms);
      const take = ids.slice(0, Math.round(ids.length * share)).map((x) => S.atoms[x]);
      await chrome.runtime.sendMessage({
        type: "routeLearn",
        words: take.filter((a) => a.kind === "word").map((a) => ({ word: a.w, t: a.t, s: a.s, p: a.p, tones: a.tones, d: a.d, hsk: a.hsk, ctx: a.rootOnly ? "" : S.sentences[a.si].s, from: S.title })),
        patterns: take.filter((a) => a.kind === "grammar").map((a) => ({ id: a.pid, sentence: S.sentences[a.si].s })),
      });
      return r;
    };
    const ids = Object.values(routes).sort((a, b) => a.added - b.added).map((r) => r.id);
    await learnFrom(ids[0], 1);
    await learnFrom(ids[1], 0.5);
    // a few sentence cards with their layers, as a Claude-backed session would save
    const L = (zh, en) => ({ zh, en });
    await chrome.storage.local.set({
      lines: {
        "到了晚上，江边的高楼都亮起来，整个城市像一片灯的海洋。": {
          s: "到了晚上，江边的高楼都亮起来，整个城市像一片灯的海洋。",
          tx: "At night the tall buildings by the river light up, and the whole city looks like a sea of lights.",
          layers: [
            L("高楼亮起来。", "The buildings light up."),
            L("江边的高楼都亮起来。", "The buildings by the river all light up."),
            L("到了晚上，江边的高楼都亮起来。", "At night, the buildings by the river all light up."),
            L("到了晚上，江边的高楼都亮起来，整个城市像一片灯的海洋。", "…and the whole city looks like a sea of lights."),
          ],
          title: "重庆的夜晚", added: now - 2 * DAY,
          card: { stability: 4, difficulty: 5, reps: 2, lapses: 0, state: "review", last: now - 3 * DAY, due: now - DAY },
        },
        "很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。": {
          s: "很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。",
          tx: "Many tourists like to take a boat to see the night view, because the city is especially beautiful from the river.",
          layers: [
            L("游客看夜景。", "Tourists look at the night view."),
            L("很多游客喜欢坐船看夜景。", "Many tourists like to take a boat to see the night view."),
            L("很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。", "…because the city is especially beautiful from the river."),
          ],
          title: "重庆的夜晚", added: now - 5 * DAY, card: null,
        },
        "卖菜的阿姨把新鲜的蔬菜摆得整整齐齐。": {
          s: "卖菜的阿姨把新鲜的蔬菜摆得整整齐齐。",
          tx: "The woman selling vegetables arranges the fresh produce very neatly.",
          layers: [L("阿姨把蔬菜摆得整整齐齐。", "The woman arranges the vegetables neatly."), L("卖菜的阿姨把新鲜的蔬菜摆得整整齐齐。", "The woman selling vegetables arranges the fresh vegetables neatly.")],
          title: "周末的菜市场", added: now - DAY,
          card: { stability: 26, difficulty: 4, reps: 6, lapses: 0, state: "review", last: now - 2 * DAY, due: now + 20 * DAY },
        },
      },
    });
    // age the learned words so the map shows growth over time, a few fresh
    const { vocab } = await chrome.storage.local.get("vocab");
    Object.values(vocab).forEach((v, i, all) => {
      v.added = now - Math.round(((all.length - i) / all.length) * 24 * DAY) - (i > all.length - 6 ? 0 : 3 * DAY);
      v.card = v.card || { stability: 1 + ((i * 7) % 40), difficulty: 5, reps: 3, lapses: 0, state: "review", last: now - DAY, due: now + DAY };
    });
    await chrome.storage.local.set({ vocab });
    // make the map show movement: pretend it last showed larger distances
    const fresh = (await chrome.storage.local.get("routes")).routes;
    await chrome.runtime.sendMessage({ type: "mapData" });
    const after = (await chrome.storage.local.get("routes")).routes;
    for (const id of Object.keys(after)) after[id].seen = Math.max(after[id].distance, fresh[id].first ?? after[id].distance);
    await chrome.storage.local.set({ routes: after });
    await chrome.runtime.sendMessage({ type: "routeOpen", id: ids[1] });
    out("seeded: map");
    document.title = "seeded:map";
    return;
  }
  out(`seeded: ${preset}`);
  document.title = `seeded:${preset}`;
}
run();
