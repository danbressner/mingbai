import { EXT, connect, sleep } from "./lib.mjs";
const browser = await connect();
const errors = [];
const seed = async (preset) => {
  const p = await browser.newPage();
  await p.goto(`${EXT}/seed.html?preset=${preset}`, { waitUntil: "domcontentloaded" });
  await p.waitForFunction((x) => document.title === "seeded:" + x, { timeout: 60000 }, preset);
  await p.close();
};
await seed("full");
await seed(process.argv[2] || "study");
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 900 });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${EXT}/map.html`, { waitUntil: "domcontentloaded" });
await sleep(2600);
await page.screenshot({ path: "/tmp/tree-1.png" });
// hover a piece to light its chain; then look at session 2
const node = await page.$(".tree .node.word, .tree .node.rootn");
if (node) { await node.hover(); await sleep(400); await page.screenshot({ path: "/tmp/tree-hover.png" }); }
const s2 = await page.$('.stop[data-k="1"]');
if (s2) { await page.mouse.move(5, 5); await s2.click(); await sleep(1800); await page.screenshot({ path: "/tmp/tree-2.png" }); }
console.log(await page.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " ").slice(0, 300)));
console.log("wires:", await page.evaluate(() => document.querySelectorAll("#wires path").length), "errors:", errors.join(" | ") || "none");
await browser.disconnect();
