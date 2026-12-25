// The harness input and motion helpers (ci-test-suites R12) tell real behavior apart: a mouse drag does not scroll a plain
// overflow row while a touch swipe does, and trackMotion scores a snap as 1 and a CSS transition well below it.
import assert from "node:assert/strict";
import test from "node:test";
import { assertHealthy, horizontalOverflow, isShown, launchBrowser, mouseDrag, openPage, routeWithCache, scrollByDistance, throttleRate, touchSwipe, trackMotion, untilSettled, VIEWPORTS, MOTION } from "./harness.mjs";

const ROW = `<div id="row" style="display:flex;gap:8px;width:300px;overflow-x:auto;white-space:nowrap">
  ${Array.from({ length: 20 }, (_, i) => `<button style="flex:none;width:80px;height:40px">${i}</button>`).join("")}</div>
  <div id="box" style="width:100px;height:40px;background:#000;transition:width 600ms ease"></div>`;

test("mouseDrag and touchSwipe: only touch scrolls a plain overflow row", async () => {
  const browser = await launchBrowser();
  try {
    for (const [viewport, swipe, scrolls] of [[VIEWPORTS.desktop, mouseDrag, false], [VIEWPORTS.phone, touchSwipe, true]]) {
      const { context, page } = await openPage(browser, viewport, MOTION);
      await page.setContent(ROW);
      await swipe(page, { x: 250, y: 20 }, { x: 50, y: 20 });
      const left = await page.$eval("#row", (row) => row.scrollLeft);
      assert.equal(left > 50, scrolls, `${swipe.name}: scrollLeft ${left}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("routeWithCache: a second <img> of a loaded file reuses it, as it does for a visitor", async () => {
  const browser = await launchBrowser();
  try {
    const { page } = await openPage(browser, VIEWPORTS.desktop);
    let requests = 0;
    await page.route("http://harness.test/", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://harness.test/");
    await page.unrouteAll();
    await routeWithCache(page, "*/dot.svg", (route) => {
      requests += 1;
      return route.fulfill({ contentType: "image/svg+xml", body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>') });
    });
    const reused = await page.evaluate(async () => {
      const first = Object.assign(new Image(), { src: "/dot.svg" });
      await first.decode();
      const second = Object.assign(new Image(), { src: "/dot.svg" });
      return second.complete && second.naturalWidth > 0;
    });
    assert.deepEqual({ reused, requests }, { reused: true, requests: 1 });
  } finally {
    await browser.close();
  }
});

test("trackMotion: a snap scores 1, a transition stays at most 0.5", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    await page.setContent(ROW);
    const morph = await trackMotion(page, "#box", () => page.$eval("#box", (box) => { box.style.width = "400px"; }), 900);
    assert.ok(morph.total >= 299 && morph.jump <= 0.5, `morph ${JSON.stringify({ total: morph.total, jump: morph.jump })}`);
    const snap = await trackMotion(page, "#box", () => page.$eval("#box", (box) => { box.style.transition = "none"; box.style.width = "100px"; }), 300);
    assert.equal(snap.jump, 1);
    await context.close();
  } finally {
    await browser.close();
  }
});

const TALL = `<div id="tall" style="height:6000px;background:linear-gradient(#fff,#000)"></div>
  <div id="spin" style="width:10px;height:10px;animation:spin 1s linear infinite"></div>
  <style>@keyframes spin { to { transform: rotate(1turn); } }</style>`;

test("scrollByDistance: moves the asked distance with wheel input, either way, and stops at the top", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    await page.setContent(TALL);
    const down = await scrollByDistance(page, 1000);
    assert.ok(down >= 1000 && down < 1200, `down ${down}`);
    const up = await scrollByDistance(page, -400);
    assert.ok(up <= -400 && up > -600, `up ${up}`);
    await scrollByDistance(page, -5000);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("untilSettled: waits out a finite transition and ignores an infinite animation", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    await page.setContent(`${TALL}${ROW}`);
    await page.$eval("#box", (box) => { box.style.width = "400px"; });
    await untilSettled(page);
    assert.equal(await page.$eval("#box", (box) => box.getBoundingClientRect().width), 400);
    await context.close();
  } finally {
    await browser.close();
  }
});

// The setting, not wall-clock time: a timing comparison flips on a loaded runner (ci-test-suites R15).
test("TT_CPU_THROTTLE applies to every Chromium page of an openPage context before it is used", async () => {
  const previous = process.env.TT_CPU_THROTTLE;
  const browser = await launchBrowser();
  try {
    delete process.env.TT_CPU_THROTTLE;
    const plain = await openPage(browser, VIEWPORTS.desktop, MOTION);
    assert.equal(await throttleRate(plain.page), 1);
    await plain.context.close();
    process.env.TT_CPU_THROTTLE = "6";
    const slow = await openPage(browser, VIEWPORTS.desktop, MOTION);
    assert.equal(await throttleRate(slow.page), 6, "the page openPage returns is throttled");
    const popup = await slow.context.newPage();
    assert.equal(await throttleRate(popup), 6, "a later page of the same context is throttled too");
    await slow.context.close();
  } finally {
    await browser.close();
    if (previous === undefined) delete process.env.TT_CPU_THROTTLE;
    else process.env.TT_CPU_THROTTLE = previous;
  }
});

test("openPage reduces motion unless MOTION is passed; integrity helpers see faults, not looks", async () => {
  const browser = await launchBrowser();
  try {
    const reduced = (page) => page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    const moving = await openPage(browser, VIEWPORTS.desktop, MOTION);
    assert.equal(await reduced(moving.page), false, "MOTION keeps motion on");
    await moving.context.close();

    const { context, page, health } = await openPage(browser, VIEWPORTS.desktop);
    assert.equal(await reduced(page), true, "the default reduces motion");
    await page.setContent(`<div style="width:3000px;height:10px"></div><button id="free">a</button>
      <button id="under">b</button><div style="position:fixed;inset:0 0 auto 0;height:60px;margin-top:10px;background:#000"></div>`);
    assert(await horizontalOverflow(page) > 1000, "a wide block scrolls sideways");
    const styleOf = (selector, css) => page.evaluate(([at, text]) => {
      /** @type {HTMLElement} */ (document.querySelector(at)).style.cssText = text;
    }, [selector, css]);
    await styleOf("#under", "position:fixed;top:20px;left:0");
    assert.equal(await isShown(page.locator("#under")), false, "a covered button is not shown");
    await styleOf("#free", "position:fixed;top:200px;left:0");
    assert.equal(await isShown(page.locator("#free")), true, "an uncovered button in view is shown");
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend",
      `<section id="block" style="position:fixed;top:300px;left:0;width:200px;height:100px"><p style="height:100px;margin:0;opacity:0">x</p></section>`));
    assert.equal(await isShown(page.locator("#block")), false, "a block whose content is still transparent (no entrance yet) is not shown");
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<section id="card" style="position:fixed;top:420px;left:0;width:200px;height:100px">
      <p style="margin:0">seen</p><span style="position:absolute;inset:0;opacity:0">hover label</span></section>`));
    assert.equal(await isShown(page.locator("#card")), true, "a hover-only transparent label over visible text does not hide the block");
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<h2 id="masked" style="position:fixed;top:540px;left:0;margin:0">
      <span style="display:block;overflow:hidden;height:20px"><span style="display:block;transform:translateY(110%)">line</span></span></h2>`));
    assert.equal(await isShown(page.locator("#masked")), false, "text still below its line mask (reveal never ran) is not shown");
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<a id="photo" href="#" style="position:fixed;top:600px;left:0;width:120px;height:80px;
      background:url('data:image/gif;base64,R0lGODlhAQABAAAAACw=')"><span style="opacity:0">caption on hover</span><noscript>x</noscript></a>`));
    assert.equal(await isShown(page.locator("#photo")), true, "a background-image card with a hover-only caption is shown");
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;top:700px;left:300px;width:40px;height:40px;overflow:hidden">
      <a id="escape" href="#" style="position:fixed;top:700px;left:400px;width:100px;height:30px">go</a></div>
      <div style="position:fixed;top:760px;left:0;width:200px;height:20px;overflow:hidden"><p id="partial" style="margin:0;line-height:40px">half</p></div>`));
    assert.equal(await isShown(page.locator("#escape")), true, "a fixed link escapes the clip of an ancestor that is not its containing block");
    assert.equal(await isShown(page.locator("#partial")), true, "text half inside its clipping box is shown");
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;top:700px;left:600px;width:40px;height:40px;overflow:hidden;backdrop-filter:blur(2px)">
      <a id="glass" href="#" style="position:fixed;top:0;left:20px;width:100px;height:30px">go</a></div>`));
    assert.equal(await isShown(page.locator("#glass")), true, "a backdrop-filter box is the containing block of a fixed link: its clip is applied and the visible part is hit");
    await styleOf("#free", "position:fixed;top:200px;left:0;opacity:0");
    assert.equal(await isShown(page.locator("#free")), false, "a transparent button is not shown");
    await assertHealthy(page, health);
    await page.evaluate(() => console.error("boom"));
    await assert.rejects(assertHealthy(page, health), /console\.error: boom/);
    await assertHealthy(page, health, { ignore: /boom/ });
    await page.setContent(`<img src="data:image/png;base64,AAAA">`);
    await page.waitForFunction(() => document.images[0].complete);
    await assert.rejects(assertHealthy(page, health, { ignore: /boom/ }), /broken image/);
    await context.close();
  } finally {
    await browser.close();
  }
});
