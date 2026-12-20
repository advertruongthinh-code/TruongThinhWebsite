import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";

// Regression: leaving the 404 page by soft route, the route finishes, the destination page sits at the top and can scroll;
// Back to 404 is also a soft route.
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

const routes = {
  vi: ["/", "/residential/", "/commercial/", "/advertising-products/", "/about/"],
  en: ["/en/commercial/"],
};

try {
  for (const [locale, targets] of Object.entries(routes)) {
    for (const target of targets) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${baseUrl}${locale === "en" ? "/en" : ""}/khong-co-trang-nay/`);
      await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready")
        && !document.documentElement.classList.contains("route-enter"), null, { timeout: 12_000 });
      await page.locator(`a[href="${target}"]`).first().evaluate((link) => /** @type {HTMLElement} */ (link).click());
      await page.waitForFunction(() => !document.querySelector('[data-barba-namespace="not-found"]')
        && !document.body.classList.contains("is-transitioning"), null, { timeout: 8000 })
        .catch(() => assert.fail(`${target}: route from 404 did not finish`));
      const after = await page.evaluate(() => ({
        path: location.pathname,
        top: Math.round(document.querySelector("[data-barba=container]").getBoundingClientRect().top),
        scrollable: document.scrollingElement.scrollHeight > innerHeight,
      }));
      assert.deepEqual(after, { path: target, top: 0, scrollable: true }, `${target}: page after leaving 404`);
      // Back to 404 (status 404) is still a soft route: same document.
      await page.evaluate(() => { window.__sameDocument = true; });
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('[data-barba-namespace="not-found"]')
        && !document.body.classList.contains("is-transitioning"), null, { timeout: 8000 });
      assert.equal(await page.evaluate(() => window.__sameDocument === true), true, `${target}: Back to 404 stays a soft route`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
