/* global dock, log, window */
import { open } from "../run.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "compare.tsx");
await page.waitForTimeout(400);
const widths = () => page.evaluate(() => JSON.stringify(["edge", "A", "B", "C"].map((id) => dock.getPanel(id).group.element.offsetWidth)));
const sash = (id) => page.evaluate((id) => { const r = dock.getPanel(id).group.element.getBoundingClientRect(); return { x: r.right, y: 400 }; }, id);
const drag = async (id, dx, events = false) => {
  const s = await sash(id);
  if (events) await page.evaluate(() => { window.log = { size: 0, layout: 0 }; dock.getPanel("A").group.api.onDidDimensionsChange(() => log.size++); dock.onDidLayoutChange(() => log.layout++); });
  await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(s.x + dx, s.y, { steps: 10 }); await page.waitForTimeout(30);
  const during = await widths(), counts = events && await page.evaluate(() => JSON.stringify(log));
  await page.mouse.up(); await page.waitForTimeout(60); return during + (events ? ` events in 10 moves ${counts}` : "");
};
console.log("edge,A,B,C start             ", await widths());
console.log("plain sash A|B +60           ", await drag("A", 60, true));
console.log("plain sash A|B -400 (min 200)", await drag("A", -400), "stops at the minimum");
console.log("native edge, minimumSize 0   ", await drag("edge", -200), "edge can go below its own minimum");
console.log("native edge dragged to 0     ", await drag("edge", -300));
console.log("  visible", await page.evaluate(() => dock.isEdgeGroupVisible("left")), "json", await page.evaluate(() => JSON.stringify(dock.toJSON().edgeGroups.left.size)));
await page.evaluate(() => dock.getEdgeGroup("left").setSize({ width: 240 })); await page.waitForTimeout(60);
console.log("native edge setSize 240      ", await widths());
await page.evaluate(() => dock.getPanel("A").group.api.setSize({ width: 300 })); await page.waitForTimeout(60);
console.log("setSize A=300                ", await widths());
await page.evaluate(() => dock.getPanel("A").group.api.setSize({ width: 360 })); await page.waitForTimeout(60);
console.log("setSize A=360                ", await widths(), "<- column that changed besides A");
await page.evaluate(() => { dock.getPanel("A").group.api.setConstraints({ minimumWidth: 0 }); dock.getPanel("A").group.api.setSize({ width: 90 }); }); await page.waitForTimeout(60);
console.log("min 0 then setSize A=90      ", await widths());
console.log("errors", errors);
await browser.close();
