import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { startLocalWorker } from "./local-worker.mjs";

// Someone else edits the open record (docs/designs/cms/cms-presence.md R3) on the local admin Worker (local-worker.mjs) after
// `pnpm cms:build`. The local Worker signs everyone in as one owner, so the page gets made-up answers of `presence`; the rule for two
// accounts is in tests/worker/presence.test.mjs, the rhythm in tests/admin/presence.test.mjs.
const shot = process.env.SHOT; // optional path for a 1440px screenshot with the popover open
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
// The browser first: when it cannot start, no Worker is left running.
const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const localWorker = await startLocalWorker("presence.e2e");

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.clock.install();
  let answer = () => ({ editing: [], versions: [] }); // of a watched record; null: the call fails
  let watched = [];
  let calls = 0;
  await page.route("**/api/admin/presence", (route) => {
    calls += 1;
    watched = route.request().postDataJSON().watch;
    const said = watched.map(answer);
    if (said.includes(null)) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: { active: { mine: true, free: false, at: 0 }, editing: said.flatMap(({ editing }) => editing), versions: said.flatMap(({ versions }) => versions) } });
  });
  const others = (names, version) => ({ type, id }) => ({
    editing: names.length ? [{ type, id, by: names.map((name, index) => ({ name, at: 1000 - index })) }] : [],
    versions: version ? [{ type, id, version }] : [],
  });
  const slot = page.locator("#presence");
  /** The next beat brings this answer, and the slot then has this text. */
  const beat = async (next, text) => {
    answer = next;
    const heard = page.waitForResponse("**/api/admin/presence");
    await page.clock.fastForward(10_000);
    await heard;
    await page.evaluate(() => new Promise((resolve) => { globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)); })); // drawn
    if (text) await slot.locator(".presence__text", { hasText: text }).waitFor();
    else await slot.locator(".presence").waitFor({ state: "detached" });
    if (text) assert.equal(await slot.locator(".presence__text").textContent(), text);
  };
  // Every part of the page that a notice could push away.
  const places = () => page.evaluate(() => [...globalThis.document.querySelectorAll(".topbar, .topbar > *, .topbar button, .dv-tab, .dock-tab__name, .content__groups .row, .row__name, .row__when, .dv-groupview")]
    .filter((node) => !node.matches("#presence *")).map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [node.className, x, y, width, height].join(" ");
    }));

  await page.goto(`${localWorker.baseUrl}/`);
  await page.locator('.dock-strip [role="tab"][aria-label="Nội dung"]').click(); // the left edge starts on its strip
  await page.locator('.row[data-key="news"]').click(); // every branch starts closed
  const row = page.locator('.row[data-type="news"]').nth(2);
  await row.click();
  await page.locator('.row[data-type="news"][aria-current="true"]').and(row).waitFor();
  const name = await row.locator(".row__name").textContent();
  const tab = page.locator('.dv-tab[data-tab-panel-id="record:open"]');
  await tab.locator(".dock-tab__name", { hasText: name }).waitFor();
  const mark = page.locator(".row__mark [role=img]");

  // Nobody: an empty slot that has its place.
  await beat(others([]), "");
  assert.equal(watched.length, 1);
  assert.equal(await mark.count(), 0);
  const still = await places();

  // One person: the slot, the tab and the row say it, and nothing moves.
  await beat(others(["b"]), "b đang sửa bài này");
  assert.equal(await slot.getByRole("status").textContent(), "b đang sửa bài này");
  assert.equal(await mark.count(), 1);
  assert.equal(await row.locator(".row__mark [role=img]").getAttribute("aria-label"), "b đang sửa bài này");
  assert.match(await tab.getAttribute("aria-description"), /b đang sửa bài này/);
  assert.deepEqual(await places(), still);

  // A beat with the same answer touches nothing on the page.
  await page.evaluate(() => {
    globalThis.touched = 0;
    const observer = new globalThis.MutationObserver((changes) => { globalThis.touched += changes.length; });
    for (const part of [".topbar", ".content__groups", ".dv-tab[data-tab-panel-id='record:open']"]) observer.observe(globalThis.document.querySelector(part), { subtree: true, childList: true, characterData: true, attributes: true });
  });
  const before = calls;
  await beat(others(["b"]), "b đang sửa bài này");
  assert.equal(calls, before + 1);
  assert.equal(await page.evaluate(() => globalThis.touched), 0);

  // Two people, and the popover over the page: Esc closes it and the focus stays on the slot.
  await beat(others(["c", "b"]), "c +1 đang sửa bài này");
  const list = slot.locator("[popover]");
  await slot.getByRole("button").click();
  await list.waitFor({ state: "visible" });
  assert.deepEqual(await list.locator("li").allTextContents(), ["c", "b"].map((who) => `${who} đang sửa ${name}. Ai lưu sau sẽ được hỏi giữ bản nào.`));
  assert.deepEqual(await places(), still);
  if (shot) await page.screenshot({ path: shot, animations: "disabled" });
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "hidden" });
  assert.equal(await slot.getByRole("button").evaluate((node) => node === globalThis.document.activeElement), true);

  // A newer version comes before the people, a failed call before everything.
  await beat(others(["b"], 99), "Bài này đã có bản lưu mới hơn. Đóng tab rồi mở lại.");
  await slot.getByRole("button").click();
  assert.deepEqual(await list.locator("li").allTextContents(), [`${name} đã có bản lưu mới hơn. Đóng tab rồi mở lại.`, `b đang sửa ${name}. Ai lưu sau sẽ được hỏi giữ bản nào.`]);
  await page.keyboard.press("Escape");
  await beat(() => null, "Không kiểm được ai đang sửa");
  assert.equal(await slot.evaluate((node) => node === globalThis.document.activeElement), true, "the button is gone, the focus is not");
  assert.equal(await mark.count(), 0);
  assert.deepEqual(await places(), still);

  // The first edit asks at once; with a draft the sentence is the other one.
  answer = others(["b"], 99);
  await page.frameLocator(".viewport[data-main] iframe").locator("h1").first().click(); // the name is pressed on the page, then typed beside it
  await page.locator('.panel--props [data-field="title"] input').first().fill(`${name} khác`);
  await slot.locator(".presence__text", { hasText: "Bài này đã có bản lưu mới hơn. Lưu sẽ hỏi giữ bản nào." }).waitFor();

  await beat(others([]), "");
  assert.equal(await slot.getByRole("status").textContent(), "");
  assert.equal(await mark.count(), 0);
  // A record that is open behind the one in hand has the mark on its row too.
  await row.dblclick();
  const second = page.locator('.row[data-type="news"]').nth(3);
  await second.click();
  await page.locator('.row[data-type="news"][aria-current="true"]').and(second).waitFor();
  const at = await row.getAttribute("data-key");
  await beat((one) => others(at.endsWith(one.id) ? ["b"] : [])(one), "");
  assert.equal(await row.locator(".row__mark [role=img]").getAttribute("aria-label"), "b đang sửa bài này");
  assert.equal(await mark.count(), 1);
  assert.deepEqual(errors, []);
  console.log("presence e2e ok");
} finally {
  localWorker.stop();
  await browser.close();
}
