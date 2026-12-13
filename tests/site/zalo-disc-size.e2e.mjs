// Every Zalo icon shows a 38px disc (owner 2026-12-13): the icon draws its disc at 50/60 of the box, so the floating CTA and menu
// boxes are 45.6px and the footer box is 38px scaled 1.2. The desktop floating CTA is a pill, round at both ends.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/zalo-disc-size.e2e.mjs
import assert from "node:assert/strict";
import path from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const base = process.env.BASE_URL || "http://127.0.0.1:8787";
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
      };
    });
    const label = `${width}px`;
    for (const name of ["cta", "menu", "footer"]) {
      assert.ok(Math.abs((state[name] * 50) / 60 - 38) <= 0.2, `${label}: ${name} Zalo disc is 38px ${JSON.stringify(state)}`);
    }
    assert.equal(state.radius, width > 750 ? "999px" : "50%", `${label}: floating CTA is round at both ends`);
    console.log(`PASS ${label}: Zalo disc 38px in the floating CTA, menu and footer`);
    await page.close();
  }
} finally {
  await browser.close();
}
