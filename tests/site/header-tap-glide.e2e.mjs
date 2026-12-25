// Header logo and menu button act on one tap even while the page still glides (site-shell, owner 2026-11-30). iOS spends that tap on stopping the
// glide and sends no click; this test plays that by dropping every browser-made click, so only the tap handling at touchend can open the menu.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/header-tap-glide.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage, MOTION } from "./harness.mjs";

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };

const touch = async (page, selector, dy = 0) => {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  if (dy) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + dy, id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
};

const ready = async (browser, path) => {
  const { context, page } = await openPage(browser, PHONE, MOTION);
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
  // A gliding iOS page: the browser's own click never arrives. Count the clicks that do reach the page.
  await page.evaluate(() => {
    window.__clicks = 0;
    addEventListener("click", (event) => {
      if (event.isTrusted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else window.__clicks += 1;
    }, { capture: true });
  });
  return { context, page };
};

test("site-shell: one tap opens the menu and follows the logo even when the browser sends no click; a drag does neither", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await ready(browser, "/residential/");
    await touch(page, "[data-menu-open]", 40);
    await page.waitForTimeout(400);
    assert.equal(await page.getAttribute("[data-menu-open]", "aria-expanded"), "false", "a drag over the button does not open the menu");
    await touch(page, "[data-menu-open]");
    await page.waitForFunction(() => document.querySelector("[data-menu-open]").getAttribute("aria-expanded") === "true", null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => window.__clicks), 1, "exactly one click per tap");
    await context.close();

    const second = await ready(browser, "/residential/");
    await touch(second.page, "#header-logo");
    await second.page.waitForURL((url) => url.pathname === "/", { timeout: 8000 });
    await second.context.close();
  } finally {
    await browser.close();
  }
});
