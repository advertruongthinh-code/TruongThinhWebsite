/* global window */
import { open } from "../run.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "app.tsx");
await page.waitForTimeout(500);
console.log(await page.evaluate(() => ({ groups: window.dock.groups.length, panels: window.dock.panels.length, keys: Object.keys(window.dock.toJSON()) })), errors);
await browser.close();
