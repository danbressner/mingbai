# 明白 Mingbai

A Chrome extension for learning Chinese from the real Chinese internet.

Open any Chinese article, press **Study this page**, and Mingbai works out
what stands between you and reading it: which words and grammar patterns you
still need, in what order to learn them, and how many short sessions that
takes. It then teaches them, a dozen at a time, and the article opens up line
by line as you go. What you learn carries over, so the next article starts
closer than the last one did.

明白 (míngbai) means "to understand".

> **Status.** This is a personal project, shared in case it is useful to
> others. It is not on the Chrome Web Store, there is no support promise, and
> things will change without notice.

![The route diagram](docs/img/route-diagram.png)

## What it does

**Routes.** An article becomes a destination. Mingbai splits it into short
lines and lists the *pieces* you lack: words, the building blocks several
words share (拍卖 before 拍卖会 and 拍卖行), and grammar patterns. Pieces are
ordered so the lines needing the fewest new ones open first. The route diagram
shows every session and, for each one, a tree from building blocks to words to
the lines they open.

**Sessions that teach before they test.** Each piece gets a card (meaning in
this article, audio, stroke order, the line it comes from) before any question
about it. Then you read the line, rebuild it, and say what it means. Misses
come back a few steps later. When a line's pieces are learned, it clears on
the article.

| A line clears | Rebuilding in layers |
| --- | --- |
| ![A line clearing on the fogged article](docs/img/line-cleared.png) | ![Layered rebuild](docs/img/layered-rebuild.png) |

**Layering** (needs an Anthropic key). Long news sentences hang a lot of detail
on a small core. Each line is first shown as its core ("it sold"), then grows
one layer at a time ("it sold for £28,000", "…at an auction in Kent"). You
read it that way, rebuild it that way, and it comes back in reviews that way.

**Reviews.** Everything you learn goes into a spaced-repetition deck
(FSRS-4.5): words, grammar patterns as fill-the-blank on sentences you actually
read, and whole lines.

**Library.** A searchable, filterable view of everything you have learned:
words, the characters they are made of, grammar and sentences, each linked to
where you met it and to related items.

![The library](docs/img/library.png)

**Reading tools.** A hover dictionary that waits until your mouse rests
(pinyin, tones, frequency, character components), a sentence lens that shows
segmentation and structure, 145 grammar detectors that light up patterns on the
page, inline glosses for words above your level, and marking of words you
know. See [docs/FEATURES.md](docs/FEATURES.md).

**Also:** a stats page, a Mandarin conversation partner (对话), an Analyzer
window for picking apart sentences, article quizzes, and a new-tab page with
your due reviews.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder.
4. Open the popup, click ⚙️, and set **My level** (your HSK level). Until you
   do, every word counts as new and routes will look far longer than they are.
5. Optional: add API keys in the same Settings page (see below).

To try it without leaving your machine, drag `demo-page.html` into a tab.

Two things to know before installing: the extension runs on every page you
visit (it has to, to offer lookups anywhere), and it replaces Chrome's new-tab
page. Remove the `chrome_url_overrides` entry in `manifest.json` if you don't
want the latter.

## API keys, cost and privacy

Mingbai has no server and no telemetry. Your vocabulary, reviews and settings
live in your browser's extension storage, and Settings has a one-file backup.

Two optional keys, both yours:

- **Anthropic API key.** Used for meanings in context, translations, the
  three-way meaning check, sentence layering, article quizzes, writing
  feedback and 对话. When you use those features, the text involved (lines of
  the article you are studying, the sentence you asked about, your chat
  messages) is sent from your browser directly to `api.anthropic.com`.
  Responses are cached so the same request is not paid for twice. You pay
  Anthropic for usage.
- **Google Cloud Text-to-Speech key.** Used for better voices. Without it the
  browser's built-in voices are used.

Keys are stored unencrypted in the extension's local storage on your machine.
They are never written into backups. Anyone with access to your browser
profile can read them, so use a key you can revoke.

**Without any key** you still get routes, the route diagram, sessions with
self-rated meaning checks, reviews, the library, the hover dictionary, the
lens, grammar detection and stats. Function words and measure words get their
meaning from context by rule. You do not get layering, in-context meanings for
ordinary words, or sentence cards.

## Development

No build step: the extension runs straight from the source files.

```sh
node scripts/test.mjs        # unit tests
node scripts/benchmark.mjs   # grammar detectors against labelled trap sentences
```

- `tools/` drives the extension in Chrome for Testing for end-to-end checks
  and screenshots. See [tools/README.md](tools/README.md).
- `scripts/capture_pages.sh` screenshots every page with seeded data.
- `video/` is a Remotion project that renders the demo video. See
  [video/README.md](video/README.md).
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains the architecture, the
  route planner and the known limitations.

Contributions are welcome, with no promise of a quick reply. Good places to
help: handling for specific sites, new grammar detectors (each needs example
and trap sentences in the benchmark), and sense selection for ordinary words.

## Data and licences

The code is licensed under **GPL-3.0-or-later** (see [LICENSE](LICENSE) and [COPYRIGHT](COPYRIGHT)).
Bundled data keeps its own licence. Full details and attributions are in
[NOTICE.md](NOTICE.md).

| File | Source | Licence |
| --- | --- | --- |
| `data/cedict_ts.u8` | CC-CEDICT | CC BY-SA 4.0 |
| `data/freq.json` | FrequencyWords (OpenSubtitles) | CC BY-SA 4.0 |
| `data/ids.json` | cjkvi-ids / CHISE | GPL-2.0-or-later |
| `data/hsk.json`, `data/hsk30-wordlist.txt` | elkmovie/hsk30 | MIT |
| `data/grammarwiki.json` | Chinese Grammar Wiki, AllSet Learning | **CC BY-NC-SA 3.0, non-commercial only** |
| `lib/vendor/hanzi-writer.min.js` | Hanzi Writer | MIT |

`data/grammarwiki.json` is **not** covered by the GPL and may not be used
commercially. It only powers the grammar reference page and the links out to
the wiki; delete it and everything else still works. The grammar detectors and
their explanations are original to this project.

## Acknowledgements

CC-CEDICT and its contributors, AllSet Learning's Chinese Grammar Wiki, the
CHISE and cjkvi-ids projects, Hermit Dave's FrequencyWords, elkmovie's HSK 3.0
lists, Hanzi Writer, the FSRS scheduling algorithm, and Remotion.
