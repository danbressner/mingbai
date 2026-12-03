// Routes: turning "I want to read this article" into an ordered path.
//
// An article needs a set of pieces the learner doesn't have yet (words,
// grammar patterns). Pieces can depend on other pieces (拍卖会 builds on 拍卖).
// Each line of the article is readable once all of its pieces are learned.
// The planner orders pieces so lines open up as early as possible, and cuts
// the order into sessions a person can actually retain.
//
// Pure functions only; the dictionary is passed in as callbacks.

/**
 * Word families among the words a learner doesn't know.
 *
 * `words` are the unknown words (strings). `inDict(s)` says whether s is a
 * dictionary word. A root is a proper part of a word that is itself a
 * dictionary word and is shared: either it is one of the unknown words
 * (拍卖 inside 拍卖会), or at least two unknown words contain it (币 inside
 * 钱币 and 银币). Each word gets its longest such root.
 *
 * Returns { rootOf: Map(word → root), members: Map(root → [words]) }.
 */
export function findFamilies(words, inDict) {
  const set = new Set(words);
  const containing = new Map(); // part → Set(words that contain it as a proper part)
  for (const w of set) {
    if (w.length < 2) continue;
    const seen = new Set();
    for (let len = w.length - 1; len >= 1; len--)
      for (let i = 0; i + len <= w.length; i++) {
        const part = w.slice(i, i + len);
        if (seen.has(part)) continue;
        seen.add(part);
        if (!containing.has(part)) containing.set(part, new Set());
        containing.get(part).add(w);
      }
  }
  const rootOf = new Map();
  const members = new Map();
  for (const w of set) {
    if (w.length < 2) continue;
    let best = null;
    for (let len = w.length - 1; len >= 1 && !best; len--)
      for (let i = 0; i + len <= w.length && !best; i++) {
        const part = w.slice(i, i + len);
        if (!inDict(part)) continue;
        const shared = set.has(part) || containing.get(part).size >= 2;
        if (shared) best = part;
      }
    if (best) {
      rootOf.set(w, best);
      if (!members.has(best)) members.set(best, []);
      members.get(best).push(w);
    }
  }
  return { rootOf, members };
}

// All pieces a line still needs: its own, plus what those build on.
function missingFor(req, prereq, have) {
  const out = [];
  const seen = new Set();
  const visit = (id) => {
    if (seen.has(id) || have.has(id)) return;
    seen.add(id);
    for (const p of prereq[id] || []) visit(p); // what it builds on comes first
    out.push(id);
  };
  for (const id of req) visit(id);
  return out;
}

/** Indexes of the lines that are readable with the pieces in `have`. */
export function readableLines(reqs, prereq, have) {
  const out = [];
  reqs.forEach((req, i) => {
    if (!missingFor(req, prereq, have).length) out.push(i);
  });
  return out;
}

/**
 * Plan the route. `reqs[i]` lists the piece ids line i needs; `prereq[id]`
 * lists the pieces `id` builds on; `learned` is a Set of ids already known.
 *
 * Greedy: always open the line that needs the fewest new pieces next (ties go
 * to the earlier line), so the first sessions clear the most text. Each step
 * is a hop: the pieces to learn, in dependency order, and the line they open.
 * Hops are grouped into sessions of about `size` pieces.
 *
 * Returns { hops: [{ line, atoms }], sessions: [[hop indexes]], open: [line
 * indexes readable before any learning], distance }.
 */
export function planRoute(reqs, prereq, learned = new Set(), { size = 12, max = 15 } = {}) {
  const have = new Set(learned);
  const open = readableLines(reqs, prereq, have);
  const pending = new Set(reqs.map((_, i) => i).filter((i) => !open.includes(i)));
  const hops = [];
  while (pending.size) {
    let best = -1;
    let bestMissing = null;
    for (const i of pending) {
      const m = missingFor(reqs[i], prereq, have);
      if (!bestMissing || m.length < bestMissing.length) {
        best = i;
        bestMissing = m;
      }
    }
    pending.delete(best);
    for (const id of bestMissing) have.add(id);
    hops.push({ line: best, atoms: bestMissing });
    // learning those pieces may have opened other lines for free
    for (const i of [...pending])
      if (!missingFor(reqs[i], prereq, have).length) {
        pending.delete(i);
        hops.push({ line: i, atoms: [] });
      }
  }
  const sessions = [];
  let cur = [];
  let count = 0;
  const close = () => {
    sessions.push(cur);
    cur = [];
    count = 0;
  };
  hops.forEach((h, k) => {
    // don't let one big line blow a session far past its size
    if (count >= 6 && count + h.atoms.length > max) close();
    cur.push(k);
    count += h.atoms.length;
    const next = hops[k + 1];
    // lines that open for free ride along with the session that opened them
    if (count >= size && !(next && next.atoms.length === 0)) close();
  });
  if (cur.length) sessions.push(cur);
  return {
    hops,
    sessions,
    open,
    distance: hops.reduce((n, h) => n + h.atoms.length, 0),
  };
}

/** Where a route stands, for display: pieces left, sessions left, lines readable. */
export function routeStatus(plan, totalLines) {
  const sessionsLeft = plan.sessions.filter((s) => s.some((k) => plan.hops[k].atoms.length)).length;
  return {
    distance: plan.distance,
    sessions: sessionsLeft,
    readable: plan.open.length,
    lines: totalLines,
    reached: plan.distance === 0,
  };
}

/** Stable id for an article, from its URL (without hash/query) or title. */
export function routeId(url, title) {
  const key = (url || "").replace(/[#?].*$/, "") || title || "untitled";
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "r" + (h >>> 0).toString(36);
}

/**
 * Position of the i-th star in a phyllotaxis spiral (sunflower packing):
 * evenly dense, grows outward as the count grows. Returns { x, y } around 0,0
 * with spacing `c`.
 */
export function spiral(i, c = 1) {
  const a = i * 2.39996322972865332; // golden angle
  const r = c * Math.sqrt(i + 0.5);
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

/**
 * The route as a flow diagram: one stage per session. For each stage: the
 * pieces it teaches (`roots` are pieces that other pieces in the same stage
 * build on), the lines it opens in order, the links between them, and how
 * many lines are readable once it is done.
 *
 * Links: { from, to } where ids are piece ids or "line:<index>". A piece
 * links to the piece that builds on it and to the line it opens.
 */
export function routeStages(plan, reqs, prereq) {
  let readable = plan.open.length;
  return plan.sessions.map((hopIdxs, index) => {
    const hops = hopIdxs.map((k) => plan.hops[k]);
    const pieces = hops.flatMap((h) => h.atoms);
    const inStage = new Set(pieces);
    const links = [];
    const roots = new Set();
    for (const id of pieces)
      for (const p of prereq[id] || [])
        if (inStage.has(p)) {
          roots.add(p);
          links.push({ from: p, to: id });
        }
    const needs = (line) => {
      const out = new Set();
      const visit = (id) => {
        if (out.has(id)) return;
        out.add(id);
        for (const p of prereq[id] || []) visit(p);
      };
      for (const id of reqs[line] || []) visit(id);
      return out;
    };
    for (const h of hops) {
      // a line is opened by the pieces taught for it; a line that opens for
      // free is tied to whichever of this stage's pieces it needed
      const from = h.atoms.length ? h.atoms : [...needs(h.line)].filter((id) => inStage.has(id));
      for (const id of from) {
        // a root taught only so another piece in this hop can build on it
        // reaches the line through that piece, not directly
        const viaMember = h.atoms.some((x) => (prereq[x] || []).includes(id));
        if (!viaMember) links.push({ from: id, to: "line:" + h.line });
      }
    }
    readable += hops.length;
    return {
      index,
      pieces,
      roots: [...roots],
      lines: hops.map((h) => h.line),
      links,
      readableAfter: readable,
    };
  });
}
