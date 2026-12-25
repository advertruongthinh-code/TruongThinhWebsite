/* global dock, document */
import { start, show } from "./lib.mjs";
const s = await start({ tabs: 14 });
const { page } = s;
const svgs = () => page.evaluate(() => ({ dvSvg: document.querySelectorAll(".dv-svg").length, defaultTab: document.querySelectorAll(".dv-default-tab").length, dvDropdown: document.querySelectorAll(".dv-tabs-overflow-dropdown-root").length, ours: document.querySelectorAll(".dock-tab svg, .dock-btn svg").length }));
show("ours, 14 tabs", await svgs());
await s.mount({ tabs: 14, bare: true });
show("library defaults, 14 tabs", await svgs());
await s.mount({ tabs: 3, split: true });
await page.locator(".dock-max").last().click(); await page.waitForTimeout(150);
show("maximize button", await page.evaluate(() => [dock.hasMaximizedGroup(), [...document.querySelectorAll(".dock-max")].map((b) => b.ariaLabel), dock.getEdgeGroup("left").width]));
await page.locator('.dock-max[aria-label="Hiện lại bố cục"]').last().click(); await page.waitForTimeout(150);
show("restored", await page.evaluate(() => dock.hasMaximizedGroup()));
await s.tab("B").locator(".dock-close").click(); await page.waitForTimeout(100);
show("own close button, order", await s.order());
show("own close did not activate B first", await page.evaluate(() => dock.activePanel.id));
// adding a tab to another group / moving a tab out while maximized (layout R8)
await s.mount({ tabs: 3, split: true });
show("maximized, then panel added to the other group", await page.evaluate(async () => { dock.getPanel("Z").api.maximize(); dock.addPanel({ id: "N", component: "body", position: { referencePanel: "A" } }); await new Promise((r) => setTimeout(r, 100)); return dock.hasMaximizedGroup(); }));
show("errors", s.errors);
await s.browser.close();
