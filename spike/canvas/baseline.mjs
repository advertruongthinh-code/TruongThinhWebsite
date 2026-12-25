/* global document, window */
// Questions 3 and 4: preview iframe loads per action in today's editor, then the layout it saves, written to layout-v1.json.
//   node spike/canvas/baseline.mjs
import { writeFileSync } from "node:fs";
import { BASE, launch } from "./lib.mjs";
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
// A load = one document request made for the child frame (a rebuild sets src; moving the iframe in the DOM makes the browser load it again).
let loads = 0;
// /admin/preview.html answers with a redirect to /admin/preview/, so the second request of a load is not counted but reported.
let redirects = 0;
page.on("request", (request) => { if (request.resourceType() === "document" && request.frame() !== page.mainFrame()) request.redirectedFrom() ? (redirects += 1) : (loads += 1); });
await page.addInitScript(() => { window.loadEvents = 0; if (window === window.top) document.addEventListener("load", (event) => { if (event.target.matches?.(".preview__frame") && event.target.contentDocument?.querySelector("h1")) window.loadEvents += 1; }, true); });
const rows = [];
async function step(action, run, settle = 1500) {
  loads = redirects = 0;
  const events = await page.evaluate(() => window.loadEvents);
  await run();
  await page.waitForTimeout(settle);
  rows.push({ action, "iframe loads": loads, redirects, "load events": (await page.evaluate(() => window.loadEvents)) - events, "text still shown": await page.evaluate(() => { const frame = document.querySelector(".preview__frame"); return Boolean(frame?.isConnected && frame.contentDocument?.querySelector("h1")); }) });
}
const tab = (name) => page.locator(".dv-tab", { hasText: name }).first();
const edgeTab = (name) => page.locator(`.dv-tab:has(.dv-default-tab[title="${name}"])`).first();
async function drag(from, to) {
  const box = await from.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 30, { steps: 5 });
  await page.waitForTimeout(100);
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}
const layout = () => page.evaluate(() => [...document.querySelectorAll(".dv-groupview")].filter((g) => g.offsetParent).map((g) => `${g.dataset.edge || "ws"}${g.classList.contains("dv-edge-collapsed") ? "[thu]" : ""}: ${[...g.querySelectorAll(".dv-tab .dv-default-tab")].map((t) => t.title).join(",")}`).join(" | "));

await page.goto(`${BASE}/`);
await page.locator('.group[data-group="projects"] .row').first().waitFor();
await page.waitForTimeout(800);
await step("open a project", () => page.locator('.group[data-group="projects"] .row').first().click(), 2500);
await step("open a News post", () => page.locator('.group[data-group="news"] .row').first().click(), 2500);
const title = page.locator('[data-field="title"] input').first();
await step("type 10 letters, 40 ms apart", async () => { await title.focus(); await page.keyboard.type("mau go soi", { delay: 40 }); });
await step("type 5 letters, 500 ms apart", () => page.keyboard.type("abcde", { delay: 500 }));
await step("switch to English", () => page.locator(".preview__bar .seg", { hasText: "English" }).click());
await step("switch to Tiếng Việt", () => page.locator(".preview__bar .seg", { hasText: "Tiếng Việt" }).click());
await step("switch the width to 384", () => page.locator(".preview__bar .seg", { hasText: "384" }).click());
await step("switch the width to 1440", () => page.locator(".preview__bar .seg", { hasText: "1440" }).click());
await step("open Tài khoản as a tab over the preview", () => page.locator(".dock-account").click());
await step("back to the Xem trước tab", () => tab("Xem trước").click());
const ws = await page.locator('.dv-groupview[data-edge=""]').first().boundingBox();
await step("drag Tài khoản to split the workspace", () => drag(tab("Tài khoản"), { x: ws.x + ws.width - 30, y: ws.y + ws.height / 2 }));
console.log(await layout());
const target = await page.locator(".panel--accounts").boundingBox();
await step("drag Xem trước to the other group", () => drag(tab("Xem trước"), { x: target.x + target.width / 2, y: target.y + target.height / 2 }));
console.log(await layout());
await step("undo that layout step", () => page.keyboard.press("Control+Alt+z"));
console.log(await layout());
await step("redo it", () => page.keyboard.press("Control+Alt+y"));
await step("undo it again", () => page.keyboard.press("Control+Alt+z"));
await step("collapse the left edge", () => edgeTab("Nội dung").click());
await step("undo the collapse", () => page.keyboard.press("Control+Alt+z"));
await step("open the bottom edge", () => edgeTab("Trạng thái").click());
await step("collapse the bottom edge", () => edgeTab("Trạng thái").click());
await step("move Media from the left to the bottom edge", async () => { const strip = await edgeTab("Trạng thái").boundingBox(); await drag(edgeTab("Media"), { x: strip.x + 8, y: strip.y + strip.height / 2 }); });
await step("undo that move", () => page.keyboard.press("Control+Alt+z"));

// Question 4: from the default layout, move two panels, open and pin Tài khoản, split the workspace.
await page.click(".topbar__menu summary");
await step("Bố cục mặc định", () => page.locator("#panel-menu button", { hasText: "Bố cục mặc định" }).click());
await page.locator(".dock-account").click();
await page.waitForTimeout(400);
await step("pin Tài khoản", async () => { await tab("Tài khoản").click({ button: "right" }); await page.locator(".dock-menu button", { hasText: "Ghim tab" }).click(); });
const strip = await edgeTab("Trạng thái").boundingBox();
await drag(edgeTab("Media"), { x: strip.x + 8, y: strip.y + strip.height / 2 });
await page.waitForTimeout(700);
const right = await edgeTab("Thuộc tính").boundingBox();
await drag(edgeTab("Nhật ký"), { x: right.x + right.width / 2, y: right.y + right.height - 3 });
await page.waitForTimeout(700);
await edgeTab("Nội dung").click(); // a collapsed edge is in the sample too
await page.waitForTimeout(900);
console.log("saved:", await layout());
const saved = await page.evaluate(() => localStorage.getItem("tt-cms-layout"));
writeFileSync(new URL("./layout-v1.json", import.meta.url), `${JSON.stringify(JSON.parse(saved), null, 2)}\n`);
console.table(rows);
console.log("layout bytes", saved.length, "page errors", errors);
await browser.close();
