import { EXT, connect, sleep } from "./lib.mjs";
const browser = await connect();
const errors = [];
for (const preset of ["full", "map"]) {
  const p = await browser.newPage();
  p.on("pageerror", (e) => errors.push(`seed ${preset}: ${e}`));
  await p.goto(`${EXT}/seed.html?preset=${preset}`, { waitUntil: "domcontentloaded" });
  await p.waitForFunction((x) => document.title === "seeded:" + x, { timeout: 90000 }, preset);
  await p.close();
}
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 900 });
page.on("pageerror", (e) => errors.push("library: " + e));
await page.goto(`${EXT}/library.html`, { waitUntil: "domcontentloaded" });
await sleep(1500);
console.log("tabs:", await page.evaluate(() => document.querySelector("#tabs").innerText.replace(/\s+/g, " ")));
await page.click(".grid .tile:nth-child(3)"); await sleep(500);
await page.screenshot({ path: "/tmp/lib-words.png" });
// search by toneless pinyin
await page.type("#q", "jiang"); await sleep(400);
console.log("search 'jiang':", await page.evaluate(() => [...document.querySelectorAll(".grid .tile .w")].map((x) => x.innerText).join(" ")));
await page.evaluate(() => { const q = document.querySelector("#q"); q.value = ""; q.dispatchEvent(new Event("input")); });
await page.type("#q", "hot"); await sleep(400);
console.log("search 'hot':", await page.evaluate(() => [...document.querySelectorAll(".grid .tile .w")].map((x) => x.innerText).join(" ")));
await page.evaluate(() => { const q = document.querySelector("#q"); q.value = ""; q.dispatchEvent(new Event("input")); });
await page.click('[data-tab="chars"]'); await sleep(500); await page.click(".grid .tile:nth-child(5)"); await sleep(400);
await page.screenshot({ path: "/tmp/lib-chars.png" });
await page.click('[data-tab="sentences"]'); await sleep(500); await page.click(".grid .tile"); await sleep(400);
await page.screenshot({ path: "/tmp/lib-sent.png" });
await page.click('[data-tab="patterns"]'); await sleep(400);
console.log("patterns shown:", await page.evaluate(() => document.querySelectorAll(".grid .tile").length));
await page.click('[data-tab="words"]'); await sleep(300); await page.click('[data-status="due"]'); await sleep(300);
console.log("due filter count:", await page.evaluate(() => document.querySelector("#count").innerText));
// review: sentence card
const rev = await browser.newPage();
await rev.setViewport({ width: 1000, height: 760 });
rev.on("pageerror", (e) => errors.push("review: " + e));
await rev.goto(`${EXT}/review.html`, { waitUntil: "domcontentloaded" });
await sleep(1200);
for (let n = 0; n < 60; n++) {
  const kind = await rev.evaluate(() => document.querySelector("#kind")?.innerText || "");
  if (/sentence/i.test(kind)) break;
  // get past other cards: reveal + grade good
  await rev.keyboard.press("Space"); await sleep(120);
  const hasChoice = await rev.evaluate(() => { const c = document.querySelector("#choices button, #choices input"); return Boolean(c) && document.querySelector("#choices").style.display !== "none"; });
  if (hasChoice) await rev.evaluate(() => document.querySelector("#choices button")?.click());
  await sleep(150); await rev.keyboard.press("3"); await sleep(200);
}
console.log("review card:", await rev.evaluate(() => document.querySelector("#kind").innerText + " | " + document.querySelector("#front").innerText.replace(/\s+/g, " ")));
await rev.screenshot({ path: "/tmp/rev-line1.png" });
await rev.keyboard.press("Space"); await sleep(300);
console.log("after one layer:", await rev.evaluate(() => document.querySelector("#kind").innerText + " | " + document.querySelector("#front .word").innerText));
for (let k = 0; k < 4; k++) { await rev.keyboard.press("Space"); await sleep(250); }
await rev.screenshot({ path: "/tmp/rev-line2.png" });
console.log("revealed:", await rev.evaluate(() => document.querySelector("#answer").innerText.replace(/\s+/g, " ").slice(0, 160)));
console.log("errors:", errors.join("\n  ") || "none");
await browser.disconnect();
