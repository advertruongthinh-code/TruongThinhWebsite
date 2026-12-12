// The harness input and motion helpers (ci-test-suites R12) tell real behavior apart: a mouse drag does not scroll a plain
// overflow row while a touch swipe does, and trackMotion scores a snap as 1 and a CSS transition well below it.
import assert from "node:assert/strict";
import test from "node:test";
import { launchBrowser, mouseDrag, openPage, scrollByDistance, touchSwipe, trackMotion, untilSettled, VIEWPORTS } from "./harness.mjs";

const ROW = `<div id="row" style="display:flex;gap:8px;width:300px;overflow-x:auto;white-space:nowrap">
  ${Array.from({ length: 20 }, (_, i) => `<button style="flex:none;width:80px;height:40px">${i}</button>`).join("")}</div>
  <div id="box" style="width:100px;height:40px;background:#000;transition:width 600ms ease"></div>`;

test("mouseDrag and touchSwipe: only touch scrolls a plain overflow row", async () => {
  const browser = await launchBrowser();
  try {
    for (const [viewport, swipe, scrolls] of [[VIEWPORTS.desktop, mouseDrag, false], [VIEWPORTS.phone, touchSwipe, true]]) {
      const { context, page } = await openPage(browser, viewport);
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

test("trackMotion: a snap scores 1, a transition stays at most 0.5", async () => {
  const browser = await launchBrowser();
  try {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop);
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
    const { context, page } = await openPage(browser, VIEWPORTS.desktop);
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
    const { context, page } = await openPage(browser, VIEWPORTS.desktop);
    await page.setContent(`${TALL}${ROW}`);
    await page.$eval("#box", (box) => { box.style.width = "400px"; });
    await untilSettled(page);
    assert.equal(await page.$eval("#box", (box) => box.getBoundingClientRect().width), 400);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("TT_CPU_THROTTLE slows Chromium pages opened through openPage", async () => {
  const work = async () => {
    const browser = await launchBrowser();
    try {
      const { context, page } = await openPage(browser, VIEWPORTS.desktop);
      const ms = await page.evaluate(() => {
        const t0 = performance.now();
        let x = 0;
        for (let i = 0; i < 3e7; i += 1) x += i % 7;
        return performance.now() - t0 + (x < 0 ? 1 : 0);
      });
      await context.close();
      return ms;
    } finally {
      await browser.close();
    }
  };
  const previous = process.env.TT_CPU_THROTTLE;
  try {
    delete process.env.TT_CPU_THROTTLE;
    const normal = await work();
    process.env.TT_CPU_THROTTLE = "6";
    const slow = await work();
    assert.ok(slow > normal * 2, `throttled ${Math.round(slow)}ms vs ${Math.round(normal)}ms`);
  } finally {
    if (previous === undefined) delete process.env.TT_CPU_THROTTLE;
    else process.env.TT_CPU_THROTTLE = previous;
  }
});
