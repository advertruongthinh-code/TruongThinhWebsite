/* global dock, stats, window */
// Q4, Dockview's own popout: what fromJSON does to the open window. Run: node spike/lifecycle/q4a.mjs
import { open } from "../run.mjs";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const rows = {};
await Promise.all([["popout in snapshot, plain", true, {}], ["popout in snapshot, reuse", true, { reuseExistingPanels: true }], ["popouts stripped from snapshot (panel at home), reuse", false, { reuseExistingPanels: true }], ["panel left out of snapshot, reuse", "drop", { reuseExistingPanels: true }]].map(async ([name, inSnapshot, options]) => {
  const { browser, context, page, errors } = await open(import.meta.dirname, "app.tsx");
  await page.goto("http://spike.test/?renderer=always"); await wait(500);
  const home = await page.evaluate(() => dock.toJSON());
  const [popup] = await Promise.all([context.waitForEvent("page"), page.evaluate(() => { dock.addPopoutGroup(dock.getPanel("P")); })]); await wait(700);
  await page.evaluate(() => { window.firstWindow = dock.getPopouts()[0].window; });
  const out = await page.evaluate(() => dock.toJSON());
  if (inSnapshot === "drop") { delete home.panels.P; home.grid.root.data[0].data.views = ["Q"]; home.grid.root.data[0].data.activeView = "Q"; }
  let opened = 0; context.on("page", () => opened++);
  const before = await page.evaluate(() => ({ ...stats.P }));
  await page.evaluate(([json, options]) => dock.fromJSON(json, options), [inSnapshot === true ? out : home, options]); await wait(1200);
  rows[name] = await page.evaluate((before) => ({ mounts: stats.P.mounts - before.mounts, loads: stats.P.loads - before.loads, panelAt: dock.getPanel("P")?.api.location.type ?? "gone", sameWindow: dock.getPopouts()[0]?.window === window.firstWindow, popouts: dock.getPopouts().length }), before);
  Object.assign(rows[name], { oldWindowClosed: popup.isClosed(), newWindows: opened, errors: errors.length });
  await browser.close();
}));
console.table(rows);
