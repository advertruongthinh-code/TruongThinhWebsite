import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { startLocalWorker } from "./local-worker.mjs";

// Editor frame and Content panel (cms-editor R1, R2, cms-dock R1 to R4, CMS plan E12, I1) on the local admin Worker with a
// D1 seeded from the repo (local-worker.mjs): run after `pnpm cms:build`.
// The local Worker signs everyone in as owner (CMS_LOCAL_ADMIN_EMAIL), so the staff case answers whoami as staff in the page.
const shots = process.env.SHOTS; // optional folder for 1440px screenshots
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");

// The browser first: when it cannot start, no Worker is left running.
const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const localWorker = await startLocalWorker("editor.e2e");
const { baseUrl } = localWorker;
const errors = [];

async function open({ width = 1440, height = 900, screen = { width, height }, touch = false, mobile = touch, routes = {}, colorScheme = "light" } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, screen, colorScheme, hasTouch: touch, isMobile: mobile });
  const page = await context.newPage();
  // E2E_DELAY=<ms> answers every admin API call after a random wait up to that long, to reproduce slow-CI races locally.
  if (process.env.E2E_DELAY) await context.route("**/api/admin/**", async (route) => { await new Promise((r) => setTimeout(r, Math.random() * Number(process.env.E2E_DELAY))); return route.fallback(); });
  page.on("pageerror", (error) => errors.push(String(error)));
  for (const [command, answer] of Object.entries(routes)) await page.route(`**/api/admin/${command}*`, answer);
  await page.goto(`${baseUrl}/`);
  return page;
}
const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
// The dock as "<area>: <tabs>", area = ws (workspace) or the edge, "[thu]" when collapsed, "*" after a pinned tab.
const layoutOf = (page) => page.evaluate(() => [...document.querySelectorAll(".dv-groupview")].filter((group) => group.offsetParent)
  .map((group) => `${group.dataset.edge || "ws"}${group.classList.contains("dv-edge-collapsed") ? "[thu]" : ""}: `
    + [...group.querySelectorAll(".dv-tab")].map((tab) => tab.querySelector(".dv-default-tab").title + (tab.querySelector(".is-pinned") ? "*" : "")).join(","))
  .sort());
const DEFAULT_LAYOUT = ["bottom[thu]: Còn thiếu,Trạng thái,Nhật ký,Thùng rác", "left: Nội dung,Media", "right: Thuộc tính,Nháp", "ws: Xem trước"];
const edgeSize = (page, edge) => page.locator(`.dv-groupview[data-edge="${edge}"]`).evaluate((node, side) => Math.round(node.getBoundingClientRect()[side === "bottom" ? "height" : "width"]), edge);
const panelItem = (page, name) => page.getByRole("menuitem", { name, exact: true }); // an entry of the Bảng menu
const edgeTab = (page, name) => page.locator(`.dv-tab:has(.dv-default-tab[title="${name}"])`);
// Drags with the mouse (HTML5 drag and drop) from a locator to a point.
async function drag(page, from, to) {
  const box = await from.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 30, { steps: 5 });
  await page.waitForTimeout(100);
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(600);
}
const rowNames = (page, group) => page.locator(`.group[data-group="${group}"] .row__name`).allTextContents();
const api = async (page, command, body) => (await page.request.fetch(`${baseUrl}/api/admin/${command}`, body
  ? { method: "POST", data: body, headers: { Origin: baseUrl } } : {})).json();

try {
  // (a) First open: the default layout (cms-dock R2), Trang chủ open; the owner opens Tài khoản from the round button.
  let page = await open();
  await page.locator('.group[data-group="projects"] .row').first().waitFor();
  // The editor is the cms root; an old /admin/ link lands there too.
  const old = await page.request.fetch(`${baseUrl}/admin/`, { maxRedirects: 0 });
  assert.equal(old.status(), 301);
  assert.equal(new URL(old.headers().location, baseUrl).pathname, "/");
  assert.deepEqual(await layoutOf(page), DEFAULT_LAYOUT);
  assert.equal(await edgeSize(page, "left"), 280);
  assert.equal(await edgeSize(page, "right"), 380);
  await page.waitForFunction(() => document.querySelector("#record-name")?.textContent === "Trang chủ"); // the record loads after the list
  assert.equal(await page.textContent("#record-name"), "Trang chủ");
  assert.equal(await page.textContent("#record-status"), "Đã đăng");
  await page.locator('.group[data-group="pages"] .row').first().waitFor(); // each group lists on its own request
  assert.deepEqual(await rowNames(page, "pages"), ["Trang chủ", "Nhà ở", "Kinh doanh", "Giới thiệu"]);
  await page.click("#panels");
  await panelItem(page, "Nội dung").waitFor();
  assert.equal(await panelItem(page, "Tài khoản").count(), 0);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".dock-account").getAttribute("title"), "admin@localhost");
  await shot(page, "1-mac-dinh");

  // (c) R2: EN is required (owner 2026-11-29), so there is no "Thiếu EN" filter.
  assert.deepEqual(await page.locator(".content__tools .seg").allTextContents(), ["Tất cả", "Nháp", "Có lỗi"]);

  // Search ignores Vietnamese marks.
  await page.getByLabel("Tìm theo tên").fill("go soi");
  assert.deepEqual(await rowNames(page, "projects"), ["Căn hộ gỗ sồi ấm"]);
  await page.getByLabel("Tìm theo tên").fill("");

  // Create a News post: id and slug come from the name; it opens as Nháp. The same name again is a 409 that keeps the dialog.
  const create = async (name) => {
    await page.locator('.group[data-group="news"] .group__create').click();
    const dialog = page.locator("dialog.dialog");
    await dialog.getByLabel("Tên tiếng Việt").fill(name);
    await dialog.getByLabel("Nhóm").selectOption("nha-o");
    return dialog;
  };
  let dialog = await create("Chọn màu gỗ cho phòng ngủ");
  assert.equal(await dialog.getByLabel("Định danh").inputValue(), "chon-mau-go-cho-phong-ngu");
  assert.equal(await dialog.getByLabel("Link tiếng Việt").inputValue(), "chon-mau-go-cho-phong-ngu");
  await shot(page, "3-tao-bai");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await page.waitForFunction(() => document.querySelector("#record-name").textContent === "Chọn màu gỗ cho phòng ngủ");
  assert.equal(await page.textContent("#record-status"), "Nháp");
  const created = page.locator('.group[data-group="news"] .row[aria-current="true"]');
  assert.equal(await created.locator(".row__name").textContent(), "Chọn màu gỗ cho phòng ngủ");
  assert.match(await created.locator(".row__line").textContent(), /Nháp/);
  assert.equal(await page.locator("dialog.dialog").count(), 0);
  dialog = await create("Chọn màu gỗ cho phòng ngủ");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await dialog.getByText("Tên định danh này đã có, đổi tên khác.").waitFor();
  assert.equal(await dialog.getByLabel("Tên tiếng Việt").inputValue(), "Chọn màu gỗ cho phòng ngủ");
  // An id typed by hand that breaks the pattern greys out Tạo and says why.
  await dialog.getByLabel("Định danh").fill("Sai Mau");
  assert.equal(await dialog.getByRole("button", { name: "Tạo" }).isDisabled(), true);
  await dialog.getByText("Định danh chỉ gồm chữ thường không dấu").waitFor();
  await dialog.getByRole("button", { name: "Hủy" }).click();

  // A name with markup stays text (no innerHTML with server strings).
  await page.locator('.group[data-group="projects"] .group__create').click();
  dialog = page.locator("dialog.dialog");
  await dialog.getByLabel("Tên tiếng Việt").fill('<img src=x onerror="window.__xss=1">Bếp');
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await page.waitForFunction(() => document.querySelector("#record-name").textContent.endsWith("Bếp"));
  assert.ok((await rowNames(page, "projects")).includes('<img src=x onerror="window.__xss=1">Bếp'));
  assert.equal(await page.evaluate(() => window.__xss), undefined);

  // Listens before the action: a fast answer comes back before a wait that starts after it.
  const reordered = () => page.waitForResponse((response) => response.url().includes("/api/admin/reorder"));
  // (d) Drag the second project above the first, move another with the keyboard, reload: the order stays.
  const before = await rowNames(page, "projects");
  const rows = page.locator('.group[data-group="projects"] .row');
  await Promise.all([reordered(), rows.nth(1).dragTo(rows.nth(0), { targetPosition: { x: 40, y: 4 } })]);
  const dragged = [before[1], before[0], ...before.slice(2)];
  assert.deepEqual(await rowNames(page, "projects"), dragged);
  await rows.nth(2).focus();
  await Promise.all([reordered(), page.keyboard.press("Alt+ArrowDown")]);
  const moved = [...dragged.slice(0, 2), dragged[3], dragged[2], ...dragged.slice(4)];
  await page.reload();
  await page.locator('.group[data-group="projects"] .row').first().waitFor();
  assert.deepEqual(await rowNames(page, "projects"), moved);
  // The record opened last opens again. The rows render before the record does: its name reads "Đang tải" until it loads.
  await page.locator("#record-name").filter({ hasText: /Bếp$/ }).waitFor();
  assert.match(await page.textContent("#record-name"), /Bếp$/);
  // A filter turns dragging off.
  await page.locator(".seg", { hasText: "Nháp" }).click();
  assert.equal(await page.locator('.group[data-group="projects"] .row[draggable="true"]').count(), 0);
  await page.locator(".seg", { hasText: "Tất cả" }).click();

  // Cards by cluster then product: a product opens its own cards.
  await page.locator('.group[data-group="cards"] .group__toggle').click();
  const product = page.locator(".sub--product .sub__toggle").first();
  await product.waitFor();
  await product.click();
  assert.ok(await page.locator(".sub--product .row").count() > 0);
  await shot(page, "4-card");

  // Context menu: "Mở trên staging" links the published record on staging; a draft has it greyed out.
  const project = page.locator('.group[data-group="projects"] .row', { hasText: "Căn hộ gỗ sồi ấm" });
  await project.click({ button: "right" });
  assert.equal(await page.locator(".ctx-menu a").getAttribute("href"), "https://staging.truongthinhads.vn/projects/can-ho-go-soi-am/");
  await page.keyboard.press("Escape");
  await page.locator('.group[data-group="news"] .row', { hasText: "Chọn màu gỗ" }).focus();
  await page.keyboard.press("Shift+F10");
  assert.equal(await page.locator(".ctx-menu button", { hasText: "Mở trên staging" }).isDisabled(), true);
  await page.keyboard.press("Escape");

  // (E12 carry-over) A new Advertising card opens as Nháp; it needs a product, which the dialog preselects.
  await page.locator('.group[data-group="cards"] .group__create').click();
  dialog = page.locator("dialog.dialog");
  await dialog.getByLabel("Tên tiếng Việt").fill("Biển hiệu thử E13");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await page.waitForFunction(() => document.querySelector("#record-name").textContent === "Biển hiệu thử E13");
  assert.equal(await page.textContent("#record-status"), "Nháp");

  // (E13) R3, R4, R8 on a seeded News post.
  const post = (await api(page, "list?type=news")).items[1];
  // Two new photos (a 1x1 PNG claimed as 1500x1000), so no other page already uses them (one photo, one page).
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const upload = async (name) => (await page.request.fetch(`${baseUrl}/api/admin/upload-media?slugBase=${name}&width=1500&height=1000&altVi=${encodeURIComponent(`Ảnh ${name}`)}&altEn=${name}`,
    { method: "POST", data: png, headers: { "Content-Type": "image/png", Origin: baseUrl } })).json();
  const free = [(await upload("anh-thu-mot")).id, (await upload("anh-thu-hai")).id];
  assert.ok(free.every(Boolean), "uploads gave ids");
  await page.locator('.group[data-group="news"] .row', { hasText: post.name }).click();
  await page.waitForFunction((name) => document.querySelector("#record-name").textContent === name, post.name);
  const frame = page.frameLocator(".preview__frame");
  await frame.locator("h1").first().waitFor();
  assert.deepEqual(await page.locator(".preview__bar .segs").first().locator(".seg").allTextContents(), ["384", "768", "1024", "1280", "1440", "1920"]);
  const tabs = (name) => page.locator(".props__tabs button", { hasText: name });
  const blocks = () => frame.locator("[data-block-index]").count();
  // The site's own reveal motion finishes within a second; screenshots wait for it.
  const settle = async () => {
    await frame.locator("h1").first().waitFor();
    await page.waitForTimeout(1200);
  };

  // R3 Gherkin: a title typed before the switch to 384 is still in the reloaded preview, unsaved, and the iframe is 384px wide.
  await page.locator('[data-field="title"] input').first().fill("Tiêu đề thử E13");
  await page.locator(".preview__bar .seg", { hasText: "384" }).click();
  await page.waitForFunction(() => document.querySelector(".preview__frame")?.offsetWidth === 384);
  await frame.locator("h1", { hasText: "Tiêu đề thử E13" }).waitFor();
  await shot(page, "6-moc-384");
  assert.equal(await page.textContent("#record-unsaved"), "Chưa lưu · 1 thay đổi");
  assert.ok(await page.evaluate((id) => localStorage.getItem(`tt-cms-draft:news:${id}`), post.id));
  await page.locator(".preview__bar .seg", { hasText: "1440" }).click();
  // A click on a block selects it on the preview and opens its text fields.
  await page.waitForFunction(() => document.querySelector(".preview__frame")?.offsetWidth === 1440);
  await page.waitForFunction(() => document.querySelector(".preview__frame")?.contentWindow?.TTOverlay); // the overlay is attached
  await frame.locator("[data-block-index]").first().waitFor();
  await frame.locator("[data-block-index]").first().click();
  await frame.locator(".tt-selected").first().waitFor();
  assert.equal(await frame.locator(".tt-selected").count(), 1);
  await page.locator(".block-fields h3").waitFor();
  await shot(page, "7-chon-khoi");
  await page.keyboard.press("Control+z");
  assert.equal(await page.textContent("#record-unsaved"), "", "undo takes the title edit back");
  await page.locator('[data-field="title"] input').first().fill("Tiêu đề thử E13");

  // Markup in a bare field never reaches the same-origin preview: the old HTML stays and the note says why.
  const previewBefore = await page.evaluate(() => window.TTPreview.html());
  await page.locator('[data-field="slugVi"] input').fill('"><img src=x onerror=PWN>');
  await page.locator(".preview__note", { hasText: "giữ bản cũ" }).waitFor();
  assert.equal(await page.evaluate(() => window.TTPreview.html()), previewBefore);
  await page.click("#undo");
  await page.locator(".preview__note", { hasText: "giữ bản cũ" }).waitFor({ state: "hidden" });

  // R4 Gherkin: with 4 media the 6 to 11 layout is dimmed with its note; adding two opens it and the chain follows.
  await tabs("Layout").click();
  const six = page.locator(".layout", { hasText: "6 tới 11 ảnh" });
  assert.equal(await six.isDisabled(), true);
  assert.match(await six.textContent(), /thêm 2 media để mở/);
  await shot(page, "8-layout");
  const chain = await blocks();
  await tabs("Media của bài").click();
  await page.locator("button", { hasText: "Thêm media" }).click();
  for (const id of free) {
    await page.locator(".picker .search").fill(id);
    await page.locator(".picker__tile").first().waitFor();
    await page.locator(".picker__tile", { hasText: id.slice(0, 6) }).first().click();
  }
  assert.equal(await page.locator(".media-row").count(), 6);
  await settle();
  await shot(page, "9-media-cua-bai");
  await tabs("Layout").click();
  await six.click();
  await frame.locator("[data-block-index]").nth(chain).waitFor();
  assert.ok((await blocks()) > chain, "the 6 to 11 chain has more blocks");
  await shot(page, "5-bai-news");

  // R8: save with the new empty blocks is a 400 that keeps the draft and lists what is missing; the request carries only mediaId and crop.
  let saved;
  page.on("request", (request) => request.url().endsWith("/api/admin/save") && (saved = request.postDataJSON()));
  await page.click("#save");
  await page.getByText(/Chưa lưu được: còn thiếu/).waitFor();
  assert.ok(await page.evaluate((id) => localStorage.getItem(`tt-cms-draft:news:${id}`), post.id), "the draft stays after a 400");
  const placements = JSON.stringify(saved.data).match(/"mediaId":"[^"]+"[^{}]*/g) ?? [];
  assert.ok(placements.length >= 6 && placements.every((text) => !/"src"|"width"|"altVi"/.test(text)), "placements are mediaId and crop only");
  // The Còn thiếu panel opens by itself in the bottom edge and names its count.
  await page.locator(".panel--missing .chip").first().waitFor();
  assert.match(await page.locator('.dv-groupview[data-edge="bottom"] .dv-tab').first().textContent(), /^Còn thiếu \(\d+\)$/);
  await settle();
  await shot(page, "10-con-thieu");
  // cms-editor R4: each empty field is one chip naming its language and place; a VI chip and an EN chip per empty block.
  const chips = await page.locator(".panel--missing .chip").allTextContents();
  assert.ok(chips.length >= 2 && chips.every((text) => /^(VI|EN): Khối \d+, chữ$/.test(text)), chips.join(" | "));
  assert.equal(chips.filter((text) => text.startsWith("EN")).length, chips.filter((text) => text.startsWith("VI")).length);
  // Fill the empty block from its EN chip, then a version conflict: someone else saved first, so the dialog names them and the draft survives.
  const gaps = await page.locator(".chip--en").count();
  for (let index = 0; index < gaps; index += 1) {
    await page.locator(".chip--en").first().click();
    await page.locator(".block-fields textarea").nth(0).fill("Đoạn mới thêm.");
    await page.locator(".block-fields textarea").nth(1).fill("A new paragraph.");
  }
  assert.equal(await page.locator(".panel--missing .chip").count(), 0);
  const current = await api(page, `get?type=news&id=${post.id}`);
  await api(page, "save", { type: "news", id: post.id, version: current.version, data: { ...current.data, description: { ...current.data.description, vi: `${current.data.description.vi} (người khác sửa)` } } });
  await page.click("#save");
  const conflict = page.locator("dialog.conflict");
  await conflict.waitFor();
  await shot(page, "11-xung-dot");
  assert.match(await conflict.textContent(), /admin@localhost đã lưu bản mới lúc/);
  assert.ok(await page.evaluate((id) => localStorage.getItem(`tt-cms-draft:news:${id}`), post.id));
  await conflict.getByRole("button", { name: "Giữ bản của tôi" }).click();
  await page.getByText(/^Đã lưu/).waitFor();
  assert.equal(await page.textContent("#record-unsaved"), "");
  assert.equal(await page.evaluate((id) => localStorage.getItem(`tt-cms-draft:news:${id}`), post.id), null, "a saved draft is gone");
  assert.equal((await api(page, `get?type=news&id=${post.id}`)).data.title.vi, "Tiêu đề thử E13");

  // No network: the save fails, says so and keeps the draft; the draft is listed in Nháp and survives a reload.
  await tabs("Thông tin").click();
  await page.locator('[data-field="title"] input').first().fill("Tiêu đề lần hai");
  await page.route("**/api/admin/save", (route) => route.abort());
  await page.click("#save");
  await page.getByText("Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.").waitFor();
  await page.unroute("**/api/admin/save");
  await page.reload();
  await page.locator("#record-unsaved", { hasText: "Chưa lưu · 1 thay đổi" }).waitFor();
  await page.locator(".dv-tab", { hasText: "Nháp" }).first().click();
  await page.locator(".drafts__row").first().waitFor();
  assert.equal(await page.locator(".drafts__row").count(), 1);
  await page.locator(".drafts__row button", { hasText: "Bỏ nháp" }).click();
  await page.getByText("Chưa có nháp").waitFor();
  assert.equal(await page.textContent("#record-unsaved"), "");

  // A project opens the same tabs with its own fields (sector, type, SEO title) and its sector's frame.
  await page.locator('.group[data-group="projects"] .row', { hasText: "Căn hộ gỗ sồi ấm" }).click();
  await page.waitForFunction(() => document.querySelector("#record-name").textContent === "Căn hộ gỗ sồi ấm");
  await page.locator(".dv-tab", { hasText: "Thuộc tính" }).first().click();
  await tabs("Thông tin").click();
  await page.locator('[data-field="sector"] select').waitFor();
  assert.deepEqual(await page.locator('[data-field="type"] option').allTextContents(), ["Chọn loại", "Nhà phố", "Căn hộ", "Homestay"]);
  await settle();
  await shot(page, "12-cong-trinh");

  // cms-dock R1 to R4 (I1): pin a workspace tab, edge panels stay out of the workspace, move between edges as icon or text
  // tabs, open and collapse by click, collapse under 170px, then undo every layout step.
  await page.click("#panels");
  await panelItem(page, "Bố cục mặc định").click();
  await page.waitForTimeout(600);
  assert.deepEqual(await layoutOf(page), DEFAULT_LAYOUT);
  await page.locator(".dock-account").click();
  await page.locator(".panel--accounts").waitFor();
  await page.locator(".dv-tab", { hasText: "Tài khoản" }).click({ button: "right" });
  await page.locator(".dock-menu button", { hasText: "Ghim tab" }).click();
  await page.waitForTimeout(600);
  assert.ok((await layoutOf(page)).includes("ws: Tài khoản*,Xem trước"), "the pinned tab leads the workspace group");
  // An edge tab has no pin, only Đóng tab.
  await edgeTab(page, "Media").click({ button: "right" });
  assert.deepEqual(await page.locator(".dock-menu button").allTextContents(), ["Đóng tab"]);
  await page.keyboard.press("Escape");
  const workspace = await page.locator('.dv-groupview[data-edge=""]').first().boundingBox();
  await drag(page, edgeTab(page, "Media"), { x: workspace.x + workspace.width / 2, y: workspace.y + workspace.height / 2 });
  assert.ok((await layoutOf(page)).includes("left: Nội dung,Media"), "Media cannot drop into the workspace");
  await drag(page, page.locator(".dv-tab", { hasText: "Xem trước" }), { x: 1418, y: 300 });
  assert.ok((await layoutOf(page)).includes("right: Thuộc tính,Nháp"), "a workspace tab cannot drop into an edge");
  // Shift-drag would make a floating group over the workspace; floating groups are off.
  await page.keyboard.down("Shift");
  await drag(page, edgeTab(page, "Media"), { x: workspace.x + workspace.width / 2, y: workspace.y + workspace.height / 2 });
  await page.keyboard.up("Shift");
  assert.equal(await page.locator(".dv-groupview").evaluateAll((nodes) => nodes.filter((node) => node.closest(".dv-resize-container")).length), 0, "no floating group");
  assert.ok((await layoutOf(page)).includes("left: Nội dung,Media"), "Shift-drag keeps Media on its edge");
  const strip = await edgeTab(page, "Trạng thái").boundingBox();
  await drag(page, edgeTab(page, "Media"), { x: strip.x + 8, y: strip.y + strip.height / 2 });
  assert.ok((await layoutOf(page)).includes("left: Nội dung"), "Media left the left edge");
  assert.match((await layoutOf(page)).find((line) => line.startsWith("bottom")), /Media/);
  const shown = (name, part) => edgeTab(page, name).first().locator(part).evaluate((node) => getComputedStyle(node).display !== "none");
  assert.deepEqual([await shown("Media", ".dv-default-tab-content"), await shown("Media", ".dock-tab-icon")], [true, false], "a bottom tab is text");
  assert.deepEqual([await shown("Nội dung", ".dv-default-tab-content"), await shown("Nội dung", ".dock-tab-icon")], [false, true], "a side tab is an icon");
  // Clicking the open tab collapses the edge, clicking it again opens it and pushes the workspace back.
  await edgeTab(page, "Nội dung").click();
  await page.waitForTimeout(300);
  assert.ok((await layoutOf(page)).includes("left[thu]: Nội dung"));
  await edgeTab(page, "Nội dung").click();
  await page.waitForTimeout(300);
  assert.equal(await edgeSize(page, "left"), 280);
  // R3 Gherkin: dragged to 150px the left edge collapses; reopened it is 280px again.
  await page.mouse.move(281, 450);
  await page.mouse.down();
  await page.mouse.move(150, 450, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.ok((await layoutOf(page)).includes("left[thu]: Nội dung"), "under 170px the edge collapses");
  await edgeTab(page, "Nội dung").click();
  await page.waitForTimeout(300);
  assert.equal(await edgeSize(page, "left"), 280);
  await shot(page, "13-mep");
  // Each step back is one layout change; the walk stops at the default layout this section started from.
  for (let step = 0; step < 25 && JSON.stringify(await layoutOf(page)) !== JSON.stringify(DEFAULT_LAYOUT); step += 1) {
    await page.keyboard.press("Control+Alt+z");
    await page.waitForTimeout(300);
  }
  assert.deepEqual(await layoutOf(page), DEFAULT_LAYOUT, "undo returns to the default layout");
  // Enter on a focused edge tab opens and collapses the edge like a click.
  await edgeTab(page, "Nhật ký").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  assert.match((await layoutOf(page)).find((line) => line.startsWith("bottom")), /^bottom: /, "Enter opens the bottom edge");
  // A low window keeps the workspace at least 200px high: the open bottom edge collapses.
  await page.setViewportSize({ width: 1440, height: 400 });
  await page.waitForTimeout(600);
  assert.ok(await page.locator('.dv-groupview[data-edge=""]').first().evaluate((node) => node.getBoundingClientRect().height >= 199), "the workspace keeps 200px");
  assert.match((await layoutOf(page)).find((line) => line.startsWith("bottom")), /^bottom\[thu\]/);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);
  await edgeTab(page, "Nhật ký").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  assert.match((await layoutOf(page)).find((line) => line.startsWith("bottom")), /^bottom\[thu\]/, "Enter on the open tab collapses it");
  await page.context().close();

  // R3 Gherkin: a 768px window starts with both side edges collapsed; opening the left then the right one collapses the left.
  page = await open({ width: 768, height: 1024 });
  await page.locator(".dv-groupview[data-edge]").first().waitFor();
  await page.waitForTimeout(600);
  assert.deepEqual(await layoutOf(page), ["bottom[thu]: Còn thiếu,Trạng thái,Nhật ký,Thùng rác", "left[thu]: Nội dung,Media", "right[thu]: Thuộc tính,Nháp", "ws: Xem trước"]);
  await shot(page, "14-768");
  await edgeTab(page, "Nội dung").click();
  await page.waitForTimeout(300);
  await edgeTab(page, "Thuộc tính").click();
  await page.waitForTimeout(300);
  const narrow = await layoutOf(page);
  assert.ok(narrow.includes("left[thu]: Nội dung,Media") && narrow.includes("right: Thuộc tính,Nháp"), "the left edge gave way");
  assert.ok(await page.locator('.dv-groupview[data-edge=""]').first().evaluate((node) => node.getBoundingClientRect().right <= document.querySelector(".dv-grid-view").getBoundingClientRect().right + 1), "the workspace is not cut");
  await shot(page, "15-768-mo-phai");
  // Shrinking back to a narrower window collapses open edges until the workspace fits.
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(400);
  await edgeTab(page, "Nội dung").click();
  await page.waitForTimeout(300);
  assert.ok((await layoutOf(page)).includes("left: Nội dung,Media"));
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(600);
  assert.ok(await page.locator('.dv-groupview[data-edge=""]').first().evaluate((node) => node.getBoundingClientRect().right <= document.querySelector(".dv-grid-view").getBoundingClientRect().right + 1), "the workspace fits after the window shrinks");
  assert.ok((await layoutOf(page)).includes("right[thu]: Thuộc tính,Nháp"), "the right edge gave way first");
  // A saved layout naming an inherited property as a panel id falls back to the default instead of breaking the dock.
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("tt-cms-layout"));
    saved.panels.constructor = { id: "constructor", contentComponent: "constructor", title: "x" };
    saved.edgeGroups.left.group.views.push("constructor");
    localStorage.setItem("tt-cms-layout", JSON.stringify(saved));
  });
  await page.reload();
  await page.locator(".dv-groupview[data-edge]").first().waitFor();
  await page.waitForTimeout(600);
  assert.deepEqual(await layoutOf(page), ["bottom[thu]: Còn thiếu,Trạng thái,Nhật ký,Thùng rác", "left[thu]: Nội dung,Media", "right[thu]: Thuộc tính,Nháp", "ws: Xem trước"]);
  // A layout saved by the editor before the edge groups falls back to the default.
  await page.evaluate(() => localStorage.setItem("tt-cms-layout", JSON.stringify({ grid: { root: { type: "branch", data: [] }, width: 768, height: 900, orientation: "HORIZONTAL" }, panels: { content: { id: "content", contentComponent: "content", title: "Nội dung" } } })));
  await page.reload();
  await page.locator(".dv-groupview[data-edge]").first().waitFor();
  await page.waitForTimeout(600);
  assert.ok((await layoutOf(page)).includes("left[thu]: Nội dung,Media"));
  await page.context().close();

  // (b) Staff: the panel menu has no accounts entry and the account button opens nothing.
  page = await open({ routes: { whoami: (route) => route.fulfill({ json: { email: "staff@example.com", role: "staff", stagingOrigin: null } }) } });
  await page.locator(".group .row").first().waitFor();
  await page.click("#panels");
  // Nothing to undo yet, so the menu has no layout undo or redo (cms-layout R10); (g) sees them come.
  assert.deepEqual(await page.getByRole("menuitem").allTextContents(),
    ["Nội dung", "Xem trước", "Thuộc tính", "Media", "Nháp", "Còn thiếu", "Trạng thái", "Nhật ký", "Thùng rác", "Bố cục mặc định"]);
  await page.keyboard.press("Escape");
  await page.locator(".dock-account").click();
  await page.waitForTimeout(300);
  assert.deepEqual((await layoutOf(page)).find((line) => line.startsWith("ws")), "ws: Xem trước");
  await page.context().close();

  // (E12 carry-over) A group loads its next page when the end of the list scrolls into view.
  const first = async (route) => {
    const url = new URL(route.request().url());
    const more = Boolean(url.searchParams.get("cursor"));
    url.searchParams.delete("cursor");
    const real = await (await route.fetch({ url: url.href })).json();
    if (url.searchParams.get("type") !== "news") return route.fulfill({ json: real });
    const items = Array.from({ length: more ? 5 : 100 }, (_, index) => ({ ...real.items[index % real.items.length], id: `${real.items[index % real.items.length].id}-${more ? "b" : "a"}${index}` }));
    return route.fulfill({ json: { items, next: more ? null : "2026-01-01T00:00:00.000Z|zzz" } });
  };
  page = await open({ routes: { list: first } });
  const newsRows = page.locator('.group[data-group="news"] .row');
  await newsRows.first().waitFor();
  assert.equal(await newsRows.count(), 100);
  // Another group's list can answer later and redraw the panel, which replaces the sentinel: scroll whichever one is current.
  await page.waitForFunction(() => {
    globalThis.document.querySelector(".rows__more")?.scrollIntoView({ block: "center" });
    return globalThis.document.querySelectorAll('.group[data-group="news"] .row').length === 105;
  }, null, { polling: 200 });
  await page.context().close();

  // A locked account (403) and an expired Access session (HTML instead of JSON) see one sentence and no panel.
  page = await open({ routes: { whoami: (route) => route.fulfill({ status: 403, json: { error: "Forbidden" } }) } });
  await page.getByText("Tài khoản của bạn chưa được mở trong CMS.").waitFor();
  assert.equal(await page.locator(".dock").isVisible(), false);
  await page.context().close();
  page = await open({ routes: { list: (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html>login</html>" }) } });
  await page.getByText("Phiên đăng nhập hết hạn. Tải lại trang.").waitFor();
  await page.context().close();

  // (e) Only a PC opens the editor: a touch-first device (phone or tablet, any orientation, keyboard or not) or a window under
  // 600px gets the note; a low-resolution PC screen stays allowed.
  const note = "CMS chỉ dùng trên máy tính. Hãy mở lại bằng PC.";
  for (const [label, size, blocked] of [
    ["phone portrait", { width: 390, height: 844, touch: true }, true],
    ["phone landscape", { width: 844, height: 390, touch: true }, true],
    ["tablet portrait", { width: 768, height: 1024, touch: true, mobile: false }, true],
    ["tablet landscape", { width: 1366, height: 1024, touch: true, mobile: false }, true],
    ["PC window 599px", { width: 599, height: 900, screen: { width: 1920, height: 1080 } }, true],
    ["PC window 600px", { width: 600, height: 900, screen: { width: 1920, height: 1080 } }, false],
    ["low-resolution PC screen", { width: 1024, height: 500, screen: { width: 1024, height: 576 } }, false],
    ["PC window 768px", { width: 768, height: 900, screen: { width: 1920, height: 1080 } }, false],
  ]) {
    page = await open(size);
    assert.equal(await page.getByText(note).isVisible(), blocked, label);
    assert.equal(await page.locator(".dock").isVisible(), !blocked, label);
    await shot(page, `${blocked ? "chan" : "pc"}-${label.replace(/\W+/g, "-")}`);
    await page.context().close();
  }

  // (f) R10 theme pill: system follows the OS, a choice survives a reload and re-colours the dock, the preview stays the public site.
  page = await open({ colorScheme: "dark" });
  await page.locator('.group[data-group="projects"] .row').first().waitFor();
  const scheme = () => page.evaluate(() => ({
    pref: document.documentElement.dataset.theme,
    pressed: [...globalThis.document.querySelectorAll(".topbar [type=radio]")].filter((b) => b.checked).map((b) => b.value),
    dock: [...document.querySelector(".dock").querySelectorAll("[class*=dockview-theme]")].map((n) => n.className.match(/dockview-theme-\w+/)[0])[0],
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  assert.deepEqual(await page.locator(".topbar [type=radio]").evaluateAll((all) => all.map((b) => [b.value, b.ariaLabel, b.parentElement.textContent.trim()])),
    [["light", "Giao diện sáng", ""], ["dark", "Giao diện tối", ""], ["system", "Theo hệ thống", ""]]);
  let now = await scheme();
  assert.deepEqual([now.pref, now.pressed, now.dock], ["system", ["system"], "dockview-theme-dark"]);
  await shot(page, "theme-1-he-thong-toi");
  await page.click('.topbar [value="light"]');
  now = await scheme();
  assert.deepEqual([now.pref, now.pressed, now.dock], ["light", ["light"], "dockview-theme-light"]);
  assert.notEqual(now.bg, "rgb(25, 25, 25)");
  await shot(page, "theme-2-sang");
  await page.reload();
  await page.locator('.group[data-group="projects"] .row').first().waitFor();
  now = await scheme();
  assert.deepEqual([now.pref, now.pressed, now.dock], ["light", ["light"], "dockview-theme-light"]);
  await page.click('.topbar [value="dark"]');
  now = await scheme();
  assert.deepEqual([now.pref, now.dock, now.bg], ["dark", "dockview-theme-dark", "rgb(25, 25, 25)"]);
  await shot(page, "theme-3-toi");
  await page.click('.topbar [value="system"]');
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(() => document.querySelector(".dockview-theme-light"));
  now = await scheme();
  assert.deepEqual([now.pref, now.dock], ["system", "dockview-theme-light"]);
  assert.equal(await page.evaluate(() => localStorage.getItem("tt-cms-theme")), "system");
  // By keyboard the group is one Tab stop, after the Bảng menu; the arrows choose, round and round.
  const at = (name) => page.getByRole("radio", { name }).evaluate((node) => node === globalThis.document.activeElement);
  await page.locator("#panels").focus();
  await page.keyboard.press("Tab");
  assert.equal(await at("Theo hệ thống"), true, "Tab goes to the chosen theme");
  await page.keyboard.press("ArrowRight");
  assert.deepEqual([await at("Giao diện sáng"), (await scheme()).pref], [true, "light"]);
  await page.keyboard.press("ArrowRight");
  assert.deepEqual([await at("Giao diện tối"), (await scheme()).pref, (await scheme()).pressed], [true, "dark", ["dark"]]);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.locator("#panels").evaluate((node) => node === globalThis.document.activeElement), true, "Shift+Tab leaves the group");
  await page.context().close();

  // (g) The React frame (R1, R8). One News post open; `loads` counts the preview iframe loads, which may not rise.
  page = await open();
  await page.locator("#record-name").filter({ hasNotText: "Đang tải" }).waitFor();
  let loads = 0;
  page.on("request", (request) => { if (request.url().includes("/admin/preview.html")) loads += 1; });
  const preview = page.frameLocator(".preview__frame");
  const overlay = () => page.waitForFunction(() => globalThis.document.querySelector(".preview__frame")?.contentWindow?.TTOverlay);
  const news = page.locator('.group[data-group="news"] .row').nth(2);
  await news.click();
  await preview.locator("h1").first().waitFor();
  await overlay();
  assert.equal(loads, 1, `opening a record loads the preview once, not ${loads} times`);
  const title = page.locator('[data-field="title"] input').first();
  loads = 0;
  await title.evaluate((input) => {
    for (const letter of "0123456789") {
      input.value += letter;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await preview.locator("h1", { hasText: "0123456789" }).waitFor();
  assert.equal(loads, 1, `ten fast letters load the preview once, not ${loads} times`);
  loads = 0;
  await page.locator(".preview__bar .seg", { hasText: "English" }).click();
  await preview.locator("html[lang=en]").waitFor();
  await page.locator(".preview__bar .seg", { hasText: "Tiếng Việt" }).click();
  await preview.locator("h1", { hasText: "0123456789" }).waitFor();
  assert.equal(loads, 2, `VI/EN loads the preview once per switch, not ${loads} times for two`);

  // Collapsing an edge keeps the preview; a layout undo loads it once and gives every panel its own element back.
  await page.evaluate(() => { globalThis.__panels = [...globalThis.document.querySelectorAll(".panel")]; });
  loads = 0;
  await edgeTab(page, "Nội dung").click();
  await page.click("#panels");
  await panelItem(page, "Hoàn tác bố cục").waitFor();
  await page.keyboard.press("Escape");
  assert.ok((await layoutOf(page)).includes("left[thu]: Nội dung,Media"));
  assert.equal(loads, 0, "collapsing an edge does not load the preview");
  await page.keyboard.press("Control+Alt+z");
  await page.locator(".panel--content .row").first().waitFor();
  await overlay();
  assert.equal(loads, 1, `a layout undo loads the preview once, not ${loads} times`);
  assert.ok(await page.evaluate(() => globalThis.__panels.length >= 3 && globalThis.__panels.every((node) => node.isConnected && globalThis.document.querySelector(`.${node.classList[1]}`) === node)), "the panels are the same elements after a layout undo");

  // Lưu waits while a save is out, also when the author keeps typing.
  let answer;
  await page.route("**/api/admin/save", (route) => { answer = () => route.fulfill({ status: 503, json: {} }); });
  await page.click("#save");
  await page.locator("#save[aria-disabled]").waitFor();
  await title.fill("Gõ khi đang lưu");
  assert.equal(await page.locator("#save").isDisabled(), true, "Lưu stays disabled until the save is back");
  answer();
  await page.locator("#toast", { hasText: "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau." }).waitFor();
  await page.locator("#save:enabled:not([aria-disabled])").waitFor();
  await page.unroute("**/api/admin/save");

  // Ctrl+S is the Lưu button, from a field and from inside the preview; while a save is out or a dialog is open it sends nothing.
  await preview.locator("h1", { hasText: "Gõ khi đang lưu" }).waitFor();
  await overlay();
  let sent = 0;
  let release;
  let held;
  await page.route("**/api/admin/save", async (route) => {
    sent += 1;
    await held;
    return route.fulfill({ status: 503, json: {} });
  });
  for (const place of [title, preview.locator("h1").first()]) {
    held = new Promise((resolve) => { release = resolve; });
    await place.click();
    await page.keyboard.press("Control+s");
    await page.locator("#save[aria-disabled]").waitFor();
    await page.keyboard.press("Control+s");
    release();
    await page.locator("#save:enabled:not([aria-disabled])").waitFor();
  }
  assert.equal(sent, 2, "one save for each place");
  await page.locator('.group[data-group="news"] .group__create').click();
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Control+s");
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  assert.equal(sent, 2, "no save behind a dialog");
  await page.unroute("**/api/admin/save");

  // Someone else saved first: Esc puts the dialog away and keeps the draft, the next edit asks again, and a second conflict asks
  // once more without an empty toast.
  const theirs = { version: 99, data: {}, updatedBy: "khac@example.com", updatedAt: "2026-12-25T01:00:00.000Z" };
  await page.route("**/api/admin/save", (route) => route.fulfill({ status: 409, json: { error: "version", current: theirs } }));
  const asked = page.locator("dialog.conflict[open]");
  await page.click("#save");
  await asked.waitFor();
  await page.keyboard.press("Escape");
  await asked.waitFor({ state: "detached" });
  assert.equal(await title.inputValue(), "Gõ khi đang lưu");
  await title.fill("Gõ sau khi đóng");
  await asked.waitFor();
  await page.locator("#toast").waitFor({ state: "hidden" });
  await asked.locator("button", { hasText: "Giữ bản của tôi" }).click();
  await asked.locator("button", { hasText: "Lấy bản mới" }).waitFor();
  assert.equal(await page.locator("#toast").isVisible(), false, "a second conflict shows no toast");
  // The real server: version 99 is not its own, so it asks once more, then takes the text.
  await page.unroute("**/api/admin/save");
  await asked.locator("p", { hasText: "khac@example.com" }).waitFor();
  await asked.locator("button", { hasText: "Giữ bản của tôi" }).click();
  await asked.locator("p").filter({ hasNotText: "khac@example.com" }).waitFor();
  await asked.locator("button", { hasText: "Giữ bản của tôi" }).click();
  await page.locator("#save:disabled").waitFor();
  await page.waitForFunction(() => globalThis.document.querySelector("#record-unsaved").textContent === "");
  await title.fill("Gõ sau khi lưu");

  // Esc and a click outside close the Bảng menu.
  for (const close of [() => page.keyboard.press("Escape"), () => page.locator(".topbar__brand").click()]) {
    await page.click("#panels");
    await page.locator(".ui-menu:popover-open").waitFor();
    await close();
    await page.locator(".ui-menu").waitFor({ state: "detached" });
  }

  // The same record in a second tab: its draft shows here, and its edits are not this tab's history.
  const second = await page.context().newPage();
  await second.goto(`${baseUrl}/`);
  await second.locator("#record-unsaved", { hasText: "Chưa lưu" }).waitFor();
  await second.locator('[data-field="title"] input').first().fill("Sửa ở tab kia");
  await page.waitForFunction(() => globalThis.document.querySelector("#record-name").textContent === "Sửa ở tab kia");
  assert.equal(await title.inputValue(), "Sửa ở tab kia");
  assert.equal(await page.locator("#undo").isDisabled(), true);
  await second.close();
  await page.bringToFront();

  // Esc closes one thing at a time: the dialog or the Bảng menu (a dialog closes an open menu), then the row menu, then the tab menu.
  await edgeTab(page, "Media").dispatchEvent("contextmenu", { clientX: 300, clientY: 300 });
  await news.focus();
  await page.keyboard.press("Shift+F10");
  await page.locator(".ctx-menu:not([hidden])").waitFor();
  const stack = ["dialog[open]", ".ui-menu:popover-open", ".ctx-menu:not([hidden])", ".dock-menu:not([hidden])"];
  const floating = () => page.evaluate((all) => all.filter((selector) => globalThis.document.querySelector(selector)), stack);
  await page.locator('.group[data-group="news"] .group__create').dispatchEvent("click");
  assert.deepEqual(await floating(), stack.toSpliced(1, 1));
  await page.keyboard.press("Escape");
  await page.locator("#panels").focus();
  await page.keyboard.press("Enter");
  await page.locator(".ui-menu:popover-open").waitFor();
  stack.shift();
  for (let left = stack.length; left > 0; left -= 1) {
    assert.deepEqual(await floating(), stack.slice(-left));
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(await floating(), []);

  // A key that belongs to the input method runs nothing; the same key afterwards does.
  await title.fill("Một thay đổi");
  await news.focus();
  await page.keyboard.press("Shift+F10");
  await page.locator(".ctx-menu:not([hidden])").waitFor();
  const keys = (isComposing) => page.evaluate((composing) => {
    for (const init of [{ key: "Escape" }, { key: "z", ctrlKey: true }]) globalThis.document.body.dispatchEvent(new globalThis.KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true, isComposing: composing }));
  }, isComposing);
  await keys(true);
  assert.deepEqual([await floating(), await page.textContent("#record-name")], [[".ctx-menu:not([hidden])"], "Một thay đổi"]);
  await keys(false);
  assert.deepEqual([await floating(), await page.textContent("#record-name")], [[], "Sửa ở tab kia"]);

  // A full browser storage says so and keeps the text on the page.
  await page.evaluate(() => {
    const write = globalThis.Storage.prototype.setItem;
    globalThis.Storage.prototype.setItem = function setItem(key, value) {
      if (key.startsWith("tt-cms-draft:")) throw new DOMException("full", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await title.fill("Bộ nhớ đầy");
  await page.locator("#toast", { hasText: "Bộ nhớ trình duyệt đầy, nháp chưa ghi được. Lưu bài sớm." }).waitFor();
  assert.equal(await page.textContent("#record-name"), "Bộ nhớ đầy");
  await page.context().close();

  // (h) The top bar stands still (cms-ui-system R11, cms-presence R3): a long name, the unsaved mark, a running save and a sentence in
  // the slot for "someone else is editing" move nothing. A narrow bar shows Hoàn tác and Lưu as icons that keep their names.
  page = await open();
  await page.locator('.group[data-group="news"] .row').nth(2).click();
  await page.locator("#record-name").filter({ hasNotText: /Trang chủ|Đang tải/ }).waitFor();
  const name = await page.textContent("#record-name");
  const bar = () => page.evaluate(() => {
    const all = globalThis.document.querySelector(".topbar");
    return { fits: all.scrollWidth <= all.clientWidth, parts: ["#undo", "#save", "#panels", "#presence", ".topbar [role=radiogroup]"].map((part) => {
      const { left, right } = globalThis.document.querySelector(part).getBoundingClientRect();
      return [part, left, right];
    }) };
  });
  await page.route("**/api/admin/save", () => {}); // a save that stays out
  const label = (button) => page.locator(`${button} .ui-btn__label`).isVisible();
  for (const [width, words] of [[1440, true], [1024, false]]) {
    await page.setViewportSize({ width, height: 768 });
    const still = await bar();
    assert.equal(still.fits, true, `${width}px`);
    assert.deepEqual([await label("#undo"), await label("#save"), await label("#panels")], [words, words, true], `${width}px`);
    await page.locator('[data-field="title"] input').first().fill("Một tên bài rất dài để thử thanh trên ".repeat(8));
    await page.evaluate(() => { globalThis.document.querySelector("#presence").textContent = "Bài này đã có bản lưu mới hơn. Đóng tab rồi mở lại để xem. ".repeat(4); });
    assert.deepEqual(await bar(), still, `${width}px, everything at once`);
    assert.equal(await page.locator("#record-unsaved").isVisible(), true);
    await page.keyboard.press("Control+s");
    await page.locator("#save[aria-disabled]").waitFor();
    assert.deepEqual(await bar(), still, `${width}px, saving`);
    if (words) {
      // A theme button is no text field: Ctrl+Z on it still undoes the content.
      await page.getByRole("radio", { name: "Theo hệ thống" }).focus();
      await page.keyboard.press("Control+z");
      assert.equal(await page.textContent("#record-name"), name);
      await page.reload();
      await page.locator("#record-name").filter({ hasText: name }).waitFor();
    }
  }
  assert.equal(await page.getByRole("button", { name: "Lưu", exact: true }).count(), 1);
  await page.locator("#save").hover();
  await page.locator("[role=tooltip]", { hasText: "LưuCtrl+S" }).waitFor();
  await page.context().close();

  assert.deepEqual(errors, []);
  console.log("[editor.e2e] PASS");
} finally {
  localWorker.stop();
  await browser.close();
}
