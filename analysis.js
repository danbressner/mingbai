// Dev hook for the capture rig: ?still=1 holds the load event (see
// scripts/delay_server.py) so a headless screenshot waits for the async render.
if (new URLSearchParams(location.search).get("still") === "1") {
  const hold = new Image();
  hold.src = "http://localhost:8124/delay";
  hold.style.display = "none";
  document.body.appendChild(hold);
}

// The Analyzer: queued sentences/words from reading, dissected; the user
// decides exactly what enters SRS.
const $list = document.getElementById("list");
const lensData = new Map(); // sentence -> lens payload
const selections = new Map(); // sentence -> { words:Set, grammar:Set }
const llmMeta = new Map(); // "llm:" pattern id -> metadata from the deep scan

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

function toneColored(word, tones) {
  if (!tones || tones.length !== word.length) return esc(word);
  return [...word]
    .map((ch, i) => `<span class="t${tones[i] || 5}">${esc(ch)}</span>`)
    .join("");
}

async function render() {
  const { analysisQueue = [] } = await chrome.storage.local.get("analysisQueue");
  $list.innerHTML = "";
  if (!analysisQueue.length) {
    $list.innerHTML = `<div class="empty">Nothing here yet — press <b>W</b> on a popup while reading.</div>`;
    return;
  }
  for (const item of analysisQueue) {
    $list.appendChild(await renderItem(item));
  }
}

async function renderItem(item) {
  const el = document.createElement("div");
  el.className = "item";
  const key = item.sentence || item.word || item.added;
  const meta = document.createElement("div");
  meta.className = "meta";
  const host = item.url ? new URL(item.url).hostname : "";
  meta.innerHTML = `<span>${new Date(item.added).toLocaleTimeString()} ${
    host ? "· " + esc(host) : ""
  }</span>`;
  const rm = document.createElement("a");
  rm.textContent = "✕ remove";
  rm.href = "#";
  rm.addEventListener("click", async (e) => {
    e.preventDefault();
    const { analysisQueue = [] } = await chrome.storage.local.get("analysisQueue");
    await chrome.storage.local.set({
      analysisQueue: analysisQueue.filter((q) => (q.sentence || q.word || q.added) !== key),
    });
  });
  meta.appendChild(rm);
  el.appendChild(meta);

  if (item.type === "quiz") {
    // Article comprehension quiz.
    el.insertAdjacentHTML(
      "beforeend",
      `<div style="font-weight:600;margin-bottom:6px">🧠 ${esc(item.title || "Article quiz")}</div>`
    );
    let score = 0;
    let answered = 0;
    const scoreEl = document.createElement("div");
    scoreEl.className = "done";
    for (const q of item.questions || []) {
      const qEl = document.createElement("div");
      qEl.style.cssText = "margin:10px 0;padding:10px;background:#15161a;border-radius:8px";
      qEl.insertAdjacentHTML(
        "beforeend",
        `<div style="font-size:13.5px">${esc(q.q)}</div>
         <div style="color:#f0c674;font-size:14px;margin:3px 0 7px">${esc(q.zh || "")}</div>`
      );
      const optWrap = document.createElement("div");
      optWrap.style.cssText = "display:flex;flex-direction:column;gap:6px";
      (q.options || []).forEach((opt, i) => {
        const b = document.createElement("button");
        b.className = "act ghost";
        b.style.cssText = "text-align:left;font-size:13px";
        b.textContent = opt;
        b.addEventListener("click", () => {
          if (qEl.dataset.done) return;
          qEl.dataset.done = "1";
          answered++;
          const correct = i === q.answer;
          if (correct) score++;
          b.style.background = correct ? "#2a5c38" : "#6b2f2f";
          [...optWrap.children].forEach((c, j) => {
            if (j === q.answer) c.style.border = "1px solid #3c9a52";
          });
          qEl.insertAdjacentHTML(
            "beforeend",
            `<div style="color:#9a9ba2;font-size:12px;margin-top:6px">${esc(q.why || "")}</div>`
          );
          if (answered === (item.questions || []).length)
            scoreEl.textContent = `Score: ${score}/${answered}`;
        });
        optWrap.appendChild(b);
      });
      qEl.appendChild(optWrap);
      el.appendChild(qEl);
    }
    el.appendChild(scoreEl);
    return el;
  }

  if (!item.sentence) {
    // Word-only item.
    const resp = await chrome.runtime.sendMessage({
      type: "lookup",
      text: item.word,
      cursor: 0,
    });
    const w = resp?.words?.[0];
    if (!w) {
      el.insertAdjacentHTML("beforeend", `<div class="empty">?</div>`);
      return el;
    }
    const e0 = w.entries[0];
    el.insertAdjacentHTML(
      "beforeend",
      `<div class="wordonly">${toneColored(w.word, e0.tones)}</div>
       <div class="detail">${esc(e0.p)} · ${esc(e0.d.slice(0, 3).join("; "))}</div>`
    );
    const row = document.createElement("div");
    row.className = "row";
    if (w.saved) row.innerHTML = `<span class="done">✓ already in your vocabulary</span>`;
    else {
      const b = document.createElement("button");
      b.className = "act";
      b.textContent = "＋ Add word to reviews";
      b.addEventListener("click", async () => {
        await chrome.runtime.sendMessage({
          type: "saveWord",
          entry: { word: w.word, t: e0.t, s: e0.s, p: e0.p, tones: e0.tones, d: e0.d, hsk: w.hsk },
        });
        row.innerHTML = `<span class="done">✓ added</span>`;
      });
      row.appendChild(b);
    }
    el.appendChild(row);
    return el;
  }

  // Sentence item: full lens.
  let data = lensData.get(item.sentence);
  if (!data) {
    try {
      data = await chrome.runtime.sendMessage({ type: "lens", sentence: item.sentence });
      lensData.set(item.sentence, data);
    } catch {
      data = null;
    }
  }
  if (!data || !data.tokens) {
    el.insertAdjacentHTML("beforeend", `<div class="empty">Couldn't analyze.</div>`);
    return el;
  }
  if (!selections.has(item.sentence))
    selections.set(item.sentence, { words: new Set(), grammar: new Set() });
  const sel = selections.get(item.sentence);
  // Preselect the word it was sent with.
  if (item.word && !data.tokens.find((t) => t.w === item.word)?.saved)
    sel.words.add(item.word);

  const marks = [];
  for (const g of data.grammar || [])
    for (const c of g.cues || []) marks.push([c.index, c.index + c.len]);
  const isMarked = (s, e2) => marks.some(([a, b]) => s < b && e2 > a);

  const toks = document.createElement("div");
  toks.className = "toks";
  const detail = document.createElement("div");
  detail.className = "detail";
  detail.textContent = "Click a word to see its meaning and select it for review.";
  let pos = 0;
  for (const t of data.tokens) {
    if (t.start > pos) {
      const gap = document.createElement("span");
      gap.className = "tok plain";
      gap.textContent = item.sentence.slice(pos, t.start);
      toks.appendChild(gap);
    }
    const b = document.createElement("button");
    const mk = isMarked(t.start, t.start + t.w.length);
    b.className = "tok" + (t.saved ? " saved" : "") + (mk ? " mk" : "");
    b.innerHTML = `${mk ? esc(t.w) : toneColored(t.w, t.tones)}<span class="py">${esc(t.p)}</span>`;
    if (sel.words.has(t.w)) b.classList.add("sel");
    b.addEventListener("click", () => {
      detail.innerHTML = `<b>${esc(t.w)}</b> ${t.t && t.t !== t.w ? esc(t.t) + " " : ""}· ${esc(
        t.p
      )} ${t.hsk ? `· HSK ${t.hsk === 7 ? "7–9" : t.hsk}` : ""}<br>${esc(t.d.join("; "))}`;
      const strokes = document.createElement("a");
      strokes.textContent = " ✍️ strokes";
      strokes.href = "#";
      strokes.style.color = "#6fc3ff";
      strokes.addEventListener("click", (ev) => {
        ev.preventDefault();
        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:8px;margin-top:8px";
        for (const ch of t.w) {
          const cell = document.createElement("div");
          cell.style.cssText =
            "width:72px;height:72px;border:1px solid #2c2d32;border-radius:8px";
          row.appendChild(cell);
          try {
            window.HanziWriter?.create(cell, ch, {
              width: 72,
              height: 72,
              padding: 5,
              strokeColor: "#e8e8ea",
              outlineColor: "#2c2d32",
            })?.loopCharacterAnimation();
          } catch {
            cell.remove();
          }
        }
        strokes.replaceWith(row);
      });
      detail.appendChild(strokes);
      if (t.saved) return;
      if (sel.words.has(t.w)) {
        sel.words.delete(t.w);
        b.classList.remove("sel");
      } else {
        sel.words.add(t.w);
        b.classList.add("sel");
      }
      updateCommit();
    });
    toks.appendChild(b);
    pos = t.start + t.w.length;
  }
  if (pos < item.sentence.length) {
    const gap = document.createElement("span");
    gap.className = "tok plain";
    gap.textContent = item.sentence.slice(pos);
    toks.appendChild(gap);
  }
  el.append(toks, detail);

  const gramWrap = document.createElement("div");
  gramWrap.className = "gram";
  for (const g of data.grammar || []) {
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.disabled = g.saved;
    cb.checked = false;
    cb.addEventListener("change", () => {
      if (cb.checked) sel.grammar.add(g.id);
      else sel.grammar.delete(g.id);
      updateCommit();
    });
    label.append(cb);
    label.insertAdjacentHTML(
      "beforeend",
      `<span><span class="nm">⚡ ${esc(g.name)}</span> <span class="zh">${esc(g.zh)}</span>${
        g.saved ? ' <span class="ok">✓ in reviews</span>' : ""
      }<br><span style="color:#9a9ba2;font-size:12px">${esc(g.expl)}</span></span>`
    );
    gramWrap.appendChild(label);
  }

  // No detector hits: offer the Claude deep scan (opt-in, cached).
  const addLlmRow = (p) => {
    llmMeta.set(p.id, p);
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.addEventListener("change", () => {
      if (cb.checked) sel.grammar.add(p.id);
      else sel.grammar.delete(p.id);
      updateCommit();
    });
    label.append(cb);
    label.insertAdjacentHTML(
      "beforeend",
      `<span><span class="nm">🔍 ${esc(p.name)}</span> <span class="zh">${esc(p.tpl || p.zh)}</span><br><span style="color:#9a9ba2;font-size:12px">${esc(p.expl)}</span></span>`
    );
    gramWrap.appendChild(label);
  };
  if (!(data.grammar || []).length) {
    const deepBtn = document.createElement("button");
    deepBtn.className = "act ghost";
    deepBtn.style.marginTop = "6px";
    deepBtn.textContent = "🔍 Ask Claude for patterns";
    deepBtn.addEventListener("click", async () => {
      deepBtn.disabled = true;
      deepBtn.textContent = "🔍 asking…";
      let r = null;
      try {
        r = await chrome.runtime.sendMessage({ type: "deepGrammar", sentence: item.sentence });
      } catch {}
      if (!r || r.error) {
        deepBtn.textContent =
          r?.error === "no-key" ? "Add an Anthropic key in ⚙️ Settings first" : "Couldn't reach Claude";
        return;
      }
      deepBtn.remove();
      if (!(r.patterns || []).length) {
        gramWrap.insertAdjacentHTML(
          "beforeend",
          `<div style="color:#898781;font-size:12px;margin-top:4px">Claude found nothing here beyond vocabulary.</div>`
        );
        return;
      }
      for (const p of r.patterns) addLlmRow(p);
    });
    gramWrap.appendChild(deepBtn);
  }
  el.appendChild(gramWrap);

  if (data.tx) el.insertAdjacentHTML("beforeend", `<div class="tx">${esc(data.tx)}</div>`);

  const row = document.createElement("div");
  row.className = "row";
  const commit = document.createElement("button");
  commit.className = "act";
  const updateCommit = () => {
    const n = sel.words.size;
    const m = sel.grammar.size;
    commit.textContent = n + m ? `＋ Add ${n} word${n === 1 ? "" : "s"} + ${m} pattern${m === 1 ? "" : "s"}` : "Select words or patterns above";
    commit.disabled = n + m === 0;
  };
  commit.addEventListener("click", async () => {
    for (const w of sel.words) {
      const t = data.tokens.find((k) => k.w === w);
      if (!t) continue;
      await chrome.runtime.sendMessage({
        type: "saveWord",
        entry: { word: t.w, t: t.t, s: t.s, p: t.p, tones: t.tones, d: t.d, hsk: t.hsk },
      });
    }
    for (const id of sel.grammar) {
      await chrome.runtime.sendMessage({
        type: "saveGrammar",
        id,
        sentence: item.sentence,
        meta: llmMeta.get(id),
      });
    }
    const n = sel.words.size;
    const m = sel.grammar.size;
    sel.words.clear();
    sel.grammar.clear();
    lensData.delete(item.sentence); // saved flags changed; refetch next render
    row.innerHTML = `<span class="done">✓ added ${n} word${n === 1 ? "" : "s"} and ${m} pattern${m === 1 ? "" : "s"} to your reviews</span>`;
  });
  updateCommit();
  row.appendChild(commit);
  el.appendChild(row);
  return el;
}

let renderTimer = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.analysisQueue) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 150);
  }
});

render();
