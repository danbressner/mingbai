// Walks one full session of a route (sample article, no key) answering every
// step correctly, screenshots the first sight of each screen, then opens the
// map. Reports page errors.
import { EXT, connect, sleep } from "./lib.mjs";
const browser = await connect();
const errors = [];
const seed = async (preset) => {
  const p = await browser.newPage();
  p.on("pageerror", (e) => errors.push(`seed(${preset}): ${e}`));
  await p.goto(`${EXT}/seed.html?preset=${preset}`, { waitUntil: "domcontentloaded" });
  await p.waitForFunction((x) => document.title === "seeded:" + x, { timeout: 60000 }, preset);
  await p.close();
};
await seed("full");
await seed("study");
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 860 });
page.on("pageerror", (e) => errors.push(`study: ${e}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`study console: ${m.text().slice(0, 160)}`); });
await page.goto(`${EXT}/study.html`, { waitUntil: "domcontentloaded" });
await sleep(1200);
const seen = new Set();
const log = [];
for (let n = 0; n < 260; n++) {
  const st = await page.evaluate(() => ({
    kind: document.querySelector(".card .kind")?.innerText || "",
    top: (document.querySelector("#lvl")?.innerText || "") + " · " + (document.querySelector("#count")?.innerText || "") + " · " + (document.querySelector("#round")?.innerText || "").replace(/\s+/g, " "),
  }));
  const key = st.kind.replace(/\d+/g, "#").replace(/·.*$/, "").trim();
  if (!seen.has(key)) {
    seen.add(key);
    await sleep(900);
    await page.screenshot({ path: `/tmp/route-${String(seen.size).padStart(2, "0")}.png` });
    log.push(`${String(seen.size).padStart(2, "0")} ${st.kind}   [${st.top}]`);
  }
  if (/SESSION # DONE|ARRIVED|WITHIN REACH/i.test(key)) break;
  if (/DESTINATION/i.test(key)) await page.click("#go");
  else await page.evaluate(() => window.__mbAuto && window.__mbAuto());
  await sleep(/PICK|GRAMMAR · FILL/i.test(key) ? 950 : 260);
  // multiple-choice with hold, or a miss, leaves a Continue button
  if (await page.evaluate(() => { const k = document.querySelector(".card .kind")?.innerText || ""; return /FILL THE BLANK|FINAL QUESTION/i.test(k) && Boolean(document.querySelector(".row .act")); })) { await page.keyboard.press("Enter"); await sleep(250); }
}
console.log(log.join("\n"));
const routes = await page.evaluate(async () => Object.values((await chrome.storage.local.get("routes")).routes || {}).map((r) => `${r.title}: ${r.distance} to go, ${r.readable}/${r.lines} lines, first ${r.first}`));
console.log("ROUTES:", routes.join(" | "));
const vocabN = await page.evaluate(async () => Object.keys((await chrome.storage.local.get("vocab")).vocab || {}).length);
console.log("vocab size after session:", vocabN);
// the map
await seed("map");
const map = await browser.newPage();
await map.setViewport({ width: 1280, height: 820 });
map.on("pageerror", (e) => errors.push(`map: ${e}`));
await map.goto(`${EXT}/map.html`, { waitUntil: "domcontentloaded" });
await sleep(3200);
await map.screenshot({ path: "/tmp/route-map.png" });
console.log("MAP PANEL:", await map.evaluate(() => document.querySelector("aside").innerText.replace(/\s+/g, " ").slice(0, 420)));
console.log("errors:", errors.length ? errors.join("\n  ") : "none");
await browser.disconnect();
