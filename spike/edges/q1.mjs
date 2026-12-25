/* global dock, document, fill, look, window */
import { open } from "../run.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "q1.tsx");
const wait = () => page.waitForTimeout(250);
const act = async (name, fn, arg) => {
  let error;
  try { await page.evaluate(fn, arg); } catch (e) { error = e.message.split("\n")[0]; }
  await wait();
  console.log(name.padEnd(34), error ?? "", JSON.stringify(await page.evaluate(() => ({ left: look("left"), right: look("right"), slot: ["left", "right"].map((s) => Math.round(document.querySelector(`[data-testid="dv-edge-group-edge-${s}"]`)?.getBoundingClientRect().width ?? -1)), ws: look("ws").loads + "/" + look("ws").mounts }))));
};
const edges = async (name) => console.log(name.padEnd(34), JSON.stringify(await page.evaluate(() => Object.fromEntries(Object.entries(dock.toJSON().edgeGroups).map(([k, v]) => [k, { ...v, group: undefined }])))));
await wait();
await act("start", () => { fill("left"); fill("right"); fill("ws"); fill("ws2"); });
await act("collapse()", () => ["left", "right"].forEach((s) => dock.getEdgeGroup(s).collapse()));
await edges("  json collapsed");
console.log("  size events while collapsed: none needed; panel api visible:", await page.evaluate(() => ["left", "right"].map((s) => dock.getPanel(s).api.isVisible)));
await act("expand()", () => ["left", "right"].forEach((s) => dock.getEdgeGroup(s).expand()));
await act("setEdgeGroupVisible(false)", () => ["left", "right"].forEach((s) => dock.setEdgeGroupVisible(s, false)));
await edges("  json hidden");
const focus = () => page.evaluate(() => JSON.stringify(["left", "right"].map((s) => { const i = document.querySelector(`[data-panel="${s}"] input`); document.activeElement.blur(); i.focus(); return document.activeElement === i; })));
console.log("  hidden panel takes focus (default, always)", await focus());
await page.evaluate(() => { window.saved = dock.toJSON(); });
await act("setEdgeGroupVisible(true)", () => ["left", "right"].forEach((s) => dock.setEdgeGroupVisible(s, true)));
await act("setSize width 0", () => ["left", "right"].forEach((s) => dock.getEdgeGroup(s).setSize({ width: 0 })));
await act("setSize width 100 (min 200)", () => ["left", "right"].forEach((s) => dock.getEdgeGroup(s).setSize({ width: 100 })));
await act("setSize 280", () => ["left", "right"].forEach((s) => dock.getEdgeGroup(s).setSize({ width: 280 })));
await act("setConstraints min 0, setSize 60", () => ["left", "right"].forEach((s) => { dock.getEdgeGroup(s).setConstraints({ minimumWidth: 0 }); dock.getEdgeGroup(s).setSize({ width: 60 }); }));
await act("setSize 280", () => ["left", "right"].forEach((s) => dock.getEdgeGroup(s).setSize({ width: 280 })));
await act("collapse, then hide", () => ["left", "right"].forEach((s) => { dock.getEdgeGroup(s).collapse(); dock.setEdgeGroupVisible(s, false); }));
await edges("  json collapsed+hidden");
await act("show, expand", () => ["left", "right"].forEach((s) => { dock.setEdgeGroupVisible(s, true); dock.getEdgeGroup(s).expand(); }));
await act("fromJSON(hidden)", () => dock.fromJSON(window.saved));
await edges("  json after load");
await act("show", () => ["left", "right"].forEach((s) => dock.setEdgeGroupVisible(s, true)));
await act("fill, fromJSON(reuseExisting)", () => { fill("left"); fill("right"); dock.fromJSON(window.saved, { reuseExistingPanels: true }); });
await act("show", () => ["left", "right"].forEach((s) => dock.setEdgeGroupVisible(s, true)));
// ordinary grid groups hidden and shown (the approach recommended in question 2)
const grid = () => page.evaluate(() => JSON.stringify({ ws2: look("ws2"), json: dock.toJSON().grid.root.data.map((d) => [d.size, d.visible]) }));
await page.evaluate(() => { fill("ws2"); dock.getPanel("ws2").group.api.setSize({ width: 300 }); dock.getPanel("ws2").group.api.setVisible(false); }); await wait();
console.log("grid group hidden".padEnd(34), await grid());
await page.evaluate(() => { window.saved = JSON.parse(JSON.stringify(dock.toJSON())); dock.getPanel("ws2").group.api.setVisible(true); }); await wait();
console.log("grid group shown".padEnd(34), await grid());
await page.evaluate(() => dock.fromJSON(window.saved)); await wait();
console.log("grid fromJSON(hidden)".padEnd(34), await grid());
await page.evaluate(() => dock.getPanel("ws2").group.api.setVisible(true)); await wait();
console.log("grid shown".padEnd(34), await grid());
console.log("errors", errors);
await browser.close();
