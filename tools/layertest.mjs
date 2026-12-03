// Real-key check of layering: more lines get build-ups, the rebuild step is
// layered, and cleared lines are saved as sentence cards.
import { EXT, connect, sleep, readKey } from "./lib.mjs";
const key = await readKey();
const browser = await connect();
const errors = [];
const seed = async (preset, after) => {
  const p = await browser.newPage();
  await p.goto(`${EXT}/seed.html?preset=${preset}`, { waitUntil: "domcontentloaded" });
  await p.waitForFunction((x) => document.title === "seeded:" + x, { timeout: 90000 }, preset);
  if (after) await after(p);
  await p.close();
};
await seed("full", (p) => p.evaluate((k) => chrome.storage.local.set({ apiKey: k, lines: {} }), key));
await seed("study");
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 900 });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${EXT}/study.html`, { waitUntil: "domcontentloaded" });
await sleep(1000);
const t0 = Date.now();
await page.click("#go");
await page.waitForFunction(() => /NEW (PIECE|PATTERN)/i.test(document.querySelector(".card .kind")?.innerText || ""), { timeout: 120000 });
console.log(`session data in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const cache = await page.evaluate(async () => { const c = await chrome.storage.local.get(["studyTxCache", "studyLayerCache"]); return { tx: Object.keys(c.studyTxCache || {}).length, layers: c.studyLayerCache || {} }; });
console.log(`lines in session with translations: ${cache.tx} · with build-ups: ${Object.keys(cache.layers).length}`);
for (const [line, steps] of Object.entries(cache.layers).slice(0, 4)) { console.log("  " + line); steps.forEach((s, i) => console.log(`     ${i + 1}. ${s.zh}  — ${s.en}`)); }
let shot = false;
for (let n = 0; n < 140; n++) {
  const kind = await page.evaluate(() => document.querySelector(".card .kind")?.innerText || "");
  if (/SESSION \d+ DONE|ARRIVED/i.test(kind)) break;
  if (/LAYER BY LAYER/i.test(kind) && !shot) {
    shot = true;
    await sleep(700);
    await page.screenshot({ path: "/tmp/layer-build-1.png" });
    // place the core by hand: first tile lands directly, the next is held and shows the gaps
    const bank = async () => page.$$("#bank .tile");
    let b = await bank(); if (b[0]) { await b[0].click(); await sleep(200); }
    b = await bank(); if (b[0]) { await b[0].click(); await sleep(300); await page.screenshot({ path: "/tmp/layer-build-2.png" }); }
    console.log("layered rebuild seen:", await page.evaluate(() => document.querySelector("#lsub").innerText + " | tray: " + [...document.querySelectorAll("#slots .tile")].map((x) => x.textContent).join(" ") + " | bank: " + [...document.querySelectorAll("#bank .tile")].map((x) => x.textContent).join(" ")));
  }
  await page.evaluate(() => window.__mbAuto && window.__mbAuto());
  await sleep(/PICK|FILL THE BLANK|MEANING/i.test(kind) ? 1000 : 300);
  if (await page.evaluate(() => /FILL THE BLANK/i.test(document.querySelector(".card .kind")?.innerText || "") && Boolean(document.querySelector(".row .act")))) { await page.keyboard.press("Enter"); await sleep(250); }
}
await sleep(800);
const saved = await page.evaluate(async () => { const { lines = {}, vocab = {} } = await chrome.storage.local.get(["lines", "vocab"]); const ls = Object.values(lines); return { n: ls.length, layered: ls.filter((l) => l.layers).length, withCtx: Object.values(vocab).filter((v) => v.ctx).length }; });
console.log("after the session: sentence cards saved:", saved.n, "· with layers:", saved.layered, "· words that remember their line:", saved.withCtx);
console.log("final screen:", await page.evaluate(() => document.querySelector(".card .kind")?.innerText));
console.log("errors:", errors.join(" | ") || "none");
await page.evaluate(() => chrome.storage.local.remove("apiKey"));
await browser.disconnect();
