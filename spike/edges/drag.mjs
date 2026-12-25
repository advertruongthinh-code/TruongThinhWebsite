/* global document */
// Grab the tab near its left end: its centre can be the close button, which starts no drag.
// Real mouse drag of a tab; returns the drop overlay seen just before release.
export async function dragTab(page, tab, to) {
  const box = await page.locator(`.dv-tab:has-text("${tab}")`).first().boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 22, box.y + 14, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(60); await page.mouse.move(to.x + i, to.y); }
  await page.waitForTimeout(250);
  const overlay = await page.evaluate(() => [...document.querySelectorAll(".dv-drop-target-selection, .dv-drop-target-anchor")].map((e) => { const side = /-(top|bottom|left|right|center)/.exec(e.className)?.[1]; const r = e.getBoundingClientRect(); return side + " " + [r.x, r.y, r.width, r.height].map(Math.round).join(","); }));
  await page.mouse.up();
  await page.waitForTimeout(250);
  return overlay;
}
