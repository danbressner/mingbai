// Runs the start of a route session on a real article with a REAL Anthropic key.
// The key is read from a file and written only to the throwaway test
// profile's extension storage; it is never printed.
import { EXT, connect, sleep, readKey } from "./lib.mjs";
const key = await readKey();
console.log("key file read: looks like an Anthropic key:", /^sk-ant-/.test(key), "· length ok:", key.length > 40);
const browser = await connect();
const seed = await browser.newPage();
await seed.goto(`${EXT}/seed.html?preset=full`, { waitUntil: "domcontentloaded" });
await seed.waitForFunction(() => document.title.startsWith("seeded"), { timeout: 30000 });
await seed.evaluate((k) => chrome.storage.local.set({ apiKey: k }), key);
await seed.close();
const art = await browser.newPage();
await art.setViewport({ width: 1100, height: 800 });
if (!process.argv[2]) throw new Error("Usage: MB_KEY_FILE=… node realkey.mjs <article url>");
await art.goto(process.argv[2], { waitUntil: "domcontentloaded", timeout: 45000 });
await sleep(3500);
const ext = await browser.newPage();
await ext.goto(`${EXT}/seed.html?preset=none`, { waitUntil: "domcontentloaded" }).catch(() => {});
const started = await ext.evaluate(async () => {
  // ask the service worker to press "Study this page" on the article tab
  return await chrome.runtime.sendMessage({ type: "segmentTexts", texts: [] }).then(() => "sw awake").catch((e) => String(e));
});
const swTarget = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().startsWith(EXT), { timeout: 15000 });
const sw = await swTarget.worker();
const res = await sw.evaluate(async () => {
  const out = [];
  for (const t of await chrome.tabs.query({})) { try { out.push(await chrome.tabs.sendMessage(t.id, { type: "studyPage" })); } catch {} }
  return out.filter(Boolean);
});
console.log("route:", JSON.stringify(res));
await ext.close();
await sleep(1500);
const page = (await browser.pages()).find((p) => p.url().includes("study.html"));
await page.setViewport({ width: 1100, height: 900 });
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
await page.screenshot({ path: "/tmp/real-destination.png" });
const t0 = Date.now();
await page.click("#go");
await page.waitForFunction(() => /NEW (PIECE|PATTERN)/i.test(document.querySelector(".card .kind")?.innerText || ""), { timeout: 90000 });
console.log(`session data arrived, first card after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const cache = await page.evaluate(async () => {
  const c = await chrome.storage.local.get(["studyTxCache", "studySenseCache", "studyLayerCache"]);
  return { tx: c.studyTxCache || {}, senses: c.studySenseCache || {}, layers: c.studyLayerCache || {} };
});
console.log(`cached: ${Object.keys(cache.tx).length} translations, ${Object.keys(cache.senses).length} senses, ${Object.keys(cache.layers).length} build-ups`);
console.log("\nSENSES IN CONTEXT (word | line → meaning):");
for (const [k, v] of Object.entries(cache.senses).slice(0, 14)) console.log(`  ${k.split("|")[0]} → ${v}`);
console.log("\nTRANSLATIONS + WRONG ONES:");
for (const [line, m] of Object.entries(cache.tx).slice(0, 3)) console.log(`  ${line}\n    ✓ ${m.tx}\n    ✗ ${m.wrong[0]}\n    ✗ ${m.wrong[1]}`);
console.log("\nBUILD-UPS:");
for (const [line, steps] of Object.entries(cache.layers).slice(0, 3)) { console.log(`  ${line}`); steps.forEach((s, i) => console.log(`    ${i + 1}. ${s.zh}   — ${s.en}`)); }
await page.screenshot({ path: "/tmp/real-piece.png" });
// walk to the first build-up read step and the first meaning check
const want = { layer: false, meaning: false };
for (let n = 0; n < 80 && !(want.layer && want.meaning); n++) {
  const kind = await page.evaluate(() => document.querySelector(".card .kind")?.innerText || "");
  if (/FROM THE CORE OUT/i.test(kind) && !want.layer) {
    want.layer = true;
    await sleep(600); await page.screenshot({ path: "/tmp/real-layer1.png" });
    await page.keyboard.press("Enter"); await sleep(800); await page.screenshot({ path: "/tmp/real-layer2.png" });
  }
  if (/MEANING CHECK · WHAT/i.test(kind) && !want.meaning) { want.meaning = true; await sleep(600); await page.screenshot({ path: "/tmp/real-meaning.png" }); }
  await page.evaluate(() => window.__mbAuto && window.__mbAuto());
  await sleep(/PICK|FILL THE BLANK|MEANING/i.test(kind) ? 1000 : 300);
  if (await page.evaluate(() => /FILL THE BLANK/i.test(document.querySelector(".card .kind")?.innerText || "") && Boolean(document.querySelector(".row .act")))) { await page.keyboard.press("Enter"); await sleep(250); }
}
console.log("\nsaw a build-up read step:", want.layer, "· saw a three-way meaning check:", want.meaning);
console.log("page errors:", errors.length ? errors.join(" | ") : "none");
await page.evaluate(() => chrome.storage.local.remove("apiKey"));
await browser.disconnect();
