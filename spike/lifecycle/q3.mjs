/* global dock, document, getComputedStyle, location, setTheme, stats, syncPopouts, window */
// Q3: Dockview's own popout. Run: node spike/lifecycle/q3.mjs
import { open } from "../run.mjs";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const info = (popup) => popup.evaluate(() => ({ frame: document.querySelector("iframe")?.contentWindow.reads, theme: document.documentElement.dataset.theme ?? null, box: document.getElementById("dv-popout-window")?.className, colour: document.querySelector(".probe") && getComputedStyle(document.querySelector(".probe")).color, bg: getComputedStyle(document.querySelector(".dv-groupview")).backgroundColor, sheets: [...document.styleSheets].map((s) => s.href ?? "inline").join(), extra: getComputedStyle(document.body).getPropertyValue("--late") }));
async function run(renderer) {
  const log = [];
  const { browser, context, page, errors } = await open(import.meta.dirname, "app.tsx", { launch: { ignoreDefaultArgs: ["--disable-popup-blocking"] } });
  const url = `http://spike.test/?renderer=${renderer}`;
  const popOut = async (id) => { const [popup] = await Promise.all([context.waitForEvent("page"), page.evaluate((id) => dock.addPopoutGroup(dock.getPanel(id), { popoutUrl: "/popout.html" }).then((ok) => { window.popOk = ok; }), id)]); await wait(700); return popup; };
  const stat = (id) => page.evaluate((id) => ({ ...stats[id], at: dock.getPanel(id)?.api.location.type, group: dock.getPanel(id)?.group.id, index: dock.getPanel(id)?.group.panels.findIndex((p) => p.id === id), popouts: dock.getPopouts().length }), id);
  await page.goto(url); await wait(600);
  log.push(["before", await stat("P")]);
  let popup = await popOut("P");
  log.push(["popped out", await stat("P"), await info(popup)]);
  await popup.locator("button").first().click();
  await popup.locator("input").fill("typed in popout");
  log.push(["React click in popout", (await stat("P")).clicks]);
  await page.evaluate(() => { setTheme(true); const s = document.createElement("style"); s.textContent = "body{--late:yes}"; document.head.append(s); });
  await wait(200);
  log.push(["main turned dark, no own code", await info(popup)]);
  await page.evaluate(() => syncPopouts()); await wait(100);
  log.push(["after syncPopouts()", await info(popup)]);
  await popup.close({ runBeforeUnload: true }); await wait(700);
  log.push(["popout closed by user", await stat("P"), await page.evaluate(() => document.querySelector("#probe-P input").value)]);
  popup = await popOut("P");
  await popup.evaluate(() => location.reload()).catch(() => {}); await wait(900);
  log.push(["F5 inside popout", { closed: popup.isClosed() }, await stat("P")]);
  // A panel that is alone in its group: the group is kept hidden.
  popup = await popOut("R");
  log.push(["R (alone in group) out", await stat("R"), await page.evaluate(() => dock.groups.map((g) => `${g.id}:${g.api.location.type}:${g.api.isVisible}:${g.panels.length}`))]);
  const json = await page.evaluate(() => { const j = dock.toJSON(); localStorage.setItem("layout", JSON.stringify(j)); return j.popoutGroups; });
  log.push(["toJSON().popoutGroups", json]);
  await page.reload(); await wait(1500);
  log.push(["main reloaded, restore from JSON without a user gesture", { oldPopoutClosed: popup.isClosed(), pages: context.pages().length, fail: await page.evaluate(() => window.popoutFail), restored: await page.evaluate(() => window.restored) }, await stat("R"), await page.evaluate(() => dock.groups.map((g) => `${g.id}:${g.api.location.type}:${g.api.isVisible}:${g.panels.length}`))]);
  await browser.close();
  return [renderer, log, errors];
}
for (const out of await Promise.all(["onlyWhenVisible", "always"].map(run))) console.log(JSON.stringify(out, null, 1).replace(/\n\s{4,}/g, " "));
