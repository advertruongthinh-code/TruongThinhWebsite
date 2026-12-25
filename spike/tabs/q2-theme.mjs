/* global dock, document, getComputedStyle, setDark, window */
import { start, show } from "./lib.mjs";
import { readFileSync } from "node:fs";
const s = await start({ split: true });
const { page } = s;
const read = () => page.evaluate(() => {
  const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
  return { shell: document.querySelector(".dv-shell").className, strip: css(".dv-groupview:not(.dv-edge-group) .dv-tabs-and-actions-container", "backgroundColor"), stripH: css(".dv-groupview:not(.dv-edge-group) .dv-tabs-and-actions-container", "height"), edgeStrip: css(".dv-edge-group .dv-tabs-and-actions-container", "backgroundColor"),
    content: css(".dv-groupview:not(.dv-edge-group) .dv-content-container", "backgroundColor"), tabText: css(".dv-active-tab", "color"), tabMargin: css(".dv-groupview:not(.dv-edge-group) .dv-tab", "margin"), font: css(".dv-groupview:not(.dv-edge-group) .dv-tab", "fontSize"), leftStripW: css(".dv-groupview-header-left .dv-tabs-and-actions-container", "width"), colorScheme: css(".dv-shell", "colorScheme"), prop: dock.component?.options?.theme?.name };
});
await page.locator('input[aria-label="field A"]').fill("giữ");
const node = await page.evaluateHandle(() => document.querySelector('input[aria-label="field A"]'));
const mounts = await page.evaluate(() => ({ ...window.mounts }));
show("light", await read());
await page.evaluate(() => setDark(true)); await page.waitForTimeout(200);
show("dark via theme prop", await read());
show("same node, value, mounts", [await node.evaluate((n) => [n.isConnected, n.value]), JSON.stringify(mounts) === JSON.stringify(await page.evaluate(() => window.mounts))]);
await page.evaluate(() => { document.documentElement.dataset.theme = "light"; }); await page.waitForTimeout(100);
show("tokens only, theme object unchanged", await read());
await page.evaluate(() => dock.updateOptions({ theme: { name: "x", className: "dockview-theme-tt extra", colorScheme: "light", gap: 6 } })); await page.waitForTimeout(100);
show("api.updateOptions({theme})", { ...(await read()), mountsSame: JSON.stringify(mounts) === JSON.stringify(await page.evaluate(() => window.mounts)) });
await page.evaluate(() => dock.updateOptions({ theme: { name: "y", className: "other" } }));
show("class swapped", await page.evaluate(() => document.querySelector(".dv-shell").className));
// Sash hover colour and drop overlay styles come from the variables too.
await s.mount({ split: true });
const sash = page.locator(".dv-sash").first(); await sash.hover(); await page.waitForTimeout(200);
show("sash hover colour, delay", await sash.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).transitionDelay, e.getBoundingClientRect().width]));
const z = await page.evaluate(() => { const r = dock.getPanel("Z").group.element.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
show("drop overlay on content", await s.drag("A", z, () => { const e = [...document.querySelectorAll(".dv-drop-target-selection")].at(-1); if (!e) return "none"; const c = getComputedStyle(e); return [e.className, c.backgroundColor, c.border, c.borderRadius]; }));
// Which variables does the built-in light theme declare that R9 does not name?
const css = readFileSync(import.meta.dirname + "/../../node_modules/dockview-react/dist/styles/dockview.css", "utf8");
const light = [...css.matchAll(/^\.dockview-theme-light \{([\s\S]*?)^\}/gm)].flatMap((m) => [...m[1].matchAll(/(--dv-[\w-]+):/g)].map((x) => x[1]));
const ours = new Set([...readFileSync(import.meta.dirname + "/theme.css", "utf8").matchAll(/(--dv-[\w-]+):/g)].map((x) => x[1]));
const used = new Set([...css.matchAll(/var\(\s*(--dv-[\w-]+)/g)].map((x) => x[1]));
const spec = readFileSync(import.meta.dirname + "/../../docs/designs/cms/cms-ui-system.md", "utf8");
show("light declares, spike css does not", [...new Set(light)].filter((v) => !ours.has(v)));
show("light declares, not found by full name in spec", [...new Set(light)].filter((v) => !spec.includes(v)));
show("spec names, stylesheet never reads", [...new Set([...spec.matchAll(/--dv-[a-z-]+[a-z]/g)].map((m) => m[0]))].filter((v) => !used.has(v)));
await s.mount({});
show("left strip 52px by overriding the height variable there", await page.evaluate(async () => { const st = document.createElement("style"); st.textContent = ".dockview-theme-tt .dv-groupview-header-left { --dv-tabs-and-actions-container-height:52px }"; document.head.append(st); const w = () => [document.querySelector(".dv-groupview-header-left .dv-tabs-and-actions-container").offsetWidth, document.querySelector(".dv-groupview-header-left").offsetWidth]; const open = w(); dock.getEdgeGroup("left").collapse(); await new Promise((r) => setTimeout(r, 400)); return { open, collapsed: w() }; }));
show("errors", s.errors);
await s.browser.close();
