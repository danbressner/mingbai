// Grammar-detector benchmark: labeled sentences with expected detections and
// explicit traps. Reports per-point precision/recall. Run: node scripts/benchmark.mjs
import { detectGrammar } from "../lib/grammar.js";

// expect: ids that MUST be detected; forbid: ids that must NOT fire.
const CASES = [
  { s: "请把手机放在桌子上。", expect: ["ba"], forbid: [] },
  { s: "他买了一把刀。", expect: ["le-completed"], forbid: ["ba"] },
  { s: "最终落槌时，现场响起掌声。", expect: [], forbid: ["zui"] },
  { s: "我最近很忙。", expect: [], forbid: ["zui"] },
  { s: "这是最便宜的手机。", expect: ["zui"], forbid: [] },
  { s: "门的把手坏了。", expect: [], forbid: ["ba"] },
  { s: "我的钱包被人偷走了。", expect: ["bei"], forbid: [] },
  { s: "今天比昨天冷多了。", expect: ["bi"], forbid: [] },
  { s: "比如说，你可以先学拼音。", expect: [], forbid: ["bi"] },
  { s: "我们比较了两个方案。", expect: [], forbid: ["bi"] },
  { s: "我昨天买了三本书。", expect: ["le-completed"], forbid: [] },
  { s: "天气冷了。", expect: ["le-change"], forbid: [] },
  { s: "我了解这个情况。", expect: [], forbid: ["le-completed", "le-change"] },
  { s: "为了孩子，他搬到了城里。", expect: ["weile"], forbid: [] },
  { s: "你去过北京吗？", expect: ["guo-exp", "q-ma"], forbid: [] },
  { s: "不过我觉得还可以。", expect: [], forbid: ["guo-exp", "de-comp"] },
  { s: "她穿着一件红色的大衣。", expect: ["zhe-cont"], forbid: [] },
  { s: "别着急，我们还有时间。", expect: [], forbid: ["zhe-cont"] },
  { s: "他正在开会呢。", expect: ["zhengzai"], forbid: [] },
  { s: "她汉语说得很流利。", expect: ["de-comp"], forbid: [] },
  { s: "我觉得这个主意不错。", expect: [], forbid: ["de-comp", "cuo-result"] },
  { s: "他认真地回答了问题。", expect: ["di-adv"], forbid: [] },
  { s: "我们在地铁站见面吧。", expect: [], forbid: ["di-adv"] },
  { s: "他是去年来北京的。", expect: ["shi-de"], forbid: [] },
  { s: "因为下雨，所以比赛取消了。", expect: ["yinwei-suoyi"], forbid: ["bi"] },
  { s: "虽然很贵，但是质量很好。", expect: ["suiran-danshi"], forbid: [] },
  { s: "如果你有时间，我们就去爬山。", expect: ["ruguo-jiu"], forbid: [] },
  { s: "他不但会唱歌，而且会跳舞。", expect: ["budan-erqie"], forbid: [] },
  { s: "你去不去游泳？", expect: ["a-not-a"], forbid: [] },
  { s: "天气越来越热了。", expect: ["yue"], forbid: [] },
  { s: "他一边开车一边听广播。", expect: ["yibian"], forbid: [] },
  { s: "这个菜又便宜又好吃。", expect: ["you-you"], forbid: [] },
  { s: "先洗手，然后吃饭。", expect: ["xian-ranhou"], forbid: [] },
  { s: "电影快要开始了。", expect: ["kuaiyao-le"], forbid: [] },
  { s: "他忙得连饭都没时间吃。", expect: ["lian-dou", "de-comp"], forbid: [] },
  { s: "除了小王以外，大家都来了。", expect: ["chule"], forbid: [] },
  { s: "老师说得太快，我听不懂。", expect: ["pot-comp", "de-comp"], forbid: [] },
  { s: "我学了两年中文了。", expect: ["double-le"], forbid: [] },
  { s: "请再说一遍。", expect: ["zai-again"], forbid: [] },
  { s: "再见！", expect: [], forbid: ["zai-again"] },
  { s: "他又迟到了。", expect: ["you-again"], forbid: [] },
  { s: "他一到家就睡觉了。", expect: ["yi-jiu"], forbid: [] },
  { s: "只要努力，就一定会进步。", expect: ["zhiyao-jiu"], forbid: [] },
  { s: "无论多难，我都要坚持。", expect: ["wulun-dou"], forbid: [] },
  { s: "对我来说，听力最难。", expect: ["dui-laishuo"], forbid: [] },
  { s: "上海是中国最大的城市之一。", expect: ["zhiyi", "zui"], forbid: [] },
  { s: "我差点儿忘了带钥匙。", expect: ["chadian"], forbid: [] },
  { s: "难道你不相信我吗？", expect: ["nandao", "q-ma"], forbid: [] },
  { s: "他很想帮忙，却帮不上。", expect: ["que", "pot-comp"], forbid: [] },
  { s: "事情并没有那么严重。", expect: ["bing-neg"], forbid: [] },
  { s: "我以为你不来了呢。", expect: ["yiwei"], forbid: [] },
  { s: "今天累死了。", expect: ["si-ji-le"], forbid: [] },
  { s: "他居然把这件事忘了。", expect: ["juran", "ba"], forbid: [] },
  { s: "幸亏你提醒我，不然就麻烦了。", expect: ["xingkui"], forbid: [] },
  { s: "尽管下着大雨，但是他还是来了。", expect: ["jinguan", "zhe-cont"], forbid: [] },
  { s: "妈妈不让我玩手机。", expect: ["rang"], forbid: [] },
  { s: "我从来没见过这么大的雪。", expect: ["conglai", "guo-exp"], forbid: [] },
  { s: "他昨晚十二点才睡觉。", expect: ["cai-late"], forbid: [] },
  { s: "刚才有人找你。", expect: [], forbid: ["cai-late"] },
  { s: "他从包里拿出来一张照片。", expect: ["dir-comp"], forbid: [] },
  { s: "作业写完了。", expect: ["wan-result"], forbid: [] },
  // wave 3 patterns
  { s: "你是不是忘了带钥匙？", expect: ["shi-bu-shi"], forbid: [] },
  { s: "别担心，他会来的。", expect: ["hui-de"], forbid: [] },
  { s: "妈妈给我买了一本书。", expect: ["gei-benef", "le-completed"], forbid: [] },
  { s: "他在房间里看书。", expect: ["zai-loc"], forbid: [] },
  { s: "现在上海很热。", expect: [], forbid: ["zai-loc"] },
  { s: "我想和你一起去旅行。", expect: ["he-yiqi"], forbid: [] },
  { s: "我们明天见，好吗？", expect: ["tag-q"], forbid: [] },
  { s: "你家有几口人？", expect: ["ji-mw"], forbid: [] },
  { s: "他每天都去跑步。", expect: ["mei-dou"], forbid: [] },
  { s: "从北京到上海要三个小时。", expect: ["cong-dao"], forbid: [] },
  { s: "我家离公司很近。", expect: ["li-distance"], forbid: [] },
  { s: "我们聊了两个小时。", expect: ["le-duration"], forbid: [] },
  { s: "别哭了，没事的。", expect: ["bie-le"], forbid: [] },
  { s: "你喝茶还是喝咖啡？", expect: ["haishi-q"], forbid: [] },
  { s: "我还是学生。", expect: [], forbid: ["haishi-q"] },
  { s: "时间不早了，我们走吧。", expect: ["ba-sugg"], forbid: [] },
  { s: "今天天气真好啊！", expect: ["a-particle"], forbid: [] },
  { s: "他好像不太高兴。", expect: ["haoxiang"], forbid: [] },
  { s: "东西不错，不过有点贵。", expect: ["buguo", "youdian"], forbid: ["guo-exp"] },
  { s: "原来你在这儿！", expect: ["yuanlai"], forbid: [] },
  { s: "原来的计划取消了。", expect: [], forbid: ["yuanlai"] },
  { s: "没有票了，我们只好回家。", expect: ["zhihao"], forbid: [] },
  { s: "我刚到家。", expect: ["gang"], forbid: [] },
  { s: "有时间的话，我们见个面。", expect: ["de-hua"], forbid: [] },
  { s: "他六点就起床了。", expect: ["jiu-early"], forbid: [] },
  { s: "我们终于到了。", expect: ["zhongyu"], forbid: [] },
  { s: "其实我不太明白。", expect: ["qishi"], forbid: [] },
  { s: "今天比昨天冷多了。", expect: ["bi-duole", "bi"], forbid: [] },
  { s: "他比我更喜欢音乐。", expect: ["bi-geng", "bi"], forbid: [] },
  { s: "他什么都知道。", expect: ["qw-dou"], forbid: [] },
  { s: "我一点也不累。", expect: ["yi-ye-bu"], forbid: [] },
  { s: "有的人喜欢茶，有的人喜欢咖啡。", expect: ["youde-youde"], forbid: [] },
  { s: "他跑得像风一样快。", expect: ["xiang-yiyang", "de-comp"], forbid: [] },
  { s: "难怪他这么高兴。", expect: ["nanguai"], forbid: [] },
  { s: "我不得不提前离开。", expect: ["budebu"], forbid: ["pot-comp"] },
  { s: "你去超市的时候，顺便买点水果。", expect: ["shunbian", "de-shihou"], forbid: [] },
  { s: "既然你累了，就休息吧。", expect: ["jiran"], forbid: [] },
  { s: "他病了，因此没来上班。", expect: ["yinci"], forbid: [] },
  { s: "他在房间里走来走去。", expect: ["v-lai-v-qu", "zai-loc"], forbid: [] },
  { s: "请按照说明书操作。", expect: ["anzhao"], forbid: [] },
  { s: "通过学习，他进步很快。", expect: ["tongguo"], forbid: [] },
  { s: "他通过了考试。", expect: ["le-completed"], forbid: ["tongguo"] },
  { s: "坐车不如走路快。", expect: ["buru"], forbid: [] },
  { s: "我再也不去那家店了。", expect: ["zai-ye-bu"], forbid: ["zai-again"] },
  { s: "多穿点，免得感冒。", expect: ["miande"], forbid: ["de-comp"] },
  { s: "他宁可走路，也不坐车。", expect: ["ningke"], forbid: [] },
  { s: "凡是去过的人都说好。", expect: ["fanshi", "guo-exp"], forbid: [] },
  { s: "他之所以成功，是因为坚持。", expect: ["zhisuoyi"], forbid: ["yinwei-suoyi"] },
  { s: "除非下雨，我们一定去。", expect: ["chufei"], forbid: [] },
  { s: "一旦开始，就不能停下来。", expect: ["yidan"], forbid: ["yi-jiu"] },
  { s: "他说着说着就哭了。", expect: ["v-zhe-v-zhe"], forbid: [] },
  { s: "这件事非你去不可。", expect: ["fei-buke"], forbid: [] },
  { s: "我只是开玩笑而已。", expect: ["eryi", "zhishi"], forbid: [] },
  { s: "要不是你帮忙，我就迟到了。", expect: ["yaobushi"], forbid: [] },
  { s: "大人都搬不动，何况孩子呢？", expect: ["hekuang", "pot-comp"], forbid: [] },
];

const stats = {}; // id -> {tp, fp, fn}
const touch = (id) => (stats[id] ??= { tp: 0, fp: 0, fn: 0 });
let caseFailures = 0;

for (const c of CASES) {
  const got = new Set(detectGrammar(c.s, 10).map((g) => g.id));
  let ok = true;
  for (const id of c.expect) {
    touch(id);
    if (got.has(id)) stats[id].tp++;
    else {
      stats[id].fn++;
      ok = false;
      console.log(`MISS  ${id}  ${c.s}`);
    }
  }
  for (const id of c.forbid) {
    touch(id);
    if (got.has(id)) {
      stats[id].fp++;
      ok = false;
      console.log(`FALSE ${id}  ${c.s}`);
    }
  }
  if (!ok) caseFailures++;
}

let tp = 0;
let fp = 0;
let fn = 0;
for (const s of Object.values(stats)) {
  tp += s.tp;
  fp += s.fp;
  fn += s.fn;
}
const prec = tp / (tp + fp) || 0;
const rec = tp / (tp + fn) || 0;
console.log(`\n${CASES.length} sentences · ${caseFailures} with errors`);
console.log(
  `micro precision ${(prec * 100).toFixed(1)}%  recall ${(rec * 100).toFixed(1)}%  (tp ${tp} fp ${fp} fn ${fn})`
);
process.exit(caseFailures > 0 ? 1 : 0);
