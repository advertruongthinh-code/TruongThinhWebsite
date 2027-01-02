import assert from "node:assert/strict";
import { test } from "node:test";
import { ADVERTISING_CATALOG_ARTIFACT } from "../../.site-output/advertising-products/catalog-artifact.mjs";
import { ADVERTISING_MEDIA_MANIFEST } from "../../src/site/advertising-products/media-manifest.mjs";
import { BASE_URL, VIEWPORTS, launchBrowser, openPage } from "./harness.mjs";

// media-card R7 (owner 2026-11-14): the card name stays the card's whatever media is shown; the detail description follows the media
// shown (its own when it has one, the card's for the cover).
const cardId = "kiosk-posm-51";
const record = ADVERTISING_MEDIA_MANIFEST.find(({ id }) => id === cardId);
const { category } = ADVERTISING_CATALOG_ARTIFACT.cards.find(({ id }) => id === cardId);
// media-seo R7 (owner 2026-11-22): the detail renders each line as its own span ("• " lines as a mark and a body, blank lines as paragraph
// gaps), so its textContent is the lines joined without breaks.
const rendered = (text) => text.split("\n").filter((line) => line.trim()).map((line) => (line.startsWith("• ") ? `•${line.slice(2)}` : line)).join("");
const descriptionOf = (mediaId) => rendered(record.mediaDescriptions[mediaId]?.vi ?? record.descriptionVi);

test("media-card R7: one card name, the detail description follows the media shown", async () => {
  assert(record.mediaItems.length >= 3);
  const browser = await launchBrowser();
  const { page } = await openPage(browser, VIEWPORTS.desktop, { reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(`${BASE_URL}/advertising-products/?category=${category}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    await page.waitForFunction(() => Boolean(window.TruongThinhMasonry?.getAdapter?.()));
    await page.evaluate((id) => window.TruongThinhMasonry.getAdapter().ensurePhoto(id), cardId);
    const card = page.locator(`[data-masonry-card="${cardId}"]`);
    await card.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await card.hover();
    const caption = card.locator("figcaption");
    const shown = () => card.getAttribute("data-masonry-active-media-id");
    assert.equal(await caption.textContent(), record.titleVi);
    // Step to a merged media: the card keeps its one name.
    if (await shown() === record.coverMediaId) await card.locator('[data-masonry-media-hover-step="1"]').click();
    const merged = await shown();
    assert.notEqual(merged, record.coverMediaId);
    assert.equal(await caption.textContent(), record.titleVi, "the card name does not change with the media");
    // Detail opens on that media and shows its description; a thumbnail back to the cover shows the card's description.
    await card.locator(":scope > a").click();
    await page.waitForFunction(() => document.body.classList.contains("is-detail"));
    const description = page.locator("[data-detail-description]");
    await page.waitForFunction((text) => document.querySelector("[data-detail-description]")?.textContent === text, descriptionOf(merged));
    await page.locator(`[data-detail-media-select="${record.coverMediaId}"]`).click();
    await page.waitForFunction((text) => document.querySelector("[data-detail-description]")?.textContent === text, rendered(record.descriptionVi));
    assert.equal(await description.textContent(), rendered(record.descriptionVi));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// The card whose media text grows most over the cover's: the one that shows a clipped or already scrolled description first.
const longest = ADVERTISING_MEDIA_MANIFEST.filter(({ mediaDescriptions }) => mediaDescriptions).flatMap((card) => card.mediaItems
  .filter(({ id }) => id !== card.coverMediaId && card.mediaDescriptions[id]?.vi)
  .map(({ id }) => ({ card, mediaId: id, extra: card.mediaDescriptions[id].vi.length - card.descriptionVi.length })))
  .reduce((best, entry) => (entry.extra > best.extra ? entry : best));
const openDetail = async (browser, viewport) => {
  const { page } = await openPage(browser, viewport, { reducedMotion: "reduce" });
  await page.goto(`${BASE_URL}/advertising-products/p/${longest.card.id}/`, { waitUntil: "load" });
  await page.waitForSelector(`[data-detail-media-select="${longest.mediaId}"]`);
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && Boolean(window.TruongThinhMasonry?.getAdapter?.()));
  const scroll = page.locator("[data-detail-description-scroll]");
  return { page, scroll, choose: async (id) => {
    await page.locator(`[data-detail-media-select="${id}"]`).evaluate((node) => node.click());
    await page.waitForFunction((target) => document.querySelector("[data-detail-view]").dataset.masonryActiveMediaId === target, id);
  } };
};

test("advertising-detail R3: another media starts its description at the top", async () => {
  const browser = await launchBrowser();
  try {
    // A low window makes the description scroll.
    const { scroll, choose } = await openDetail(browser, { width: 1440, height: 520 });
    const scrolled = await scroll.evaluate((node) => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
    assert(scrolled > 0, "the description scrolls at this size");
    await choose(longest.mediaId);
    assert.equal(await scroll.evaluate((node) => node.scrollTop), 0);
  } finally { await browser.close(); }
});

test("advertising-detail R2, R4: on touch the longest description of a card is whole and related stays still", async () => {
  const browser = await launchBrowser();
  try {
    for (const viewport of [VIEWPORTS.phone, VIEWPORTS.a04s]) {
      const { page, scroll, choose } = await openDetail(browser, viewport);
      const primaryHeight = () => page.locator("[data-detail-view]").evaluate((node) => node.style.getPropertyValue("--detail-primary-height"));
      const before = await primaryHeight();
      await choose(longest.mediaId);
      const hidden = await scroll.evaluate((node) => node.scrollHeight - node.clientHeight);
      assert(hidden <= 1, `${longest.card.id} at ${viewport.width}px hides ${hidden}px of text`);
      assert.equal(await primaryHeight(), before, "the primary keeps its height");
      await page.context().close();
    }
  } finally { await browser.close(); }
});
