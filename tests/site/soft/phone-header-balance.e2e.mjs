// Touch header (phone-header-scroll R4, owner 2026-12-14): on every phone and tablet, upright or on its side, the header keeps one size at the top and
// after scrolling and is 80px tall (owner 2026-12-14); the logo sits as far from the left as from the top, the menu icon ink as far from the right as from the top.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/soft/phone-header-balance.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser } from "../harness.mjs";

const browser = await launchBrowser();
try {
  for (const [width, height] of [[360, 780], [390, 844], [430, 932], [667, 375], [844, 390], [768, 1024], [1024, 768], [1180, 820]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
    const read = () => page.evaluate(() => {
      const header = document.querySelector("[data-site-header]").getBoundingClientRect();
      const logo = document.querySelector("#header-logo .brand-lockup").getBoundingClientRect();
      const lines = [...document.querySelectorAll(".menu-button line")].map((line) => line.getBoundingClientRect());
      const right = Math.max(...lines.map((r) => r.right));
      const top = Math.min(...lines.map((r) => r.top));
      return { height: header.height, logoLeft: logo.left, logoTop: logo.top - header.top, logoBottom: header.bottom - logo.bottom, menuRight: innerWidth - right, menuTop: top - header.top };
    });
    const atTop = await read();
    await page.evaluate(() => /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(1500));
    await page.waitForFunction(() => document.querySelector("[data-site-header]").classList.contains("is-collapsed"));
    const scrolled = await read();
    const label = `${width}x${height}`;
    assert.ok(Math.abs(atTop.height - scrolled.height) < 0.5, `${label}: one header size ${atTop.height} / ${scrolled.height}`);
    assert.ok(Math.abs(atTop.height - 80) <= 0.5, `${label}: header is 80px (${atTop.height})`);
    assert.ok(Math.abs(atTop.logoLeft - atTop.logoTop) <= 1, `${label}: logo as far from the left as from the top ${JSON.stringify(atTop)}`);
    assert.ok(Math.abs(atTop.menuRight - atTop.menuTop) <= 1, `${label}: menu icon as far from the right as from the top ${JSON.stringify(atTop)}`);
    await context.close();
  }
  console.log("phone-header-balance e2e PASS");
} finally {
  await browser.close();
}
