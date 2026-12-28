// The HUD of the staging site (docs/designs/cms/cms-staging-hud.md R1, R3). The preview is a build without the HUD, so the script and
// its tag are added on the way to the browser by the functions the staging build uses, with a sample staging-diff.json.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bundleHud, withHudTag } from "../../scripts/site/staging-hud.mjs";
import { BASE_URL, VIEWPORTS, MOTION, assertHealthy, horizontalOverflow, isShown, launchBrowser, openPage, quietFor, scrollByDistance } from "./harness.mjs";

const script = await bundleHud();
const CODE = [{ title: 'feat: <img src=x onerror="throw 1"> tìm kiếm', pr: 12 }, { title: "fix: sửa thẳng trên main", pr: null },
  ...Array.from({ length: 60 }, (_, index) => ({ title: `feat: việc ${index}`, pr: 100 + index }))];
const DIFF = { version: "0.02+1937", baseline: { state: "no-cms", commit: "c", version: "0.01+1930" }, builtAt: "2026-12-26T00:00:00.000Z", truncated: false, pages: [], unplaced: [], code: CODE };

// Every third card is new, every third edited, the rest unchanged, whatever the grid shows first.
const item = (type, id, kind, name) => ({ type, id, name, kind, pending: false, by: "an", at: "2026-12-24T03:20:00.000Z" });
const change = (index) => ["new", "edit", null][index % 3];
const content = async (file) => JSON.parse(await readFile(new URL(`../../src/site/content/${file}.json`, import.meta.url), "utf8"));
const kinds = (records) => records.flatMap(({ id }, index) => (change(index) ? [[id, change(index)]] : []));
const projects = await content("projects");
const cardChanges = kinds(await content("advertising-cards"));
const projectChanges = kinds(projects);
const changed = new Map([...cardChanges, ...projectChanges]);
const CONTENT = {
  ...DIFF, baseline: { state: "ok", commit: "c", snapshotAt: "2026-12-20T01:10:00.000Z" },
  pages: [
    { url: "/about/", urlEn: "/en/about/", name: "about", items: [item("page-copy", "about", "edit", "about")] },
    ...cardChanges.map(([id, kind]) => ({ url: `/advertising-products/p/${id}/`, urlEn: `/en/advertising-products/p/${id}/`, name: id, items: [item("advertising-card", id, kind, `Card ${id}`)] })),
    ...projectChanges.map(([id, kind]) => {
      const { slugVi, slugEn } = projects.find((project) => project.id === id);
      return { url: `/projects/${slugVi}/`, urlEn: `/en/projects/${slugEn}/`, name: id, items: [item("project", id, kind, id)] };
    }),
  ],
  unplaced: [item("news", "tin-cu", "delete", "<b>Tin cũ</b>"), item("media", "m1", "edit", "m1")],
};

const browser = await launchBrowser();
const open = async (viewport, diff, options = {}) => {
  const opened = await openPage(browser, viewport, options);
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
    assert.match(await panel.innerText(), /Bản 0\.02\+1937/, `${name}: the version of staging shows without opening the panel`);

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
    assert.deepEqual([await page.evaluate(() => window.__sameDocument), await panel.count()], [true, 1], `${name}: soft route`);
    assert.ok(await panel.isVisible());
    await assertHealthy(page, health);
    await context.close();
  }

  // The other two states of the baseline (R4); a missing file reads as unknown.
  for (const [diff, text, rows] of [
    [{ ...DIFF, baseline: { state: "ok", commit: "c", snapshotAt: "2026-12-20T01:10:00.000Z" } }, /08:10/, CODE.length],
    [DIFF, /staging 0\.02\+1937, site chính 0\.01\+1930/, CODE.length],
    [{ ...DIFF, baseline: { state: "unknown" }, code: [] }, /chưa so được/, 0],
    [null, /chưa so được/, 0],
    [{}, /chưa so được/, 0],
  ]) {
    const { context, page, panel, unfold } = await open(VIEWPORTS.desktop, diff);
    await goto(page, "/about/");
    await unfold.click();
    assert.match(await panel.innerText(), text);
    assert.equal(await panel.getByRole("listitem").count(), rows);
    if (!rows) assert.doesNotMatch(await panel.innerText(), /thay đổi code/, "an unknown baseline never reads as no change");
    await context.close();
  }
  // R2 and the two tabs of R3.
  for (const [name, viewport] of [["desktop", VIEWPORTS.desktop], ["phone", VIEWPORTS.phone]]) {
    const { context, page, health, panel, show, hide, unfold } = await open(viewport, CONTENT);
    // The label is generated content of the card's link (or of the page), so it is read the way a screen reader gets it.
    const label = async (locator) => /^(?:- link.*\n\s+- \/url.*\n\s+)?- text: (Mới|Sửa)\b/.exec(await locator.ariaSnapshot())?.[1] ?? "";
    const pageLabel = () => label(page.locator("[data-barba='container']").last());
    const mounted = () => page.locator(":is([data-masonry-card], [data-masonry-related-card]):visible");
    const marks = async () => Promise.all((await mounted().all()).map(async (card) => [await card.evaluate((node) => node.dataset.masonryCard ?? node.dataset.masonryRelatedCard), await label(card.locator("> a"))]));
    const word = { new: "Mới", edit: "Sửa" };
    const tab = (text) => panel.getByRole("tab", { name: text });
    const tableRows = panel.getByRole("table").getByRole("row");

    await goto(page, "/advertising-products/");
    await page.locator("[data-masonry-card]").first().waitFor();
    await unfold.click();
    assert.match(await panel.innerText(), new RegExp(`${CONTENT.pages.length} trang · ${CODE.length} thay đổi code`), name);
    const [summary, hintIcon] = await Promise.all([panel.locator("header small"), panel.locator("header .hint")].map((part) => part.boundingBox()));
    assert.ok(summary.x + summary.width <= hintIcon.x, `${name}: the summary stays clear of the icons`);
    await tab(/^Trang này · [1-9]/).waitFor();
    const assertMarks = async (where) => {
      const cards = await marks();
      assert.ok(cards.some(([id]) => changed.has(id)), `${name}: ${where} shows a changed card`);
      assert.deepEqual(cards, cards.map(([id]) => [id, word[changed.get(id)] ?? ""]), `${name}: ${where}: each card has its own mark`);
      return cards;
    };
    const cards = await assertMarks("the grid");
    assert.ok(cards.some(([id]) => !changed.has(id)), `${name}: the grid also shows an unchanged card`);
    assert.equal(await pageLabel(), "", `${name}: the grid page itself did not change`);
    const listed = await panel.getByRole("tabpanel").getByRole("listitem").allInnerTexts();
    for (const [id, text] of cards) assert.equal(listed.some((line) => line.includes(`Card ${id}\n`) && line.startsWith(text)), changed.has(id), `${name}: ${id} in the tab of this page`);

    // The other tab, by keyboard: one row for each page and one for what has no page, whose names are plain text.
    await tab(/^Trang này/).press("ArrowRight");
    assert.equal(await tab(`Các trang có thay đổi · ${CONTENT.pages.length}`).getAttribute("aria-selected"), "true");
    assert.equal(await tableRows.count(), CONTENT.pages.length + 2, `${name}: head, pages, no page`);
    assert.match(await panel.getByRole("tabpanel").innerText(), /Xóa\s+News: <b>Tin cũ<\/b>/);

    // Hidden: no mark is left; shown again: they are back.
    await hide.click();
    assert.match(await show.innerText(), new RegExp(`${CONTENT.pages.length + CONTENT.unplaced.length + CODE.length} thay đổi`));
    assert.ok((await marks()).every(([, text]) => !text), `${name}: no mark while the HUD is hidden`);
    await show.click();

    // A card opened over the grid changes the URL without a load: its page is marked, and the tab follows.
    const target = page.locator([...changed.keys()].map((id) => `[data-masonry-card="${id}"] > a`).join()).first();
    const id = await target.evaluate((link) => link.parentElement.dataset.masonryCard);
    // A new URL brings back the first tab, which also says that the HUD has seen the new page.
    const leave = async (go) => { await tab(/^Các trang/).click(); await go(); await panel.getByRole("tab", { name: /^Trang này/, selected: true }).waitFor(); };
    await leave(() => target.evaluate((link) => link.click()));
    assert.equal(new URL(page.url()).pathname, `/advertising-products/p/${id}/`);
    await panel.getByRole("tabpanel").getByRole("listitem").filter({ hasText: `Card ${id}` }).waitFor();
    assert.equal(await pageLabel(), word[changed.get(id)], `${name}: the page of the card`);
    await page.locator("[data-masonry-related-card]:visible").first().waitFor();
    await assertMarks("the related cards");
    await leave(() => page.goBack());
    assert.equal(await pageLabel(), "", `${name}: back on the grid`);

    // The open button goes to the page, where the panel shows the tab of that page.
    await tab(/^Các trang/).click();
    await panel.getByRole("link", { name: "Mở trang Trang: Giới thiệu" }).click();
    await page.waitForURL("**/about/");
    await panel.getByRole("tabpanel").getByRole("listitem").filter({ hasText: "Trang: Giới thiệu" }).waitFor();
    assert.equal(await pageLabel(), "Sửa");
    assert.equal(await horizontalOverflow(page), 0, `${name}: no sideways scroll`);
    // A soft route leaves the mark behind.
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready") && !document.documentElement.classList.contains("route-enter"));
    await page.locator('a[href="/commercial/"]').first().evaluate((link) => link.click());
    await tab("Trang này · 0").waitFor();
    assert.equal(await pageLabel(), "", `${name}: soft route`);
    // The grid of projects has the same marks.
    await goto(page, "/projects/");
    await page.locator("[data-masonry-card]").first().waitFor();
    await tab(/^Trang này · [1-9]/).waitFor();
    await assertMarks("the projects");
    await assertHealthy(page, health);
    await context.close();
  }

  // R3: with the site's own scrolling on, at the top and in the pinned About journey, wheel, swipe and keys in the HUD move the
  // panel and never the page.
  for (const [name, viewport] of [["desktop", VIEWPORTS.desktop], ["phone", VIEWPORTS.phone]]) {
    const { context, page, panel, unfold, fold } = await open(viewport, DIFF, MOTION);
    await goto(page, "/about/");
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
    const list = panel.getByRole("group", { name: "Chi tiết" });
    const pageY = () => page.evaluate(() => Math.round(window.TruongThinhMotion.getLogicalScroll()));
    const listY = () => list.evaluate((node) => Math.round(node.scrollTop));
    const cdp = await context.newCDPSession(page);
    const swipe = async (x, y) => {
      const send = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: at }] });
      await send("touchStart", y);
      for (let moved = 15; moved <= 150; moved += 15) await send("touchMove", y - moved);
      await send("touchEnd");
    };
    for (const pinned of [false, true]) {
      if (pinned) {
        await page.evaluate(() => {
          const top = document.querySelector(".about-journey").getBoundingClientRect().top + window.TruongThinhMotion.getLogicalScroll();
          window.TruongThinhMotion.setLogicalScroll(top + innerHeight);
        });
        await page.locator(".about-journey__item.is-shown").first().waitFor();
      }
      // The journey comes to rest on a milestone by itself.
      await quietFor(page, 1500);
      const still = async (action, what) => {
        const before = await pageY();
        await action();
        // Longer than one glide of the page.
        await quietFor(page, 1200);
        assert.equal(await pageY(), before, `${name}, pinned ${pinned}: ${what} moved the page`);
      };
      await unfold.focus();
      await still(() => page.keyboard.press("Space"), "Space on the fold button");
      const box = await list.boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height - 20];
      const scrolls = async (action, what) => {
        const before = await listY();
        await still(action, what);
        assert.ok(await listY() > before, `${name}, pinned ${pinned}: ${what} scrolls the list`);
      };
      if (name === "phone") await scrolls(() => swipe(x, y), "a swipe");
      else {
        await page.mouse.move(x, y);
        await scrolls(() => scrollByDistance(page, 200, { step: 10 }), "the wheel");
      }
      await list.focus();
      await scrolls(() => page.keyboard.press("ArrowDown"), "ArrowDown");
      await scrolls(() => page.keyboard.press("PageDown"), "PageDown");
      await fold.focus();
      await still(() => page.keyboard.press("Space"), "folding with Space");
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log("staging HUD: PASS");
