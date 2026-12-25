/* global dock, fill, inner, look */
import { open } from "../run.mjs";
import { dragTab } from "./drag.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "q2-native.tsx");
await page.waitForTimeout(400);
const groups = () => page.evaluate(() => JSON.stringify({ dock: dock.groups.map((g) => `${g.api.location.type}:${g.panels.map((p) => p.id)}`), inner: inner.groups.map((g) => `${g.panels.map((p) => p.id)}`), active: [dock.activePanel?.id, inner.activePanel?.id] }));
const attempt = async (name, fn) => console.log(name.padEnd(46), await page.evaluate(fn).catch((e) => "THROWS " + e.message.split("\n")[0]), await groups());
console.log("start".padEnd(46), await groups());
await attempt("addPanel below edge panel", () => { dock.addPanel({ id: "x", component: "text", position: { referencePanel: "a", direction: "below" } }); });
await attempt("addGroup below edge group", () => { dock.addGroup({ referenceGroup: "left", direction: "below" }); });
await attempt("moveTo edge group, bottom", () => { dock.getPanel("b").api.moveTo({ group: dock.getPanel("a").group, position: "bottom" }); });
await attempt("second addEdgeGroup(left)", () => { dock.addEdgeGroup("left", { id: "left2" }); });
const edge = await page.locator('[data-testid="dv-edge-group-left"]').boundingBox();
console.log("drag b on lower half of left edge: overlay", await dragTab(page, "b", { x: edge.x + 150, y: edge.y + edge.height - 60 }), await groups());
const r3 = await page.locator('[data-panel="r3"]').boundingBox();
console.log("drag r1 on lower half of r3 (inside nested): overlay", await dragTab(page, "r1", { x: r3.x + 120, y: r3.y + r3.height * 0.83 }), await groups());
console.log("r1 after nested move", await page.evaluate(() => JSON.stringify(look("r1"))));
const r2 = await page.locator('[data-panel="r2"]').boundingBox();
console.log("drag r1 onto the iframe of r2: overlay", await dragTab(page, "r1", { x: r2.x + 120, y: r2.y + r2.height - 15 }), await groups());
console.log("drag b on nested r2 centre: overlay", await dragTab(page, "b", { x: r3.x + 120, y: 400 }), await groups());
await page.evaluate(() => { dock.getPanel("host").group.locked = "no-drop-target"; dock.getPanel("b").api.moveTo({ group: dock.getPanel("a").group }); dock.getPanel("host").api.setActive(); });
await page.waitForTimeout(200);
console.log("same, host group locked no-drop-target: overlay", await dragTab(page, "b", { x: r3.x + 120, y: 400 }), await groups());
// the same drop with the nested Dockview opting in and rebuilding the panel by hand
await page.evaluate(() => {
  dock.getPanel("b").api.setActive();
  fill("b");
  inner.onUnhandledDragOver((e) => e.accept());
  inner.onDidDrop((e) => { const id = e.getData().panelId; dock.removePanel(dock.getPanel(id)); inner.addPanel({ id, component: "text", position: { referenceGroup: e.group.id, direction: { top: "above", bottom: "below", center: "within" }[e.position] } }); });
});
console.log("same with onUnhandledDragOver + onDidDrop: overlay", await dragTab(page, "b", { x: r3.x + 120, y: 400 }), await groups());
console.log("b after cross-dock move", await page.evaluate(() => JSON.stringify(look("b"))));
console.log("outer JSON mentions r1:", await page.evaluate(() => JSON.stringify(dock.toJSON()).includes('"r1"')));
console.log("errors", errors);
await browser.close();
