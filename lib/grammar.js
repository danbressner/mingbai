// Mingbai grammar engine: a leveled inventory of Mandarin grammar points with
// deterministic detectors that find them in real sentences.
//
// All explanations are original text written for this project (the structures
// themselves are linguistic facts; levels follow the official 2021 Chinese
// Proficiency Grading Standards bands approximately).
//
// Each point:
//   id, name (EN), zh (pattern template), level (HSK band 1-6),
//   expl (1-2 line explanation), example (built-in exemplar),
//   re (regex whose FIRST CAPTURE GROUP is the grammatical cue),
//   validate (optional extra check on the match + sentence),
//   group (confusable-set id, used for cloze options and interleaving),
//   opts (cloze answer options, correct form first; omit → recognition card)

const HAN = "[\\u3400-\\u9fff]";

export const GRAMMAR_POINTS = [
  {
    id: "q-ma",
    name: "Yes/no question with 吗",
    zh: "…吗？",
    level: 1,
    expl: "Add 吗 to the end of a statement to turn it into a yes/no question. Word order does not change.",
    example: "你喜欢中国菜吗？",
    re: /(吗)[？?。!！]?\s*$/,
    opts: ["吗", "呢", "吧"],
    group: "q-particles",
  },
  {
    id: "q-ne",
    name: "Follow-up question with 呢",
    zh: "…呢？",
    level: 1,
    expl: "呢 bounces a question back or asks “what about…?” without repeating the whole question.",
    example: "我很好，你呢？",
    re: /(呢)[？?]?\s*$/,
    opts: ["呢", "吗", "吧"],
    group: "q-particles",
  },
  {
    id: "a-not-a",
    name: "A-not-A question",
    zh: "V不V / 有没有",
    level: 2,
    expl: "Repeat the verb around 不 (or use 有没有) to ask a yes/no question without 吗.",
    example: "你去不去北京？",
    re: new RegExp(`((${HAN})不\\2|有没有)`),
  },
  {
    id: "le-completed",
    name: "Completed action with 了",
    zh: "Verb + 了",
    level: 2,
    expl: "了 right after a verb marks the action as completed — not past tense. A completed action can be in the future: 吃了饭再走.",
    example: "我买了三本书。",
    re: /(?<![为除])(了)(?!解)/,
    validate: (m, s) => {
      const tail = s.slice(m.index + 1).replace(/[。！？!?，,…\s]/g, "");
      return tail.length > 0; // not sentence-final → aspectual use
    },
    opts: ["了", "过", "着"],
    group: "aspect",
  },
  {
    id: "le-change",
    name: "Change of state with sentence-final 了",
    zh: "…了。",
    level: 2,
    expl: "了 at the end of a sentence signals a new situation or change: 下雨了 “it's (now) raining”.",
    example: "天气冷了。",
    re: /(了)[。！？!?～…]*\s*$/,
    validate: (m, s) => !s.slice(Math.max(0, m.index - 1), m.index + 1).includes("解"),
    opts: ["了", "的", "吧"],
    group: "aspect",
  },
  {
    id: "guo-exp",
    name: "Experience with 过",
    zh: "Verb + 过",
    level: 2,
    expl: "过 after a verb means you have had the experience at least once: 我去过中国 “I have been to China (before)”.",
    example: "你吃过北京烤鸭吗？",
    re: new RegExp(`(?<=${HAN})(?<![经通不难超错路])(过)(?![来去程年节])`),
    opts: ["过", "了", "着"],
    group: "aspect",
  },
  {
    id: "zhe-cont",
    name: "Ongoing state with 着",
    zh: "Verb + 着",
    level: 3,
    expl: "着 after a verb marks a continuing state or background action: 门开着 “the door is (stays) open”.",
    example: "她穿着一件红色的大衣。",
    re: new RegExp(`(?<=${HAN})(着)(?![急想火落])`),
    opts: ["着", "了", "过"],
    group: "aspect",
  },
  {
    id: "zhengzai",
    name: "Action in progress with 正在",
    zh: "正在 + Verb",
    level: 2,
    expl: "正在 before a verb marks an action happening right now: 我正在吃饭 “I'm eating (at this moment)”.",
    example: "他正在开会，请等一下。",
    re: new RegExp(`(正在)${HAN}`),
    opts: ["正在", "已经", "马上"],
  },
  {
    id: "ba",
    name: "把-construction",
    zh: "Subject + 把 + Object + Verb + …",
    level: 3,
    expl: "把 pulls the object in front of the verb to say what happens TO it — the verb must say the result: 把门关上 “close the door (so it ends up shut)”.",
    example: "请把手机放在桌子上。",
    re: new RegExp(`(?<![一二两三四五六七八九十几这那每数])(把)${HAN}`),
    validate: (m, s) => {
      if (m.index > 0 && s[m.index - 1] === "的") return false; // 门的把手
      // 把手X: only a construction when X continues a noun (手机, 手表…) or a
      // hands-on verb (洗, 举…) — otherwise 把手 is the noun "handle".
      if (s.substr(m.index, 2) === "把手") {
        const next = s[m.index + 2] || "";
        return "机表套指里套环帕枪洗举放拿伸抬藏背".includes(next);
      }
      return true;
    },
    opts: ["把", "被"],
    group: "ba-bei",
  },
  {
    id: "bei",
    name: "Passive with 被",
    zh: "Subject + 被 (+ Agent) + Verb",
    level: 3,
    expl: "被 marks the subject as acted upon (often something unwanted): 蛋糕被他吃了 “the cake was eaten by him”.",
    example: "我的自行车被人偷走了。",
    re: new RegExp(`(被)${HAN}`),
    opts: ["被", "把"],
    group: "ba-bei",
  },
  {
    id: "bi",
    name: "Comparison with 比",
    zh: "A + 比 + B + Adjective",
    level: 2,
    expl: "A 比 B + adjective compares two things: 今天比昨天热 “today is hotter than yesterday”. No 很 before the adjective.",
    example: "这个问题比那个难。",
    re: new RegExp(`(?<=${HAN})(比)(?![如较赛方例喻])`),
    opts: ["比", "跟", "像"],
  },
  {
    id: "yue",
    name: "越来越 / 越…越",
    zh: "越来越 + Adj / 越 A 越 B",
    level: 3,
    expl: "越来越 means “more and more”; 越 A 越 B links two increasing things: 越想越生气 “the more I think, the angrier I get”.",
    example: "天气越来越热了。",
    re: new RegExp(`(越来越|越${HAN}越)`),
  },
  {
    id: "de-comp",
    name: "Complement with 得",
    zh: "Verb + 得 + how",
    level: 3,
    expl: "得 after a verb introduces how well or to what degree: 说得很好 “speaks (so that it's) very good”.",
    example: "她汉语说得很流利。",
    re: new RegExp(`(?<=${HAN})(得)(?=${HAN})`),
    validate: (m, s) => {
      const pair = s.slice(m.index - 1, m.index + 1);
      return !["觉得", "记得", "懂得", "值得", "获得", "显得", "免得", "省得", "取得", "赢得"].includes(pair) &&
        s.slice(m.index, m.index + 2) !== "得到";
    },
    opts: ["得", "地", "的"],
    group: "de-trio",
  },
  {
    id: "di-adv",
    name: "Adverbial 地",
    zh: "Adjective + 地 + Verb",
    level: 3,
    expl: "地 turns a description into a “how” before the verb: 慢慢地走 “walk slowly”. Compare 的 (before nouns) and 得 (after verbs).",
    example: "他认真地听老师讲课。",
    re: new RegExp(`(?<=${HAN})(?<![土大当内外本场基领])(地)(?=${HAN})(?![方区铁图址球面位板下上震点理段带])`),
    opts: ["地", "得", "的"],
    group: "de-trio",
  },
  {
    id: "shi-de",
    name: "是…的 emphasis",
    zh: "是 + detail + 的",
    level: 3,
    expl: "是…的 wraps a past event to emphasize a detail — when, where, how: 我是坐飞机来的 “it was by plane that I came”.",
    example: "他是去年来北京的。",
    re: /(是)[^。！？!?]{1,20}(的)[。！？!?]?\s*$/,
  },
  {
    id: "yinwei-suoyi",
    name: "因为…所以… (because → so)",
    zh: "因为 A，所以 B",
    level: 2,
    expl: "Chinese states both the cause (因为) and the result (所以) — using both markers in one sentence is natural, unlike English.",
    example: "因为下雨，所以我们没去公园。",
    re: /(因为)[^。！？!?]*所以/,
    opts: ["因为", "虽然", "如果", "不但"],
    group: "pairs",
  },
  {
    id: "suiran-danshi",
    name: "虽然…但是… (although → but)",
    zh: "虽然 A，但是 B",
    level: 3,
    expl: "虽然 introduces a concession and 但是/可是 the contrast — both appear together: “although A, (but) B”.",
    example: "虽然很累，但是他还在工作。",
    re: /(虽然)[^。！？!?]*(但是|可是|还是|却)/,
    opts: ["虽然", "因为", "如果", "不但"],
    group: "pairs",
  },
  {
    id: "ruguo-jiu",
    name: "如果…就… (if → then)",
    zh: "如果 A，(B) 就 …",
    level: 3,
    expl: "如果 (or 要是) sets a condition; 就 in the second half marks the consequence: 如果下雨，我们就不去.",
    example: "如果你有时间，我们就一起吃饭。",
    re: /(如果|要是|假如)[^。！？!?]*(就|的话)/,
    opts: ["如果", "因为", "虽然", "不但"],
    group: "pairs",
  },
  {
    id: "budan-erqie",
    name: "不但…而且… (not only → but also)",
    zh: "不但 A，而且 B",
    level: 4,
    expl: "不但/不仅 plus 而且/还/也 stacks two points: “not only A, but also B”.",
    example: "她不但会说汉语，而且说得很好。",
    re: /(不但|不仅)[^。！？!?]*(而且|还|也)/,
    opts: ["不但", "虽然", "因为", "如果"],
    group: "pairs",
  },
  {
    id: "yibian",
    name: "一边…一边… (simultaneous actions)",
    zh: "一边 A 一边 B",
    level: 3,
    expl: "一边 + verb, repeated, means doing two things at the same time: 一边走一边聊 “chat while walking”.",
    example: "他喜欢一边跑步一边听音乐。",
    re: /(一边)[^。！？!?]{1,12}(一边)/,
  },
  {
    id: "you-you",
    name: "又…又… (both … and …)",
    zh: "又 A 又 B",
    level: 2,
    expl: "又 A 又 B piles up two qualities that hold at once: 又便宜又好吃 “both cheap and tasty”.",
    example: "这家店的菜又便宜又好吃。",
    re: new RegExp(`(又)${HAN}{1,4}(又)${HAN}{1,4}`),
  },
  {
    id: "xian-ranhou",
    name: "先…然后… (first → then)",
    zh: "先 A，然后 B",
    level: 2,
    expl: "先 marks the first action, 然后/再 the next one: 先洗手，然后吃饭.",
    example: "我们先去故宫，然后去长城。",
    re: /(先)[^。！？!?]{1,16}(然后|再)/,
  },
  {
    id: "kuaiyao-le",
    name: "快要…了 (about to)",
    zh: "快要/就要 + Verb + 了",
    level: 3,
    expl: "快要…了 or 就要…了 says something is about to happen: 火车快要开了 “the train is about to leave”.",
    example: "电影快要开始了。",
    re: new RegExp(`(快要|就要)${HAN}{1,6}(了)`),
  },
  {
    id: "lian-dou",
    name: "连…都 (even…)",
    zh: "连 + X + 都/也",
    level: 4,
    expl: "连 X 都/也 highlights an extreme case: 连小孩都知道 “even children know”.",
    example: "他忙得连饭都没时间吃。",
    re: /(连)[^。！？!?]{1,10}(都|也)/,
  },
  {
    id: "chule",
    name: "除了…(以外) (except / besides)",
    zh: "除了 X (以外)，…都/也/还…",
    level: 4,
    expl: "除了 X 以外 plus 都 means “except X”; plus 也/还 it means “besides X, also…”. The second half decides which.",
    example: "除了小王以外，大家都来了。",
    re: /(除了)[^。！？!?]{1,14}(以外|之外|[都也还])/,
  },
  // ---- expansion wave 2 ----
  {
    id: "tai-le",
    name: "太…了 (too / so)",
    zh: "太 + Adj + 了",
    level: 1,
    expl: "太 + adjective + 了 means “too…” or an enthusiastic “so…”: 太好了 “great!”, 太贵了 “too expensive”.",
    example: "这个菜太好吃了。",
    re: new RegExp(`(太)${HAN}{1,4}(了)`),
  },
  {
    id: "zui",
    name: "Superlative 最",
    zh: "最 + Adj",
    level: 1,
    expl: "最 before an adjective makes the superlative: 最好 “best”, 最大 “biggest”.",
    example: "这是最好的办法。",
    // 最终/最后/最近/最初 are fixed words (finally, last, recently, at first),
    // not superlatives.
    re: new RegExp(`(最)(?![终后近初])${HAN}`),
  },
  {
    id: "duo-q",
    name: "Asking degree with 多",
    zh: "多 + Adj?",
    level: 2,
    expl: "多 + adjective asks “how…?”: 多大 “how old?”, 多远 “how far?”.",
    example: "你的孩子多大了？",
    re: /(多)(?=[大高长远重贵久宽深厚])/,
  },
  {
    id: "de-shihou",
    name: "…的时候 (when)",
    zh: "… 的时候",
    level: 2,
    expl: "的时候 after a phrase means “when / during”: 吃饭的时候 “while eating”.",
    example: "我小的时候住在北京。",
    re: /(的时候)/,
  },
  {
    id: "yiqian-yihou",
    name: "Time sequence 以前/以后",
    zh: "X 以前 / X 以后",
    level: 2,
    expl: "以前/之前 after a phrase means “before X”; 以后/之后 means “after X”. They follow the time word, unlike English.",
    example: "下课以后我们去打球。",
    re: new RegExp(`(?<=${HAN})(以后|以前|之后|之前)`),
  },
  {
    id: "gen-yiyang",
    name: "跟…一样 (same as)",
    zh: "A 跟 B 一样 (+ Adj)",
    level: 2,
    expl: "跟/和 … 一样 says two things are the same: 跟你一样高 “as tall as you”.",
    example: "这件衣服跟那件一样。",
    re: /(跟|和)[^。！？!?]{1,8}(一样)/,
  },
  {
    id: "youdian",
    name: "有点(儿) + Adj (a bit, unwelcome)",
    zh: "有点(儿) + Adj",
    level: 2,
    expl: "有点 before an adjective means “a bit…”, usually about something unwelcome: 有点贵 “a bit expensive”. Compare Adj + 一点 for requests.",
    example: "今天有点儿冷。",
    re: new RegExp(`(有点)儿?${HAN}`),
    opts: ["有点", "一点"],
    group: "dian",
  },
  {
    id: "yidian",
    name: "Adj + 一点(儿) (a bit more)",
    zh: "Adj + 一点(儿)",
    level: 2,
    expl: "一点 after an adjective asks for “a bit more/less”: 慢一点 “a bit slower”. Compare 有点 + Adj for complaints.",
    example: "请说慢一点。",
    re: new RegExp(`(?<=${HAN})(一点)儿?`),
    opts: ["一点", "有点"],
    group: "dian",
  },
  {
    id: "yijing",
    name: "已经…了 (already)",
    zh: "已经 … 了",
    level: 2,
    expl: "已经 “already” usually pairs with 了 at the end: 他已经走了 “he's already left”.",
    example: "他已经回家了。",
    re: /(已经)[^。！？!?]{0,10}(了)/,
  },
  {
    id: "zai-ne",
    name: "Action in progress 在…呢",
    zh: "在 + Verb + 呢",
    level: 2,
    expl: "在 before a verb (often with 呢 at the end) marks an action happening now: 我在吃饭呢.",
    example: "妈妈在做饭呢。",
    re: new RegExp(`(?<![存现实好正])(在)${HAN}{1,6}呢`),
  },
  {
    id: "double-le",
    name: "Ongoing duration with double 了",
    zh: "Verb + 了 + Duration + 了",
    level: 3,
    expl: "了 after the verb AND at the end means the action continues up to now: 学了三年了 “have been studying for three years (and still am)”.",
    example: "我学了三年中文了。",
    re: new RegExp(`(?<=${HAN})(了)[^。！？!?]{0,2}[一两二三四五六七八九十几0-9]+个?(?:年|月|天|小时|分钟|星期|周)[^。！？!?]{0,4}(了)`),
    opts: ["了", "过", "着"],
    group: "aspect",
  },
  {
    id: "wan-result",
    name: "Result complement 完 (finished)",
    zh: "Verb + 完",
    level: 2,
    expl: "完 after a verb marks the action as finished: 做完 “finish doing”, 吃完 “finish eating”.",
    example: "作业做完了。",
    re: new RegExp(`(?<=${HAN})(完)(?![全美整善])`),
  },
  {
    id: "jian-result",
    name: "Result complement 见 (perceive)",
    zh: "看/听 + 见",
    level: 2,
    expl: "见 after 看/听 marks successful perception: 听见 “hear (and register)”, 看见 “see”.",
    example: "我听见有人叫我。",
    re: /(?<=[看听闻遇梦])(见)/,
  },
  {
    id: "cuo-result",
    name: "Result complement 错 (wrongly)",
    zh: "Verb + 错",
    level: 2,
    expl: "错 after a verb means the action was done wrongly: 打错 “dial the wrong number”, 听错 “mishear”.",
    example: "对不起，我打错电话了。",
    re: new RegExp(`(?<=${HAN})(?<!不)(错)(?![误])`),
  },
  {
    id: "dir-comp",
    name: "Directional complement",
    zh: "Verb + 出来/起来/下去…",
    level: 3,
    expl: "Pairs like 出来, 进去, 起来, 下去 after a verb show the direction of movement — toward or away from the speaker.",
    example: "他从包里拿出来一本书。",
    re: new RegExp(`(?<=${HAN})(出来|出去|进来|进去|起来|下去|上来|上去|回来|回去|过来|过去)`),
  },
  {
    id: "pot-comp",
    name: "Potential complement 得/不",
    zh: "Verb + 得/不 + Complement",
    level: 3,
    expl: "得 or 不 between a verb and its complement says whether the result is achievable: 听得懂 “can understand”, 听不懂 “can't understand”.",
    example: "老师说得太快，我听不懂。",
    re: new RegExp(`(?<=${HAN})(得|不)(?=[懂了动完到见着住起下上出好清])`),
    opts: ["得", "不"],
    group: "pot",
  },
  {
    id: "weile",
    name: "Purpose with 为了",
    zh: "为了 + purpose，…",
    level: 3,
    expl: "为了 opens the sentence with the purpose: 为了健康 “for the sake of health, …”.",
    example: "为了健康，他每天跑步。",
    re: /(为了)/,
  },
  {
    id: "rang",
    name: "Causative 让",
    zh: "A 让 B + Verb",
    level: 3,
    expl: "让 makes someone do (or lets them do) something: 妈妈让我早点回家 “mom makes/lets me come home early”.",
    example: "妈妈不让我玩游戏。",
    re: new RegExp(`(让)(?=${HAN})`),
  },
  {
    id: "yizhi",
    name: "一直 (continuously / all along)",
    zh: "一直 + Verb",
    level: 3,
    expl: "一直 means an action continues without interruption: 他一直在等你 “he's been waiting for you all along”.",
    example: "他一直在等你。",
    re: /(一直)/,
  },
  {
    id: "conglai",
    name: "从来不/没 (never)",
    zh: "从来 + 不/没 + Verb",
    level: 3,
    expl: "从来 with a negative means “never (ever)”: 从来没见过 “have never seen”.",
    example: "我从来没见过他。",
    re: /(从来)(?=[不没])/,
  },
  {
    id: "cai-late",
    name: "才 (later/less than expected)",
    zh: "Time + 才 + Verb",
    level: 3,
    expl: "才 marks something as later or less than expected: 十二点才睡 “didn't sleep until 12”. Contrast 就, which marks “earlier than expected”.",
    example: "他十二点才睡觉。",
    re: new RegExp(`(?<=${HAN})(?<![刚人天口])(才)(?=${HAN})(?![华能])`),
    opts: ["才", "就"],
    group: "jiu-cai",
  },
  {
    id: "zai-again",
    name: "再 (again, future)",
    zh: "再 + Verb",
    level: 3,
    expl: "再 means “again” for actions not yet repeated: 请再说一遍 “please say it again”. Compare 又 for completed repetitions.",
    example: "请再说一遍。",
    re: new RegExp(`(再)(?=${HAN})(?![见次三也])`),
    opts: ["再", "又"],
    group: "zaiyou",
  },
  {
    id: "you-again",
    name: "又…了 (again, past)",
    zh: "又 + Verb + 了",
    level: 3,
    expl: "又 means “again” for repetitions that already happened: 他又迟到了 “he was late again”. Compare 再 for the future.",
    example: "他又迟到了。",
    re: new RegExp(`(又)${HAN}{1,4}(了)`),
    opts: ["又", "再"],
    group: "zaiyou",
  },
  {
    id: "yi-jiu",
    name: "一…就… (as soon as)",
    zh: "一 + A 就 + B",
    level: 3,
    expl: "一 A 就 B means B happens right after A: 他一到家就睡觉 “he sleeps as soon as he gets home”.",
    example: "他一到家就睡觉了。",
    re: new RegExp(`(一)(?![个些点样起直边共定般切旦方])${HAN}{1,4}(就)`),
  },
  {
    id: "zhiyao-jiu",
    name: "只要…就… (as long as)",
    zh: "只要 A，就 B",
    level: 3,
    expl: "只要 sets a sufficient condition; 就 gives the guaranteed result: 只要努力，就会进步.",
    example: "只要努力，就会进步。",
    re: /(只要)[^。！？!?]*(就)/,
  },
  {
    id: "zhiyou-cai",
    name: "只有…才… (only if)",
    zh: "只有 A，才 B",
    level: 4,
    expl: "只有 sets a necessary condition; 才 marks the result possible only then: 只有你才能帮我.",
    example: "只有你才能帮我。",
    re: /(只有)[^。！？!?]*(才)/,
  },
  {
    id: "wulun-dou",
    name: "无论/不管…都 (no matter)",
    zh: "无论/不管 A，都 B",
    level: 4,
    expl: "无论/不管 + question word or alternatives, with 都/也: “no matter what/how, B”.",
    example: "无论多难，我都要学下去。",
    re: /(无论|不管)[^。！？!?]*(都|也)/,
  },
  {
    id: "yaome",
    name: "要么…要么… (either…or)",
    zh: "要么 A，要么 B",
    level: 4,
    expl: "要么 A 要么 B presents two alternatives: either A or B.",
    example: "要么去爬山，要么在家休息。",
    re: /(要么)[^。！？!?]*(要么)/,
  },
  {
    id: "ji-you",
    name: "既…又… (both…and)",
    zh: "既 A 又 B",
    level: 4,
    expl: "既 A 又/也 B stacks two qualities, slightly more formal than 又…又…: 既干净又安静.",
    example: "这个房间既干净又安静。",
    re: new RegExp(`(既)${HAN}{1,6}(又|也)`),
  },
  {
    id: "dui-laishuo",
    name: "对…来说 (for / as far as X is concerned)",
    zh: "对 X 来说",
    level: 4,
    expl: "对 X 来说 frames a judgment from X's perspective: 对我来说 “for me, …”.",
    example: "对我来说，发音最难。",
    re: /(对)[^。！？!?]{1,8}来说/,
  },
  {
    id: "zhiyi",
    name: "…之一 (one of)",
    zh: "X 是 … 之一",
    level: 4,
    expl: "之一 after a noun phrase means “one of…”: 最大的城市之一 “one of the biggest cities”.",
    example: "北京是中国最大的城市之一。",
    re: /(之一)/,
  },
  {
    id: "chadian",
    name: "差点(儿) (almost)",
    zh: "差点(儿) + Verb",
    level: 4,
    expl: "差点 means something almost happened (but didn't): 差点忘了 “almost forgot”.",
    example: "我差点儿忘了她的生日。",
    re: /(差点)儿?/,
  },
  {
    id: "nandao",
    name: "难道 (rhetorical question)",
    zh: "难道 …(吗)?",
    level: 4,
    expl: "难道 turns a question rhetorical, expressing disbelief: 难道你不知道吗？ “don't tell me you don't know?”.",
    example: "难道你不知道吗？",
    re: /(难道)/,
  },
  {
    id: "daodi",
    name: "到底 (what on earth / in the end)",
    zh: "… 到底 …?",
    level: 4,
    expl: "到底 presses a question impatiently: 你到底想说什么？ “what on earth are you trying to say?”.",
    example: "你到底想说什么？",
    re: new RegExp(`(到底)(?=${HAN})`),
  },
  {
    id: "que",
    name: "Contrast with 却",
    zh: "…，却 + Verb",
    level: 4,
    expl: "却 marks an unexpected contrast inside the sentence, before the verb: 很想去，却没时间 “really wants to go, yet has no time”.",
    example: "他很想去，却没有时间。",
    re: new RegExp(`(?<=[\\u3400-\\u9fff，,])(却)(?=${HAN})`),
  },
  {
    id: "bing-neg",
    name: "Emphatic negation 并不/并没",
    zh: "并 + 不/没 …",
    level: 4,
    expl: "并 before 不/没 strengthens a denial, often against an expectation: 并没有那么简单 “really isn't that simple”.",
    example: "事情并没有那么简单。",
    re: /(并不|并没)/,
  },
  {
    id: "fouze",
    name: "否则/要不然 (otherwise)",
    zh: "…，否则 …",
    level: 4,
    expl: "否则/要不然 introduces what happens if the first part isn't done: 快点，否则会迟到.",
    example: "快点出发，否则会迟到。",
    re: /(否则|要不然|不然)/,
  },
  {
    id: "qianwan",
    name: "千万 (whatever you do…)",
    zh: "千万 + 别/不要 …",
    level: 4,
    expl: "千万 before a negative command makes it urgent: 千万别告诉他 “whatever you do, don't tell him”.",
    example: "你千万别告诉他。",
    re: /(千万)(?=[别不要])/,
  },
  {
    id: "wanyi",
    name: "万一 (just in case)",
    zh: "万一 + situation",
    level: 4,
    expl: "万一 raises an unlikely bad possibility: 万一下雨呢 “what if it rains?”.",
    example: "带上伞吧，万一下雨呢。",
    re: /(万一)/,
  },
  {
    id: "kongpa",
    name: "恐怕 (I'm afraid…)",
    zh: "恐怕 …",
    level: 4,
    expl: "恐怕 softens a prediction the speaker regrets: 恐怕要迟到了 “I'm afraid we'll be late”.",
    example: "恐怕我们要迟到了。",
    re: /(恐怕)/,
  },
  {
    id: "yiwei",
    name: "以为 (mistakenly thought)",
    zh: "Subj + 以为 …",
    level: 3,
    expl: "以为 reports a belief that turned out wrong: 我以为今天是星期五 “I thought it was Friday (but it isn't)”. Compare 认为 for real opinions.",
    example: "我以为今天是星期五。",
    re: /(以为)/,
    opts: ["以为", "认为"],
    group: "renwei",
  },
  {
    id: "renwei",
    name: "认为 (to hold the opinion)",
    zh: "Subj + 认为 …",
    level: 3,
    expl: "认为 states a considered opinion the speaker stands by. Compare 以为, which flags the belief as mistaken.",
    example: "我认为这个办法很好。",
    re: /(认为)/,
    opts: ["认为", "以为"],
    group: "renwei",
  },
  {
    id: "si-ji-le",
    name: "Extreme degree 死了/极了",
    zh: "Adj + 死了/极了",
    level: 3,
    expl: "死了 or 极了 after an adjective means “extremely”: 累死了 “dead tired”, 好极了 “fantastic”.",
    example: "今天累死了。",
    re: new RegExp(`(?<=${HAN})(死了|极了)`),
  },
  {
    id: "bijiao",
    name: "比较 (relatively / fairly)",
    zh: "比较 + Adj",
    level: 3,
    expl: "比较 before an adjective means “fairly / comparatively”: 比较便宜 “fairly cheap” — a softer claim than 很.",
    example: "这家饭馆比较便宜。",
    re: new RegExp(`(比较)(?=${HAN})`),
  },
  {
    id: "juran",
    name: "居然/竟然 (to my surprise)",
    zh: "Subj + 居然 + Verb",
    level: 5,
    expl: "居然/竟然 marks the event as astonishing to the speaker: 他居然忘了 “he actually forgot (unbelievable)”.",
    example: "他居然忘了自己的生日。",
    re: /(居然|竟然)/,
  },
  {
    id: "jianzhi",
    name: "简直 (simply / downright)",
    zh: "简直 + exaggeration",
    level: 5,
    expl: "简直 introduces an exaggeration: 简直太美了 “simply gorgeous”.",
    example: "这里的风景简直太美了。",
    re: /(简直)/,
  },
  {
    id: "shenzhi",
    name: "甚至 (even)",
    zh: "…，甚至 …",
    level: 5,
    expl: "甚至 escalates to an extreme example: 甚至周末也不休息 “doesn't even rest on weekends”.",
    example: "他每天都学习，甚至周末也不休息。",
    re: /(甚至)/,
  },
  {
    id: "xingkui",
    name: "幸亏/多亏 (luckily / thanks to)",
    zh: "幸亏 …，不然 …",
    level: 5,
    expl: "幸亏/多亏 credits the lucky thing that avoided trouble: 幸亏你提醒我 “good thing you reminded me”.",
    example: "幸亏你提醒我，不然我就忘了。",
    re: /(幸亏|多亏)/,
  },
  {
    id: "suizhe",
    name: "随着 (along with / as)",
    zh: "随着 X，…",
    level: 5,
    expl: "随着 links a gradual change to its backdrop: 随着时间的推移 “as time goes by”.",
    example: "随着时间的推移，一切都会好起来。",
    re: /(随着)/,
  },
  {
    id: "jinguan",
    name: "尽管…但是… (even though)",
    zh: "尽管 A，但是 B",
    level: 5,
    expl: "尽管 concedes a stronger fact than 虽然, still answered by 但是/还是/却: 尽管很贵，但是值得.",
    example: "尽管很贵，但是值得买。",
    re: /(尽管)[^。！？!?]*(但是|还是|却|可是)/,
  },
  // ---- expansion wave 3a: A-level fills and B1 depth ----
  {
    id: "shi-bu-shi", name: "Confirmation with 是不是", zh: "是不是 + …?", level: 2,
    expl: "是不是 checks a hunch: 你是不是忘了？ “you forgot, didn't you?” — softer than a bare question.",
    example: "你是不是忘了带钥匙？", re: /(是不是)/,
  },
  {
    id: "hui-de", name: "Certainty with 会…的", zh: "会 + Verb + 的", level: 2,
    expl: "会 … 的 wraps a prediction with confidence: 他会来的 “he'll come, (I'm sure)”.",
    example: "别担心，他会来的。", re: /(会)[^。！？!?]{1,10}(的)[。！？!?]?\s*$/,
  },
  {
    id: "gei-benef", name: "Doing something for someone with 给", zh: "给 + person + Verb", level: 2,
    expl: "给 before the beneficiary marks who the action is for: 给我买 “buy for me”.",
    example: "妈妈给我买了一本书。", re: new RegExp(`(给)${HAN}{1,3}(?=[买做打写送带发唱读讲介画寄])`),
  },
  {
    id: "zai-loc", name: "Location with 在…里/上", zh: "在 + place + 里/上 + Verb", level: 1,
    expl: "在 + place (+ 里/上) sets where something happens, before the verb: 在房间里看书.",
    example: "他在房间里看书。",
    re: new RegExp(`(?<![现正存实])(在)${HAN}{1,5}(里|上|下|旁边|附近|中间|对面|外面|里面|上面|下面)(?=${HAN})`),
  },
  {
    id: "he-yiqi", name: "Together with 和…一起", zh: "和/跟 + person + 一起 + Verb", level: 2,
    expl: "和 X 一起 means doing it together with X: 和你一起去 “go together with you”.",
    example: "我想和你一起去旅行。", re: /(和|跟)[^。！？!?]{1,6}(一起)/,
  },
  {
    id: "tag-q", name: "Tag questions 好吗/对吗", zh: "…，好吗？", level: 1,
    expl: "好吗/行吗/对吗 tacked on the end seeks agreement: 我们走吧，好吗？",
    example: "我们明天见，好吗？", re: /(好吗|行吗|对吗|可以吗)[？?]/,
  },
  {
    id: "ji-mw", name: "Asking numbers with 几 + measure", zh: "几 + MW + Noun?", level: 1,
    expl: "几 before a measure word asks “how many” (small numbers): 几口人、几点.",
    example: "你家有几口人？", re: /(几)(?=[个只本条张位岁点口辆件家路层楼页分名场次杯])/,
  },
  {
    id: "mei-dou", name: "每…都 (every single one)", zh: "每 + MW/time + 都", level: 2,
    expl: "每 pairs with 都 later in the sentence: 每天都跑步 “runs every single day”.",
    example: "他每天都去跑步。", re: /(每)[^。！？!?]{1,6}(都)/,
  },
  {
    id: "cong-dao", name: "From…to with 从…到", zh: "从 A 到 B", level: 2,
    expl: "从 A 到 B spans space or time: 从北京到上海, 从早到晚.",
    example: "从北京到上海要几个小时？", re: /(从)[^。！？!?]{1,10}(到)/,
  },
  {
    id: "li-distance", name: "Distance with 离", zh: "A 离 B + 近/远", level: 2,
    expl: "离 measures separation: 我家离公司很近 “my home is close to the office”.",
    example: "我家离公司很近。", re: /(离)[^。！？!?]{1,8}(很近|很远|不远|太远|近|远)/,
  },
  {
    id: "le-duration", name: "Duration with Verb + 了", zh: "Verb + 了 + duration", level: 2,
    expl: "了 plus a time span says how long the action lasted: 聊了两个小时 “chatted for two hours”.",
    example: "我们聊了两个小时。",
    re: new RegExp(`(?<=${HAN})(了)[一两二三四五六七八九十几0-9]+个?(?:年|月|天|小时|分钟|星期|周|秒)(?![^。！？!?]{0,4}了)`),
    opts: ["了", "过", "着"], group: "aspect",
  },
  {
    id: "bie-le", name: "Stop doing it: 别…了", zh: "别 + Verb + 了", level: 2,
    expl: "别 … 了 tells someone to stop something already happening: 别哭了 “stop crying”.",
    example: "别哭了，没事的。", re: new RegExp(`(别)${HAN}{1,5}(了)`),
  },
  {
    id: "haishi-q", name: "Choice questions with 还是", zh: "A 还是 B?", level: 2,
    expl: "还是 offers alternatives in a question — no 吗 needed: 喝茶还是咖啡？",
    example: "你喝茶还是喝咖啡？", re: /(还是)/,
    validate: (m, s) => /[？?]\s*$/.test(s),
  },
  {
    id: "ba-sugg", name: "Suggestions with 吧", zh: "…吧", level: 1,
    expl: "吧 at the end softens a command into a suggestion: 我们走吧 “let's go”.",
    example: "时间不早了，我们走吧。", re: /(吧)[。！!]?\s*$/,
    opts: ["吧", "吗", "呢"], group: "q-particles",
  },
  {
    id: "a-particle", name: "Exclamation with 啊/呀", zh: "…啊！", level: 2,
    expl: "啊 (or 呀/哇 after certain sounds) adds warmth or exclamation: 真好啊！",
    example: "今天天气真好啊！", re: /(啊|呀|哇)[！!。]?\s*$/,
  },
  {
    id: "haoxiang", name: "好像 (seems like)", zh: "好像 + guess", level: 3,
    expl: "好像 hedges an impression: 他好像不太高兴 “he seems a bit unhappy”.",
    example: "他好像不太高兴。", re: /(好像)/,
  },
  {
    id: "bingqie", name: "并且 (moreover)", zh: "…，并且 …", level: 3,
    expl: "并且 stacks a second, equally weighted point — a formal “and also”.",
    example: "他同意了，并且马上开始做。", re: /(并且)/,
  },
  {
    id: "buguo", name: "不过 (but, lighter)", zh: "…，不过 …", level: 3,
    expl: "不过 is a softer 但是 — a gentle “though”: 不错，不过有点贵.",
    example: "东西不错，不过有点贵。", re: new RegExp(`(不过)(?=[，,]?${HAN})`),
  },
  {
    id: "yushi", name: "于是 (and so)", zh: "…，于是 …", level: 3,
    expl: "于是 links a situation to what naturally followed: 天黑了，于是我们回家了.",
    example: "天黑了，于是我们回家了。", re: /(于是)/,
  },
  {
    id: "yuanlai", name: "原来 (so THAT's why)", zh: "原来 + realization", level: 3,
    expl: "原来 marks a sudden realization of how things actually are: 原来你在这儿！",
    example: "原来你在这儿！", re: /(原来)(?!的)/,
  },
  {
    id: "zhihao", name: "只好 (no choice but)", zh: "…，只好 + Verb", level: 3,
    expl: "只好 introduces the only remaining option: 没有票了，只好回家.",
    example: "没有票了，我们只好回家。", re: /(只好)/,
  },
  {
    id: "benlai", name: "本来 (originally)", zh: "本来 + old plan", level: 3,
    expl: "本来 states how things were or were meant to be — before they changed: 我本来想去的.",
    example: "我本来想去的，可是太忙了。", re: /(本来)/,
  },
  {
    id: "chabuduo", name: "差不多 (more or less)", zh: "差不多 + amount", level: 3,
    expl: "差不多 means “roughly, almost”: 差不多到了 “almost there”.",
    example: "我们差不多到了。", re: /(差不多)/,
  },
  {
    id: "gang", name: "刚 (just now)", zh: "刚(刚) + Verb", level: 2,
    expl: "刚 before a verb means it happened moments ago: 我刚到家 “I just got home”.",
    example: "我刚到家。", re: new RegExp(`(刚刚|刚)(?=${HAN})(?![才好])`),
  },
  {
    id: "de-hua", name: "…的话 (if)", zh: "condition + 的话", level: 3,
    expl: "的话 after a clause marks it as a condition, often with no 如果 at all: 有时间的话….",
    example: "有时间的话，我们见个面。", re: /(的话)(?=[，,])/,
  },
  {
    id: "jiu-early", name: "就 (earlier than expected)", zh: "time + 就 + Verb", level: 3,
    expl: "就 after a time marks it as early or prompt: 六点就起床 “up by six already”. Contrast 才.",
    example: "他六点就起床了。", re: new RegExp(`(?<=[点岁年月号天钟半刻])(就)(?=${HAN})`),
    opts: ["就", "才"], group: "jiu-cai",
  },
  {
    id: "zhongyu", name: "终于 (finally)", zh: "终于 + Verb + 了", level: 3,
    expl: "终于 marks a long-awaited outcome arriving: 我们终于到了.",
    example: "我们终于到了。", re: /(终于)/,
  },
  {
    id: "qishi", name: "其实 (actually)", zh: "其实 + correction", level: 3,
    expl: "其实 gently corrects an assumption: 其实我不太明白 “actually I don't quite get it”.",
    example: "其实我不太明白。", re: /(其实)/,
  },
  {
    id: "bi-duole", name: "Much more with 比…多了", zh: "A 比 B + Adj + 多了", level: 3,
    expl: "多了 after the adjective strengthens a comparison: 冷多了 “much colder”.",
    example: "今天比昨天冷多了。", re: /比[^。！？!?]{1,8}(多了)[。！？!?]?/,
  },
  {
    id: "bi-geng", name: "Even more with 比…更/还", zh: "A 比 B + 更/还 + Adj", level: 3,
    expl: "更/还 inside a 比-comparison means “even more”: 比我更喜欢 “likes it even more than I do”.",
    example: "他比我更喜欢音乐。", re: new RegExp(`比[^。！？!?]{1,6}(更|还)(?=${HAN})`),
  },
  {
    id: "qw-dou", name: "Question word + 都 (everything/anyone)", zh: "什么/谁 + 都/也", level: 3,
    expl: "A question word plus 都/也 stops asking and means “every-”: 什么都知道 “knows everything”.",
    example: "他什么都知道。", re: /(什么|谁|哪儿|哪里|怎么)[^。！？!?]{0,4}(都|也)/,
  },
  {
    id: "yi-ye-bu", name: "Not even one: 一…也不", zh: "一 + MW + 也/都 + 不/没", level: 3,
    expl: "一 + measure + 也/都 + negative means “not even one / not at all”: 一点也不累.",
    example: "我一点也不累。", re: /(一[个点本件次口句声些条张]?)(?:也|都)(?=[不没])/,
  },
  {
    id: "guanyu", name: "关于 (regarding)", zh: "关于 + topic，…", level: 3,
    expl: "关于 fronts the topic: 关于明天的会议… “about tomorrow's meeting…”.",
    example: "关于明天的会议，我有一个问题。", re: /(关于)/,
  },
  {
    id: "zhishi", name: "只是 (merely)", zh: "只是 + downplay", level: 3,
    expl: "只是 downplays: 我只是想问问 “I just wanted to ask”.",
    example: "我只是想问问。", re: /(只是)/,
  },
  {
    id: "youde-youde", name: "有的…有的… (some…others…)", zh: "有的 A，有的 B", level: 3,
    expl: "Repeated 有的 splits a group: 有的人喜欢茶，有的人喜欢咖啡.",
    example: "有的人喜欢茶，有的人喜欢咖啡。", re: /(有的)[^。！？!?；;]*(有的)/,
  },
  {
    id: "suoyou-dou", name: "所有…都 (all of them)", zh: "所有 + Noun + 都", level: 3,
    expl: "所有 pairs with 都: 所有人都同意 “everyone agrees”.",
    example: "所有人都同意。", re: /(所有)[^。！？!?]{0,10}(都)/,
  },
  {
    id: "xiang-yiyang", name: "Similes with 像…一样", zh: "像 X 一样 + Adj", level: 3,
    expl: "像 X 一样 compares vividly: 像风一样快 “fast as the wind”.",
    example: "他跑得像风一样快。", re: /(像|好像)[^。！？!?]{1,10}(一样|似的)/,
  },
  // ---- expansion wave 3b: B2/C1 ----
  {
    id: "nanguai", name: "难怪 (no wonder)", zh: "难怪 + observation", level: 4,
    expl: "难怪 marks something as suddenly explained: 难怪他这么高兴 “no wonder he's so happy”.",
    example: "难怪他这么高兴。", re: /(难怪|怪不得)/,
  },
  {
    id: "budebu", name: "不得不 (have no choice but)", zh: "不得不 + Verb", level: 4,
    expl: "不得不 means forced by circumstance: 不得不提前离开 “had no choice but to leave early”.",
    example: "我不得不提前离开。", re: /(不得不)/,
  },
  {
    id: "yilai", name: "…以来 (ever since)", zh: "time + 以来", level: 4,
    expl: "以来 after a time point spans from then to now: 三年以来 “in the three years since”.",
    example: "三年以来，他一直很忙。", re: new RegExp(`(?<=${HAN})(以来)`),
  },
  {
    id: "shunbian", name: "顺便 (while you're at it)", zh: "…的时候顺便 + Verb", level: 4,
    expl: "顺便 adds an errand to a trip already happening: 顺便买点水果 “pick up fruit on the way”.",
    example: "你去超市的时候，顺便买点水果。", re: /(顺便)/,
  },
  {
    id: "jihu", name: "几乎 (almost)", zh: "几乎 + Verb/Adj", level: 4,
    expl: "几乎 means “nearly, all but”: 几乎忘了 “almost forgot”.",
    example: "我几乎忘了这件事。", re: /(几乎)/,
  },
  {
    id: "haoburongyi", name: "好不容易 (finally managed to)", zh: "好不容易 + 才 + Verb", level: 4,
    expl: "好不容易 stresses how hard something was to achieve — and it means the same as 好容易!",
    example: "我好不容易才买到票。", re: /(好不容易|好容易)/,
  },
  {
    id: "yifangmian", name: "一方面…另一方面 (on one hand…)", zh: "一方面 A，另一方面 B", level: 4,
    expl: "Weighs two sides of a situation: 一方面想休息，另一方面又怕耽误工作.",
    example: "一方面想休息，另一方面又怕耽误工作。", re: /(一方面)[^。！？!?；;]*(另一方面|一方面)/,
  },
  {
    id: "shouxian-qici", name: "首先…其次 (firstly…secondly)", zh: "首先 A，其次 B", level: 4,
    expl: "Ordered points in an argument or process: 首先要报名，其次要交费.",
    example: "首先要报名，其次要交费。", re: /(首先)[^。！？!?；;]*(其次|然后|接着|再)/,
  },
  {
    id: "jiran", name: "既然…就 (since that's so)", zh: "既然 A，就 B", level: 4,
    expl: "既然 accepts a known fact and draws the consequence: 既然你累了，就休息吧.",
    example: "既然你累了，就休息吧。", re: /(既然)[^。！？!?]*(就|那)/,
  },
  {
    id: "zhiyu", name: "至于 (as for)", zh: "…。至于 X，…", level: 4,
    expl: "至于 switches to a related topic: 至于价格，我们再商量 “as for the price…”.",
    example: "至于价格，我们再商量。", re: /(至于)/,
  },
  {
    id: "duiyu", name: "对于 (with regard to)", zh: "对于 + topic，…", level: 4,
    expl: "对于 frames the matter under discussion, slightly more formal than 对.",
    example: "对于这个问题，大家意见不同。", re: /(对于)/,
  },
  {
    id: "yinci", name: "因此 (therefore)", zh: "…，因此 …", level: 4,
    expl: "因此 states a conclusion formally: 他病了，因此没来上班.",
    example: "他病了，因此没来上班。", re: /(因此)/,
  },
  {
    id: "v-lai-v-qu", name: "V来V去 (back and forth)", zh: "走来走去", level: 4,
    expl: "Repeating a verb around 来…去 means doing it over and over: 走来走去 “pace around”.",
    example: "他在房间里走来走去。", re: new RegExp(`(${HAN})来\\1去`),
  },
  {
    id: "duome", name: "多么 (how…!)", zh: "多么 + Adj + 啊", level: 4,
    expl: "多么 turns an adjective into an exclamation: 多么美的风景啊！",
    example: "多么美的风景啊！", re: /(多么)/,
  },
  {
    id: "anzhao", name: "按照 (according to)", zh: "按照 + standard + Verb", level: 4,
    expl: "按照 means following a rule or plan: 按照说明书操作 “follow the manual”.",
    example: "请按照说明书操作。", re: /(按照|依照)/,
  },
  {
    id: "tongguo", name: "通过 (by means of)", zh: "通过 + method，…", level: 4,
    expl: "Sentence-initial 通过 marks the means: 通过学习，他进步很快 “through study…”.",
    example: "通过学习，他进步很快。", re: new RegExp(`(通过)(?=${HAN})`),
    validate: (m, s) => m.index === 0 || "，,。；;！？".includes(s[m.index - 1]),
  },
  {
    id: "genju", name: "根据 (based on)", zh: "根据 + source，…", level: 4,
    expl: "根据 cites the basis: 根据天气预报，明天下雨.",
    example: "根据天气预报，明天会下雨。", re: /(根据)/,
  },
  {
    id: "buru", name: "不如 (not as good as)", zh: "A 不如 B (+ Adj)", level: 4,
    expl: "A 不如 B says B wins the comparison: 坐车不如走路快.",
    example: "坐车不如走路快。", re: /(不如)/,
  },
  {
    id: "zai-ye-bu", name: "再也不 (never again)", zh: "再也 + 不/没 + Verb", level: 4,
    expl: "再也 plus a negative swears it off for good: 再也不去那家店了.",
    example: "我再也不去那家店了。", re: /(再也)(?=[不没])/,
  },
  {
    id: "jinliang", name: "尽量 (as much as possible)", zh: "尽量 + Verb", level: 4,
    expl: "尽量 promises best effort: 我会尽量早点来 “I'll come as early as I can”.",
    example: "我会尽量早点来。", re: /(尽量)/,
  },
  {
    id: "yibian-purpose", name: "以便 (so as to)", zh: "…，以便 + purpose", level: 5,
    expl: "以便 attaches a formal purpose clause: 请留下电话，以便我们联系.",
    example: "请留下电话，以便我们联系。", re: /(以便)/,
  },
  {
    id: "miande", name: "免得 (lest)", zh: "…，免得 + bad outcome", level: 5,
    expl: "免得/省得 names the unwanted outcome being avoided: 多穿点，免得感冒.",
    example: "多穿点，免得感冒。", re: /(免得|省得)/,
  },
  {
    id: "hekuang", name: "何况 (let alone)", zh: "A 都…，何况 B", level: 5,
    expl: "何况 escalates by comparison: 大人都搬不动，何况孩子 “adults can't lift it, let alone kids”.",
    example: "大人都搬不动，何况孩子呢？", re: /(何况|更何况)/,
  },
  {
    id: "ningke", name: "宁可…也不 (would rather)", zh: "宁可 A，也不 B", level: 5,
    expl: "宁可 picks the lesser evil: 宁可走路，也不坐车 “I'd rather walk than take the bus”.",
    example: "他宁可走路，也不坐车。", re: /(宁可|宁愿)/,
  },
  {
    id: "fanshi", name: "凡是…都 (without exception)", zh: "凡是 X 都 …", level: 5,
    expl: "凡是 sweeps in the whole category: 凡是去过的人都说好.",
    example: "凡是去过的人都说好。", re: /(凡是)[^。！？!?]*(都|一律)/,
  },
  {
    id: "zhisuoyi", name: "之所以…是因为 (the reason why)", zh: "A 之所以 B，是因为 C", level: 5,
    expl: "States the effect first, then the cause: 他之所以成功，是因为坚持.",
    example: "他之所以成功，是因为坚持。", re: /(之所以)[^。！？!?]*(是因为|是由于)/,
  },
  {
    id: "chufei", name: "除非 (only if / unless)", zh: "除非 A，否则/才 B", level: 5,
    expl: "除非 sets the only condition that changes the outcome: 除非下雨，我们一定去.",
    example: "除非下雨，我们一定去。", re: /(除非)/,
  },
  {
    id: "yidan", name: "一旦 (once / the moment)", zh: "一旦 A，就 B", level: 5,
    expl: "一旦 warns what follows the triggering event: 一旦开始，就不能停下来.",
    example: "一旦开始，就不能停下来。", re: /(一旦)/,
  },
  {
    id: "buzhibujue", name: "不知不觉 (before you know it)", zh: "不知不觉 + change", level: 5,
    expl: "不知不觉 marks change that crept up unnoticed: 不知不觉天就黑了.",
    example: "不知不觉天就黑了。", re: /(不知不觉)/,
  },
  {
    id: "v-zhe-v-zhe", name: "V着V着 (was just …-ing when)", zh: "说着说着就…", level: 5,
    expl: "Doubling verb+着 shows one activity sliding into another: 说着说着就哭了.",
    example: "他说着说着就哭了。", re: new RegExp(`(${HAN})着\\1着`),
  },
  {
    id: "fei-buke", name: "非…不可 (absolutely must)", zh: "非 + X + 不可", level: 5,
    expl: "非 X 不可 is a double negative meaning “it simply has to be X”: 非你去不可.",
    example: "这件事非你去不可。", re: /(非)[^。！？!?]{1,8}(不可|不行|不成)/,
  },
  {
    id: "eryi", name: "而已 (that's all)", zh: "… 而已", level: 5,
    expl: "而已 shrinks the claim: 开玩笑而已 “just kidding, nothing more”.",
    example: "我只是开玩笑而已。", re: /(而已)/,
  },
  {
    id: "yaobushi", name: "要不是 (if it weren't for)", zh: "要不是 A，B", level: 5,
    expl: "要不是 imagines removing the lucky factor: 要不是你帮忙，我就迟到了.",
    example: "要不是你帮忙，我就迟到了。", re: /(要不是)/,
  },
];

// Chinese Grammar Wiki article for each point (CC BY-NC-SA — links for
// personal study; the explanations above remain original text).
const WIKI_IDS = {
  yidian: "ASGV55Y4",          // Comparing youdian and yidian (covers Adj + 一点)
  "cai-late": "ASG3WTCJ",      // Expressing lateness with cai
  que: "ASGEG2QB",             // The "however" adverb que
  "bing-neg": "ASGUQUPG",      // Emphasizing a negation with bing
  "he-yiqi": "ASGNVE15",       // Expressing "together" with yiqi
  "ji-mw": "ASGL9KQM",         // Measure words in quantity questions
  "qw-dou": "ASGAQV6C",        // Expressing "everything" with shenme dou
  "yi-ye-bu": "ASGUQ861",      // Expressing "not even one"
  zhishi: "ASG6TB4J",          // 只是⋯⋯而已 (that's all)
  haoburongyi: "ASG81QV3",     // Expressing difficulty with hao (bu) rongyi
  "v-lai-v-qu": "ASGYJQAG",    // Verb + 来 + Verb + 去
  "yibian-purpose": "ASGXU2H4", // Facilitating an outcome with yibian 以便
  "q-ma": "ASGQ2AZA",
  "q-ne": "ASGMJHZO",
  "a-not-a": "ASGZH7K3",
  "le-completed": "ASGAGDCQ",
  "le-change": "ASGT185D",
  "guo-exp": "ASGQGV3P",
  "zhe-cont": "ASGOIDEO",
  zhengzai: "ASG846EA",
  ba: "ASG2UB2B",
  bei: "ASGHF9F1",
  bi: "ASG8SI2K",
  yue: "ASG7UE4H",
  "de-comp": "ASG79STE",
  "di-adv": "ASGMAFSX",
  "shi-de": "ASGE662E",
  "yinwei-suoyi": "ASGTDUJO",
  "suiran-danshi": "ASGXI560",
  "ruguo-jiu": "ASGGIVT0",
  "budan-erqie": "ASGTYJ3E",
  yibian: "ASG2ZC5S",
  "you-you": "ASGPFUM2",
  "xian-ranhou": "ASGLJM55",
  "kuaiyao-le": "ASGNGEU8",
  "lian-dou": "ASGNP0WV",
  chule: "ASGHFPGG",
  "tai-le": "ASG8HVFN",
  zui: "ASG3544U",
  "duo-q": "ASG9LLJU",
  "de-shihou": "ASGWN185",
  "yiqian-yihou": "ASGRLQGY",
  "gen-yiyang": "ASGC06N0",
  youdian: "ASGPM3MY",
  yijing: "ASGNXI27",
  "zai-ne": "ASG846EA",
  "double-le": "ASG69RR8",
  "wan-result": "ASGNQUC1",
  "jian-result": "ASGWNGEP",
  "cuo-result": "ASGNNMST",
  "dir-comp": "ASG8LWBJ",
  "pot-comp": "ASGCPJPQ",
  weile: "ASGQGJXT",
  rang: "ASG5T7XC",
  yizhi: "ASGP000J",
  conglai: "ASG8NM5E",
  "zai-again": "ASGTBHBG",
  "you-again": "ASGN1JR5",
  "yi-jiu": "ASGTFUD0",
  "zhiyao-jiu": "ASG98C1A",
  "zhiyou-cai": "ASGJDV3Y",
  "wulun-dou": "ASG0NDS6",
  yaome: "ASG30A60",
  "ji-you": "ASGZRPCK",
  "dui-laishuo": "ASGD60A6",
  zhiyi: "ASGMT1M1",
  chadian: "ASG6ESWW",
  nandao: "ASGMCP9V",
  daodi: "ASGTVEHJ",
  qianwan: "ASGIVGZO",
  wanyi: "ASG25773",
  kongpa: "ASGD4BA3",
  yiwei: "ASGRBC43",
  "si-ji-le": "ASGLEVUV",
  bijiao: "ASG72HKP",
  juran: "ASG0D90L",
  jianzhi: "ASG8OLAE",
  shenzhi: "ASGKWV6F",
  xingkui: "ASG44TBS",
  suizhe: "ASGHVFRA",
  jinguan: "ASGW863F",
  "hui-de": "ASGW9737",
  "gei-benef": "ASGLHAV3",
  "zai-loc": "ASGLRWT8",
  "tag-q": "ASGSJYZ2",
  "shi-bu-shi": "ASG4D8XB",
  "mei-dou": "ASGB6L4M",
  "cong-dao": "ASGGGIW8",
  "li-distance": "ASGI96BQ",
  "le-duration": "ASGJ36VN",
  "bie-le": "ASGZ8OIF",
  "haishi-q": "ASGA8NIB",
  "ba-sugg": "ASGMPZ6D",
  "a-particle": "ASGW66JM",
  "haoxiang": "ASG3ROPY",
  "bingqie": "ASGB781C",
  "buguo": "ASGA0S4T",
  "yushi": "ASG4FB55",
  "yuanlai": "ASGTKXFR",
  "zhihao": "ASG767A2",
  "benlai": "ASG6F157",
  "chabuduo": "ASG1NAXO",
  "gang": "ASGQJJYO",
  "de-hua": "ASGN4VUU",
  "jiu-early": "ASGKITRZ",
  "zhongyu": "ASG700A5",
  "bi-duole": "ASG6KUS5",
  "bi-geng": "ASG4NIPB",
  "guanyu": "ASG49889",
  "youde-youde": "ASG4NDHB",
  "suoyou-dou": "ASGOWBSL",
  "xiang-yiyang": "ASGC06N0",
  "nanguai": "ASGYKH5G",
  "budebu": "ASG0C825",
  "yilai": "ASGNEMXP",
  "shunbian": "ASG5334C",
  "jihu": "ASGVA70K",
  "yifangmian": "ASGCWHNF",
  "jiran": "ASGG4BX9",
  "zhiyu": "ASGZRKTG",
  "duiyu": "ASG3JELV",
  "yinci": "ASGUEFAL",
  "anzhao": "ASGEA938",
  "tongguo": "ASG9B1E3",
  "genju": "ASGEA938",
  "buru": "ASGWH1D5",
  "zai-ye-bu": "ASG7R8US",
  "jinliang": "ASGINBWJ",
  "hekuang": "ASG3ZS9G",
  "ningke": "ASGF3F2Y",
  "fanshi": "ASG38F8A",
  "zhisuoyi": "ASGTPGXK",
  "chufei": "ASGMD0YY",
  "yidan": "ASGU3ZV1",
  "v-zhe-v-zhe": "ASG7AUNJ",
  "eryi": "ASG6TB4J",
  "yaobushi": "ASG8F7D4",
  "fei-buke": "ASG50DR1",
};

export function wikiUrl(id) {
  const asg = WIKI_IDS[id];
  return asg ? `https://resources.allsetlearning.com/chinese/grammar/${asg}` : null;
}

// Detect grammar points in a sentence. Returns up to `limit` detections,
// most advanced (highest level) first. Each hit carries ALL its structural
// markers (`cues`) so the UI can light up both halves of paired constructions
// (虽然…但是, 无论…都); `cue` stays the first marker for cloze/PI compat.
export function detectGrammar(sentence, limit = 3) {
  if (!sentence) return [];
  const found = [];
  for (const p of GRAMMAR_POINTS) {
    if (!p._d) {
      const flags = p.re.flags.includes("d") ? p.re.flags : p.re.flags + "d";
      p._d = new RegExp(p.re.source, flags);
    }
    const m = p._d.exec(sentence);
    if (!m) continue;
    if (p.validate && !p.validate(m, sentence)) continue;
    let cues = [];
    if (m.indices) {
      for (let gi = 1; gi < m.indices.length; gi++) {
        const span = m.indices[gi];
        if (!span || m[gi] == null) continue;
        cues.push({ index: span[0], len: span[1] - span[0], text: m[gi] });
      }
      // Drop groups nested inside a larger group (e.g. the backreference
      // char inside an A-not-A match).
      cues = cues.filter(
        (c) =>
          !cues.some(
            (o) =>
              o !== c &&
              o.len > c.len &&
              o.index <= c.index &&
              o.index + o.len >= c.index + c.len
          )
      );
    }
    if (!cues.length) cues = [{ index: m.index, len: m[0].length, text: m[0] }];
    found.push({
      id: p.id,
      name: p.name,
      zh: p.zh,
      level: p.level,
      expl: p.expl,
      wiki: wikiUrl(p.id),
      cue: cues[0],
      cues,
    });
  }
  found.sort((a, b) => b.level - a.level);
  return found.slice(0, limit);
}

export function getPoint(id) {
  return GRAMMAR_POINTS.find((p) => p.id === id) || null;
}

// For review: cloze options for a point (correct first), or null if the point
// uses a recognition card instead.
// Toneless pinyin for every word that appears in cloze options, so typed
// answers can be given either in hanzi or pinyin.
export const OPTS_PINYIN = {
  吗: "ma", 呢: "ne", 吧: "ba", 了: "le", 过: "guo", 着: "zhe", 的: "de",
  把: "ba", 被: "bei", 得: "de", 地: "de", 比: "bi", 跟: "gen", 像: "xiang",
  又: "you", 再: "zai", 不: "bu", 有点: "youdian", 一点: "yidian",
  以为: "yiwei", 认为: "renwei", 因为: "yinwei", 虽然: "suiran",
  如果: "ruguo", 不但: "budan", 正在: "zhengzai", 已经: "yijing",
  马上: "mashang", 太: "tai", 比较: "bijiao", 有点儿: "youdianr",
  才: "cai", 就: "jiu",
};

export function clozeOptions(id) {
  const p = getPoint(id);
  return p && p.opts ? p.opts : null;
}

// Processing-Instruction comprehension questions for structures where the
// learner's L1 strategy ("first noun = agent") gives the wrong answer.
// `tokenize(sentence)` → [{start, word}] (dictionary segmentation).
// Returns { q, options: [string], correct: string } or null.
export function computePI(id, sentence, tokenize) {
  const tokens = tokenize(sentence);
  // Find the marker by character position (greedy segmentation can swallow it
  // into a longer word, e.g. 把手机 → 把手 + 机), then re-tokenize what follows.
  const after = (marker) => {
    const i = sentence.indexOf(marker);
    if (i < 0) return null;
    const rest = tokenize(sentence.slice(i + marker.length));
    return rest.length ? rest[0].word : null;
  };
  const before = (marker) => {
    const i = sentence.indexOf(marker);
    if (i <= 0) return null;
    const prefix = tokenize(sentence.slice(0, i));
    return prefix.length ? prefix[prefix.length - 1].word : null;
  };
  const first = tokens.length ? tokens[0].word : null;

  if (id === "ba") {
    const object = after("把");
    const subject = first !== "请" ? first : tokens[1]?.word;
    if (!object || !subject || object === subject) return null;
    return {
      q: "In this 把 sentence, what gets acted on (moved, changed, dealt with)?",
      options: [object, subject],
      correct: object,
    };
  }
  if (id === "bei") {
    const agent = after("被");
    const receiver = first;
    if (!agent || !receiver || agent === receiver) return null;
    // Agentless passives (被 + verb directly: 被指, 被捕) have no "doer" to ask
    // about — only generate the question when the token after 被 looks like a
    // noun phrase: a multi-char word or a personal pronoun.
    const PRONOUNS = new Set(["人", "他", "她", "我", "你", "它", "谁", "大家", "别人"]);
    if (agent.length < 2 && !PRONOUNS.has(agent)) return null;
    return {
      q: "In this 被 sentence, who or what performs the action?",
      options: [agent, receiver],
      correct: agent,
    };
  }
  if (id === "bi") {
    const a = before("比");
    const b = after("比");
    if (!a || !b || a === b) return null;
    return {
      q: "A 比 B: which one ranks higher / has more of the quality?",
      options: [a, b],
      correct: a,
    };
  }
  return null;
}

// ── LLM deep-grammar fallback ────────────────────────────────────────────
// Parses and validates Claude's response for the opt-in deep scan that runs
// when the regex detectors find nothing. Pure, so it is testable offline.
export function parseDeepGrammar(raw, sentence) {
  if (typeof raw !== "string") return [];
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start === -1 || end <= start) return [];
  let arr;
  try {
    arr = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const it of arr) {
    if (!it || typeof it.name !== "string" || !it.name.trim()) continue;
    const name = it.name.trim().slice(0, 60);
    const zh = typeof it.zh === "string" ? it.zh.trim().slice(0, 20) : "";
    const expl = typeof it.expl === "string" ? it.expl.trim().slice(0, 200) : "";
    if (!expl) continue;
    const tpl = typeof it.tpl === "string" ? it.tpl.trim().slice(0, 60) : "";
    const level =
      Number.isInteger(it.level) && it.level >= 1 && it.level <= 7 ? it.level : null;
    // The cue must actually appear in the sentence, or it is dropped.
    let cue = null;
    if (zh && sentence) {
      const idx = sentence.indexOf(zh);
      if (idx !== -1) cue = { index: idx, len: zh.length, text: zh };
    }
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    if (!slug) continue;
    const id = "llm:" + slug;
    if (out.some((p) => p.id === id)) continue;
    out.push({ id, name, zh: cue ? zh : "", tpl, level, expl, cue });
    if (out.length === 3) break;
  }
  return out;
}
