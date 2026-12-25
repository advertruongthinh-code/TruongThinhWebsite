import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { build } from "esbuild";

// Shared parts of the CMS (cms-ui-system R6, R8, R11, cms-layout R10) in a real browser, on a page that is never shipped (ui-kit/page.tsx).
// KIT_SHOTS=<folder> also writes screenshots of every part in both colour schemes.
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");

const bundle = async (options) => (await build({ bundle: true, write: false, charset: "utf8", logLevel: "error", ...options })).outputFiles[0].text;
const js = await bundle({ entryPoints: ["tests/admin/ui-kit/page.tsx"], format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' } });
const css = (await Promise.all(["editor", "page-editor"].map((name) => bundle({ entryPoints: [`src/admin/${name}.css`] })))).join("\n");
const page_css = `html, body { height: auto; overflow: auto; } main { display: grid; gap: 16px; padding: 20px; } h1 { margin: 0; font: var(--type-title); }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } #buttons { display: grid; gap: 10px; } #buttons > .line > .line { margin-right: 16px; }
  .slot { container-type: inline-size; } .props__tabs { position: static; margin: 0; } .theme-pill { margin: 0; } #dialog { width: 400px; height: 200px; } #scroller { height: 40px; overflow: auto; } #scroller > .ui-btn { display: flex; margin-top: 200px; } .card { width: 340px; padding: 12px; background: var(--card); }`;
const html = `<!doctype html><html lang="vi"><meta charset="utf-8"><title>UI kit</title><style>${css}\n${page_css}</style><body><div id="app"></div><iframe title="Khung" srcdoc="<p>khung</p>" width="200" height="60"></iframe><script>${js.replaceAll("</script", "<\\/script")}</script></body></html>`;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const errors = [];
async function open(colorScheme = "light") {
  const page = await browser.newPage({ viewport: { width: 1120, height: 900 }, colorScheme });
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.route("http://kit.test/", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await page.goto("http://kit.test/");
  await page.locator("#menu-button").waitFor();
  return page;
}

try {
  const page = await open();
  const menus = page.locator("[role=menu]");
  const closed = () => page.waitForFunction(() => !globalThis.document.querySelector("[role=menu]"));
  const item = (name) => page.getByRole("menuitem", { name, exact: true });
  const said = () => page.textContent("#log");
  const focused = () => page.evaluate(() => globalThis.document.activeElement.getAttribute("aria-label") ?? globalThis.document.activeElement.textContent.trim());
  const trigger = page.locator("#menu-button");

  // --- Menu from the keyboard: enters at the first item, arrows wrap over separators, Home, End, Esc gives the focus back.
  await trigger.focus();
  await page.keyboard.press("Enter");
  assert.equal(await item("Đóng tab").evaluate((node) => node === globalThis.document.activeElement), true, "a keyboard open enters the menu");
  assert.equal(await trigger.getAttribute("aria-expanded"), "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  assert.equal(await item("Làm mới").evaluate((node) => node === globalThis.document.activeElement), true, "a separator is no stop");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowDown");
  assert.equal(await item("Đóng tab").evaluate((node) => node === globalThis.document.activeElement), true, "ArrowDown wraps");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Home");
  assert.equal(await item("Đóng tab").evaluate((node) => node === globalThis.document.activeElement), true);

  // Submenu: ArrowRight enters, Esc and ArrowLeft leave one level, the parent stays.
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  assert.equal(await item("Trái").evaluate((node) => node === globalThis.document.activeElement), true, "ArrowRight enters the submenu");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  assert.equal(await menus.count(), 3);
  assert.equal(await item("Group 2").evaluate((node) => node === globalThis.document.activeElement), true, "Enter enters a submenu of a submenu");
  await page.keyboard.press("Escape");
  assert.deepEqual([await menus.count(), await item("Group khác").evaluate((node) => node === globalThis.document.activeElement)], [2, true], "Esc closes one level");
  await page.keyboard.press("ArrowLeft");
  assert.deepEqual([await menus.count(), await item("Chuyển tới").evaluate((node) => node === globalThis.document.activeElement)], [1, true]);
  await page.keyboard.press("Escape");
  await closed();
  assert.equal(await focused(), "Bảng", "Esc gives the focus back to the button");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");

  // Letters and shortcuts run their item; a letter opens its submenu; choosing inside a submenu closes everything.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("l");
  await closed();
  assert.deepEqual([await said(), await focused()], ["Làm mới", "Bảng"]);
  await page.keyboard.press("Enter");
  // An input method changes `key`; the place of the key stays.
  await page.evaluate(() => globalThis.document.activeElement.dispatchEvent(new globalThis.KeyboardEvent("keydown", { key: "đ", code: "KeyW", ctrlKey: true, bubbles: true, cancelable: true })));
  await closed();
  assert.equal(await said(), "Đóng tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("n");
  assert.equal(await item("Nhóm mới").evaluate((node) => node === globalThis.document.activeElement), true, "N opens and enters its submenu");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await closed();
  assert.deepEqual([await said(), await focused()], ["Tin tức", "Bảng"]);
  // Tab leaves the menu and goes on from the button.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await closed();
  assert.equal(await focused(), "Thêm thao tác");

  // --- Menu from the pointer: opens without a ring, a second press closes it, a press outside closes it, hover opens a submenu.
  await trigger.click();
  assert.equal(await menus.first().evaluate((node) => node === globalThis.document.activeElement), true, "a pointer open marks no item");
  await trigger.click();
  await closed();
  await trigger.click();
  await item("Chuyển tới").hover();
  await item("Phải").waitFor();
  // The pointer cuts across the item below on its way into the submenu.
  const from = await item("Thêm vào nhóm tab").boundingBox();
  await item("Phải").hover();
  assert.equal(await menus.count(), 2);
  await item("Phải").click();
  await closed();
  assert.equal(await said(), "Phải");
  await trigger.click();
  await item("Chuyển tới").hover();
  await item("Phải").waitFor();
  await page.mouse.move(from.x + 20, from.y + 8);
  await item("Nhóm mới").waitFor();
  assert.equal(await item("Phải").count(), 0, "another item takes the submenu away");
  await page.mouse.click(1100, 20);
  await closed(); // a press outside closes the whole menu
  await trigger.click();
  await page.locator("iframe").click();
  await closed();

  // --- Context menu: at the pointer, inside the window at its corner, and with the event that comes before the release (macOS, Linux).
  const row = page.locator("#row");
  await row.click({ button: "right", position: { x: 30, y: 10 } });
  const at = await row.boundingBox();
  const box = await menus.boundingBox();
  assert.deepEqual([Math.round(box.x - at.x), Math.round(box.y - at.y)], [30, 10]);
  await page.keyboard.press("Escape");
  await closed();
  await row.hover();
  await page.mouse.down();
  await row.evaluate((node) => node.dispatchEvent(new globalThis.MouseEvent("contextmenu", { clientX: 1115, clientY: 895, buttons: 1, bubbles: true, cancelable: true })));
  await page.mouse.up();
  await menus.waitFor();
  await page.waitForFunction(() => globalThis.document.querySelector("[role=menu]").matches(":popover-open"));
  const corner = await menus.boundingBox();
  assert.ok(corner.x + corner.width <= 1112 && corner.y + corner.height <= 892, `the menu stays inside the window: ${JSON.stringify(corner)}`);
  await page.keyboard.press("Escape");
  await closed();

  // --- Button: the name stays when the text goes; a running button does nothing and keeps its width.
  const narrow = page.locator("#narrow button");
  assert.equal(await narrow.locator(".ui-btn__label").isVisible(), false);
  assert.equal(await page.locator("#wide .ui-btn__label").isVisible(), true);
  assert.equal(await page.locator("#narrow").getByRole("button", { name: "Phát hành" }).count(), 1);
  const square = await narrow.boundingBox();
  assert.equal(square.width, square.height);
  const unnamed = await page.locator("button").evaluateAll((all) => all.filter((node) => !(node.ariaLabel || node.textContent.trim())).length);
  assert.equal(unnamed, 0);
  await page.locator("#states [aria-busy]").first().click({ force: true });
  assert.notEqual(await said(), "busy");
  const width = (selector) => page.locator(selector).evaluate((node) => node.getBoundingClientRect().width);
  assert.equal(await width("#states [aria-busy].ui-btn--primary"), await width("#states :disabled.ui-btn--primary"));

  // --- Tooltip: after its delay, on hover and keyboard focus; Esc closes it and nothing below; the pointer may move onto it.
  const tip = page.locator("[role=tooltip]");
  await page.mouse.move(1100, 20);
  await narrow.hover();
  assert.equal(await tip.isVisible(), false, "not at once");
  await tip.waitFor();
  assert.equal(await tip.textContent(), "Phát hành");
  await tip.hover();
  await page.waitForFunction(() => new Promise((done) => { setTimeout(() => done(true), 300); }));
  assert.equal(await tip.isVisible(), true, "the pointer may rest on the tooltip");
  await page.mouse.move(1100, 20);
  await tip.waitFor({ state: "hidden" });
  await narrow.hover();
  await tip.waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await tip.isVisible(), false);
  await page.mouse.move(1100, 20);
  await narrow.focus();
  await page.keyboard.press("Shift+Tab");
  await tip.waitFor();
  assert.equal(await tip.textContent(), "Lưu bàiCtrl+S", "a wide button shows its shortcut");
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => globalThis.document.querySelector("[role=tooltip]").textContent === "Phát hành");
  await page.keyboard.press("Tab");
  await tip.waitFor({ state: "hidden" }); // the text button already says it
  await page.waitForFunction(() => new Promise((done) => { setTimeout(() => done(true), 700); }));
  assert.equal(await tip.isVisible(), false, "no tooltip that repeats the text on the button");
  // The help icon: hidden until its row has the focus or the pointer; Enter and a press answer at once.
  const help = page.locator(".ui-help");
  assert.equal(await help.evaluate((node) => globalThis.getComputedStyle(node).opacity), "0");
  await help.focus();
  await page.keyboard.press("Enter");
  await tip.waitFor();
  assert.match(await tip.textContent(), /^Tên định danh nằm trong/);
  assert.match(await help.evaluate((node) => globalThis.document.getElementById(node.getAttribute("aria-describedby")).textContent), /^Tên định danh nằm trong/);
  await page.keyboard.press("Escape");
  await help.click();
  await tip.waitFor();
  await page.close();

  // --- One page per case, so that a failure hides no other.
  const failures = [];
  const check = async (name, run) => {
    const fresh = await open();
    const at = (label) => fresh.getByRole("menuitem", { name: label, exact: true });
    const inside = (label) => at(label).evaluate((node) => node === globalThis.document.activeElement);
    const pause = (ms) => fresh.waitForFunction((wait) => new Promise((done) => { setTimeout(() => done(true), wait); }), ms);
    try {
      await run({ page: fresh, at, inside, pause, menus: fresh.locator("[role=menu]"), tip: fresh.locator("[role=tooltip]"), button: fresh.locator("#menu-button") });
    } catch (error) {
      failures.push(`${name}: ${error.message.split("\n")[0]}`);
    }
    await fresh.close();
  };
  for (const key of ["ArrowRight", "Enter", "n"]) {
    await check(`a submenu opened by hover is entered with ${key}`, async ({ page, at, inside, button }) => {
      await button.click();
      await at("Thêm vào nhóm tab").hover();
      await at("Nhóm mới").waitFor();
      await page.keyboard.press(key);
      assert.equal(await inside("Nhóm mới"), true);
    });
  }
  await check("Esc closes a submenu opened by hover, then the menu", async ({ page, at, inside, menus, button }) => {
    await button.click();
    await at("Chuyển tới").hover();
    await at("Trái").waitFor();
    await page.keyboard.press("Escape");
    await at("Trái").waitFor({ state: "detached" });
    assert.deepEqual([await menus.count(), await inside("Chuyển tới")], [1, true]);
    await page.keyboard.press("Escape");
    await menus.waitFor({ state: "detached" });
  });
  await check("the pointer may rest on a tooltip over a modal dialog, and leaving it hides it", async ({ page, tip, pause }) => {
    await page.locator("#dialog").evaluate((node) => node.showModal());
    await page.locator("#dialog button").hover();
    await tip.waitFor();
    const box = await tip.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await pause(400);
    assert.equal(await tip.isVisible(), true);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 40, { steps: 4 });
    await tip.waitFor({ state: "hidden", timeout: 2000 });
  });
  await check("a button that the focus scrolls into view gets its tooltip", async ({ page, tip }) => {
    await page.locator("#before").focus();
    await page.keyboard.press("Tab");
    await tip.waitFor({ timeout: 3000 });
    assert.equal(await tip.textContent(), "Ở dưới");
    assert.ok(await page.locator("#scroller").evaluate((node) => node.scrollTop) > 0);
    await page.locator("#scroller").evaluate((node) => node.scrollTo(0, 0));
    await tip.waitFor({ state: "hidden", timeout: 2000 });
  });
  await check("Esc closes a tooltip and leaves the open menu below it", async ({ page, menus, tip, button }) => {
    await button.click();
    await page.locator("#narrow button").hover();
    await tip.waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual([await tip.isVisible(), await menus.count()], [false, 1]);
    await page.keyboard.press("Escape");
    await menus.waitFor({ state: "detached", timeout: 2000 });
  });
  await check("forced colours show what is selected and the separators", async ({ page, pause, button }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await pause(200); // the ground of a button fades
    // The browser reports the author's ground, not the forced one it paints: only a system colour is painted as written.
    const same = await page.evaluate((selectors) => {
      const { document, getComputedStyle } = globalThis;
      const probe = document.body.appendChild(document.createElement("i"));
      probe.style.backgroundColor = "Highlight";
      const highlight = getComputedStyle(probe).backgroundColor;
      return selectors.filter((selector) => getComputedStyle(document.querySelector(selector)).backgroundColor !== highlight);
    }, [".seg[aria-pressed=true]", ".theme-pill [aria-pressed=true]", ".props__tabs [aria-selected=true]", ".row[aria-current=true]", ".ui-btn[aria-pressed=true]", ".dv-active-tab"]);
    await button.click();
    if (await page.locator("[role=menu] hr").first().evaluate((node) => globalThis.getComputedStyle(node).borderTopStyle) !== "solid") same.push("hr");
    assert.deepEqual(same, [], `look the same: ${same.join(", ")}`);
  });
  await check("holding Enter on the button only opens the menu", async ({ page, menus, button }) => {
    await button.focus();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter"); // a second down without an up is a repeat
    assert.deepEqual([await menus.count(), await page.textContent("#log")], [1, ""]);
    await page.keyboard.up("Enter");
  });
  await check("a running menu button opens nothing", async ({ page, menus }) => {
    await page.locator("#busy-menu").focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await menus.count(), 0);
  });
  await check("Enter works after a press on the open button that ends elsewhere", async ({ page, menus, button }) => {
    await button.click();
    const box = await button.boundingBox();
    await page.mouse.move(box.x + 10, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(1100, 20);
    await page.mouse.up();
    await page.keyboard.press("Escape");
    await menus.waitFor({ state: "detached" });
    await button.focus();
    await page.keyboard.press("Enter");
    assert.equal(await menus.count(), 1);
  });
  await check("a label that is cut has its full text as title", async ({ page, at }) => {
    await page.locator("#long-menu").click();
    const long = page.getByRole("menuitem").first();
    await long.hover();
    assert.match(await long.getAttribute("title") ?? "", /^Chuyển sang nhóm tab.*đang làm dở$/);
    await at("Ngắn").hover();
    assert.equal(await at("Ngắn").getAttribute("title") ?? "", "");
  });
  assert.deepEqual(failures, []);

  if (process.env.KIT_SHOTS) {
    for (const scheme of ["light", "dark"]) {
      const kit = await open(scheme);
      const shot = (name) => kit.screenshot({ path: path.join(process.env.KIT_SHOTS, `kit-${name}-${scheme}.png`) });
      await shot("nghi");
      await kit.locator("#menu-button").focus();
      await kit.keyboard.press("Enter");
      await kit.keyboard.press("End");
      await kit.keyboard.press("ArrowRight");
      await kit.waitForTimeout(200);
      await shot("menu-phim");
      await kit.keyboard.press("Escape");
      await kit.keyboard.press("Escape");
      await kit.locator("#row").click({ button: "right" });
      await kit.getByRole("menuitem", { name: "Chuyển tới" }).hover();
      await kit.waitForTimeout(500);
      await shot("menu-chuot");
      await kit.keyboard.press("Escape");
      await kit.locator("#wide button").focus();
      await kit.keyboard.press("Tab");
      await kit.keyboard.press("Shift+Tab");
      await kit.waitForTimeout(800);
      await shot("tooltip-phim");
      await kit.locator(".ui-help").hover();
      await kit.waitForTimeout(800);
      await shot("giai-thich");
      await kit.locator("#buttons .ui-btn--danger").nth(2).hover();
      await kit.waitForTimeout(300);
      await shot("re-nut");
      await kit.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log("[ui-kit.e2e] PASS");
} finally {
  await browser.close();
}
