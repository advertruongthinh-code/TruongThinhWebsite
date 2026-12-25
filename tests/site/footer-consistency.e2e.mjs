import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { SOFT } from "./harness.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
const routes = ["", "about/", "residential/", "commercial/", "advertising-products/"];
const detailRoutes = [
  "kiosk-posm",
  "mobile-retail",
  "signage-raised-letters",
  "office-signs-wayfinding",
  "led-displays-lightboxes",
  "print-decals",
].map(slug => `advertising-products/${slug}/`);
// The footer comes from one partial (site-shell R1); compare the built pages so a page that drops or forks it still fails.
const sources = routes.map(route => fs.readFileSync(path.join(".site-output", route, "index.html"), "utf8"));
const footerSource = sources.map(source => source.match(/<footer\b[\s\S]*?<\/footer>/)[0]
  .replace(/\s+/g, " ")
  .replace(/>\s+</g, "><")
  .trim());
assert.ok(footerSource.every(footer => footer === footerSource[0]), "Shared footer markup must match");
for (const route of detailRoutes) {
  const generated = fs.readFileSync(path.join(".site-output", route, "index.html"), "utf8");
  assert.match(generated, /data-masonry-compatibility-route/,
    `${route}: generated output is not the compatibility redirect shell`);
  assert.match(generated, /location\.replace\(target\.href\)/,
    `${route}: generated output does not resolve to the canonical parent route`);
  assert.doesNotMatch(generated, /<footer\b/i,
    `${route}: compatibility redirect must not fork the canonical footer markup`);
}
const browser = await chromium.launch({ headless: true });
try {
  let count = 0;
  // Wider than 750px four columns (751-1023px three columns); at 750px and below the footer is compact: two columns stacked (icons stacked), address above the two numbers horizontally.
  for (const [width, height] of [[320, 912], [390, 912], [750, 912], [751, 912], [768, 912], [1024, 912], [1201, 912], [1440, 912], [1569, 912], [568, 320], [667, 375], [844, 390], [1280, 632]]) {
    const small = width <= 750 || height <= 640;
    // Same height on every page of one locale; the EN address (Google's own form) is longer, so EN may wrap one more line.
    const expectedHeights = {};
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    await page.route(/\.(?:avif|gif|jpe?g|jxl|mp4|png|webm|webp)(?:\?.*)?$/i, route => route.abort());
    for (const locale of ["vi", "en"]) {
      for (const route of [...routes, "advertising-products/?category=kiosk-posm&photo=kiosk-posm-06", ...detailRoutes]) {
        await page.goto(`${baseUrl}${locale === "en" ? "/en" : ""}/${route}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector(".footer-contact");
        // The detail route redirects to the canonical Advertising route; wait for its runtime state.
        await page.waitForFunction(() => !location.pathname.includes("/advertising-products/")
          || document.body.classList.contains(/\/p\/[^/]+\/$/.test(location.pathname) ? "is-detail" : "is-masonry-browse"));
        await page.evaluate(() => document.fonts.ready);
        // Reduced motion still gives every property a 0.01ms transition, so let the class change settle.
        await page.waitForTimeout(100);
        const result = await page.evaluate(() => {
          const footer = document.querySelector(".site-footer");
          const rect = footer.getBoundingClientRect();
          const previous = footer.previousElementSibling?.getBoundingClientRect();
          const url = new URL(location.href);
          return {
            height: rect.height, width: rect.width,
            borderTop: getComputedStyle(footer).borderTopWidth,
            lockups: footer.querySelectorAll(".brand-lockup").length,
            weights: [".footer-hotline", ".footer-office"].map(s => getComputedStyle(footer.querySelector(s)).fontWeight),
            topGap: previous ? rect.top - previous.bottom : null,
            marginTop: Number.parseFloat(getComputedStyle(footer).marginTop) || 0,
            // Masonry browse and detail both end with a CTA batch next to the footer (CTA R9), so read the body class.
            advertisingBrowse: document.body.classList.contains("is-masonry-browse"),
            bodyClass: document.body.className,
            children: [...footer.querySelector(".footer-contact").children].map(e => e.className),
            invitation: footer.querySelectorAll(".footer-intro, .site-invitation__link").length,
            address: footer.querySelector(".footer-address strong").textContent.replace(/\u00a0/g, " "),
            addressLink: [footer.querySelector(".footer-address").getAttribute("href"), footer.querySelector(".footer-address").target],
            phones: [...footer.querySelectorAll(".footer-hotline, .footer-office")].map(e => [e.getAttribute("href"), e.querySelector("strong").textContent]),
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
            socials: [...footer.querySelectorAll(".footer-social[aria-label]")].map(e => e.dataset.footerSocial),
            socialSize: footer.querySelector(".footer-social").getBoundingClientRect().width,
            labelWidth: Math.max(...[...footer.querySelectorAll("span")].map(e => e.getBoundingClientRect().width)),
            icons: footer.querySelectorAll(".footer-icon[aria-hidden='true']").length,
            padding: ["Top", "Right", "Left"].map(side => Number.parseFloat(getComputedStyle(footer)[`padding${side}`])),
            fontSizes: [".footer-address", ".footer-hotline"].map(s => Number.parseFloat(getComputedStyle(footer.querySelector(s)).fontSize)),
            numbersDraggable: [".footer-hotline", ".footer-office"].map(s => getComputedStyle(footer.querySelector(s)).webkitUserDrag),
            contactLeft: footer.querySelector(".footer-address").getBoundingClientRect().left,
            socialsRight: footer.querySelector(".footer-socials").getBoundingClientRect().right,
          };
        });
        assert.equal(result.width, width);
        if (SOFT) assert.equal(result.lockups, 0);
        if (SOFT) assert.deepEqual(result.children, ["footer-address", "footer-hotline", "footer-office", "footer-socials"]);
        // The hotline opens Zalo (owner 2026-11-29); the landline still calls.
        assert.deepEqual(result.phones, [["https://zalo.me/0949131050", "+84 949 131 050"], ["tel:+842753813753", "+84 275 381 3753"]]);
        assert.equal(result.invitation, 0);
        assert.deepEqual(result.socials, ["facebook", "tiktok", "youtube"]);
        assert.equal(result.icons, 3);
        assert.ok(result.address.startsWith("E16 Đường Cảnh Quan"));
        // The address opens the office's own Google Maps place (owner 2026-11-29).
        assert.deepEqual(result.addressLink, ["https://www.google.com/maps?cid=6639589751384683438", "_blank"]);
        assert.equal(result.overflow, false, JSON.stringify({ width, route, locale }));
        // Owner-approved footer geometry, type and spacing baselines run only in the soft gate (card #1672).
        if (SOFT) {
        // The page end runs down to the footer (site-shell R14, owner 2026-12-25); a photo one keeps one page margin from it.
        const expectedMargin = result.advertisingBrowse ? 0 : width <= 750 ? 48 : 64;
        const expectedTopGap = !route || result.advertisingBrowse ? 0 : width <= 750 ? 15 : width <= 1200 ? 25 : 35;
        const expectedHeight = expectedHeights[locale] ??= result.height;
        assert.ok(Math.abs(result.height - expectedHeight) < 1, JSON.stringify({ width, route, locale, result, expectedHeight }));
        // Top border spans the page edge; no logo; hotline has the same weight as the landline number. No floating CTA lane reserved:
        // right margin equals left margin, normal screens pad vertically from 40px. Columns spread evenly: left edge to address equals
        // right edge after social links; address has the same font size as the two numbers; dragging the mouse can select the numbers (links do not drag away).
        // Short landscape windows use 24px icons so the footer does not exceed 38.2% of the viewport.
        assert.equal(result.borderTop, "1px");
        assert.deepEqual(result.weights, ["400", "400"]);
        const [padTop, padRight, padLeft] = result.padding;
        assert.equal(padRight, padLeft, JSON.stringify({ width, route, result }));
        if (!small) assert.ok(padTop >= 40, JSON.stringify({ width, route, result }));
        assert.equal(result.fontSizes[0], result.fontSizes[1], JSON.stringify({ width, route, result }));
        assert.deepEqual(result.numbersDraggable, ["none", "none"]);
        assert.ok(Math.abs(result.contactLeft - (width - result.socialsRight)) <= 1, JSON.stringify({ width, route, result }));
        if (small) assert.ok(result.height <= height * 0.382, JSON.stringify({ width, height, route, result }));
        assert.ok(Math.abs(result.topGap - expectedTopGap) <= 1,
          JSON.stringify({ width, route, locale, result, expectedTopGap }));
        assert.equal(result.marginTop, expectedMargin);
        assert.equal(result.socialSize, height <= 640 && width > height ? 24 : 38);
        assert.ok(result.labelWidth <= 1, "icons replace visible footer labels");
        }
        // The page end already has the page Zalo button (invitation, .detail-cta), so the floating CTA does not reappear.
        // Skip Advertising: browse appends a batch when scrolling to the end, and the photo view has its own CTA rule.
        const ctaShownAtEnd = !route.startsWith("advertising-products") && await page.evaluate(async () => {
          scrollTo(0, document.documentElement.scrollHeight);
          await new Promise(resolve => setTimeout(resolve, 300));
          const cta = document.querySelector(".floating-cta");
          return Boolean(cta?.classList.contains("show") && getComputedStyle(cta).visibility !== "hidden");
        });
        assert.equal(ctaShownAtEnd, false, JSON.stringify({ width, height, route, locale }));
        count++;
      }
    }
    // 404 fits one screen: the floating CTA hides when the footer enters the viewport so it does not cover footer content.
    for (const locale of ["vi", "en"]) {
      await page.goto(`${baseUrl}${locale === "en" ? "/en" : ""}/khong-co-trang-nay/`, { waitUntil: "load" });
      await page.waitForSelector(".footer-contact");
      await page.waitForTimeout(1200);
      const hits = await page.evaluate(() => {
        const cta = document.querySelector(".floating-cta");
        if (!cta?.classList.contains("show")) return [];
        const c = cta.getBoundingClientRect();
        return [...document.querySelectorAll(".site-footer :is(a, strong, p, svg)")]
          .filter(e => e.getClientRects().length)
          .map(e => e.getBoundingClientRect())
          .filter(r => c.left < r.right && r.left < c.right && c.top < r.bottom && r.top < c.bottom)
          .map(r => [r.left, r.top, r.right, r.bottom]);
      });
      assert.deepEqual(hits, [], JSON.stringify({ width, height, locale, route: "404" }));
    }
    console.log(JSON.stringify({ width, height, footerHeights: expectedHeights }));
    await page.close();
  }
  console.log(`Footer consistency: ${count} route/locale/viewport checks passed`);
  // First screen of home, Residential, Commercial: the floating CTA appears with the hero pause button; the two buttons must not overlap.
  // The pause button exists only without reduced motion. The two child pages share the same CSS so only VI is checked.
  for (const [width, height] of [[320, 568], [360, 800], [390, 844], [430, 932], [750, 912], [568, 320], [667, 375], [844, 390], [1024, 600], [1280, 632], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    for (const path of ["", "en/", "residential/", "commercial/"]) {
      await page.goto(`${baseUrl}/${path}`, { waitUntil: "load" });
      await page.waitForFunction(() => document.querySelector(".floating-cta.show")
        && document.querySelector("[data-motion-toggle]:not([hidden])")?.getClientRects().length);
      // Wait for the CTA to finish sliding in (transform 1s).
      await page.waitForTimeout(1200);
      const rects = await page.evaluate(() => [".floating-cta", "[data-motion-toggle]"]
        .map(selector => document.querySelector(selector).getBoundingClientRect())
        .map(r => [r.left, r.top, r.right, r.bottom]));
      const [c, t] = rects;
      assert.ok(!(c[0] < t[2] && t[0] < c[2] && c[1] < t[3] && t[1] < c[3]),
        `floating CTA covers the hero motion toggle ${JSON.stringify({ width, height, path, rects })}`);
    }
    await page.close();
  }
  console.log("Hero motion toggle clear of floating CTA");
} finally {
  await browser.close();
}
