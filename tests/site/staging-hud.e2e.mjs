// The HUD of the staging site (docs/designs/cms/cms-staging-hud.md R1, R3). The preview is a build without the HUD, so the script and
// its tag are added on the way to the browser by the functions the staging build uses, with a sample staging-diff.json.
import assert from "node:assert/strict";
import { bundleHud, withHudTag } from "../../scripts/site/staging-hud.mjs";
import { BASE_URL, VIEWPORTS, assertHealthy, horizontalOverflow, isShown, launchBrowser, openPage } from "./harness.mjs";

const script = await bundleHud();
const CODE = [{ title: 'feat: <img src=x onerror="throw 1"> tìm kiếm', pr: 12 }, { title: "fix: sửa thẳng trên main", pr: null },
  ...Array.from({ length: 60 }, (_, index) => ({ title: `feat: việc ${index}`, pr: 100 + index }))];
const DIFF = { baseline: { state: "no-cms", commit: "c" }, builtAt: "2026-12-26T00:00:00.000Z", truncated: false, pages: [], unplaced: [], code: CODE };

const browser = await launchBrowser();
const open = async (viewport, diff) => {
  const opened = await openPage(browser, viewport);
  await opened.context.route((url) => url.origin === new URL(BASE_URL).origin, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/staging-hud.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/staging-diff.json") return diff ? route.fulfill({ json: diff }) : route.fulfill({ status: 404, body: "" });
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    return route.fulfill({ response, body: withHudTag(await response.text()) });
  });
  const { page } = opened;
  const button = (name) => page.getByRole("button", { name });
  return { ...opened, panel: page.getByRole("region", { name: "Staging khác site chính" }), show: button(/^Hiện HUD/), hide: button("Ẩn HUD"), unfold: button("Mở bảng"), fold: button("Thu bảng") };
};
const goto = (page, path) => page.goto(`${BASE_URL}${path}`);

try {
  for (const [name, viewport] of [["desktop", VIEWPORTS.desktop], ["phone", VIEWPORTS.phone]]) {
    const { context, page, health, panel, show, hide, unfold, fold } = await open(viewport, DIFF);
    await goto(page, "/about/");
    await unfold.waitFor();
    assert.match(await panel.innerText(), /62 thay đổi code/, `${name}: the first visit shows the HUD, folded, with the count`);
    assert.equal(await panel.getByRole("listitem").count(), 0, `${name}: folded`);

    // R3: the panel lists every code change as plain text and scrolls inside.
    await unfold.click();
    const rows = await panel.getByRole("listitem").allInnerTexts();
    assert.equal(rows.length, CODE.length);
    assert.ok(rows[0].includes(CODE[0].title) && rows[0].includes("#12"), `${name}: ${rows[0]}`);
    assert.ok(!rows[1].includes("#"), `${name}: a direct commit has no PR number`);
    assert.match(await panel.innerText(), /Site chính chưa dựng từ nội dung CMS/);
    assert.equal(await panel.getByRole("link", { name: "Mở CMS" }).getAttribute("href"), "https://cms.truongthinhads.vn/");
    await panel.getByRole("listitem").last().scrollIntoViewIfNeeded();
    assert.ok(await panel.getByRole("listitem").last().isVisible());
    assert.equal(await horizontalOverflow(page), 0, `${name}: no sideways scroll`);

    // R1: hiding leaves only the tab, moves nothing on the page and is kept by a reload; the page's menu stays reachable.
    const places = () => page.evaluate(() => [...document.querySelectorAll("main *")].slice(0, 200).map((node) => { const box = node.getBoundingClientRect(); return [box.x, box.y + scrollY, box.width, box.height].map(Math.round).join(); }));
    const before = await places();
    await hide.click();
    assert.ok(!await panel.isVisible() && await show.isVisible(), `${name}: hidden`);
    assert.match(await show.innerText(), /62 thay đổi so với site chính/);
    assert.ok(await show.evaluate((node) => node.getRootNode().activeElement === node), `${name}: focus moves to the button that brings the HUD back`);
    assert.deepEqual(await places(), before, `${name}: the page did not move`);
    assert.ok(await isShown(page.locator(".menu-button").first()), `${name}: the menu button is not covered`);
    await page.reload();
    await show.waitFor();
    assert.ok(!await panel.isVisible(), `${name}: still hidden after a reload`);

    // ?hud= sets one load and is not stored, also when the panel is folded or unfolded in that load.
    await goto(page, "/about/?hud=1");
    await fold.click();
    await goto(page, "/about/");
    await show.waitFor();
    await show.click();
    await unfold.waitFor();
    await goto(page, "/about/?hud=0");
    await show.waitFor();
    assert.ok(!await panel.isVisible(), `${name}: ?hud=0`);
    await goto(page, "/about/");
    await unfold.waitFor();

    // A soft route (Barba) keeps the one HUD.
    await page.evaluate(() => { window.__sameDocument = true; });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready") && !document.documentElement.classList.contains("route-enter"));
    await page.locator('a[href="/commercial/"]').first().evaluate((link) => /** @type {HTMLElement} */ (link).click());
    await page.waitForFunction(() => location.pathname === "/commercial/" && !document.body.classList.contains("is-transitioning"));
    assert.deepEqual(await page.evaluate(() => [window.__sameDocument, document.querySelectorAll("[data-staging-hud]").length]), [true, 1], `${name}: soft route`);
    assert.ok(await panel.isVisible());
    await assertHealthy(page, health);
    await context.close();
  }

  // The other two states of the baseline (R4); a missing file reads as unknown.
  for (const [diff, text, rows] of [
    [{ ...DIFF, baseline: { state: "ok", commit: "c", snapshotAt: "2026-12-20T01:10:00.000Z" } }, /08:10/, CODE.length],
    [{ ...DIFF, baseline: { state: "unknown" }, code: [] }, /chưa so được/, 0],
    [null, /chưa so được/, 0],
  ]) {
    const { context, page, panel, unfold } = await open(VIEWPORTS.desktop, diff);
    await goto(page, "/about/");
    await unfold.click();
    assert.match(await panel.innerText(), text);
    assert.equal(await panel.getByRole("listitem").count(), rows);
    if (!rows) assert.doesNotMatch(await panel.innerText(), /thay đổi code/, "an unknown baseline never reads as no change");
    await context.close();
  }
} finally {
  await browser.close();
}
console.log("staging HUD: PASS");
