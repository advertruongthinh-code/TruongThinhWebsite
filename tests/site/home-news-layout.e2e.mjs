// Home News strip (news R4): left edge and width of the three teasers follow espaciohomedesign.com/en (layout-bloque-noticias, measured
// 2026-11-14) for the 1500px cap and the gaps; only two layouts, 1 row of 3 columns or 1 column of 3 rows from 1200px down, and every cover
// is square (owner 2026-12-13).
import assert from "node:assert/strict";
import process from "node:process";
import { BASE_URL, launchBrowser, openPage, viewportAt } from "./harness.mjs";

// Espacio [left, width] of the three items per viewport width.
const ESPACIO = {
  1920: [[210, 453], [733, 453], [1257, 453]],
  1440: [[35, 410], [515, 410], [995, 410]],
  1100: [[25, 1050], [25, 1050], [25, 1050]],
  900: [[25, 850], [25, 850], [25, 850]],
  700: [[15, 670], [15, 670], [15, 670]],
  560: [[15, 530], [15, 530], [15, 530]],
  384: [[15, 354], [15, 354], [15, 354]],
};

const browser = await launchBrowser();
const failures = [];
try {
  for (const [width, expected] of Object.entries(ESPACIO)) {
    const { context, page } = await openPage(browser, viewportAt(Number(width)));
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      const items = await page.$$eval(".home-news__item:not([data-idle])", (links) => links.map((link) => {
        const box = link.getBoundingClientRect();
        const cover = link.querySelector(".home-news__media").getBoundingClientRect();
        return [Math.round(box.left), Math.round(box.width), Math.abs(cover.width - cover.height)];
      }));
      assert.equal(items.length, 3, `${width}px: three teasers`);
      items.forEach(([left, size, squareness], index) => {
        assert.ok(squareness <= 1, `${width}px item ${index + 1}: cover is square (off by ${squareness.toFixed(1)}px)`);
        assert.ok(Math.abs(left - expected[index][0]) <= 1 && Math.abs(size - expected[index][1]) <= 1,
          `${width}px item ${index + 1}: left ${left} width ${size}, Espacio ${expected[index].join(" ")}`);
      });
    } catch (error) {
      failures.push(error.message);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`home-news-layout e2e PASS: ${Object.keys(ESPACIO).length} widths, 3 columns or 1, square covers`);
