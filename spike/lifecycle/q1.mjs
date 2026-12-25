/* global build, dock, document, stats, window */
// Q1: mounts, iframe loads and kept DOM state per layout change, both renderer modes. Run: node spike/lifecycle/q1.mjs
import { open } from "../run.mjs";
const OPS = {
  "tab switch away+back": ["P", () => { dock.getPanel("Q").api.setActive(); }, () => dock.getPanel("P").api.setActive()],
  "reorder in group": ["P", () => dock.getPanel("P").api.moveTo({ group: dock.getPanel("P").group, position: "center", index: 1 })],
  "move to other group": ["P", () => dock.getPanel("P").api.moveTo({ group: dock.getPanel("R").group, position: "center" })],
  "split to a new group": ["P", () => dock.getPanel("P").api.moveTo({ group: dock.getPanel("R").group, position: "bottom" })],
  "maximize+exit own group": ["P", () => dock.getPanel("P").api.maximize(), () => dock.exitMaximizedGroup()],
  "maximize+exit other group": ["P", () => dock.getPanel("R").api.maximize(), () => dock.exitMaximizedGroup()],
  "edge to edge": ["E", () => dock.getPanel("E").api.moveTo({ group: dock.groups.find((g) => g.id === "edge-right"), position: "center" })],
  "collapse+expand edge": ["F", () => dock.getEdgeGroup("right").collapse(), () => dock.getEdgeGroup("right").expand()],
  "hide+show edge": ["G", () => dock.setEdgeGroupVisible("bottom", false), () => dock.setEdgeGroupVisible("bottom", true)],
  "fromJSON same layout": ["P", () => dock.fromJSON(dock.toJSON())],
  "fromJSON same, reuse": ["P", () => dock.fromJSON(dock.toJSON(), { reuseExistingPanels: true })],
  "fromJSON undo move, reuse": ["P", () => { const s = dock.toJSON(); window.saved = s; dock.getPanel("P").api.moveTo({ group: dock.getPanel("R").group, position: "right" }); }, () => dock.fromJSON(window.saved, { reuseExistingPanels: true })],
  "fromJSON edge panel, reuse": ["F", () => dock.fromJSON(dock.toJSON(), { reuseExistingPanels: true })],
  "fromJSON hidden tab, reuse": ["Q", () => dock.fromJSON(dock.toJSON(), { reuseExistingPanels: true })],
  "fromJSON collapsed edge, reuse": ["F", () => { dock.getEdgeGroup("right").collapse(); dock.fromJSON(dock.toJSON(), { reuseExistingPanels: true }); }, () => dock.getEdgeGroup("right").expand()],
  "undo of a close, reuse": ["P", () => { window.saved = dock.toJSON(); dock.getPanel("P").api.close(); }, () => dock.fromJSON(window.saved, { reuseExistingPanels: true })],
  "clear + rebuild": ["P", () => { dock.clear(); build(dock); }],
};
const run = async (renderer) => {
  const { browser, page, errors } = await open(import.meta.dirname, "app.tsx");
  const rows = {};
  for (const [name, [id, ...steps]] of Object.entries(OPS)) {
    await page.goto(`http://spike.test/?renderer=${renderer}`);
    await page.waitForFunction((id) => window.stats?.[id]?.mounts > 0, id);
    await page.waitForTimeout(250);
    const before = await page.evaluate((id) => {
      const root = document.getElementById(`probe-${id}`);
      if (!root) return { ...stats[id] }; // a hidden onlyWhenVisible tab is mounted but outside the document
      const input = root.querySelector("input"); input.value = "typed"; input.dispatchEvent(new Event("input", { bubbles: true })); root.scrollTop = 300;
      root.querySelector("iframe").contentWindow.mark = 1; root.querySelector("iframe").contentWindow.scrollTo(0, 500);
      return { ...stats[id] };
    }, id);
    await page.waitForTimeout(100); // the scroll event reaches the store on the next frame
    let error = "";
    for (const step of steps) { await page.evaluate(step).catch((e) => { error = e.message.split("\n")[0]; }); await page.waitForTimeout(300); }
    rows[name] = await page.evaluate(([id, before, error]) => {
      const root = document.getElementById(`probe-${id}`), frame = root?.querySelector("iframe").contentWindow;
      return { mounts: stats[id].mounts - before.mounts, loads: stats[id].loads - before.loads, input: root?.querySelector("input").value === "typed", scroll: root?.scrollTop, frameKept: frame?.mark === 1, frameScroll: frame?.scrollY, error };
    }, [id, before, error]);
  }
  await browser.close();
  return { renderer, rows, errors };
};
for (const { renderer, rows, errors } of await Promise.all(["onlyWhenVisible", "always", "always&store=1"].map(run))) { console.log(renderer, errors); console.table(rows); }
