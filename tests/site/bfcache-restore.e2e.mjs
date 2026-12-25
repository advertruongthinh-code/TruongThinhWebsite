import assert from "node:assert/strict";
import http from "node:http";
import process from "node:process";
import { MOTION, launchBrowser, openPage, quietFor, scrollByDistance, settleTransitions } from "./harness.mjs";

const upstream = new URL(process.env.BASE_URL || "http://127.0.0.1:8787");

// Card 1658: Back from another site restores the page from bfcache. The preview sends no-store, which keeps pages out of bfcache,
// so a local proxy sends the deploy's revalidate header instead; a second port stands in for the other site.
const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`)));
const proxy = http.createServer((req, res) => {
  const up = http.request({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
    const headers = { ...r.headers };
    if (/no-store/.test(headers["cache-control"] || "")) headers["cache-control"] = "public, max-age=0, must-revalidate";
    res.writeHead(r.statusCode, headers);
    r.pipe(res);
  });
  up.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
  req.pipe(up);
});
const external = http.createServer((req, res) => res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>external</title>"));
const origin = await listen(proxy);
const away = await listen(external);
// Full Chromium keeps bfcache in headless mode; the headless shell and Playwright's default flag turn it off.
const browser = await launchBrowser(/** @type {any} */ ({ channel: "chromium", ignoreDefaultArgs: ["--disable-back-forward-cache"] }));

// Leave for the other site, come Back, and retry when Chrome evicted the page (memory pressure) so a pass always means a bfcache restore.
const roundTrip = async (viewport, setup) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    // The route veil and header motion are what this case checks, so motion stays on (openPage reduces it by default).
    const { context, page } = await openPage(browser, viewport, MOTION);
    await page.addInitScript(() => addEventListener("pageshow", (event) => { /** @type {any} */ (window).__restored = event.persisted; }));
    await page.goto(`${origin}/`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready") && /** @type {any} */ (window).barba
      && !document.documentElement.classList.contains("route-enter") && Number(getComputedStyle(document.querySelector(".route-veil")).opacity) === 0);
    const before = await setup(page);
    await page.goto(away);
    await page.goBack({ waitUntil: "commit" });
    if (await page.waitForFunction(() => /** @type {any} */ (window).__restored === true, null, { timeout: 3_000 }).then(() => true, () => false)) return { page, context, before };
    await context.close();
  }
  assert.fail("bfcache never restored the page in 3 attempts");
};

try {
  // A soft route left while the veil covers must finish after Back, not keep the home page under /residential/ with links dead.
  for (const viewport of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
    const { page, context } = await roundTrip(viewport, async (p) => {
      await p.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('a[href="/residential/"]')).click());
      // Leave while the veil covers the page.
      await p.waitForFunction(() => Number(getComputedStyle(document.querySelector(".route-veil")).opacity) > 0.99);
      await p.evaluate(() => addEventListener("pagehide", () => { /** @type {any} */ (window).__leftRunning = /** @type {any} */ (window).barba.transitions.isRunning; }));
    });
    try {
      assert.equal(await page.evaluate(() => /** @type {any} */ (window).__leftRunning), true, `${viewport.width}px: left while the route still ran`);
      await page.waitForFunction(() => !/** @type {any} */ (window).barba.transitions.isRunning
        && /** @type {HTMLElement | null} */ (document.querySelector("[data-barba='container']"))?.dataset.barbaNamespace === "residential"
        && Number(getComputedStyle(document.querySelector(".route-veil")).opacity) === 0
        && !document.body.classList.contains("is-transitioning"), null, { timeout: 5_000 }).catch(async () => {
        const state = await page.evaluate(() => ({ path: location.pathname, ns: /** @type {HTMLElement | null} */ (document.querySelector("[data-barba='container']"))?.dataset.barbaNamespace, running: /** @type {any} */ (window).barba.transitions.isRunning }));
        assert.fail(`${viewport.width}px: route stuck after bfcache Back: ${JSON.stringify(state)}`);
      });
    } finally {
      await context.close();
    }
  }

  // PC: a header hidden by scrolling stays hidden on Back; it used to drop in about 70 px and slide out again, and slide in
  // to stay when the last scroll was up (scrolling up in the middle zone does not reveal it).
  for (const back of [0, 300]) {
    const { page, context, before } = await roundTrip({ width: 1440, height: 900 }, async (p) => {
      await p.mouse.move(720, 450);
      await scrollByDistance(p, 1200);
      await p.waitForFunction(() => document.querySelector(".site-header").classList.contains("is-hidden"));
      if (back) await scrollByDistance(p, -back);
      await settleTransitions(p);
      const top = await p.evaluate(() => {
        const header = document.querySelector(".site-header");
        /** @type {any} */ (window).__headerTops = [];
        const sample = () => {
          /** @type {any} */ (window).__headerTops.push(header.getBoundingClientRect().top);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        return header.classList.contains("is-hidden") ? header.getBoundingClientRect().top : null;
      });
      assert.ok(top !== null && top < -40, `header hidden before leaving (top ${top})`);
      return top;
    });
    try {
      await quietFor(page, 1000);
      const highest = await page.evaluate(() => Math.max(.../** @type {any} */ (window).__headerTops));
      assert.ok(highest <= before + 2, `hidden header stayed hidden after bfcache Back, ${back}px up (top ${before} -> ${highest})`);
    } finally {
      await context.close();
    }
  }
  console.log("bfcache-restore: ok");
} finally {
  await browser.close();
  proxy.close();
  external.close();
}
