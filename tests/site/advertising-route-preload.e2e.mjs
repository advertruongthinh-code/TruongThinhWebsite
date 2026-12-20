// A soft route to Advertising loads the vendor, catalog module and artifact in parallel while the veil covers, without waiting for the veil to finish covering
// (docs/designs/site/site-shell.md R6). Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/advertising-route-preload.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL as origin, launchBrowser } from "./harness.mjs";

const browser = await launchBrowser();
const files = ["lazysizes-5.3.2.min.js", "masonry/runtime.mjs", "catalog-artifact.mjs"];

try {
  for (const locale of ["vi", "en"]) {
    // Fresh context: empty cache, as after Ctrl+Shift+R on the home page.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(`${origin}${locale === "en" ? "/en" : ""}/`);
      await page.waitForFunction(() => window.barba?.history && !document.documentElement.classList.contains("route-enter"));
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 6_000_000, uploadThroughput: 2_000_000 });
      await page.evaluate(() => {
        const veil = document.querySelector(".route-veil");
        const watch = () => {
          // The route script writes the veil opacity inline (GSAP or style) as it covers; full opacity is the moment it covers.
          if (window.__veilCovered === undefined && Number(/** @type {HTMLElement} */ (veil).style.opacity) >= 1) window.__veilCovered = performance.now();
          if (document.body.classList.contains("is-transitioning") || window.__veilCovered === undefined) setTimeout(watch, 8);
        };
        // Timer instead of rAF: headless produces no frames when the screen does not change, so rAF misses the moment of waiting on the network.
        watch();
      });
      await page.click(`header nav a[href="${locale === "en" ? "/en" : ""}/advertising-products/"]`);
      await page.waitForFunction(() => document.querySelector('[data-barba-namespace="advertising-products"] [data-project-grid] img')
        && !document.body.classList.contains("is-transitioning"), null, { timeout: 15_000 });
      const { covered, starts } = await page.evaluate((names) => ({
        covered: window.__veilCovered,
        starts: Object.fromEntries(names.map((name) => [name,
          performance.getEntriesByType("resource").find((entry) => entry.name.endsWith(`/${name}`))?.startTime])),
      }), files);
      assert(covered, `${locale}: the veil never covered`);
      for (const name of files) {
        assert(starts[name] < covered, `${locale}: ${name} must start before the veil covers: ${JSON.stringify({ covered, starts })}`);
      }
    } finally {
      await page.close();
    }
  }
  console.log("advertising-route-preload: ok");
} finally {
  await browser.close();
}
