/* global window */
// Question 1, limits of the patch: which edits it can carry, checked against a fresh load of the same HTML.
//   node spike/canvas/patch-limits.mjs [type=news]
import { launch, openCanvas } from "./lib.mjs";
const browser = await launch();
const { page, errors } = await openCanvas(browser, { frames: 2, type: process.argv[2] ?? "news" });
await page.waitForTimeout(1500);
const rows = [];
for (const kind of ["title", "paragraph", "image swap", "two blocks swapped", "block removed", "English"]) rows.push(await page.evaluate((k) => window.spike.edit(k), kind));
console.table(rows);
console.log(errors);
await browser.close();
