// End-to-end test of the Claude-backed path with a MOCKED API: a fake key is
// stored, and every request the service worker makes to api.anthropic.com is
// intercepted and answered locally. Checks request shape, parsing, caching
// and the UI (in-context meanings on word cards, three-way meaning check).
import { EXT, connect, sleep } from "./lib.mjs";
const browser = await connect();
// the service worker sleeps when idle: wake it from an extension page first
{
  const anyExt = (await browser.pages()).find((p) => p.url().startsWith(EXT));
  await anyExt.evaluate(() => chrome.runtime.sendMessage({ type: "segmentTexts", texts: [] }).catch(() => null));
}
const swTarget = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().startsWith(EXT), { timeout: 15000 });
const sw = await swTarget.worker();
const cdp = await swTarget.createCDPSession();
const calls = [];
await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*api.anthropic.com*" }] });
cdp.on("Fetch.requestPaused", async (ev) => {
  const body = JSON.parse(ev.request.postData || "{}");
  const prompt = body.messages?.[0]?.content || "";
  const headers = Object.fromEntries(Object.entries(ev.request.headers).map(([k, v]) => [k.toLowerCase(), v]));
  let text;
  if (prompt.includes("PART A") || prompt.includes("PART B")) {
    const A = [...prompt.matchAll(/^A\d+\. (.+)$/gm)].map((m) => m[1]);
    const B = [...prompt.matchAll(/^B\d+\. (.+?) — in: (.+)$/gm)].map((m) => m[1]);
    calls.push({ kind: "level", lines: A.length, words: B.length, model: body.model, version: headers["anthropic-version"], key: headers["x-api-key"] });
    text = JSON.stringify({
      lines: A.map((l, i) => ({ tx: `MOCK translation ${i + 1}`, wrong: [`MOCK wrong ${i + 1}a`, `MOCK wrong ${i + 1}b`] })),
      words: B.map((w) => `MOCK sense of ${w}`),
    });
  } else {
    calls.push({ kind: "other", model: body.model });
    text = JSON.stringify([{ q: "MOCK question?", zh: "银元", options: ["a", "b", "c"], answer: 1, why: "mock" }]);
  }
  await cdp.send("Fetch.fulfillRequest", {
    requestId: ev.requestId,
    responseCode: 200,
    responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }],
    body: Buffer.from(JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn" })).toString("base64"),
  });
});
// fake key, then rebuild the session so it knows a key exists
await sw.evaluate(() => chrome.storage.local.set({ apiKey: "sk-ant-MOCK-not-a-real-key", studyTxCache: {}, studySenseCache: {} }));
for (const p of await browser.pages()) if (p.url().includes("study.html")) await p.close();
await sw.evaluate(async () => {
  for (const t of await chrome.tabs.query({})) { try { await chrome.tabs.sendMessage(t.id, { type: "studyPage" }); } catch {} }
});
await sleep(1800);
const page = (await browser.pages()).find((p) => p.url().includes("study.html"));
await page.setViewport({ width: 1100, height: 860 });
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
await page.keyboard.press("Enter"); // start level 1
await sleep(2500);
const card1 = await page.evaluate(() => document.querySelector(".card").innerText.replace(/\s+/g, " ").slice(0, 200));
console.log("WORD CARD:", card1);
await page.screenshot({ path: "/tmp/key-learn.png" });
// walk to the first meaning check
let mc = null;
for (let n = 0; n < 60 && !mc; n++) {
  const k = await page.evaluate(() => document.querySelector(".card .kind")?.innerText || "");
  if (/MEANING CHECK/i.test(k)) { mc = await page.evaluate(() => ({ kind: document.querySelector(".card .kind").innerText, opts: [...document.querySelectorAll(".opt")].map((b) => b.innerText.replace(/\s+/g, " ").trim()) })); break; }
  if (/PICK/i.test(k)) { await page.keyboard.press("1"); await sleep(900); if (await page.$(".row .act")) await page.keyboard.press("Enter"); }
  else if (/REBUILD/i.test(k)) {
    // solve by trying: use the solved line from storage
    await page.evaluate(async () => {
      const { studySession: S } = await chrome.storage.local.get("studySession");
      const bank = () => [...document.querySelectorAll("#bank .tile")];
      const all = bank().map((b) => b.textContent);
      const line = S.sentences.find((x) => all.every((t) => x.s.includes(t)));
      let rest = line.s;
      while (bank().length) { const b = bank().find((x) => rest.startsWith(x.textContent)); if (!b) break; rest = rest.slice(b.textContent.length); b.click(); }
    });
    await sleep(200); await page.keyboard.press("Enter"); await sleep(300); await page.keyboard.press("Enter");
  } else await page.keyboard.press("Enter");
  await sleep(350);
}
console.log("MEANING CHECK:", JSON.stringify(mc));
await page.screenshot({ path: "/tmp/key-meaning.png" });
// answer the meaning check wrong to see the help with the translation
const wrongIdx = mc ? mc.opts.findIndex((o) => o.includes("wrong")) : 0;
await page.keyboard.press(String(wrongIdx + 1)); await sleep(700);
console.log("AFTER MISS:", await page.evaluate(() => (document.querySelector(".tx")?.innerText || "no translation shown") + " | " + document.querySelector(".fb").innerText.replace(/\s+/g, " ")));
await page.screenshot({ path: "/tmp/key-help.png" });
const cache = await sw.evaluate(async () => { const c = await chrome.storage.local.get(["studyTxCache", "studySenseCache"]); return { tx: Object.keys(c.studyTxCache || {}).length, senses: Object.keys(c.studySenseCache || {}).length }; });
console.log("API CALLS:", JSON.stringify(calls));
console.log("CACHED:", JSON.stringify(cache));
console.log("page errors:", errors.length ? errors.join(" | ") : "none");
await sw.evaluate(() => chrome.storage.local.remove("apiKey"));
await cdp.send("Fetch.disable");
await browser.disconnect();
