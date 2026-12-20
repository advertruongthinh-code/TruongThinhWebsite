// Motion integrity (card #1672): the one hard suite that runs with motion on. On each main page type, at phone, touch tablet
// and PC, the page loads with no runtime fault, never scrolls sideways, and every main block is shown and clickable once real
// wheel input has scrolled it into view and its entrance has finished. Nothing here reads timing, geometry or style values.
//   node tests/site/motion-integrity.e2e.mjs                       every page below
//   MI_ROUTES=/about/,/news/<slug>/ node tests/site/...           only those routes (exact paths), to reproduce one failure
import assert from "node:assert/strict";
import { BASE_URL, INTEGRITY_VIEWPORTS, MOTION, SHOWN, assertHealthy, horizontalOverflow, launchBrowser, openPage, scrollByDistance } from "./harness.mjs";
import { readFileSync } from "node:fs";

// One page per main type, taken from the built sitemap so a renamed slug does not break the suite.
const locs = readFileSync(".site-output/sitemap-pages.xml", "utf8").match(/<loc>[^<]+<\/loc>/g).map((loc) => new URL(loc.slice(5, -6)).pathname);
const firstUnder = (section) => locs.find((route) => route.startsWith(`/${section}/`) && route !== `/${section}/`);
// List pages without their own motion (residential, projects, news) are covered with reduced motion by page-invariants.
const ALL_ROUTES = ["/", "/about/", "/advertising-products/", firstUnder("projects"), firstUnder("news")];
const ROUTES = process.env.MI_ROUTES ? ALL_ROUTES.filter((r) => process.env.MI_ROUTES.split(",").includes(r)) : ALL_ROUTES;
assert(ALL_ROUTES.every(Boolean), `a main page type is missing from the sitemap: ${ROUTES}`);

// Failure detail: which block, where it sits, what is on top of its centre.
const describe = (element) => {
  const name = (node) => node ? `${node.tagName.toLowerCase()}${node.classList[0] ? `.${node.classList[0]}` : ""}` : "nothing";
  const box = element.getBoundingClientRect();
  const hit = document.elementFromPoint((Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2, (Math.max(box.top, 0) + Math.min(box.bottom, innerHeight)) / 2);
  return `(${name(element)} top ${Math.round(box.top)} height ${Math.round(box.height)}, visible ${element.checkVisibility({ opacityProperty: true, visibilityProperty: true })}, on top: ${name(hit)})`;
};

const browser = await launchBrowser();
const failures = [];
try {
  for (const viewport of INTEGRITY_VIEWPORTS) {
    for (const route of ROUTES) {
      const label = `${route} ${viewport.width}x${viewport.height}`;
      const { context, page, health } = await openPage(browser, viewport, MOTION);
      try {
        await context.addInitScript(SHOWN);
        await page.goto(`${BASE_URL}${route}`, { waitUntil: "load" });
        // Wheel input lands where the pointer is: over the page, not the header corner.
        await page.mouse.move(viewport.width / 2, viewport.height / 2);
        const blocks = page.locator("main > *:not(script, style, template, [hidden])");
        for (let index = 0, count = await blocks.count(); index < count; index += 1) {
          const block = blocks.nth(index);
          // Bring the block's middle (at most one screen into it) to the middle of the viewport with real wheel input. A wheel-driven
          // timeline (About) holds the scroll while it steps, so keep wheeling until the block is in view or the page stops moving.
          let box = await block.boundingBox();
          if (!box || box.height < 2) continue;
          for (let turn = 0; turn < 30; turn += 1) {
            const target = box.y + Math.min(box.height, viewport.height) / 2 - viewport.height / 2;
            if (Math.abs(target) < viewport.height / 3) break;
            const moved = await scrollByDistance(page, target, { step: 120 });
            box = await block.boundingBox();
            if (Math.abs(moved) < 1) break;
          }
          // An entrance may still run (and a slideshow never stops): wait for the state, at most 10s, never for a time.
          const shown = await block.evaluate((element) => new Promise((resolve) => {
            const end = performance.now() + 10_000;
            const check = () => (window.__isShown(element) ? resolve(true) : performance.now() > end ? resolve(false) : requestAnimationFrame(check));
            check();
          }));
          if (!shown) failures.push(`${label}: main block ${index + 1} is not shown after scrolling to it ${await block.evaluate(describe)}`);
        }
        const overflow = await horizontalOverflow(page);
        if (overflow > 1) failures.push(`${label}: scrolls sideways by ${overflow}px`);
        await assertHealthy(page, health);
      } catch (error) {
        failures.push(`${label}: ${error.message}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join("\n"));
console.log(`motion-integrity e2e PASS: ${ROUTES.length} pages x ${INTEGRITY_VIEWPORTS.length} viewports with motion on`);
