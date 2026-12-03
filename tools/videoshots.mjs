// Captures the two page backdrops the video's hover scenes use, from the
// extension's own sample page (demo-page.html): the clean page, and the
// sentence lens open on a word. Prints where the hovered word sits so
// video/src/scenes/Reading.tsx can place its animated card there.
// Needs scripts/delay_server.py running (serves the sample page on :8124).
import { EXT, ROOT, connect, sleep } from "./lib.mjs";
const browser = await connect();
const seed = await browser.newPage();
await seed.goto(`${EXT}/seed.html?preset=full`, { waitUntil: "domcontentloaded" });
await seed.waitForFunction(() => document.title.startsWith("seeded"), { timeout: 30000 });
await seed.close();
const page = await browser.newPage();
await page.setViewport({ width: 870, height: 560 });
await page.goto("http://localhost:8124/demo-page.html", { waitUntil: "domcontentloaded" });
await sleep(2500);
await page.bringToFront();
const word = process.argv[2] || "礼物";
const rect = await page.evaluate((w) => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const i = n.nodeValue.indexOf(w);
    if (i === -1) continue;
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + w.length);
    const b = r.getBoundingClientRect();
    window.scrollBy(0, b.top - 330);
    const c = r.getBoundingClientRect();
    return { x: Math.round(c.left + c.width / 2), y: Math.round(c.top + c.height / 2) };
  }
  return null;
}, word);
if (!rect) throw new Error(`"${word}" not found on the sample page`);
await sleep(400);
await page.mouse.move(5, 5);
await page.screenshot({ path: `${ROOT}/video/public/flow-clean.jpg`, type: "jpeg", quality: 90 });
// rest on the word the way a reader would: the pill, then the card, then X for the lens
await page.mouse.move(rect.x - 30, rect.y + 40, { steps: 4 });
await page.mouse.move(rect.x, rect.y, { steps: 8 });
await sleep(1800);
const hasCard = await page.evaluate(() => Boolean(document.querySelector("*")?.ownerDocument) && document.body.innerText.length > 0);
await page.keyboard.press("x");
await sleep(1500);
await page.screenshot({ path: `${ROOT}/video/public/flow-lens.jpg`, type: "jpeg", quality: 90 });
console.log(JSON.stringify({ word, x: rect.x, y: rect.y, viewport: "870x560" }));
await browser.disconnect();
