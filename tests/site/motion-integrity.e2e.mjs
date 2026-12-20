// Motion integrity (card #1672): the one hard suite that sweeps every main page type with motion on. On each main page type, at phone, touch tablet
// and PC, the page loads with no runtime fault, never scrolls sideways, and every main block is shown and clickable once real
// wheel input has scrolled it into view and its entrance has finished. Nothing here reads timing, geometry or style values.
//   node tests/site/motion-integrity.e2e.mjs                       every page below, at every viewport
//   MI_SHARD=1/3 node tests/site/...                              every third viewport from the first (CI runs one shard per
//                                                                 viewport, so a nightly rerun of a red shard fits the job timeout)
//   MI_ROUTES=/about/,/news/<slug>/ node tests/site/...           only those routes (exact paths), to reproduce one failure
import assert from "node:assert/strict";
import { BASE_URL, INTEGRITY_VIEWPORTS, MOTION, SHOWN, assertHealthy, frames, horizontalOverflow, launchBrowser, openPage, scrollByDistance } from "./harness.mjs";
import { readFileSync } from "node:fs";

// One page per main type, taken from the built sitemap so a renamed slug does not break the suite.
const locs = readFileSync(".site-output/sitemap-pages.xml", "utf8").match(/<loc>[^<]+<\/loc>/g).map((loc) => new URL(loc.slice(5, -6)).pathname);
const firstUnder = (section) => locs.find((route) => route.startsWith(`/${section}/`) && route !== `/${section}/`);
// List pages without their own motion (residential, projects, news) are covered with reduced motion by page-invariants.
const ALL_ROUTES = ["/", "/about/", "/advertising-products/", firstUnder("projects"), firstUnder("news")];
const ROUTES = process.env.MI_ROUTES ? ALL_ROUTES.filter((r) => process.env.MI_ROUTES.split(",").includes(r)) : ALL_ROUTES;
const [shard, shards] = (process.env.MI_SHARD ?? "1/1").split("/").map(Number);
const VIEWPORTS = INTEGRITY_VIEWPORTS.filter((_, index) => index % shards === shard - 1);
assert(ALL_ROUTES.every(Boolean), `a main page type is missing from the sitemap: ${ALL_ROUTES}`);
// A filter that matches nothing (a typo, or Git Bash rewriting /about/ into a Windows path) must not pass with zero pages.
assert(ROUTES.length && VIEWPORTS.length, `MI_ROUTES or MI_SHARD matches nothing: ${process.env.MI_ROUTES ?? ""} ${process.env.MI_SHARD ?? ""}`);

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
  for (const viewport of VIEWPORTS) {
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
          // Wheel the block to where a person reads it, with real input: at least half of it (or half a screen of a tall one) on
          // screen, the middle of that part in the middle half of the screen (text entrances start well before the middle). Each
          // turn sends only as many wheel events as a quarter screen needs: waiting for the smooth scroll to catch up with more
          // events overshoots by about half a screen on Windows. A wheel-driven timeline (About) takes one step per gesture and
          // holds the rest of it, so keep wheeling until the page has not moved for three gestures in a row.
          let box = await block.boundingBox();
          if (!box || box.height < 2) continue;
          // Enough quarter-screen turns for the distance to the block, plus room for overshoot and timeline steps.
          const turns = Math.ceil(Math.abs(box.y) / (viewport.height / 4)) + 20;
          for (let turn = 0, still = 0; turn < turns && still < 3; turn += 1) {
            const top = Math.max(box.y, 0);
            const bottom = Math.min(box.y + box.height, viewport.height);
            const middle = (top + bottom) / 2 - viewport.height / 2;
            if (bottom - top >= Math.min(box.height, viewport.height) / 2 && Math.abs(middle) <= viewport.height / 4) break;
            // A stream of wheel events is one gesture: pause as a person does (20 frames, past the site's 260ms gesture window).
            if (turn) await frames(page, 20);
            const target = box.y + Math.min(box.height, viewport.height) / 2 - viewport.height / 2;
            const dy = Math.sign(target) * Math.min(Math.abs(target), viewport.height / 4);
            const moved = await scrollByDistance(page, dy, { step: 120, maxTurns: Math.ceil(Math.abs(dy) / 120) });
            box = await block.boundingBox();
            still = Math.abs(moved) < 1 ? still + 1 : 0;
          }
          // An entrance may still run (and a slideshow never stops): wait for the state, at most 10s, never for a time.
          const shown = await block.evaluate((element) => new Promise((resolve) => {
            const end = performance.now() + 10_000;
            const check = () => (/** @type {any} */ (window).__isShown(element) ? resolve(true) : performance.now() > end ? resolve(false) : requestAnimationFrame(check));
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
console.log(`motion-integrity e2e PASS: ${ROUTES.length} pages x ${VIEWPORTS.length} viewports with motion on`);
