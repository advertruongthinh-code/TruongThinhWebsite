/* global dock, document, makeSaved, mountReact, window */
// Q2: a layout written by the present admin loads in DockviewReact. Run: node spike/lifecycle/q2.mjs
import { open } from "../run.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "q2.tsx");
const saved = await page.evaluate(() => makeSaved());
const json = JSON.parse(saved);
console.log("saved", JSON.stringify(json));
for (const [label, withTab, strip] of [["as is, tabComponents.tab given", true, false], ["as is, no tab component", false, false], ["tabComponent removed", false, true]]) {
  await page.reload(); errors.length = 0;
  await page.evaluate((t) => mountReact(t), withTab);
  await page.waitForFunction(() => window.dock);
  const input = structuredClone(json);
  if (strip) for (const panel of Object.values(input.panels)) delete panel.tabComponent;
  const result = await page.evaluate(async (input) => {
    let error = ""; try { dock.fromJSON(input); } catch (e) { error = e.message; }
    await new Promise((done) => setTimeout(done, 400));
    const out = dock.toJSON();
    const diff = [];
    const walk = (a, b, path) => { if (typeof a !== "object" || typeof b !== "object" || !a || !b) { if (a !== b) diff.push(`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`); return; } for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], `${path}.${k}`); };
    walk(input, out, "");
    return { error, panels: dock.panels.length, pinnedParam: dock.getPanel("accounts")?.params, bottomCollapsed: dock.getEdgeGroup("bottom")?.isCollapsed(), reactTabs: [...document.querySelectorAll(".react-tab")].map((n) => `${n.dataset.id}:${n.dataset.pinned}`), defaultTabs: document.querySelectorAll(".dv-default-tab").length, diff };
  }, input);
  console.log(label, result, errors);
}
await browser.close();
