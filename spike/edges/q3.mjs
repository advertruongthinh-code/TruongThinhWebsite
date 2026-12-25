/* global dock, document, edge, getComputedStyle, inner, lock, look, rail, requestAnimationFrame, sashOf, setEdge */
// Real mouse on Dockview's own sash. Prints, at each step, sash x minus pointer x, view size, content size, fade, armed, neighbour.
import { open } from "../run.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "host.tsx");
await page.waitForTimeout(500);
const read = (which) => page.evaluate((which) => {
  const groups = { left: () => edge("left")[0], right: () => edge("right")[0], bottom: () => edge("bottom")[0], l1: () => dock.getPanel("l1").group, l2: () => dock.getPanel("l2").group, m1: () => inner.getPanel("m1").group, m2: () => inner.getPanel("m2").group }[which]();
  let view = groups.element.closest(".dv-view"); if (["left", "right", "bottom"].includes(which)) { const s = sashOf(which); const vs = s.parentElement.parentElement.querySelector(":scope > .dv-view-container").children; view = vs[[...s.parentElement.children].indexOf(s) + (which === "left" ? 0 : 1)]; }
  const inset = view.firstElementChild, b = view.getBoundingClientRect(), c = inset.getBoundingClientRect(), overlay = groups.activePanel.view.content.element.closest(".dv-render-overlay");
  const wide = view.parentElement.parentElement.classList.contains("dv-horizontal");
  return { size: wide ? b.width : b.height, content: wide ? c.width : c.height, shift: wide ? Math.round(c.x - b.x) : Math.round(c.y - b.y), fade: getComputedStyle(inset).opacity, armed: view.classList.contains("tt-armed"), overlay: overlay && [getComputedStyle(overlay).clipPath, getComputedStyle(overlay).opacity], left: edge("left").map((g) => g.element.offsetWidth + "x" + g.element.offsetHeight), right: edge("right")[0]?.element.offsetWidth, ws: inner.groups.map((g) => g.element.offsetWidth) };
}, which);
const show = async (name, which, extra = "") => console.log(name.padEnd(30), JSON.stringify(await read(which)), extra);
async function drag(which, sashFn, min, sizes, sign, axis = "x") {
  const s = await page.evaluate(sashFn), start = (await read(which)).size;
  let x = s.x, y = s.y;
  await page.mouse.move(x, y); await page.mouse.down();
  for (const size of sizes) {
    const d = (size - start) * sign; if (axis === "x") x = s.x + d; else y = s.y + d;
    await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(40);
    const now = await page.evaluate(sashFn);
    await show(`  ${which} ${size}px (${Math.round((size / min) * 100)}%)`, which, `sash-pointer ${Math.round(axis === "x" ? now.x - x : now.y - y)}`);
  }
}
const leftSash = () => { const r = sashOf("left").getBoundingClientRect(); return { x: r.x + r.width / 2, y: 450 }; };
const innerSash = () => { const r = inner.getPanel("m1").group.element.closest(".dv-split-view-container").querySelector(".dv-sash").getBoundingClientRect(); return { x: r.x + 2, y: 300 }; };
const settle = async (name, which) => {
  const trace = await page.evaluate(async (which) => { const out = [], t0 = performance.now(); return new Promise((done) => { const f = () => { const g = which === "left" ? edge("left")[0] : inner.getPanel(which).group; out.push([Math.round(performance.now() - t0), g.element.closest(".dv-view").offsetWidth]); performance.now() - t0 < 300 ? requestAnimationFrame(f) : done(out); }; f(); }); }, which);
  console.log(name.padEnd(30), "size over ms", JSON.stringify(trace.filter((_, i) => i % 3 === 0 || i === trace.length - 1)));
};
console.log("--- left edge | workspace, minimum 200"); await show("start", "left");
await drag("left", leftSash, 200, [150, 100, 82, 80, 100, 101], 1); await page.mouse.up(); await settle("released early at 101", "left"); await show("after", "left");
await drag("left", leftSash, 200, [280], 1); await page.mouse.up(); await page.waitForTimeout(100);
await drag("left", leftSash, 200, [70], 1); await page.mouse.up(); await page.waitForTimeout(100);
console.log("released armed at x 70:", await page.evaluate(() => JSON.stringify({ rail: rail.offsetWidth, left: edge("left").map((g) => g.element.offsetWidth), zone: !!document.querySelector(".tt-zone") })));
await page.evaluate(() => setEdge("left", "open")); await page.waitForTimeout(100); await show("reopened", "left");
await drag("left", leftSash, 200, [15], 1); await page.mouse.up(); await page.waitForTimeout(100);
console.log("released at x 15:", await page.evaluate(() => JSON.stringify({ rail: rail.offsetWidth, left: edge("left").map((g) => g.element.offsetWidth), right: edge("right")[0].element.offsetWidth, zone: !!document.querySelector(".tt-zone") })));
await page.evaluate(() => setEdge("left", "open")); await page.waitForTimeout(100); await show("reopened", "left");
await page.setViewportSize({ width: 1800, height: 900 }); await page.waitForTimeout(300);
console.log("--- two workspace groups, minimum 320"); await show("start", "m2");
await drag("m2", innerSash, 320, [240, 160, 130, 128, 148, 149], -1); await page.mouse.up(); await settle("released early at 149", "m2"); await show("after", "m2");
await drag("m2", innerSash, 320, [100], -1); await page.mouse.up(); await page.waitForTimeout(150);
console.log("released armed:", await page.evaluate(() => JSON.stringify({ inner: inner.groups.map((g) => [g.panels.map((p) => p.id), g.activePanel.id, g.element.offsetWidth]), m1: look("m1"), m2: look("m2") })));
console.log("--- stacked l1 / l2, minimum 120");
await page.evaluate(() => { dock.getPanel("l2").api.moveTo({ group: dock.getPanel("l1").group, position: "bottom" }); lock(); }); await page.waitForTimeout(150); await show("start", "l2");
const stack = () => { const r = dock.getPanel("l1").group.element.closest(".dv-split-view-container").querySelector(".dv-sash").getBoundingClientRect(); return { x: 100, y: r.y + 2 }; };
await drag("l2", stack, 120, [80, 40], -1, "y"); await page.mouse.up(); await page.waitForTimeout(150);
console.log("released armed:", await page.evaluate(() => JSON.stringify(edge("left").map((g) => [g.panels.map((p) => p.id), g.activePanel.id, g.element.offsetHeight]))));
await page.setViewportSize({ width: 1300, height: 800 }); await page.waitForTimeout(300); await show("window 1800 to 1300", "left");
console.log("errors", errors);
await browser.close();
