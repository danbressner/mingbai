# Third-party data and software

Mingbai's own source code is licensed under the GNU General Public License,
version 3 or (at your option) any later version. The files below come from
other projects and keep their own licences. If you redistribute Mingbai, you
must keep these notices and follow each licence.

## CC-CEDICT — `data/cedict_ts.u8`
Chinese-English dictionary, © MDBG and the CC-CEDICT contributors.
Source: https://cc-cedict.org/wiki/ (downloads: https://www.mdbg.net/chinese/dictionary?page=cc-cedict)
Licence: Creative Commons Attribution-ShareAlike 4.0 International
(https://creativecommons.org/licenses/by-sa/4.0/). Unmodified.

## FrequencyWords — `data/freq.json`
Word frequency ranks derived from the Simplified Chinese list (zh_cn) compiled
by Hermit Dave from OpenSubtitles data; reduced here to a word → rank map of
the 20,000 most frequent Chinese words.
Source: https://github.com/hermitdave/FrequencyWords
Licence: content under Creative Commons Attribution-ShareAlike 4.0
International. The derived file is offered under the same licence.

## cjkvi-ids / CHISE — `data/ids.json`
Character decompositions (ideographic description sequences) for about 4,100
characters, derived from `ids.txt` in the cjkvi-ids project, which is derived
from the CHISE project's IDS data.
Sources: https://github.com/cjkvi/cjkvi-ids and https://www.chise.org/
Licence: GNU General Public License, version 2 or later, following CHISE.
The derived file is offered under the same terms.

## HSK 3.0 word lists — `data/hsk30-wordlist.txt`, `data/hsk.json`
From elkmovie/hsk30, a transcription of the official HSK 3.0 (2021) lists.
`hsk.json` is generated from the word list by `scripts/build-hsk.mjs`.
Source: https://github.com/elkmovie/hsk30
Licence: MIT.

## Chinese Grammar Wiki — `data/grammarwiki.json`
An index of 495 grammar points (level, name, pattern, one example, article
URL) taken from the Chinese Grammar Wiki by AllSet Learning.
Source: https://resources.allsetlearning.com/chinese/grammar/
Licence: Creative Commons Attribution-NonCommercial-ShareAlike 3.0 Unported
(https://creativecommons.org/licenses/by-nc-sa/3.0/).

**This file is not covered by the GPL.** It may be used and shared only for
non-commercial purposes, with attribution to AllSet Learning, and under the
same licence. It is used only by the grammar reference page and for links to
the wiki's articles. Mingbai's grammar detectors and the explanations shown
in the product were written for this project and are not derived from the
wiki's text. Anyone who wants to use Mingbai commercially must remove this
file.

## Hanzi Writer — `lib/vendor/hanzi-writer.min.js`
Stroke-order animation library by David Chanin.
Source: https://github.com/chanind/hanzi-writer
Licence: MIT.
Stroke data is not bundled. Hanzi Writer downloads it at run time from the
hanzi-writer-data project (derived from Make Me a Hanzi, Arphic Public
License) when a stroke animation is requested.

## FSRS
The review scheduler in `lib/fsrs.js` is an implementation of the FSRS-4.5
algorithm with its published default parameters.
Source: https://github.com/open-spaced-repetition

## Fonts and names
The demo video (`video/`) is built with Remotion (https://remotion.dev), whose
own licence applies to its use. Product and site names that appear in the
extension's list of suggested reading sites belong to their owners.
