// Mingbai content script: hover any Chinese word to see pinyin + definitions.
// Press A while the popup is visible to save the word; Escape hides it.
(() => {
  const LOOKUP_WINDOW = 12; // max characters after the cursor sent for lookup
  const LOOKBACK = 11; // max characters before the cursor (word may start earlier)

  let enabled = true;
  let highlightKnown = true;
  let glossMode = false;
  let docked = false; // pin the card to the corner instead of the cursor
  let zebra = false; // word-boundary tinting across the page
  let hintsCollapsed = false;
  let host = null;
  let box = null;
  let lastKey = "";
  let current = null; // top lookup result currently displayed
  let currentGrammar = null; // first detected grammar point in the sentence
  let currentSentence = null;
  let currentResp = null; // last lookup response (words + grammar)
  let sentInfo = null; // sentence text + DOM mapping for structure highlights
  let wordRange = null; // DOM range of the matched word (anchors the popup)
  let stage = null; // null | "pill" | "card" | "lens"
  let pinned = false; // pinned popups persist and become clickable
  let lookupSeq = 0;
  const lensCache = new Map();
  let hoverTarget = null; // { node, windowStart } of the hovered text window

  const canHighlight = typeof Highlight !== "undefined" && CSS.highlights;

  // Highlight exactly the characters the popup is describing, using the CSS
  // Custom Highlight API (no DOM mutation, so pages can't break or flicker).
  // `start` is the match offset within the lookup window.
  function highlightMatch(start, len, saved) {
    if (!hoverTarget) return;
    const { node, windowStart } = hoverTarget;
    try {
      const from = windowStart + start;
      const range = document.createRange();
      range.setStart(node, Math.min(from, node.data.length));
      range.setEnd(node, Math.min(from + len, node.data.length));
      wordRange = range; // popup anchor + hover-retention area
      if (!canHighlight) return;
      const h = new Highlight(range);
      h.priority = 3; // above the page-wide known-word highlight
      CSS.highlights.set(saved ? "mingbai-word-saved" : "mingbai-word", h);
      CSS.highlights.delete(saved ? "mingbai-word" : "mingbai-word-saved");
    } catch {
      /* detached node etc.; skip highlight */
    }
  }

  // ---- sentence-structure highlights (markers + sentence wash) ----

  function domPosFromFull(info, idx) {
    for (let i = 0; i < info.segments.length; i++) {
      const seg = info.segments[i];
      const end = seg.startInFull + seg.node.data.length;
      if (idx >= seg.startInFull && (idx < end || i === info.segments.length - 1))
        return { node: seg.node, offset: Math.min(idx - seg.startInFull, seg.node.data.length) };
    }
    return null;
  }

  function structureHighlights(hits) {
    if (!canHighlight || !sentInfo) return;
    clearStructure();
    try {
      const s0 = domPosFromFull(sentInfo, sentInfo.sentStart);
      const s1 = domPosFromFull(sentInfo, sentInfo.sentEnd);
      if (s0 && s1) {
        const sr = document.createRange();
        sr.setStart(s0.node, s0.offset);
        sr.setEnd(s1.node, s1.offset);
        const H = new Highlight(sr);
        H.priority = 1;
        CSS.highlights.set("mingbai-sentence", H);
      }
      const mh = new Highlight();
      mh.priority = 4;
      for (const g of hits || []) {
        for (const c of g.cues || [g.cue]) {
          const a = domPosFromFull(sentInfo, sentInfo.sentStart + c.index);
          const b = domPosFromFull(sentInfo, sentInfo.sentStart + c.index + c.len);
          if (!a || !b) continue;
          const r = document.createRange();
          r.setStart(a.node, a.offset);
          r.setEnd(b.node, b.offset);
          mh.add(r);
        }
      }
      if (mh.size) CSS.highlights.set("mingbai-marker", mh);
    } catch {
      /* layout changed; skip */
    }
  }

  function clearStructure() {
    if (!canHighlight) return;
    CSS.highlights.delete("mingbai-marker");
    CSS.highlights.delete("mingbai-sentence");
  }

  function clearHighlight() {
    if (!canHighlight) return;
    CSS.highlights.delete("mingbai-word");
    CSS.highlights.delete("mingbai-word-saved");
  }

  // ---- Page-wide highlighting of saved ("learning") words ----

  let knownWords = null; // Set of saved word forms (simp + trad)
  let maxKnownLen = 0;
  let scanTimer = null;
  const knownHighlight = canHighlight ? new Highlight() : null;
  if (knownHighlight) {
    knownHighlight.priority = 1;
    CSS.highlights.set("mingbai-known", knownHighlight);
  }

  async function loadVocab() {
    const { vocab = {} } = await chrome.storage.local.get("vocab");
    knownWords = new Set();
    maxKnownLen = 0;
    for (const w of Object.values(vocab)) {
      for (const form of [w.word, w.s, w.t]) {
        if (!form) continue;
        knownWords.add(form);
        if (form.length > maxKnownLen) maxKnownLen = form.length;
      }
    }
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanPage, 600);
  }

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);
  const MAX_PAGE_MARKS = 3000;

  function scanPage() {
    if (!canHighlight || !knownWords) return;
    knownHighlight.clear();
    if (!enabled || !highlightKnown || knownWords.size === 0) return;
    if (!document.body) return;
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const p = node.parentElement;
          if (!p || SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
          return /[㐀-鿿]/.test(node.data)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        },
      }
    );
    let count = 0;
    for (
      let node = walker.nextNode();
      node && count < MAX_PAGE_MARKS;
      node = walker.nextNode()
    ) {
      const data = node.data;
      for (let i = 0; i < data.length && count < MAX_PAGE_MARKS; ) {
        if (!isHanChar(data[i])) {
          i++;
          continue;
        }
        let matched = 0;
        for (let len = Math.min(maxKnownLen, data.length - i); len >= 1; len--) {
          if (knownWords.has(data.slice(i, i + len))) {
            matched = len;
            break;
          }
        }
        if (matched) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + matched);
          knownHighlight.add(r);
          count++;
          i += matched;
        } else {
          i++;
        }
      }
    }
  }

  // ---- Inline glossing of unknown words (graded reading mode) ----

  let glossTimer = null;
  let glossing = false;

  function scheduleGloss() {
    clearTimeout(glossTimer);
    glossTimer = setTimeout(glossPage, 700);
  }

  const GLOSS_BATCH = 400; // text nodes per pass; more passes follow if needed

  // UI chrome and headlines: glossing these breaks layouts badly (ruby makes
  // each word at least as wide as its annotation) and translating site
  // navigation is rarely what the reader wants.
  const GLOSS_SKIP_SELECTOR =
    "h1, nav, header, button, select, option, label, " +
    '[role="button"], [role="navigation"], [role="menubar"], [role="tablist"], [role="menu"]';
  const GLOSS_MAX_FONT_PX = 32; // skip display-size text (headlines)

  function glossableNode(node) {
    const p = node.parentElement;
    if (!p || SKIP_TAGS.has(p.tagName)) return false;
    if (p.closest("ruby.mingbai-gloss, rt")) return false;
    if (p.closest(GLOSS_SKIP_SELECTOR)) return false;
    if (p.closest(siteSkipSel)) return false;
    // Need at least 2 Han chars: single-character labels are usually UI.
    const han = node.data.match(/[㐀-鿿]/g);
    if (!han || han.length < 2) return false;
    if (parseFloat(getComputedStyle(p).fontSize) > GLOSS_MAX_FONT_PX)
      return false;
    return true;
  }

  async function glossPage() {
    if (!glossMode || !enabled || !document.body || glossing) return;
    glossing = true;
    let hadMore = false;
    try {
      const nodes = [];
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            return glossableNode(node)
              ? NodeFilter.FILTER_ACCEPT
              : NodeFilter.FILTER_SKIP;
          },
        }
      );
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (nodes.length >= GLOSS_BATCH) {
          hadMore = true;
          break;
        }
        nodes.push(n);
      }
      if (nodes.length === 0) return;
      let tokenLists;
      try {
        tokenLists = await chrome.runtime.sendMessage({
          type: "gloss",
          texts: nodes.map((n) => n.data),
        });
      } catch {
        return; // extension reloaded; ignore
      }
      if (!Array.isArray(tokenLists)) return;
      nodes.forEach((node, idx) => {
        const tokens = tokenLists[idx];
        if (!tokens || tokens.length === 0 || !node.isConnected) return;
        // Apply from the end so earlier offsets stay valid after splits.
        for (let k = tokens.length - 1; k >= 0; k--) {
          const t = tokens[k];
          if (t.start + t.word.length > node.data.length) continue;
          if (node.data.substr(t.start, t.word.length) !== t.word) continue;
          const wordNode = node.splitText(t.start);
          wordNode.splitText(t.word.length);
          const ruby = document.createElement("ruby");
          ruby.className = "mingbai-gloss";
          const rt = document.createElement("rt");
          rt.setAttribute("aria-hidden", "true"); // keep screen readers clean
          rt.textContent = t.g ? `${t.p} · ${t.g}` : t.p;
          wordNode.replaceWith(ruby);
          ruby.append(wordNode, rt);
        }
      });
    } finally {
      glossing = false;
      if (hadMore) scheduleGloss();
    }
  }

  function unglossPage() {
    for (const ruby of document.querySelectorAll("ruby.mingbai-gloss")) {
      const text = ruby.firstChild ? ruby.firstChild.textContent : "";
      ruby.replaceWith(document.createTextNode(text));
    }
  }

  // Remove glosses from words that just entered the vocabulary.
  function pruneGlosses() {
    if (!knownWords) return;
    for (const ruby of document.querySelectorAll("ruby.mingbai-gloss")) {
      const w = ruby.firstChild?.textContent;
      if (w && knownWords.has(w)) ruby.replaceWith(document.createTextNode(w));
    }
  }

  // ---- zebra: alternating faint tints on word boundaries page-wide ----

  let zebraTimer = null;
  let zebraScanning = false;
  const zebraA = canHighlight ? new Highlight() : null;
  const zebraB = canHighlight ? new Highlight() : null;
  if (zebraA) {
    zebraA.priority = 0;
    zebraB.priority = 0;
    CSS.highlights.set("mingbai-zebra-a", zebraA);
    CSS.highlights.set("mingbai-zebra-b", zebraB);
  }

  function scheduleZebra() {
    clearTimeout(zebraTimer);
    zebraTimer = setTimeout(zebraScan, 800);
  }

  async function zebraScan() {
    if (!canHighlight || zebraScanning) return;
    zebraA.clear();
    zebraB.clear();
    if (!zebra || !enabled || !document.body) return;
    zebraScanning = true;
    try {
      const nodes = [];
      let chars = 0;
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            const p = node.parentElement;
            if (!p || SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
            if (p.closest("rt")) return NodeFilter.FILTER_REJECT;
            return /[㐀-鿿]/.test(node.data)
              ? NodeFilter.FILTER_ACCEPT
              : NodeFilter.FILTER_SKIP;
          },
        }
      );
      for (let n = walker.nextNode(); n && chars < 25000; n = walker.nextNode()) {
        nodes.push(n);
        chars += n.data.length;
      }
      if (!nodes.length) return;
      let spans;
      try {
        spans = await chrome.runtime.sendMessage({
          type: "segmentTexts",
          texts: nodes.map((n) => n.data),
        });
      } catch {
        return;
      }
      if (!Array.isArray(spans)) return;
      let flip = false;
      let count = 0;
      nodes.forEach((node, i) => {
        if (!node.isConnected || count > 4000) return;
        for (const [s, l] of spans[i] || []) {
          if (s + l > node.data.length) continue;
          const r = document.createRange();
          r.setStart(node, s);
          r.setEnd(node, s + l);
          (flip ? zebraB : zebraA).add(r);
          flip = !flip;
          count++;
        }
      });
    } finally {
      zebraScanning = false;
    }
  }

  function collectPageTexts(capChars) {
    const texts = [];
    let chars = 0;
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const p = node.parentElement;
          if (!p || SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
          if (p.closest("rt")) return NodeFilter.FILTER_REJECT;
          return /[㐀-鿿]/.test(node.data)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        },
      }
    );
    for (let n = walker.nextNode(); n && chars < capChars; n = walker.nextNode()) {
      texts.push(n.data);
      chars += n.data.length;
    }
    return { texts, chars };
  }

  // Passive comprehension/volume logging: a few seconds after load, measure
  // the page quietly so the stats charts build themselves from real browsing.
  let passiveDone = false;
  function passiveAnalyze() {
    if (passiveDone || !enabled) return;
    passiveDone = true;
    const { texts, chars } = collectPageTexts(20000);
    if (chars < 200) return;
    chrome.runtime
      .sendMessage({ type: "analyze", texts, passive: true, host: location.hostname })
      .catch(() => {});
  }

  const observer = new MutationObserver(() => {
    // Virtualized feeds (Zhihu etc.) recycle DOM nodes: if the highlighted
    // word's node is gone, drop stale highlight ranges immediately.
    if (wordRange && !wordRange.startContainer.isConnected) {
      clearHighlight();
      clearStructure();
      if (!pinned) hide();
    }
    scheduleScan();
    if (glossMode) scheduleGloss();
    if (zebra) scheduleZebra();
  });
  function startScanner() {
    if (!document.body) return;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    scheduleScan();
    if (glossMode) scheduleGloss();
    if (zebra) scheduleZebra();
    setTimeout(passiveAnalyze, 4500);
  }

  (async () => {
    const v = await chrome.storage.local.get({
      enabled: true,
      highlightKnown: true,
      glossMode: false,
      docked: false,
      zebra: false,
      hintsCollapsed: false,
      dwellMs: 260,
    });
    enabled = v.enabled;
    highlightKnown = v.highlightKnown;
    glossMode = v.glossMode;
    docked = v.docked;
    zebra = v.zebra;
    hintsCollapsed = v.hintsCollapsed;
    dwellMs = v.dwellMs;
    await loadVocab();
    if (document.body) startScanner();
    else document.addEventListener("DOMContentLoaded", startScanner);
  })();

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    if (changes.enabled) {
      enabled = changes.enabled.newValue;
      if (!enabled) {
        hide();
        unglossPage();
      } else if (glossMode) {
        scheduleGloss();
      }
      scheduleScan();
    }
    if (changes.highlightKnown) {
      highlightKnown = changes.highlightKnown.newValue;
      scheduleScan();
    }
    if (changes.glossMode) {
      glossMode = changes.glossMode.newValue;
      if (glossMode) scheduleGloss();
      else unglossPage();
    }
    if (changes.hskLevel && glossMode) {
      unglossPage();
      scheduleGloss();
    }
    if (changes.vocab) {
      await loadVocab();
      pruneGlosses();
      scheduleScan();
    }
    if (changes.docked) docked = changes.docked.newValue;
    if (changes.dwellMs) dwellMs = changes.dwellMs.newValue;
    if (changes.hintsCollapsed) hintsCollapsed = changes.hintsCollapsed.newValue;
    if (changes.zebra) {
      zebra = changes.zebra.newValue;
      scheduleZebra();
    }
  });

  function isHanChar(ch) {
    if (!ch) return false;
    const code = ch.codePointAt(0);
    return (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0xf900 && code <= 0xfaff)
    );
  }

  function ensureBox() {
    if (box) return;
    host = document.createElement("div");
    host.style.cssText =
      "position:fixed;z-index:2147483647;top:0;left:0;pointer-events:none;";
    const shadow = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      .mb-box {
        position: fixed;
        max-width: 340px;
        background: #1c1d21;
        color: #e8e8ea;
        border: 1px solid #3a3b40;
        border-radius: 8px;
        padding: 10px 12px;
        font: 13px/1.45 -apple-system, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif;
        box-shadow: 0 4px 18px rgba(0,0,0,.35);
        display: none;
      }
      .mb-word { font-size: 20px; margin-right: 8px; }
      .mb-trad { color: #9a9ba2; font-size: 15px; }
      .mb-pinyin { color: #6fc3ff; font-size: 14px; margin: 2px 0 6px; }
      .mb-def { margin: 0 0 2px; color: #cfd0d4; }
      .mb-alt { border-top: 1px solid #3a3b40; margin-top: 8px; padding-top: 6px; }
      .mb-alt .mb-word { font-size: 15px; }
      .mb-alt .mb-pinyin { font-size: 12px; margin: 0 0 2px; }
      .mb-alt .mb-def { font-size: 12px; color: #a7a8ae; }
      .mb-foot { margin-top: 8px; font-size: 11px; color: #8a8b92; }
      .mb-saved { color: #7ed98a; }
      .mb-hsk {
        display: inline-block; vertical-align: 3px; margin-left: 6px;
        font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 8px;
        color: #15161a;
      }
      .mb-hsk-1 { background: #7ed98a; }
      .mb-hsk-2 { background: #a8d96f; }
      .mb-hsk-3 { background: #d9cf6f; }
      .mb-hsk-4 { background: #d9a86f; }
      .mb-hsk-5 { background: #d9846f; }
      .mb-hsk-6 { background: #d96f8a; }
      .mb-hsk-7 { background: #b06fd9; }
      .mb-gram {
        border-top: 1px solid #3a3b40; margin-top: 8px; padding-top: 7px;
      }
      .mb-gram-name { color: #f0c674; font-weight: 600; }
      .mb-gram-zh { color: #9a9ba2; margin-left: 6px; font-size: 12px; }
      .mb-gram-expl { color: #b8b9be; font-size: 12px; margin-top: 2px; }
      .mb-gram-more { color: #8a8b92; font-size: 11px; margin-top: 3px; }
      .mb-gram-saved { color: #7ed98a; font-size: 11px; }
      .mb-chars {
        border-top: 1px solid #3a3b40; margin-top: 8px; padding-top: 6px;
        font-size: 12px; color: #9a9ba2;
      }
      .mb-chars .ch { font-size: 14px; color: #e8e8ea; }
      .mb-chars .rel { color: #7ed98a; }
      .mb-freq {
        display: inline-block; font-size: 10px; color: #8a8b92; margin-left: 6px;
        border: 1px solid #3a3b40; border-radius: 8px; padding: 0 6px; vertical-align: 2px;
      }
      .mb-t1 { color: #e06c6c; } .mb-t2 { color: #78c878; }
      .mb-t3 { color: #6fa8ff; } .mb-t4 { color: #c08ae0; }
      .mb-t5 { color: #b8b9be; }
      .mb-tx {
        border-top: 1px solid #3a3b40; margin-top: 8px; padding-top: 7px;
        color: #cfd0d4; font-size: 13px; font-style: italic;
      }
      .mb-box.mb-pill {
        padding: 5px 11px; white-space: nowrap; max-width: none;
        display: flex; align-items: baseline; gap: 8px; border-radius: 16px;
      }
      .mb-pill-w { font-size: 17px; }
      .mb-pill-p { color: #6fc3ff; font-size: 12px; }
      .mb-pill-g { color: #b8b9be; font-size: 12px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
      .mb-chip {
        color: #f0c674; font-size: 11px; border: 1px solid rgba(240,198,116,0.4);
        border-radius: 9px; padding: 0 6px;
      }
      .mb-pill-x { color: #6c6d74; font-size: 11px; }
      .mb-box.mb-docked {
        left: auto !important; top: auto !important;
        right: 16px; bottom: 16px; max-width: 380px;
        box-shadow: 0 8px 28px rgba(0,0,0,.5);
      }
      .mb-lens-s {
        display: flex; flex-wrap: wrap; gap: 10px 10px; align-items: flex-end;
        font-size: 22px; line-height: 1.3; margin-bottom: 10px;
      }
      .mb-tk { text-align: center; }
      .mb-tk-p { display: block; font-size: 10px; color: #8a8b92; margin-top: 1px; }
      .mb-tk-h.mb-mk { color: #f0c674; font-weight: 600; }
      .mb-tk-h.mb-plain { color: #6c6d74; }
      .mb-lens-tpl { color: #cfd0d4; font-size: 13px; margin-top: 4px; }
      .mb-lens-tpl b { color: #f0c674; }
      .mb-lens-tx {
        border-top: 1px solid #3a3b40; margin-top: 8px; padding-top: 7px;
        color: #cfd0d4; font-size: 13px; font-style: italic;
      }
      .mb-box.mb-pinned { border-color: #f0c674; }
      .mb-actions {
        display: flex; gap: 6px; margin-top: 9px; padding-top: 8px;
        border-top: 1px solid #3a3b40; flex-wrap: wrap;
      }
      .mb-actions button {
        background: #2c2d32; color: #e8e8ea; border: 1px solid #3a3b40;
        border-radius: 6px; padding: 4px 9px; font-size: 12px; cursor: pointer;
        font-family: inherit;
      }
      .mb-actions button:hover { border-color: #6fc3ff; }
    `;
    box = document.createElement("div");
    box.className = "mb-box";
    shadow.append(style, box);
    document.documentElement.appendChild(host);
  }

  function hide() {
    if (box) {
      box.style.display = "none";
      box.style.pointerEvents = "none";
      box.classList.remove("mb-pinned");
    }
    pinned = false;
    clearHighlight();
    clearStructure();
    clearTimeout(expandTimer);
    lastKey = "";
    current = null;
    currentGrammar = null;
    currentSentence = null;
    currentResp = null;
    sentInfo = null;
    wordRange = null;
    stage = null;
    hoverTarget = null;
  }

  // Extract the sentence containing the hovered character, crossing inline
  // elements (links, glosses) by walking the enclosing block's text nodes.
  const SENTENCE_DELIMS = /[。！？!?\n]/;

  // Per-site adapter groundwork: areas where lookups/glosses cause trouble
  // (video danmaku overlays, comment editors). Editable text is skipped
  // everywhere.
  const SITE_SKIP = [
    ["bilibili.com", ".bpx-player-video-area, .bili-danmaku-x-dm, .bpx-player-dm-wrap"],
    ["zhihu.com", ".ql-editor, .InputLike"],
    ["xiaohongshu.com", ".engage-bar"],
  ];
  const siteSkipSel = [
    "[contenteditable='true']",
    ...SITE_SKIP.filter(([h]) => location.hostname.endsWith(h)).map(([, sel]) => sel),
  ].join(", ");
  function sentenceAt(node, offsetInNode) {
    const block =
      node.parentElement?.closest(
        "p, li, td, th, blockquote, dd, dt, figcaption, h2, h3, h4, summary"
      ) || node.parentElement;
    if (!block) return null;
    let pos = 0;
    let found = false;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        return p && p.closest("rt")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    });
    let full = "";
    let idx = -1;
    const segments = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n === node) {
        idx = pos + offsetInNode;
        found = true;
      }
      segments.push({ node: n, startInFull: pos });
      pos += n.data.length;
      full += n.data;
      if (full.length > 2500 && found) break;
      if (full.length > 5000) return null;
    }
    if (!found || idx < 0) return null;
    let start = idx;
    while (start > 0 && !SENTENCE_DELIMS.test(full[start - 1])) start--;
    let end = idx;
    while (end < full.length && !SENTENCE_DELIMS.test(full[end])) end++;
    if (end < full.length) end++;
    // Trim whitespace without losing the index mapping into the DOM.
    while (start < end && /\s/.test(full[start])) start++;
    while (end > start && /\s/.test(full[end - 1])) end--;
    const sentence = full.slice(start, end);
    if (sentence.length < 4 || sentence.length > 300) return null;
    return { sentence, segments, sentStart: start, sentEnd: end };
  }

  function hskBadge(level) {
    if (!level) return "";
    const label = level === 7 ? "HSK 7–9" : `HSK ${level}`;
    return `<span class="mb-hsk mb-hsk-${level}">${label}</span>`;
  }

  // Color each character by its tone (1 red, 2 green, 3 blue, 4 purple, 5 gray).
  function toneColored(word, tones) {
    if (!tones || tones.length !== word.length) return esc(word);
    return [...word]
      .map((ch, i) => `<span class="mb-t${tones[i] || 5}">${esc(ch)}</span>`)
      .join("");
  }

  let audioEl = null;
  async function speak(text, rate = 1) {
    // Neural TTS (Google, BYO key) with cache; falls back to system voices.
    try {
      const r = await chrome.runtime.sendMessage({ type: "tts", text, rate });
      if (r?.b64) {
        if (audioEl) audioEl.pause();
        audioEl = new Audio("data:audio/mp3;base64," + r.b64);
        audioEl.play();
        return;
      }
    } catch {
      /* fall through to system voices */
    }
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "zh-CN";
      const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("zh"));
      // Prefer Chrome's network voice (clearly better than the local default).
      const voice =
        voices.find((v) => !v.localService) ||
        voices.find((v) => /ting|mei|yu|xiao/i.test(v.name)) ||
        voices[0];
      if (voice) u.voice = voice;
      u.rate = 0.9 * rate;
      speechSynthesis.speak(u);
    } catch {
      /* no TTS available */
    }
  }

  function esc(s) {
    return s.replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
    );
  }

  // Position relative to the matched word so the popup never sits under the
  // cursor path; "above" for the pill, "below" (next line) for the card.
  function positionBox(prefer) {
    if (docked && stage !== "pill") {
      box.classList.add("mb-docked");
      return;
    }
    box.classList.remove("mb-docked");
    const wr = wordRange ? wordRange.getBoundingClientRect() : null;
    const b = box.getBoundingClientRect();
    let left;
    let top;
    if (wr && wr.width) {
      left = Math.min(Math.max(4, wr.left), innerWidth - b.width - 8);
      top = prefer === "above" ? wr.top - b.height - 7 : wr.bottom + 7;
      if (top < 4) top = wr.bottom + 7;
      if (top + b.height > innerHeight - 8) top = Math.max(4, wr.top - b.height - 7);
    } else if (lastEvent) {
      left = Math.min(lastEvent.clientX + 14, innerWidth - b.width - 8);
      top = Math.min(lastEvent.clientY + 14, innerHeight - b.height - 8);
    } else {
      left = 8;
      top = 8;
    }
    box.style.left = left + "px";
    box.style.top = top + "px";
  }

  // Stage 1: a slim one-line pill that obscures almost nothing.
  function renderPill() {
    ensureBox();
    stage = "pill";
    const e0 = current.entries[0];
    const gloss = (current.gloss || (e0.d && e0.d[0]) || "").split(";")[0].slice(0, 34);
    const chip = currentGrammar
      ? `<span class="mb-chip">⚡ ${esc(currentGrammar.name)}</span>`
      : "";
    box.className = "mb-box mb-pill";
    box.innerHTML = `<span class="mb-pill-w">${toneColored(current.word, e0.tones)}</span>
      <span class="mb-pill-p">${esc(e0.p)}</span>
      <span class="mb-pill-g">${esc(gloss)}</span>${chip}
      <span class="mb-pill-x">⇧ more</span>`;
    box.style.display = "block";
    positionBox("above");
  }

  // Stage 2: the full card (all senses, grammar explanation, hints).
  function renderCard() {
    ensureBox();
    stage = "card";
    box.className = "mb-box";
    const results = currentResp.words;
    const grammarHits = currentResp.grammar || [];
    const parts = [];
    results.forEach((r, i) => {
      const e = r.entries[0];
      const trad = e.t !== e.s ? ` <span class="mb-trad">${esc(e.t)}</span>` : "";
      const defs = r.entries
        .slice(0, 3)
        .flatMap((en) => en.d)
        .slice(0, 6)
        .map((d) => `<div class="mb-def">• ${esc(d)}</div>`)
        .join("");
      const pinyins = [...new Set(r.entries.slice(0, 3).map((en) => en.p))].join(" / ");
      const freqBadge =
        i === 0 && r.freq && r.freq <= 10000
          ? `<span class="mb-freq">#${r.freq.toLocaleString()}</span>`
          : "";
      parts.push(`
        <div class="${i === 0 ? "" : "mb-alt"}">
          <span class="mb-word">${toneColored(r.word, r.entries[0].tones)}</span>${i === 0 ? trad : ""}${hskBadge(r.hsk)}${freqBadge}
          <div class="mb-pinyin">${esc(pinyins)}</div>
          ${defs}
        </div>`);
    });
    // Character network: each character's own meaning + vocab sharing it.
    let charsRow = "";
    if (current.chars && current.chars.length) {
      const rows = current.chars
        .map(
          (c) =>
            `<div><span class="ch">${esc(c.ch)}</span> ${esc(c.p)}${
              c.gloss ? " · " + esc(c.gloss) : ""
            }${c.parts ? ` <span style="color:#8a8b92">〔${esc(c.parts)}〕</span>` : ""}${
              c.related.length ? ` — <span class="rel">${c.related.map(esc).join("、")}</span>` : ""
            }</div>`
        )
        .join("");
      charsRow = `<div class="mb-chars">${rows}</div>`;
    }
    let gram = "";
    if (currentGrammar) {
      const g = currentGrammar;
      const more = grammarHits
        .slice(1)
        .map((x2) => x2.name)
        .join(" · ");
      gram = `
        <div class="mb-gram">
          <span class="mb-gram-name">⚡ ${esc(g.name)}</span>${hskBadge(g.level)}
          <span class="mb-gram-zh">${esc(g.zh)}</span>
          <div class="mb-gram-expl">${esc(g.expl)}</div>
          ${g.saved ? '<div class="mb-gram-saved">✓ pattern in your reviews</div>' : ""}
          ${more ? `<div class="mb-gram-more">Also here: ${esc(more)}</div>` : ""}
        </div>`;
    }
    const hints = [`<b>A</b> saves word`, `<b>S</b> 🔊`, `<b>P</b> pins`, `<b>W</b> analyzer`];
    if (currentSentence) hints.push(`<b>T</b> translates`, `<b>X</b> lens`);
    if (currentGrammar && !currentGrammar.saved) hints.push(`<b>G</b> saves pattern`);
    if (currentGrammar && currentGrammar.wiki) hints.push(`<b>R</b> article`);
    const hintRow = hintsCollapsed ? `<b>?</b> keys` : hints.join(" · ") + ` · <b>?</b>`;
    const foot = current.saved
      ? `<div class="mb-foot mb-saved">✓ in your vocabulary · ${hintRow}</div>`
      : `<div class="mb-foot">${hintRow}</div>`;
    box.innerHTML = parts.join("") + charsRow + gram + foot;
    box.style.display = "block";
    positionBox("below");
    if (pinned) renderActions();
  }

  // Stage 3: the sentence lens — segmentation, markers, template, translation.
  async function showLens() {
    if (!currentSentence) return;
    ensureBox();
    stage = "lens";
    box.className = "mb-box";
    box.innerHTML = `<div class="mb-foot">Reading sentence…</div>`;
    box.style.display = "block";
    positionBox("below");
    const sentence = currentSentence;
    let data = lensCache.get(sentence);
    if (!data) {
      try {
        // Segmentation/grammar render immediately; the translation (which may
        // need a network call) streams in afterwards.
        data = await chrome.runtime.sendMessage({ type: "lens", sentence, skipTx: true });
      } catch {
        data = null;
      }
      if (data && !data.error) lensCache.set(sentence, data);
    }
    if (stage !== "lens" || currentSentence !== sentence) return;
    if (!data) {
      box.innerHTML = `<div class="mb-foot">Couldn't analyze this sentence.</div>`;
      return;
    }
    const marks = [];
    for (const g of data.grammar || [])
      for (const c of g.cues || []) marks.push([c.index, c.index + c.len]);
    const isMarked = (s, e2) => marks.some(([a, b2]) => s < b2 && e2 > a);
    let html = "";
    let pos = 0;
    const plain = (s) =>
      `<span class="mb-tk"><span class="mb-tk-h mb-plain">${esc(s)}</span></span>`;
    for (const t of data.tokens) {
      if (t.start > pos) html += plain(sentence.slice(pos, t.start));
      const mk = isMarked(t.start, t.start + t.w.length);
      html += `<span class="mb-tk"><span class="mb-tk-h${mk ? " mb-mk" : ""}">${
        mk ? esc(t.w) : toneColored(t.w, t.tones)
      }</span><span class="mb-tk-p">${esc(t.p)}</span></span>`;
      pos = t.start + t.w.length;
    }
    if (pos < sentence.length) html += plain(sentence.slice(pos));
    let tpls = (data.grammar || [])
      .map((g) => `<div class="mb-lens-tpl">⚡ ${esc(g.name)} · <b>${esc(g.zh)}</b></div>`)
      .join("");
    // Cached deep-scan results render like detector hits, marked 🔍.
    if (data.deep && data.deep.length)
      tpls += data.deep
        .map(
          (p) =>
            `<div class="mb-lens-tpl">🔍 ${esc(p.name)}${p.zh ? ` · <b>${esc(p.zh)}</b>` : ""}<br><span style="opacity:.75">${esc(p.expl)}</span></div>`
        )
        .join("");
    const tx = `<div class="mb-lens-tx">${data.tx ? esc(data.tx) : "…"}</div>`;
    box.innerHTML =
      `<div class="mb-lens-s">${html}</div>` +
      tpls +
      tx +
      `<div class="mb-foot"><b>X</b> back · <b>S</b> 🔊 · <b>D</b> 🐢 slow · <b>P</b> pins · <b>Esc</b> close</div>`;
    positionBox("below");
    if (pinned) renderActions();
    // Detectors found nothing and the deep scan is enabled: ask Claude once
    // (cached in the background) and re-render when the patterns land.
    if (data.deepEligible && !data.deep) {
      data.deep = []; // don't re-request while in flight
      chrome.runtime
        .sendMessage({ type: "deepGrammar", sentence })
        .then((r) => {
          if (r && !r.error && (r.patterns || []).length) {
            data.deep = r.patterns;
            if (stage === "lens" && currentSentence === sentence) showLens();
          }
        })
        .catch(() => {});
    }
    if (!data.tx) {
      // Fill the translation in once it arrives (cached or via API).
      chrome.runtime
        .sendMessage({ type: "translate", sentence })
        .then((r) => {
          if (stage !== "lens" || currentSentence !== sentence) return;
          const el = box.querySelector(".mb-lens-tx");
          if (!el) return;
          if (r?.tx) {
            data.tx = r.tx;
            el.textContent = r.tx;
          } else {
            el.textContent =
              r?.error === "no-key"
                ? "No translation — set an API key in the popup for one."
                : "Translation unavailable.";
          }
          positionBox("below");
        })
        .catch(() => {});
    }
  }

  function markSaved() {
    if (!box || !current) return;
    current.saved = true;
    const foot = box.querySelector(".mb-foot");
    if (foot) {
      foot.className = "mb-foot mb-saved";
      foot.textContent = "✓ saved to your vocabulary";
    }
    highlightMatch(current.start, current.word.length, true);
  }

  function textAtPoint(x, y) {
    let node = null;
    let offset = 0;
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos) {
        node = pos.offsetNode;
        offset = pos.offset;
      }
    } else if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      if (range) {
        node = range.startContainer;
        offset = range.startOffset;
      }
    }
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    if (node.parentElement?.closest(siteSkipSel)) return null;
    const data = node.data;
    // The caret lands between characters: hovering the right half of a
    // character yields offset+1, so fall back one position when needed.
    if (offset >= data.length || !isHanChar(data[offset])) {
      if (offset > 0 && isHanChar(data[offset - 1])) offset -= 1;
      else return null;
    }
    // Caret APIs snap across whitespace to the nearest text (even hundreds of
    // px away at line ends). Only accept hits where the cursor is actually
    // on or beside the character.
    try {
      const probeRange = document.createRange();
      probeRange.setStart(node, offset);
      probeRange.setEnd(node, Math.min(offset + 1, data.length));
      const r = probeRange.getBoundingClientRect();
      if (
        r.width &&
        (x < r.left - 16 || x > r.right + 16 || y < r.top - 10 || y > r.bottom + 10)
      )
        return null;
    } catch {
      /* keep the hit if geometry is unavailable */
    }
    const windowStart = Math.max(0, offset - LOOKBACK);
    const text = data.slice(windowStart, offset + LOOKUP_WINDOW);
    return { node, windowStart, cursor: offset - windowStart, text };
  }

  // Dwell-based triggering: nothing appears while the cursor is moving.
  let dwellMs = 260; // rest this long on a word → pill (user-tunable)
  const EXPAND_MS = 700; // keep resting → full card
  let dwellTimer = null;
  let expandTimer = null;
  let lastEvent = null;

  function pointOverWord(e) {
    if (!wordRange) return false;
    try {
      for (const r of wordRange.getClientRects()) {
        if (
          e.clientX >= r.left - 3 &&
          e.clientX <= r.right + 3 &&
          e.clientY >= r.top - 3 &&
          e.clientY <= r.bottom + 3
        )
          return true;
      }
    } catch {
      /* detached */
    }
    return false;
  }

  document.addEventListener(
    "mousemove",
    (e) => {
      if (!enabled || pinned) return;
      lastEvent = e;
      clearTimeout(dwellTimer);
      // Cursor still on the word that's showing → keep everything as is.
      if (stage && pointOverWord(e)) return;
      // Moved off: in cursor mode dismiss; in docked mode the card stays
      // until something else is looked up (it isn't covering anything).
      if (stage && !docked) hide();
      dwellTimer = setTimeout(() => probe(lastEvent), dwellMs);
    },
    { passive: true }
  );

  async function probe(e) {
    if (!enabled) return;
    const hit = textAtPoint(e.clientX, e.clientY);
    if (!hit) {
      if (!docked) hide();
      return;
    }
    const key = `${hit.text}:${hit.cursor}`;
    if (key === lastKey && hit.node === hoverTarget?.node && stage) return;
    lastKey = key;
    const seq = ++lookupSeq;
    const si = sentenceAt(hit.node, hit.windowStart + hit.cursor);
    let resp;
    try {
      resp = await chrome.runtime.sendMessage({
        type: "lookup",
        text: hit.text,
        cursor: hit.cursor,
        sentence: si ? si.sentence : null,
      });
    } catch {
      return; // extension reloaded/updated; ignore
    }
    if (seq !== lookupSeq) return; // a newer lookup superseded this one
    if (!resp || resp.error || !resp.words || resp.words.length === 0) {
      if (!docked) hide();
      return;
    }
    hoverTarget = { node: hit.node, windowStart: hit.windowStart };
    sentInfo = si;
    currentSentence = si ? si.sentence : null;
    currentResp = resp;
    current = resp.words[0];
    currentGrammar = resp.grammar && resp.grammar.length ? resp.grammar[0] : null;
    highlightMatch(current.start, current.word.length, current.saved);
    structureHighlights(resp.grammar);
    if (docked) {
      renderCard();
    } else {
      renderPill();
      clearTimeout(expandTimer);
      // The mousemove handler dismisses the pill as soon as the cursor
      // leaves the word, so a still-visible pill means still dwelling.
      expandTimer = setTimeout(() => {
        if (stage === "pill") renderCard();
      }, EXPAND_MS);
    }
  }

  // ---- save actions (shared by keyboard and pinned-popup buttons) ----

  async function saveCurrentWord() {
    if (!current || current.saved) return;
    const en = current.entries[0];
    try {
      await chrome.runtime.sendMessage({
        type: "saveWord",
        entry: {
          word: current.word,
          t: en.t,
          s: en.s,
          p: en.p,
          tones: en.tones,
          d: en.d,
          hsk: current.hsk,
        },
      });
      markSaved();
    } catch {
      /* extension reloaded; ignore */
    }
  }

  async function saveCurrentPattern() {
    if (!currentGrammar || currentGrammar.saved) return;
    try {
      await chrome.runtime.sendMessage({
        type: "saveGrammar",
        id: currentGrammar.id,
        sentence: currentSentence,
      });
      currentGrammar.saved = true;
      const gramEl = box.querySelector(".mb-gram");
      if (gramEl && !gramEl.querySelector(".mb-gram-saved")) {
        const ok = document.createElement("div");
        ok.className = "mb-gram-saved";
        ok.textContent = "✓ pattern saved to your reviews";
        gramEl.appendChild(ok);
      }
    } catch {
      /* extension reloaded; ignore */
    }
  }

  async function sendToAnalyzer() {
    if (!current && !currentSentence) return;
    try {
      await chrome.runtime.sendMessage({
        type: "openAnalyzer",
        payload: {
          sentence: currentSentence,
          word: current ? current.word : null,
          url: location.href,
        },
      });
    } catch {
      /* extension reloaded; ignore */
    }
  }

  // Pinning keeps the popup on screen and makes it clickable.
  function setPinned(on) {
    pinned = on;
    if (!box) return;
    box.classList.toggle("mb-pinned", on);
    box.style.pointerEvents = on ? "auto" : "none";
    if (on && stage === "pill") {
      clearTimeout(expandTimer);
      renderCard();
    }
    const old = box.querySelector(".mb-actions");
    if (old) old.remove();
    if (on) renderActions();
  }

  function renderActions() {
    if (!box || box.querySelector(".mb-actions")) return;
    const bar = document.createElement("div");
    bar.className = "mb-actions";
    const mk = (label, fn) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.addEventListener("click", fn);
      return b;
    };
    bar.append(
      mk("🔊 listen", () =>
        speak(stage === "lens" && currentSentence ? currentSentence : current.word)
      )
    );
    if (current && !current.saved) bar.append(mk("＋ save word", saveCurrentWord));
    if (currentGrammar && !currentGrammar.saved)
      bar.append(mk("⚡ save pattern", saveCurrentPattern));
    if (currentSentence)
      bar.append(
        mk(stage === "lens" ? "☰ card" : "☰ lens", () =>
          stage === "lens" ? (renderCard(), renderActions()) : showLens().then(renderActions)
        )
      );
    bar.append(mk("↗ analyzer", sendToAnalyzer), mk("✕ close", hide));
    box.appendChild(bar);
    positionBox("below"); // the bar changed the box height; keep it on screen
  }

  // Fallback for the global toggles: chrome.commands normally consumes
  // Alt+M/Alt+G before pages see them, but when it doesn't (conflicting
  // shortcuts, some keyboard layouts, automation), handle them here too.
  document.addEventListener("keydown", async (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
    const flip = async (key) => {
      e.preventDefault();
      const cur = (await chrome.storage.local.get({ [key]: key === "enabled" }))[key];
      chrome.storage.local.set({ [key]: !cur });
    };
    if (e.code === "KeyM") flip("enabled");
    else if (e.code === "KeyG") flip("glossMode");
    else if (e.code === "KeyZ") flip("zebra");
  });

  document.addEventListener("keydown", async (e) => {
    if (!box || box.style.display === "none") return;
    const t = e.target;
    if (
      t &&
      (t.isContentEditable ||
        t.tagName === "INPUT" ||
        t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT")
    )
      return;
    if (e.key === "Escape") {
      hide();
      return;
    }
    if (e.key === "Shift" && stage === "pill") {
      clearTimeout(expandTimer);
      renderCard();
      return;
    }
    if ((e.key === "p" || e.key === "P") && stage) {
      e.preventDefault();
      setPinned(!pinned);
      return;
    }
    if ((e.key === "w" || e.key === "W") && (current || currentSentence)) {
      e.preventDefault();
      sendToAnalyzer();
      return;
    }
    if ((e.key === "x" || e.key === "X") && currentSentence) {
      e.preventDefault();
      if (stage === "lens") renderCard();
      else showLens();
      return;
    }
    if (e.key === "?") {
      hintsCollapsed = !hintsCollapsed;
      chrome.storage.local.set({ hintsCollapsed });
      if (stage === "card") renderCard();
      return;
    }
    if ((e.key === "r" || e.key === "R") && currentGrammar?.wiki) {
      e.preventDefault();
      window.open(currentGrammar.wiki, "_blank", "noopener");
      return;
    }
    if ((e.key === "s" || e.key === "S") && current) {
      e.preventDefault();
      speak(stage === "lens" && currentSentence ? currentSentence : current.word);
      return;
    }
    if ((e.key === "d" || e.key === "D") && currentSentence) {
      e.preventDefault();
      speak(currentSentence, 0.62); // slow shadowing speed
      return;
    }
    if ((e.key === "t" || e.key === "T") && currentSentence) {
      e.preventDefault();
      let txEl = box.querySelector(".mb-tx");
      if (!txEl) {
        txEl = document.createElement("div");
        txEl.className = "mb-tx";
        box.insertBefore(txEl, box.querySelector(".mb-foot"));
      }
      txEl.textContent = "Translating…";
      try {
        const r = await chrome.runtime.sendMessage({
          type: "translate",
          sentence: currentSentence,
        });
        txEl.textContent =
          r?.tx ??
          (r?.error === "no-key"
            ? "Set an API key in the toolbar popup to enable translation."
            : "Translation failed — try again.");
      } catch {
        txEl.textContent = "Translation failed — try again.";
      }
      return;
    }
    if ((e.key === "g" || e.key === "G") && currentGrammar && !currentGrammar.saved) {
      e.preventDefault();
      saveCurrentPattern();
      return;
    }
    if ((e.key === "a" || e.key === "A") && current && !current.saved) {
      e.preventDefault();
      saveCurrentWord();
    }
  });

  document.addEventListener("mouseleave", () => {
    if (!pinned) hide();
  });
  window.addEventListener(
    "scroll",
    () => {
      if (!pinned) hide();
    },
    { passive: true }
  );

  // Page-difficulty analysis and quiz-text extraction for the toolbar popup.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "studyPage") {
      (async () => {
        // Prefer the article body; fall back to any paragraph with Chinese.
        const scoped = document.querySelectorAll("article p, main p");
        const els = scoped.length >= 3 ? scoped : document.querySelectorAll("p");
        const parts = [];
        let chars = 0;
        for (const el of els) {
          if (el.closest("nav, footer, aside, header")) continue;
          const t = el.textContent.trim();
          if (!/[㐀-鿿]{6,}/.test(t)) continue;
          parts.push(t);
          chars += t.length;
          if (chars > 9000) break;
        }
        if (chars < 120) {
          sendResponse({ error: "too-short" });
          return;
        }
        try {
          sendResponse(
            await chrome.runtime.sendMessage({
              type: "study",
              text: parts.join("\n"),
              title: document.title,
              url: location.href,
            })
          );
        } catch {
          sendResponse(null);
        }
      })();
      return true;
    }
    if (msg.type === "quizPage") {
      (async () => {
        const parts = [];
        let chars = 0;
        for (const el of document.querySelectorAll("article p, main p, p")) {
          const t = el.textContent.trim();
          if (!/[㐀-鿿]{4,}/.test(t)) continue;
          parts.push(t);
          chars += t.length;
          if (chars > 6000) break;
        }
        if (chars < 200) {
          sendResponse({ error: "too-short" });
          return;
        }
        try {
          sendResponse(
            await chrome.runtime.sendMessage({
              type: "quiz",
              text: parts.join("\n"),
              title: document.title,
              url: location.href,
            })
          );
        } catch {
          sendResponse(null);
        }
      })();
      return true;
    }
    if (msg.type !== "analyzePage") return;
    (async () => {
      const { texts } = collectPageTexts(40000);
      try {
        sendResponse(
          await chrome.runtime.sendMessage({
            type: "analyze",
            texts,
            host: location.hostname,
          })
        );
      } catch {
        sendResponse(null);
      }
    })();
    return true;
  });
})();
