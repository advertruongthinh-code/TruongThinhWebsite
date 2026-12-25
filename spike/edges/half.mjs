/* global window */
import { open } from "../run.mjs";
const run = async (size) => {
  const { browser, page, errors } = await open(import.meta.dirname, "half.tsx");
  if (size) await page.goto(`http://spike.test/?size=${size}`);
  await page.waitForSelector(".dv-tab");
  const tab = await page.locator(".dv-tab", { hasText: "b" }).first().boundingBox();
  const row = {};
  await page.mouse.move(tab.x + 10, tab.y + 10); await page.mouse.down(); await page.mouse.move(800, 300, { steps: 5 });
  for (const part of [50, 60, 65, 72, 80, 88, 95]) { await page.evaluate(() => { window.last = "none"; }); await page.mouse.move(1080, 40 + 860 * part / 100, { steps: 4 }); await page.waitForTimeout(80); row[`${part}%`] = await page.evaluate(() => window.last); }
  await page.mouse.up(); await browser.close();
  return [size || "default", row, errors.length];
};
for (const line of await Promise.all([0, 30, 45].map(run))) console.log(...line);
