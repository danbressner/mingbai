import { routeStages } from "./lib/route.js";

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const params = new URLSearchParams(location.search);
// Dev hook for the capture rig: ?still=1 holds the load event until drawn.
if (params.get("still") === "1") {
  const hold = new Image();
  hold.src = "http://localhost:8124/delay";
  hold.style.display = "none";
  document.body.appendChild(hold);
}

const main = $("main");
let overview = { words: [], patterns: [], routes: [], sessions: 0, hskLevel: 0 };
let R = null; // the selected route's full plan
let stages = [];
let sel = 0; // selected stage

const pct = (n, of) => (of ? Math.round((100 * n) / of) : 0);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// ── the side panel ───────────────────────────────────────

function renderPanel(selectedId) {
  $("nPieces").textContent = overview.words.length + overview.patterns.length;
  $("nReached").textContent = overview.routes.filter((r) => r.reached).length;
  $("nSessions").textContent = overview.sessions;
  $("warn").innerHTML = overview.hskLevel
    ? ""
    : `<div class="warn">Your level isn't set, so every word is being counted as new and routes look far longer than they are. <a id="setlevel">Set your HSK level in Settings</a>, then reopen this page.</div>`;
  $("setlevel")?.addEventListener("click", () => chrome.runtime.openOptionsPage());
  const box = $("dests");
  if (!overview.routes.length) {
    box.innerHTML = `<div class="dest" style="cursor:default">No articles yet. Open a Chinese article you'd like to be able to read and press <b>🎮 Study this page</b>.</div>`;
    return;
  }
  box.innerHTML = overview.routes
    .map((r) => {
      const done = r.first ? pct(r.first - r.distance, r.first) : 100;
      const delta = r.was - r.distance;
      return `<div class="dest${r.id === selectedId ? " sel" : ""}" data-id="${r.id}">
        <div class="t han">${esc(r.title)}</div>
        <div class="track"><div data-w="${r.reached ? 100 : Math.max(2, done)}"></div></div>
        <div class="m"><span>${
          r.reached
            ? `<span class="arrived">✓ readable</span>`
            : `${r.distance} piece${r.distance === 1 ? "" : "s"} · ${r.sessions} session${r.sessions === 1 ? "" : "s"} · ${r.readable}/${r.lines} lines`
        }</span>${delta > 0 ? `<span class="delta">${delta} closer</span>` : ""}</div>
      </div>`;
    })
    .join("");
  requestAnimationFrame(() => box.querySelectorAll(".track > div").forEach((el) => (el.style.width = el.dataset.w + "%")));
  box.querySelectorAll(".dest[data-id]").forEach((el) => el.addEventListener("click", () => select(el.dataset.id)));
}

// ── the route diagram ────────────────────────────────────

function pieceNode(id, isRoot) {
  const a = R.atoms[id];
  if (!a) return "";
  if (a.kind === "grammar")
    return `<div class="node pattern" data-id="${esc(id)}"><span class="w">⚡ ${esc(a.name)}</span><span class="g han">${esc(a.zh || "")}</span></div>`;
  return `<div class="node ${isRoot ? "rootn" : "word"}" data-id="${esc(id)}"><span class="w han">${esc(a.w)}</span><span class="p">${esc(
    a.p
  )}</span><span class="g">${esc(a.g)}</span></div>`;
}

function renderStage() {
  const st = stages[sel];
  const total = R.sentences.length;
  const rootSet = new Set(st.roots);
  const rest = st.pieces.filter((id) => !rootSet.has(id));
  const before = sel === 0 ? R.plan.open.length : stages[sel - 1].readableAfter;
  const host = $("stage");
  host.innerHTML = `
    <div class="stagehead">
      <h2>Session ${sel + 1}</h2>
      <span>${st.pieces.length} piece${st.pieces.length === 1 ? "" : "s"} to learn · opens ${st.lines.length} line${
        st.lines.length === 1 ? "" : "s"
      } · takes you from ${pct(before, total)}% to ${pct(st.readableAfter, total)}% of the article</span>
    </div>
    <div class="tree${st.roots.length ? "" : " noroots"}" id="tree">
      <svg id="wires"></svg>
      ${
        st.roots.length
          ? `<div class="col"><div class="colname">Building blocks</div>${st.roots
              .map((id, k) => pieceNode(id, true).replace('class="node', `style="animation-delay:${k * 40}ms" class="node`))
              .join("")}</div>`
          : ""
      }
      <div class="col"><div class="colname">Words and patterns</div>${rest
        .map((id, k) => pieceNode(id, false).replace('class="node', `style="animation-delay:${120 + k * 35}ms" class="node`))
        .join("")}</div>
      <div class="col"><div class="colname">Lines that open</div>${st.lines
        .map(
          (i, k) =>
            `<div class="node line" data-id="line:${i}" style="animation-delay:${260 + k * 45}ms"><span class="no">LINE ${i + 1}</span><span class="t han">${esc(
              clip(R.sentences[i].s, 44)
            )}</span></div>`
        )
        .join("")}</div>
      <div class="col"><div class="colname">After this session</div>
        <div class="node endn" data-id="end" style="animation-delay:520ms"><b>${pct(st.readableAfter, total)}%</b><span>${st.readableAfter} of ${total} lines readable</span></div>
      </div>
    </div>
    <div class="note">Read it left to right: learn the pieces, and the lines they connect to become readable.
      <i style="background:#8b7fd1"></i>a building block other words are made from
      <i style="background:#6fb3b8"></i>word
      <i style="background:#e0a271"></i>grammar pattern</div>`;
  // wait for layout (and the entrance animation's final positions) before wiring
  requestAnimationFrame(() => requestAnimationFrame(drawWires));
  wireHover();
}

function drawWires() {
  const tree = $("tree");
  const svg = $("wires");
  if (!tree || !svg) return;
  const st = stages[sel];
  const at = (id) => {
    const el = tree.querySelector(`.node[data-id="${CSS.escape(id)}"]`);
    if (!el) return null;
    // offsets (unlike client rects) ignore the entrance transform; a node's
    // offset parent is its column, whose offset parent is the tree
    const col = el.parentElement;
    const x = col.offsetLeft + el.offsetLeft;
    return { l: x, r: x + el.offsetWidth, y: col.offsetTop + el.offsetTop + el.offsetHeight / 2 };
  };
  const links = [
    ...st.links.map((l) => ({ ...l, cls: l.to.startsWith("line:") ? "toline" : "root" })),
    ...st.lines.map((i) => ({ from: "line:" + i, to: "end", cls: "toend" })),
  ];
  let html = "";
  links.forEach((l, k) => {
    const a = at(l.from);
    const b = at(l.to);
    if (!a || !b) return;
    const x1 = a.r, x2 = b.l;
    const mid = (x2 - x1) * 0.5;
    const d = `M${x1},${a.y} C${x1 + mid},${a.y} ${x2 - mid},${b.y} ${x2},${b.y}`;
    const len = Math.ceil(Math.hypot(x2 - x1, b.y - a.y) * 1.25) + 20;
    html += `<path class="${l.cls}" d="${d}" data-from="${esc(l.from)}" data-to="${esc(l.to)}" style="--len:${len};animation-delay:${
      300 + k * 22
    }ms"/>`;
  });
  svg.setAttribute("viewBox", `0 0 ${tree.offsetWidth} ${tree.offsetHeight}`);
  svg.innerHTML = html;
}

// Hovering anything lights the whole chain it belongs to: the blocks it is
// built from, and the lines it opens (or, for a line, everything it needs).
function wireHover() {
  const tree = $("tree");
  const st = stages[sel];
  const fwd = new Map();
  const back = new Map();
  const add = (m, a, b) => (m.has(a) ? m.get(a).push(b) : m.set(a, [b]));
  for (const l of st.links) {
    add(fwd, l.from, l.to);
    add(back, l.to, l.from);
  }
  const reach = (start, m) => {
    const out = new Set([start]);
    const stack = [start];
    while (stack.length) for (const n of m.get(stack.pop()) || []) if (!out.has(n)) { out.add(n); stack.push(n); }
    return out;
  };
  tree.querySelectorAll(".node[data-id]").forEach((el) => {
    const id = el.dataset.id;
    if (id === "end") return;
    el.addEventListener("mouseenter", () => {
      const hot = new Set([...reach(id, fwd), ...reach(id, back)]);
      tree.classList.add("dim");
      tree.querySelectorAll(".node[data-id]").forEach((n) => n.classList.toggle("hot", hot.has(n.dataset.id)));
      tree.querySelectorAll("path").forEach((p) => p.classList.toggle("hot", hot.has(p.dataset.from) && hot.has(p.dataset.to)));
    });
    el.addEventListener("mouseleave", () => {
      tree.classList.remove("dim");
      tree.querySelectorAll(".hot").forEach((n) => n.classList.remove("hot"));
    });
  });
}

function renderRoute() {
  const total = R.sentences.length;
  const st = R.status;
  if (st.reached) {
    main.innerHTML = `<div class="kicker">Route</div><h1 class="han">${esc(R.title)}</h1>
      <p class="sub">Every line of this article is made of pieces you already have. <b>Go and read it.</b></p>
      ${R.url ? `<p style="margin-top:18px"><button class="go" id="read">Read the article</button></p>` : ""}`;
    $("read")?.addEventListener("click", () => (location.href = R.url));
    return;
  }
  const learnedHere = Math.max(0, (R.first || st.distance) - st.distance);
  main.innerHTML = `
    <div class="head">
      <div>
        <div class="kicker">Route to this article</div>
        <h1 class="han">${esc(R.title)}</h1>
        <div class="sub"><b>${st.distance}</b> piece${st.distance === 1 ? "" : "s"} to learn · <b>${st.sessions}</b> session${
          st.sessions === 1 ? "" : "s"
        } · <b>${st.readable}</b> of ${total} lines readable now${learnedHere ? ` · ${learnedHere} pieces already learned on this route` : ""}</div>
      </div>
      <button class="go" id="start">Start session 1 · ${stages[0].pieces.length} pieces</button>
    </div>
    <div class="path" id="path">
      <div class="stop you"><div class="n">You are here</div><div class="big">${pct(st.readable, total)}%<small>readable</small></div>
        <div class="meter"><i style="width:${pct(st.readable, total)}%"></i></div><div class="pct">${st.readable} of ${total} lines</div></div>
      ${stages
        .map(
          (s, k) => `<div class="link"></div>
        <button class="stop${k === sel ? " sel" : ""}" data-k="${k}" style="animation-delay:${Math.min(k, 14) * 40}ms">
          <div class="n">Session ${k + 1}</div><div class="big">${s.pieces.length}<small>pieces</small></div>
          <div class="meter"><i style="width:${pct(s.readableAfter, total)}%"></i></div><div class="pct">then ${pct(s.readableAfter, total)}% readable</div>
        </button>`
        )
        .join("")}
      <div class="link"></div>
      <div class="stop end"><div class="n">The article</div><div class="big">100%<small>readable</small></div>
        <div class="meter"><i style="width:100%"></i></div><div class="pct">all ${total} lines</div></div>
    </div>
    <div id="stage"></div>`;
  $("start").addEventListener("click", async () => {
    await chrome.runtime.sendMessage({ type: "routeOpen", id: R.routeId });
    location.href = "study.html";
  });
  main.querySelectorAll(".stop[data-k]").forEach((b) =>
    b.addEventListener("click", () => {
      sel = +b.dataset.k;
      main.querySelectorAll(".stop[data-k]").forEach((x) => x.classList.toggle("sel", x === b));
      renderStage();
    })
  );
  renderStage();
}

async function select(id) {
  renderPanel(id);
  main.innerHTML = `<div class="emptymain">Planning the route…</div>`;
  let plan = null;
  try {
    plan = await chrome.runtime.sendMessage({ type: "routePlan", id });
  } catch {
    /* handled below */
  }
  if (!plan || plan.error) {
    main.innerHTML = `<div class="emptymain">Couldn't load this route.</div>`;
    return;
  }
  R = plan;
  stages = routeStages(R.plan, R.reqs, R.prereq);
  sel = 0;
  history.replaceState(null, "", "?id=" + encodeURIComponent(id) + (params.get("still") === "1" ? "&still=1" : ""));
  renderRoute();
}

addEventListener("resize", drawWires);

(async function init() {
  try {
    overview = (await chrome.runtime.sendMessage({ type: "mapData" })) || overview;
    if (overview.error) overview = { words: [], patterns: [], routes: [], sessions: 0, hskLevel: 0 };
  } catch {
    /* empty state below */
  }
  const want = params.get("id");
  const first = overview.routes.find((r) => r.id === want) || overview.routes[0];
  if (!first) {
    renderPanel(null);
    main.innerHTML = `<div class="emptymain"><div class="kicker">Routes</div><h1>No article yet</h1>Open a Chinese article you'd like to be able to read and press <b>🎮 Study this page</b> in the Mingbai popup. Its route will appear here: every session, what it teaches, and the lines each piece opens.</div>`;
    return;
  }
  select(first.id);
})();
