// Every Zalo icon shows a 38px disc (owner 2026-12-13): the icon draws its disc at 50/60 of the box, so the floating CTA and menu
// boxes are 45.6px and the footer box is 38px scaled 1.2. The floating CTA is a round icon-only button at every size, 47.6px tall like
// the first rectangular button, with a black ring of 1/8 of the disc (owner 2026-12-19); the menu disc overshoots the language row's
// left edge by under 1.5px (optical alignment).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/soft/zalo-disc-size.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL as base, launchBrowser } from "../harness.mjs";
const browser = await launchBrowser();
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${base}/`, { waitUntil: "load" });
    const state = await page.evaluate(() => {
      const box = (selector) => Number.parseFloat(getComputedStyle(document.querySelector(selector)).width);
      const footer = document.querySelector(".footer-hotline .footer-icon");
      return {
        cta: box(".floating-cta svg"),
        menu: box(".menu-appointment svg"),
        footer: Math.round(footer.getBoundingClientRect().width * 10) / 10,
        radius: getComputedStyle(document.querySelector(".floating-cta")).borderRadius,
        outer: document.querySelector(".floating-cta").getBoundingClientRect().height,
      };
    });
    const label = `${width}px`;
    for (const name of ["cta", "menu", "footer"]) {
      assert.ok(Math.abs((state[name] * 50) / 60 - 38) <= 0.2, `${label}: ${name} Zalo disc is 38px ${JSON.stringify(state)}`);
    }
    assert.equal(state.radius, "50%", `${label}: floating CTA is a round icon-only button`);
    assert.ok(Math.abs(state.outer - 47.6) <= 0.5 && (state.outer - 38) / 2 <= 5, `${label}: floating CTA 47.6px with a thin ring ${JSON.stringify(state)}`);
    if (width < 600) {
      // Phone menu: the Zalo row sits under the language row, left edges aligned.
      await page.locator("[data-menu-open]").click();
      await page.waitForFunction(() => document.querySelector(".menu-language").getBoundingClientRect().width > 0);
      const overshoot = await page.evaluate(() => {
        const disc = document.querySelector(".menu-appointment svg").getBoundingClientRect();
        return document.querySelector(".menu-language").getBoundingClientRect().left - (disc.left + (disc.width * 5) / 60);
      });
      assert.ok(overshoot >= 0 && overshoot <= 1.5, `${label}: menu Zalo disc sits optically flush with the language row (${overshoot.toFixed(1)}px)`);
    }
    console.log(`PASS ${label}: Zalo disc 38px in the floating CTA, menu and footer`);
    await page.close();
  }
} finally {
  await browser.close();
}
