import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";

// Shell regression: scroll cue label and Back after an in-place language switch, the old-language header must not show, ctrl+click must not pin the header.
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8787";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

const ready = page => page.waitForFunction(() => document.documentElement.classList.contains("motion-ready")
  || document.documentElement.classList.contains("motion-fallback"), null, { timeout: 12_000 });

try {
  for (const route of ["residential", "commercial"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${baseUrl}/${route}/`);
    await ready(page);
    await page.locator("[data-menu-open]").click();
    await page.waitForFunction(() => document.querySelector("#site-menu").open);
    // Record every frame until the page reloads: with the menu closed on the veil, the old-language header must not show (owner 2026-11-10).
    await page.evaluate(() => {
      const header = document.querySelector("[data-site-header]");
      const frames = [];
      const tick = () => {
        const closed = !document.querySelector("#site-menu").open;
        if (closed) frames.push(getComputedStyle(header).visibility);
        sessionStorage.setItem("tt-test-locale-header", JSON.stringify(frames));
        requestAnimationFrame(tick);
      };
      document.querySelector('#site-menu [data-language-option="en"]').addEventListener("click", () => requestAnimationFrame(tick));
    });
    await page.locator('#site-menu [data-language-option="en"]').click();
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await ready(page);
    const oldHeader = await page.evaluate(() => JSON.parse(sessionStorage.getItem("tt-test-locale-header") || "[]"));
    assert.ok(oldHeader.every(visibility => visibility === "hidden"), `${route}: old-language header stays hidden while the menu closes ${JSON.stringify(oldHeader)}`);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-site-header]")).visibility), "visible", `${route}: new-language header shows after reload`);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const label = await page.locator("[data-scroll-cue-label]").evaluate(node => ({
      text: node.textContent.trim(), aria: node.getAttribute("aria-label"),
    }));
    assert.equal(label.text, "SCROLL DOWN", `${route}: scroll cue text after in-place switch ${JSON.stringify(label)}`);
    assert.notEqual(label.aria, "CUỘN XUỐNG", `${route}: scroll cue aria-label after in-place switch`);
    await page.close();
  }

  // First Back after an in-place language switch on Advertising: the page language must match the URL locale.
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${baseUrl}/advertising-products/`);
    await ready(page);
    await page.waitForFunction(() => document.querySelector("[data-project-grid] .masonry-card a[href*='/p/']"));
    const photo = await page.locator("[data-project-grid] .masonry-card a[href*='/p/']").first().getAttribute("href");
    await page.evaluate(href => window.TruongThinhMasonry.navigateQuery(href), photo);
    await page.waitForFunction(() => /\/p\/[^/]+\/$/.test(new URL(location.href).pathname));
    await page.locator("[data-menu-open]").click();
    await page.locator('#site-menu [data-language-option="en"]').click();
    await page.waitForFunction(() => document.documentElement.lang === "en");
    // <html lang> is there before <body>, so let the reloaded page mount. Back leaves this document: goBack follows the navigation, where an
    // evaluate of history.back() loses its context when the page goes first (#1844).
    await ready(page);
    await page.goBack({ waitUntil: "commit" });
    await page.waitForFunction(() => location.pathname.startsWith("/") && !/\/p\/[^/]+\/$/.test(new URL(location.href).pathname));
    await page.waitForTimeout(1500);
    const back = await page.evaluate(() => ({ path: location.pathname, language: document.documentElement.lang }));
    assert.equal(back.language, "vi", `Back after an in-place locale switch: ${JSON.stringify(back)}`);
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${baseUrl}/`);
  await ready(page);
  const link = page.locator('.site-header a[href*="/commercial/"]').first();
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  const [popup] = await Promise.all([page.context().waitForEvent("page").catch(() => null), link.click({ modifiers: [modifier] })]);
  await popup?.close();
  const pinned = await page.evaluate(() => document.querySelector("[data-site-header]").classList.contains("is-route-pinned"));
  assert.equal(pinned, false, "ctrl+click on an internal link must not pin the header");
  await page.close();
  console.log("shared-header-locale: PASS");
} finally {
  await browser.close();
}
