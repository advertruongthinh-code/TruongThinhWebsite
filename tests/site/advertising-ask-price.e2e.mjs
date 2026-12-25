// The price button of a sample page (advertising-inquiry R5): it opens Zalo and copies which sample, and which photo, is meant.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/advertising-ask-price.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADVERTISING_CARDS } from "../../src/site/advertising-products/catalog.mjs";
import { BASE_URL, launchBrowser, openPage } from "./harness.mjs";

const many = ADVERTISING_CARDS.find((card) => card.mediaItems?.length > 2 && card.mediaItems[1].titleVi);
const single = ADVERTISING_CARDS.find((card) => card.mediaItems?.length === 1 || !card.mediaItems);
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 384, height: 724, isMobile: true, hasTouch: true };

// Zalo itself is never opened: the new tab is stubbed and the copied text kept on the page. copy: "ok", "refused" or "missing".
const openCard = async (browser, viewport, path, copy = "ok") => {
  const { context, page } = await openPage(browser, viewport);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await context.route("https://zalo.me/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "zalo" }));
  await page.addInitScript((mode) => {
    const writeText = async (text) => {
      if (mode === "refused") throw new DOMException("refused", "NotAllowedError");
      window.__copied = text;
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: mode === "missing" ? undefined : { writeText } });
  }, copy);
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector("[data-ask-sample]")?.textContent, null, { timeout: 20000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"), null, { timeout: 20000 });
  return { context, page, errors };
};
const line = (page) => page.locator("[data-ask-sample]").textContent();
const ask = async (page) => {
  const [zalo] = await Promise.all([page.waitForEvent("popup"), page.click("[data-detail-cta]")]);
  const url = zalo.url();
  await zalo.close();
  return url;
};

for (const viewport of [WIDE, PHONE]) {
  test(`advertising-inquiry R5 at ${viewport.width}px: the button copies the sample and the photo in view, and the line under it says the same`, async () => {
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openCard(browser, viewport, `/advertising-products/p/${many.id}/#q=h%E1%BB%99p`);
      const total = many.mediaItems.length;
      assert.equal(await line(page), `Bấm nút để chép và dán vào Zalo: ${many.mediaItems[0].titleVi ?? many.titleVi}, ảnh 1/${total}.`);
      await page.focus("[data-detail-hero]").catch(() => {});
      await page.evaluate(() => document.querySelector('[data-detail-media-step="1"]').click());
      const second = many.mediaItems[1].titleVi;
      await page.waitForFunction((wanted) => document.querySelector("[data-ask-sample]").textContent === wanted, `Bấm nút để chép và dán vào Zalo: ${second}, ảnh 2/${total}.`, { timeout: 5000 });
      assert.match(await ask(page), /^https:\/\/zalo\.me\/0949131050/);
      assert.equal(await page.evaluate(() => window.__copied), `Tôi muốn hỏi giá mẫu “${second}”, ảnh 2/${total}: ${BASE_URL}/advertising-products/p/${many.id}/`);
      const box = await page.evaluate(() => {
        const note = document.querySelector(".detail-view__ask").getBoundingClientRect();
        const info = document.querySelector("[data-detail-info]").getBoundingClientRect();
        return { cut: Math.round(note.bottom - info.bottom), overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert(box.cut <= 1 && box.overflow <= 0, `the note stays whole inside the column: ${JSON.stringify(box)}`);
      assert.deepEqual(errors, []);
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

// Touch screens pin the button with a white shadow below it: at 768px it painted over the sample's name, the fallback for whoever cannot paste.
test("advertising-inquiry R5 on touch: nothing paints over the sample's name", async () => {
  const browser = await launchBrowser();
  try {
    for (const width of [384, 768]) {
      const { context, page } = await openCard(browser, { ...PHONE, width, height: 1024 }, `/advertising-products/p/${many.id}/`);
      const note = page.locator("[data-ask-sample]");
      await note.scrollIntoViewIfNeeded();
      const shown = await note.screenshot({ animations: "disabled" });
      await page.addStyleTag({ content: "[data-detail-cta] { box-shadow: none !important; }" });
      const bare = await note.screenshot({ animations: "disabled" });
      assert(shown.equals(bare), `${width}px: the button's shadow covers the line`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("advertising-inquiry R5: one photo has no number, English reads in English, and Zalo opens when the browser cannot copy", async () => {
  const browser = await launchBrowser();
  try {
    for (const copy of ["refused", "missing"]) {
      const { context, page, errors } = await openCard(browser, WIDE, `/en/advertising-products/p/${single.id}/`, copy);
      assert.equal(await line(page), `The button copies this to paste into Zalo: ${single.titleEn}.`);
      assert.match(await ask(page), /^https:\/\/zalo\.me\/0949131050/);
      assert.deepEqual(errors, [], copy);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
