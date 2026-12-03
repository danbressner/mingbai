let points = [];
let grammarStore = {};

const $ = (id) => document.getElementById(id);

const gwId = (p) => "gw:" + p.url.split("/").pop();

async function init() {
  // The index is separately licensed (CC BY-NC-SA, see NOTICE.md) and
  // optional: a copy of Mingbai without it simply has no reference list.
  try {
    const res = await fetch(chrome.runtime.getURL("data/grammarwiki.json"));
    points = await res.json();
  } catch {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<p style="color:#898781;padding:24px">The grammar reference index (data/grammarwiki.json) is not included in this copy. Grammar detection while reading is unaffected.</p>`
    );
    return;
  }
  ({ grammar: grammarStore = {} } = await chrome.storage.local.get("grammar"));
  render();
}

// Any wiki point can enter SRS, detector or not: it reviews as a
// recognition card using the wiki's own example sentence.
async function saveWikiPoint(p, btn) {
  const { grammar = {} } = await chrome.storage.local.get("grammar");
  grammar[gwId(p)] = {
    added: Date.now(),
    card: null,
    examples: [{ s: p.example, cue: null }],
    wikiRef: {
      name: p.name,
      pattern: p.pattern,
      url: p.url,
      level: p.level,
      example: p.example,
    },
  };
  await chrome.storage.local.set({ grammar });
  grammarStore = grammar;
  btn.textContent = "✓ in reviews";
  btn.disabled = true;
}

function render() {
  const q = $("q").value.trim().toLowerCase();
  const lvl = $("lvl").value;
  const list = $("list");
  list.innerHTML = "";
  let shown = 0;
  for (const p of points) {
    if (lvl && p.level !== lvl) continue;
    if (
      q &&
      !p.name.toLowerCase().includes(q) &&
      !p.pattern.toLowerCase().includes(q) &&
      !p.example.includes(q)
    )
      continue;
    shown++;
    const div = document.createElement("div");
    div.className = "pt";
    const badge = document.createElement("span");
    badge.className = `lvl lvl-${p.level}`;
    badge.textContent = p.level;
    const a = document.createElement("a");
    a.href = p.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = p.name;
    const pat = document.createElement("span");
    pat.className = "pat";
    pat.textContent = p.pattern;
    const ex = document.createElement("div");
    ex.className = "ex";
    ex.textContent = p.example;
    const save = document.createElement("button");
    save.className = "save";
    if (grammarStore[gwId(p)]) {
      save.textContent = "✓ in reviews";
      save.disabled = true;
    } else {
      save.textContent = "＋ review";
      save.addEventListener("click", () => saveWikiPoint(p, save));
    }
    div.append(badge, a, pat, save, ex);
    list.appendChild(div);
  }
  $("count").textContent = `${shown} of ${points.length} grammar points`;
}

$("q").addEventListener("input", render);
$("lvl").addEventListener("change", render);
init();
