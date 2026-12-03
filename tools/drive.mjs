// Dev driver: connects to the running test browser and performs one action
// on the Study page, then prints what a user would see.
import { connect, sleep } from "./lib.mjs";
const [, , action = "state", arg = ""] = process.argv;
const browser = await connect();
const pages = await browser.pages();
const page = pages.find((p) => p.url().includes("study.html"));
if (!page) { console.log("NO STUDY PAGE. tabs:", pages.map((p) => p.url()).join(" | ")); process.exit(0); }
if (action === "opt") await page.keyboard.press(String(arg));
else if (action === "key") await page.keyboard.press(arg);
else if (action === "click") await page.click(arg);
else if (action === "tiles") {
  // click bank tiles in the given order (texts separated by |)
  for (const t of arg.split("|")) {
    await page.evaluate((text) => {
      const b = [...document.querySelectorAll("#bank .tile")].find((x) => x.textContent === text);
      if (b) b.click();
    }, t);
    await sleep(60);
  }
} else if (action === "shot") { await page.screenshot({ path: arg }); }
if (action !== "state" && action !== "shot") await sleep(action === "opt" ? 1100 : 350);
const state = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const txt = (el) => (el ? el.innerText.replace(/\s+/g, " ").trim() : "");
  return {
    top: txt(q("#lvl")) + " | " + txt(q("#count")) + " " + txt(q("#combo")) + " | round: " + [...document.querySelectorAll("#round span.on")].map((x) => x.textContent).join(""),
    kind: txt(q(".card .kind")),
    body: txt(q(".card")).slice(0, 700),
    opts: [...document.querySelectorAll(".opt")].map((b, i) => `${i + 1}:${b.innerText.replace(/\s+/g, " ").trim().replace(/^\d\s*/, "")}${b.classList.contains("ok") ? "[OK]" : ""}${b.classList.contains("bad") ? "[BAD]" : ""}`),
    bank: [...document.querySelectorAll("#bank .tile")].map((b) => b.textContent),
    slots: [...document.querySelectorAll("#slots .tile")].map((b) => b.textContent + (b.classList.contains("wrong") ? "✗" : "")),
    fb: txt(q(".fb")),
  };
});
console.log(JSON.stringify(state, null, 1));
await browser.disconnect();
