// Owner 2026-12-22 (#1700): "Rời sang site khác rồi Back sẽ làm khác Espacio, trang mình sẽ giữ vị trí". Back from another site
// lands where the visitor left even when the browser rebuilds the page (no bfcache); a reload still starts at the top.
import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { BASE_URL, MOTION, launchBrowser, openPage, quietFor, viewportAt } from "./harness.mjs";

const TARGET = 1500;
const position = (page) => page.evaluate(() => {
  const { getLogicalScroll } = /** @type {any} */ (window).TruongThinhMotion;
  return { y: Math.round(getLogicalScroll()), collapsed: document.querySelector("[data-site-header]").classList.contains("is-collapsed") };
});
const ready = async (page) => {
  await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready") && /** @type {any} */ (window).TruongThinhMotion?.getLogicalScroll);
};
const landsNear = async (page, y, what) => {
  await page.waitForFunction((want) => Math.abs(/** @type {any} */ (window).TruongThinhMotion.getLogicalScroll() - want) <= 60, y, { timeout: 8_000 })
    .catch(async () => assert.fail(`${what}: expected about ${y}px, got ${JSON.stringify(await position(page))}`));
};

for (const [width, height, paths] of /** @type {[number, number, string[]][]} */ ([
  [1440, 900, ["/", "/about/", "/projects/", "/advertising-products/"]],
  [412, 915, ["/", "/about/", "/projects/"]],
])) {
  test(`${width}px: Back from another site keeps the scroll position, a reload starts at the top`, async () => {
    const browser = await launchBrowser();
    // localhost and 127.0.0.1 are different sites: Chrome swaps the process and drops late history writes only across sites.
    const other = http.createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>other</title>"));
    const away = await new Promise((resolve) => other.listen(0, "localhost", () => resolve(`http://localhost:${/** @type {any} */ (other.address()).port}/`)));
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    try {
      for (const path of paths) {
        await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
        await ready(page);
        await page.waitForFunction((y) => document.documentElement.scrollHeight > y + innerHeight || document.querySelector("[data-scroll-container]")?.scrollHeight > y + innerHeight, TARGET);
        await page.evaluate((y) => { if (!/** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(y)) scrollTo(0, y); }, TARGET);
        await landsNear(page, TARGET, `${path} before leaving`);
        // The masonry writes its position at most every 300 ms.
        await quietFor(page, 600);
        const { y } = await position(page);
        await page.goto(away);
        await page.goBack({ waitUntil: "load" });
        await ready(page);
        await landsNear(page, y, `${path} after Back`);
        assert.equal((await position(page)).collapsed, true, `${path}: the header matches the restored position`);
        await page.reload({ waitUntil: "load" });
        await ready(page);
        await landsNear(page, 0, `${path} after a reload`);
      }
      // Two pages back: the page before the one left keeps its own position too.
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await ready(page);
      await page.evaluate((y) => { if (!/** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(y)) scrollTo(0, y); }, TARGET);
      await landsNear(page, TARGET, "home before the route");
      await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('a[href="/residential/"]')).click());
      await page.waitForFunction(() => location.pathname === "/residential/" && !document.body.classList.contains("is-transitioning")
        && !/** @type {any} */ (window).barba.transitions.isRunning);
      await page.goto(away);
      await page.goBack({ waitUntil: "load" });
      await ready(page);
      await page.waitForFunction(() => /** @type {any} */ (window).barba?.history?.current);
      await page.evaluate(() => history.back());
      await page.waitForFunction(() => location.pathname === "/");
      await landsNear(page, TARGET, "home after two Backs");
    } finally {
      await context.close();
      await browser.close();
      other.close();
    }
  });
}
