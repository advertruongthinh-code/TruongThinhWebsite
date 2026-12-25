/* global addEventListener, document, log, outs, popOut, window */
// Q5: window.focus() on an own popout from a click in the main window, and popup blocking without a gesture. Headless only. Run: node spike/lifecycle/q5.mjs
import { open } from "../run.mjs";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
for (const channel of [undefined, "chromium"]) {
  const { browser, context, page } = await open(import.meta.dirname, "q4.tsx", { launch: { channel, ignoreDefaultArgs: ["--disable-popup-blocking"] } });
  await wait(500);
  const [popup] = await Promise.all([context.waitForEvent("page"), page.evaluate(() => popOut("P"))]); await wait(500);
  for (const target of [page, popup]) await (await context.newCDPSession(target)).send("Emulation.setFocusEmulationEnabled", { enabled: false });
  await popup.evaluate(() => { window.log = []; for (const type of ["focus", "blur"]) addEventListener(type, () => log.push(type)); });
  await page.evaluate(() => { const b = document.createElement("button"); b.id = "go"; b.style.cssText = "position:fixed;top:0;left:0;z-index:9999"; b.textContent = "go"; b.onclick = () => outs.get("P").win.focus(); document.body.append(b); });
  const focus = async () => ({ main: await page.evaluate(() => document.hasFocus()), popout: await popup.evaluate(() => document.hasFocus()), log: await popup.evaluate(() => log.join()) });
  await page.bringToFront(); await wait(300);
  const before = await focus();
  await page.click("#go"); await wait(400);
  console.log(channel ?? "headless shell", { before, after: await focus() });
  // Two windows asked for by a timer, no user gesture.
  console.log("  window.open without a gesture:", await context.newPage().then(async (p) => { await p.goto("http://spike.test/frame.html"); await p.addScriptTag({ content: "setTimeout(() => { window.got = String(window.open('/popout.html')); }, 100)" }); await wait(400); return p.evaluate(() => window.got); }));
  await browser.close();
}
