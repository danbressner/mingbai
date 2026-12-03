# Feature reference

A fuller description of the reading tools than the README gives. Routes, layering and the library are described in the README and in [DEVELOPMENT.md](DEVELOPMENT.md).

## Reading UX (calm by design)

- **Nothing appears while your mouse is moving.** Rest on a word ~¼s and a slim
  one-line **pill** shows (word · pinyin · gloss · ⚡pattern chip). Keep resting
  or tap **Shift** for the full card; the card opens *below* the line you're
  reading, anchored to the word rather than chasing the cursor.
- **Structure lights up on the page**: the hovered sentence gets a faint wash,
  and every detected grammar marker glows amber — both halves of paired
  constructions (虽然…但是, 无论…都) light up together across the sentence.
- **X opens the sentence lens**: the sentence re-rendered with visible word
  segmentation (pinyin under each word), markers in amber, the pattern
  template(s) beneath, and a translation if an API key is set.
- **Dock popup in corner** (popup setting): the full card pins to the
  bottom-right instead of floating near the text — nothing is ever covered.
- **Zebra mode** (popup setting): alternating faint tints on every word reveal
  segmentation across the whole page — structure training wheels.
- **?** collapses/expands the keyboard-hint footer.
- **P pins the popup**: it stays put while you move the mouse, gets an amber
  border, and becomes clickable — with buttons for listen, save word, save
  pattern, card↔lens toggle, and the Analyzer.
- **W sends to the Analyzer**: a separate window (📌-able next to your
  browser) where sentences queue up as you read. Each one is dissected —
  click any word to see its meaning and select it, tick the grammar patterns
  you want — then one button adds exactly your selection to the SRS. Nothing
  enters your reviews unless you chose it there (A/G while reading still work
  for instant saves).

## Usage

- **Hover** Chinese text on any page → popup with pinyin + definitions; the
  exact characters the popup describes are highlighted on the page — blue for
  new words, green for words already in your vocabulary. Matching is
  cursor-covering: hovering 国 inside 中国人 finds 中国人, with shorter
  alternatives listed below.
- **Saved words are marked everywhere**: every page you visit shows a subtle
  green underline on words in your vocabulary, updating live the moment you
  save a new one (toggle in the toolbar popup)
- **HSK 3.0 badges** show each word's level (1–6, or the 7–9 band)
- **A** while the popup is visible → save the word to your vocabulary
- **Esc** → hide the popup
- **Alt+M** → toggle lookup on/off (also a switch in the toolbar popup)
- **Toolbar popup** → vocab count, recent words, **Export TSV**
  (imports directly into Anki or Pleco: `word  traditional  pinyin  definitions`)
- **Gloss mode (Alt+G)** → graded reading: every word that is *not* in your
  vocabulary and *above* your HSK level (set "My level" in the toolbar popup)
  gets a small pinyin + English annotation above it, textbook-style, with an
  amber dotted underline. Words you save lose their gloss instantly —
  saving a word "graduates" it out of glossing and into green highlighting.
  Powered entirely by the local dictionary; no network, no API key.
- **Grammar layer** (designed around the second-language-acquisition evidence:
  corrective feedback and explicit instruction beat passive highlighting):
  - **Pattern detection in the wild**: hovering a sentence also detects which of
    145 grammar patterns it uses (把/被, the uses of 了, 过, 着, 是…的,
    得/地 complements, paired conjunctions…) and shows the pattern, its HSK
    level, and a 1-line original explanation right in the popup. Press **G** to
    save the pattern with that very sentence as an exemplar, or **R** to open
    the full Chinese Grammar Wiki article on the pattern.
  - **Grammar reference (📖 in the popup)**: a searchable, level-filtered index
    of all 495 leveled Chinese Grammar Wiki grammar points (A1–C1), each
    linking to its article. Inventory used under CC BY-NC-SA for personal,
    non-commercial study, with attribution on the page.
  - **Grammar SRS**: saved patterns join the review queue as production-cloze
    cards (fill the blank: 了/过/着?) built from sentences you actually read,
    with exemplars rotating so you learn the construction, not one sentence.
    Confusable patterns (了/过, 把/被, 得/地) are deliberately interleaved.
  - **Writing practice with AI feedback**: on any grammar card, write your own
    sentence using the pattern. With an Anthropic API key set (toolbar popup →
    AI feedback settings), Claude checks it — hint first, correction only after
    you retry (retry-first feedback has the strongest evidence of any digital
    grammar intervention). Without a key, you self-check against exemplars.
  - **Page difficulty analysis**: the toolbar popup's 📊 button grades the
    current page — % of words you know, verdict against the 95/98%
    comprehensible-input thresholds, and the grammar points present with the
    max HSK grammar level.
- **Review** → built-in flashcards scheduled by FSRS-4.5. The toolbar icon
  shows a badge with the number of due cards; the Review button opens a
  full-tab session (Space to reveal, 1–4 to grade Again/Hard/Good/Easy, with
  the resulting interval shown on each button). "Again" cards repeat within
  the session.

## More features

- **Audio everywhere**: press **S** on the hover popup or in reviews to hear the
  word/sentence (Chrome's built-in zh-CN TTS; 🔊 button in reviews too)
- **Sentence translation**: press **T** on a hovered sentence for a full English
  translation (API key required; cached so sentences are never re-translated)
- **Tone-colored hanzi** in the popup and on review cards (1 red, 2 green,
  3 blue, 4 purple, neutral gray)
- **Processing-Instruction cards**: 把/被/比 patterns saved from reading also
  generate comprehension questions ("who ended up with what?") that require
  decoding the structure — mixed 50/50 with cloze cards in review
- **Smart suggestions**: words you've looked up 3+ times without saving appear
  in the toolbar popup with a one-click add
- **Name suppression**: likely personal names (surname + given-name runs) are no
  longer glossed character-by-character in gloss mode
- **Stats page (📈)**: words/patterns/reviews/streak/retention tiles,
  cumulative vocabulary growth, daily review activity, 7-day due forecast, and
  HSK-level distribution
- **New-tab page**: greeting, due-card count, streak, and a curated list of
  Chinese reading sites grouped by difficulty, ordered around your HSK level
  (remove `chrome_url_overrides` in manifest.json if you want your old new tab)
- **Backup/restore**: full JSON export/import of all learning data from the
  toolbar popup (API key deliberately excluded from backups)

## Learning loop

- **Listening layer**: ~⅓ of word reviews are 🎧 listening cards (hear first,
  recall, then see); **D** in the lens plays the sentence at shadowing speed;
  S everywhere speaks through the configured voice.
- **Neural voices (optional)**: add a Google Cloud TTS key in the popup →
  WaveNet Mandarin voices with a persistent audio cache (repeats are free).
  Without a key, the best available system voice is picked (network voices
  preferred over the robotic local default).
- **Comprehension-over-time chart** (📈): every 📊 page analysis is logged,
  and stats now charts % known per page across time — the "is the Chinese
  internet getting easier for me" line.
- **Character network**: word cards show each character's own meaning plus
  the words in *your* vocabulary that share it (认可 → 认: 认为、认识).
- **Frequency ranks**: top-10k words show a #rank badge (OpenSubtitles
  zh 20k list in `data/freq.json`); suggestions tie-break toward frequent words.
- **Leech handling**: cards failed 5+ times show a banner with one-click
  Suspend (excluded from due counts) or Rework-in-Analyzer.
- **Typed answers** (popup setting): grammar cloze accepts typed hanzi or
  toneless pinyin instead of multiple choice.
- **🧠 Article quiz**: one click in the popup sends the page text to Claude for
  3 comprehension questions, delivered to the Analyzer with scoring.

## Stats, speaking and characters

- **Passive logging**: every page you read quietly logs comprehension (1/host/6h)
  and daily characters-read — the stats charts now build themselves.
- **Reading volume chart + "characters read today" tile** on 📈.
- **Review nudge**: a Chrome notification when ≥10 cards are due (max one per
  20h, daytime only; click opens reviews).
- **Tuning knobs** in the popup: dwell delay (fast/normal/relaxed) and
  listening-card ratio (off → half).
- **💬 对话 (talk.html)**: conversation practice with 小明 — speak (Chrome's
  Mandarin speech recognition) or type; replies are calibrated to your HSK
  level, recent vocabulary, and saved grammar patterns; errors come back as a
  gentle 💡 recast; every reply is spoken aloud, with 🐢 slow replay and
  ↗ send-to-Analyzer per message. Needs the Anthropic API key.
- **Character decomposition**: hover cards show real components with meanings
  (认 〔讠 speech + 人 person〕) from cjkvi-ids data (4,129 chars).
- **✍️ Stroke-order animation** (hanzi-writer, vendored MIT) on review answers
  and Analyzer word details; stroke data fetched on demand.
- **LLM PI questions**: saving any of the 72 patterns without a deterministic
  template now generates a comprehension question in the background (API key).
- **Detector benchmark**: `node scripts/benchmark.mjs` — 58 labeled sentences
  with traps; currently 100% precision/recall after it caught two real bugs
  (把手 false positive, 帮不上 missed potential complement).
- **Site adapters**: editable areas are never glossed/popped; Bilibili danmaku
  and Zhihu editors excluded; stale highlights are dropped when virtualized
  feeds recycle DOM nodes.

## Popup and settings

- The **toolbar popup** is now a slim daily driver: master on/off, the Review
  CTA with due count, three quick pills (gloss / zebra / dock), analyze +
  quiz, nav to Grammar/Stats/对话/Analyzer, and lookup suggestions.
- Everything else moved to a proper **⚙️ Settings page** (`options.html`,
  also reachable via right-click → Options): Reading (highlights, gloss,
  zebra, dock, dwell, HSK level), Reviews (listening ratio, typed cloze),
  AI keys (Anthropic + Google TTS with voice test), and Data (TSV export,
  JSON backup/restore) — each with explanatory subtext.
- The demo pipeline is fully scripted: `scripts/capture_pages.sh` boots
  **Chrome for Testing** (branded Chrome ignores `--load-extension`) headlessly
  with the extension loaded, seeds rich demo data via `seed.html?preset=…`,
  and screenshots every surface — popup, review (grammar cloze), stats,
  grammar reference, Analyzer, 对话, settings, new tab, plus gloss/zebra/known
  modes on `demo-page.html` served by `scripts/delay_server.py` (a stalling
  /delay endpoint defeats the virtual-time starvation of content scripts).
  left-rail interactive page: scrollspy nav, a five-step reading filmstrip,
  reading-mode tabs, a lightbox on every screenshot, a playable keyboard
  grid, and the 50s tour video behind a button. Screenshot assets are
- The brand mark is the single character 明 with its 日 component amber and
  月 teal (never 日月 as separate glyphs) — sources in `branding/icon.html`
  split-tone glyph for video title cards.
- Alt+M / Alt+G are chrome.commands, with an in-page fallback in content.js
  that also adds Alt+Z (zebra) — so the toggles work even where Chrome's
  command shortcuts don't reach.
- The shipped marketing tour is a **Remotion** project in `video/`: fourteen
  scenes of motion design as React code (`src/scenes/`), about 100 seconds.
  Order: title, stats, six scenes in `Study.tsx` (destination card with the
  article under fog; piece card and quiz; reading a line in layers and
  rebuilding it in layers; session done and the fog lifting; the route
  diagram; the library with a search), then hover reading, lens, modes, 对话,
  chart, close. The soundtrack is
  synthesized (`scripts/make_music.py`, numpy → wav, 124 BPM) and its
  structure constants follow the scene boundaries, so when scenes change
  length, update `N_BARS`, `BREAKS` and `FULL_END` there.
  `python3 scripts/make_music.py` then `npm run render` rebuilds
  `out/tour.mp4`, which deploys to the site as `mingbai/mingbai-demo.mp4`.
  **The video is not regenerated automatically: redo it whenever a headline
  feature changes.**
  into `branding/mingbai-demo.mp4` — a 50s, three-chapter full product tour
  (Read / Remember / Measure & talk) with title cards, captions, a synthetic
  cursor and cross-fades — plus a reading-only GIF fallback and
  `mingbai-lens.gif` (card→lens close-up).
  All three ship with the product docs.

## Grammar coverage

- **145 detectors** (from 75): A-level fills (是不是, 会…的, 给-benefactive,
  在…里/上, 和…一起, tag questions, 几+MW, 每…都, 从…到, 离, duration 了,
  别…了, 还是-choice, 吧/啊 particles), B1 depth (好像, 不过, 于是, 原来,
  只好, 本来, 差不多, 刚, …的话, 就-earliness, 终于, 其实, 比…多了/更,
  question-word+都, 一…也不, 像…一样 …), and B2/C1 (难怪, 不得不, 以来,
  顺便, 既然, 因此, V来V去, 按照/根据/通过, 不如, 再也不, 以便, 免得, 何况,
  宁可, 凡是, 之所以…是因为, 除非, 一旦, V着V着, 非…不可, 而已, 要不是 …).
  126 of 145 deep-link to their Grammar Wiki articles.
- **Benchmark doubled**: 113 labelled sentences incl. new traps (原来的,
  他通过了考试, 我还是学生, 现在…) — 100% precision/recall.
- **Review any wiki point**: the 📖 reference page now has a ＋review button on
  every one of the 495 points — detector or not, it enters SRS as a
  recognition card built on the wiki's example, with the article linked.
- **Coverage telemetry**: the stats page shows what share of sentences you
  hover contain ≥1 detectable pattern (local only).

### What's left that regex can't reach (the parser/ML frontier)
- Separable verbs (帮…忙, 见…面) and their infixed forms
- Topic-comment restructuring and fronted-object sentences
- Serial-verb chains (连动句) and pivot constructions (兼语句)
- Reduplication families beyond V来V去/V着V着 (AABB, ABAB adjectives)
- Sense-level disambiguation (就/才 adverb senses, 给 passive vs benefactive,
  通过 verb vs preposition beyond punctuation heuristics)
- Long-distance dependencies where the pair spans clauses (把…给+V, 连…都
  with embedded clauses)
These need dependency parsing or a trained tagger; everything short of that
is now in.

