/* global document */
// Does a reload keep the reader's place? Today's editor saves frame.scrollY; the site moves the page by transform on desktop widths.
//   node spike/canvas/scroll.mjs
import { BASE, launch } from "./lib.mjs";
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${BASE}/`);
await page.locator('.group[data-group="news"] .row').first().click();
const state = () => page.evaluate(() => { const frame = document.querySelector(".preview__frame"); return { scrollY: frame.contentWindow.scrollY, headingTop: Math.round(frame.contentDocument.querySelector("h1").getBoundingClientRect().top) }; });
for (const width of ["1440", "384"]) {
  await page.locator(".preview__bar .seg", { hasText: width }).click();
  await page.waitForTimeout(2500);
  const box = await page.locator(".preview__frame").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const top = await state();
  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(1500);
  const scrolled = await state();
  await page.locator('[data-field="title"] input').first().focus();
  await page.keyboard.type("x");
  await page.waitForTimeout(2500);
  console.log(width, JSON.stringify({ top, scrolled, afterReload: await state() }));
}
await browser.close();
