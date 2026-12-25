/* global dock, document, ev, log, window */
import { start, show } from "./lib.mjs";
const s = await start();
const { page, errors } = s;
const where = (id) => page.evaluate((x) => { const g = dock.getPanel(x).group; return [g.id, g.api.location.position ?? "grid"]; }, id);
const at = (id, fx = 0.5, fy = 0.5, sel = ".dv-content-container") => page.evaluate(([i, x, y, q]) => { const r = dock.getPanel(i).group.element.querySelector(q).getBoundingClientRect(); return [r.x + r.width * x, r.y + r.height * y]; }, [id, fx, fy, sel]);
const probe = () => ({ ok: [...document.querySelectorAll("[data-drop=ok]")].map((e) => dock.groups.find((g) => g.element === e).id), locked: dock.groups.filter((g) => g.locked).map((g) => g.id), overlay: document.querySelectorAll(".dv-drop-target-selection").length, shifting: document.querySelectorAll(".dv-tab--shifting").length });
const run = async (name, id, to) => { const n = await page.evaluate(() => dock.groups.length); const seen = await s.drag(id, await to(), probe); show(name, { during: seen, now: await where(id), newGroups: (await page.evaluate(() => dock.groups.length)) - n, stillLocked: await page.evaluate(() => dock.groups.filter((g) => g.locked).length), log: await page.evaluate(() => [...new Set(log.map(String))].slice(-3)) }); };
for (const extras of [false, true]) {
  console.log(extras ? "--- with blockDrops" : "--- library only");
  const cases = [
    ["drafts to bottom content (not allowed)", "drafts", () => at("checks")],
    ["drafts to workspace strip (not allowed)", "drafts", () => at("A", 0.3, 0.5, ".dv-tabs-container")],
    ["drafts to workspace content (not allowed)", "drafts", () => at("A")],
    ["drafts to left strip (allowed)", "drafts", () => at("content", 0.5, 0.4, ".dv-tabs-container")],
    ["drafts to left content centre (allowed)", "drafts", () => at("content")],
    ["drafts to left content lower half (split)", "drafts", () => at("content", 0.5, 0.95)],
    ["B to left content (not allowed)", "B", () => at("content")],
    ["B to workspace right half (allowed split)", "B", () => at("A", 0.92, 0.5)],
    ["B to outer grid edge", "B", () => at("A", 0.003, 0.5)],
  ];
  for (const [name, id, to] of cases) { await s.mount({ extras }); await run(name, id, to); }
}
await s.mount({ extras: true, props: { dndEdges: false } });
await run("B to outer grid edge, dndEdges false", "B", () => at("A", 0.003, 0.5));
for (const dndStrategy of ["pointer"]) for (const [name, id, to] of [["pointer backend: drafts to workspace strip", "drafts", () => at("A", 0.3, 0.5, ".dv-tabs-container")], ["pointer backend: drafts to left strip", "drafts", () => at("content", 0.5, 0.4, ".dv-tabs-container")]]) { await s.mount({ extras: true, props: { dndStrategy } }); await run(name, id, to); }
// Escape during the drag, and layout snapshots taken during it
for (const extras of [false, true]) {
  await s.mount({ extras });
  await page.evaluate(() => { window.ev = []; for (const t of ["dragleave", "drop", "dragend", "dragexit"]) document.addEventListener(t, (e) => ev.push(t + ":" + e.target.className), true); });
  const b = await s.tab("drafts").boundingBox(); await page.mouse.move(b.x + 9, b.y + 9); await page.mouse.down(); await page.mouse.move(b.x - 60, b.y + 60, { steps: 6 }); await page.waitForTimeout(100);
  show("locked in toJSON during the drag", await page.evaluate(() => JSON.stringify(dock.toJSON()).match(/"locked":[^,}]+/g)));
  await page.evaluate(() => { ev.length = 0; });
  await page.keyboard.press("Escape"); await page.waitForTimeout(150); const esc = await page.evaluate(probe); await page.mouse.up(); await page.waitForTimeout(200);
  show("after Escape / after release", { extras, esc, after: await page.evaluate(probe), ev: await page.evaluate(() => ev) });
  await s.drag("B", await at("A"));
  show("overlays after the next drag", await page.evaluate(() => document.querySelectorAll(".dv-drop-target-selection").length));
}
show("errors", errors);
await s.browser.close();
