import { isDue } from "./lib/fsrs.js";

const SERIES = "#3987e5"; // validated vs dark surface (see dataviz notes)
const DAY = 86400000;
const $ = (id) => document.getElementById(id);
const tooltip = () => $("tooltip");

function showTip(e, html) {
  const t = tooltip();
  t.innerHTML = html;
  t.style.display = "block";
  t.style.left = Math.min(e.clientX + 12, innerWidth - 160) + "px";
  t.style.top = e.clientY + 12 + "px";
}
function hideTip() {
  tooltip().style.display = "none";
}

const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

async function init() {
  const {
    vocab = {},
    grammar = {},
    reviewLog = [],
    compLog = [],
    readLog = {},
    detStats = { seen: 0, hit: 0 },
    studyLog = [],
  } = await chrome.storage.local.get([
    "vocab",
    "grammar",
    "reviewLog",
    "compLog",
    "readLog",
    "detStats",
    "studyLog",
  ]);
  const words = Object.values(vocab);
  const now = Date.now();

  // ---- tiles ----
  const streak = computeStreak(reviewLog, now);
  const recent = reviewLog.slice(-200);
  const retention = recent.length
    ? Math.round((recent.filter((r) => r.g > 1).length / recent.length) * 100)
    : null;
  const dueNow =
    words.filter((w) => isDue(w.card, now)).length +
    Object.values(grammar).filter((g) => isDue(g.card, now)).length;
  tiles([
    { v: words.length, l: "words saved" },
    { v: Object.keys(grammar).length, l: "grammar patterns" },
    { v: reviewLog.length, l: "reviews all-time" },
    { v: streak, l: `day streak${streak > 0 ? " 🔥" : ""}` },
    ...(retention !== null ? [{ v: retention + "%", l: "retention (last 200)" }] : []),
    { v: dueNow, l: "due right now" },
    {
      v: (readLog[dayKey(now)] || 0).toLocaleString(),
      l: "characters read today",
    },
    ...(studyLog.length ? [{ v: studyLog.length, l: "articles cleared in Study mode" }] : []),
    ...(detStats.seen >= 40
      ? [
          {
            v: Math.round((detStats.hit / detStats.seen) * 100) + "%",
            l: "hovered sentences with a known grammar pattern",
          },
        ]
      : []),
  ]);
  const firstAdd = words.length ? Math.min(...words.map((w) => w.added)) : null;
  $("since").textContent = firstAdd
    ? `Learning since ${new Date(firstAdd).toLocaleDateString()}`
    : "Save some words to start tracking progress.";

  // ---- page comprehension over time ----
  if (compLog.length >= 2) {
    const pts = compLog.slice(-60).map((c) => ({
      label: dayKey(c.t).slice(5),
      value: Math.round(c.coverage * 100),
    }));
    lineChart($("comp"), pts, "% known");
  } else {
    $("comp").innerHTML = `<div class="empty">Analyze pages with 📊 as you read — each one becomes a point here.</div>`;
  }

  // ---- cumulative growth (line) ----
  if (words.length >= 2) {
    const byDay = {};
    for (const w of words) byDay[dayKey(w.added)] = (byDay[dayKey(w.added)] || 0) + 1;
    const days = [];
    let cum = 0;
    for (let t = Math.min(...words.map((w) => w.added)); t <= now; t += DAY) {
      cum += byDay[dayKey(t)] || 0;
      days.push({ label: dayKey(t), value: cum });
    }
    // keep at most ~60 points
    const step = Math.max(1, Math.floor(days.length / 60));
    lineChart($("growth"), days.filter((_, i) => i % step === 0 || i === days.length - 1), "words");
  } else {
    $("growth").innerHTML = `<div class="empty">Not enough data yet.</div>`;
  }

  // ---- reading volume (bars, last 14 days) ----
  const vol = [];
  for (let i = 13; i >= 0; i--) {
    const key = dayKey(now - i * DAY);
    vol.push({ label: key.slice(5), value: readLog[key] || 0 });
  }
  barChart($("volume"), vol, "characters");

  // ---- review activity (bars, last 14 days) ----
  const act = [];
  for (let i = 13; i >= 0; i--) {
    const key = dayKey(now - i * DAY);
    act.push({
      label: key.slice(5),
      value: reviewLog.filter((r) => dayKey(r.t) === key).length,
    });
  }
  barChart($("activity"), act, "reviews");

  // ---- due forecast (bars, next 7 days) ----
  const cards = [
    ...words.map((w) => w.card),
    ...Object.values(grammar).map((g) => g.card),
  ];
  const fc = [];
  for (let i = 0; i < 7; i++) {
    const start = now + i * DAY;
    const label = i === 0 ? "today" : dayKey(start).slice(5);
    const value = cards.filter((c) => {
      if (!c || c.due == null) return i === 0; // new cards are due now
      if (i === 0) return c.due <= now + DAY;
      return c.due > now + i * DAY && c.due <= now + (i + 1) * DAY;
    }).length;
    fc.push({ label, value });
  }
  barChart($("forecast"), fc, "cards");

  // ---- HSK distribution (bars) ----
  const levels = [1, 2, 3, 4, 5, 6, 7];
  const dist = levels.map((l) => ({
    label: l === 7 ? "7–9" : String(l),
    value: words.filter((w) => w.hsk === l).length,
  }));
  dist.push({ label: "other", value: words.filter((w) => !w.hsk).length });
  barChart($("hskdist"), dist, "words");
}

function tiles(items) {
  $("tiles").innerHTML = items
    .map(
      (t) =>
        `<div class="tile"><div class="v">${t.v}</div><div class="l">${t.l}</div></div>`
    )
    .join("");
}

// Rounded top, square base, anchored to the baseline.
function barPath(x, y, w, h, r) {
  if (h <= 0) return "";
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

function barChart(el, data, unit) {
  if (!data.some((d) => d.value > 0)) {
    el.innerHTML = `<div class="empty">Nothing here yet.</div>`;
    return;
  }
  render(el, data, unit);
  table(el, data, unit);
}

function render(el, data, unit) {
  const W = 820, H = 180, pad = { l: 34, r: 8, t: 10, b: 24 };
  const max = Math.max(...data.map((d) => d.value), 1);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const bw = Math.min(40, (iw / data.length) * 0.7);
  const ticks = [0, Math.ceil(max / 2), max];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (const tk of ticks) {
    const y = pad.t + ih - (tk / max) * ih;
    svg += `<line class="${tk === 0 ? "baseline" : "grid"}" x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/>` +
      `<text class="axis-label" x="${pad.l - 6}" y="${y + 4}" text-anchor="end">${tk}</text>`;
  }
  data.forEach((d, i) => {
    const cx = pad.l + (iw / data.length) * (i + 0.5);
    const h = (d.value / max) * ih;
    const y = pad.t + ih - h;
    svg += `<path d="${barPath(cx - bw / 2, y, bw, h, 4)}" fill="${SERIES}"/>`;
    if (data.length <= 16 || i % 2 === 0)
      svg += `<text class="axis-label" x="${cx}" y="${H - 6}" text-anchor="middle">${d.label}</text>`;
    svg += `<rect data-i="${i}" x="${cx - (iw / data.length) / 2}" y="${pad.t}" width="${iw / data.length}" height="${ih}" fill="transparent"/>`;
  });
  svg += "</svg>";
  el.innerHTML = svg;
  el.querySelector("svg").addEventListener("mousemove", (e) => {
    const r = e.target.closest("rect[data-i]");
    if (!r) return hideTip();
    const d = data[Number(r.dataset.i)];
    showTip(e, `<b>${d.value}</b> ${unit} · ${d.label}`);
  });
  el.querySelector("svg").addEventListener("mouseleave", hideTip);
}

function lineChart(el, data, unit) {
  const W = 820, H = 200, pad = { l: 40, r: 8, t: 10, b: 24 };
  const max = Math.max(...data.map((d) => d.value), 1);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const px = (i) => pad.l + (iw * i) / Math.max(1, data.length - 1);
  const py = (v) => pad.t + ih - (v / max) * ih;
  const ticks = [0, Math.ceil(max / 2), max];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (const tk of ticks) {
    svg += `<line class="${tk === 0 ? "baseline" : "grid"}" x1="${pad.l}" x2="${W - pad.r}" y1="${py(tk)}" y2="${py(tk)}"/>` +
      `<text class="axis-label" x="${pad.l - 6}" y="${py(tk) + 4}" text-anchor="end">${tk}</text>`;
  }
  svg += `<path d="M${data.map((d, i) => `${px(i)},${py(d.value)}`).join(" L")}" fill="none" stroke="${SERIES}" stroke-width="2"/>`;
  const lastIdx = data.length - 1;
  svg += `<circle cx="${px(lastIdx)}" cy="${py(data[lastIdx].value)}" r="4" fill="${SERIES}"/>`;
  svg += `<text class="axis-label" x="${pad.l}" y="${H - 6}">${data[0].label}</text>` +
    `<text class="axis-label" x="${W - pad.r}" y="${H - 6}" text-anchor="end">${data[lastIdx].label}</text>`;
  svg += `<rect id="hover" x="${pad.l}" y="${pad.t}" width="${iw}" height="${ih}" fill="transparent"/>`;
  svg += `<line id="xh" class="grid" y1="${pad.t}" y2="${pad.t + ih}" style="display:none"/>`;
  svg += "</svg>";
  el.innerHTML = svg;
  const svgEl = el.querySelector("svg");
  const xh = svgEl.querySelector("#xh");
  svgEl.addEventListener("mousemove", (e) => {
    const rect = svgEl.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((sx - pad.l) / iw) * (data.length - 1));
    if (i < 0 || i >= data.length) return hideTip();
    xh.setAttribute("x1", px(i));
    xh.setAttribute("x2", px(i));
    xh.style.display = "block";
    showTip(e, `<b>${data[i].value}</b> ${unit} · ${data[i].label}`);
  });
  svgEl.addEventListener("mouseleave", () => {
    hideTip();
    xh.style.display = "none";
  });
  table(el, data.slice(-10), unit);
}

function table(el, data, unit) {
  const det = document.createElement("details");
  det.innerHTML =
    `<summary>View as table</summary><table><tr><th>Label</th><th>${unit}</th></tr>` +
    data.map((d) => `<tr><td>${d.label}</td><td>${d.value}</td></tr>`).join("") +
    "</table>";
  el.appendChild(det);
}

function computeStreak(log, now) {
  const days = new Set(log.map((r) => dayKey(r.t)));
  let streak = 0;
  for (let i = 0; ; i++) {
    const key = dayKey(now - i * DAY);
    if (days.has(key)) streak++;
    else if (i === 0) continue; // today may not have reviews yet
    else break;
  }
  return streak;
}

init();
