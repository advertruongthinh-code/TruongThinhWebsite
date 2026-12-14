// About R9 motion (owner 2026-12-14, option A with the rolling year): a step moves along the screen's axis (Y on portrait
// phones, X on landscape phones and desktop) in the timeline's direction: going forward the old text leaves toward the past
// (up or left) and the new text comes from the future (below or right); going back reverses both. The year rolls and ends
// as plain text; reduced motion has no movement.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-motion.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage, viewportAt } from "./harness.mjs";

// [x, y] of an element's translate, from its computed value ("none", "Xpx" or "Xpx Ypx").
const shift = (page, i) => page.evaluate((n) => {
  const value = getComputedStyle(document.querySelectorAll(".about-journey__copy")[n]).translate;
  const [x = 0, y = 0] = value === "none" ? [] : value.split(" ").map(parseFloat);
  return [x, y];
}, i);

// Every timeline animation and the year roll have ended.
const settled = (page) => page.waitForFunction(() => !document.querySelector(".about-journey__odo-layer")
  && document.getAnimations().every((run) => run.playState !== "running" || !/** @type {KeyframeEffect | null} */ (run.effect)?.target?.closest?.(".about-journey")));

// The copy of milestone i is past its entry delay (220ms after the step) and moving, and so is the copy leaving.
const moving = (page, i) => page.waitForFunction((n) => document.querySelectorAll(".about-journey__copy")[n].getAnimations()
  .some((run) => Number(run.currentTime) > 260), i);

const shownIs = (page, n) => page.waitForFunction((i) => document.querySelectorAll(".about-journey__item")[i].classList.contains("is-shown"), n);

for (const [width, height, axis] of [[390, 844, 1], [844, 390, 0], [1366, 768, 0]]) {
  test(`${width}x${height}: a step moves along ${axis ? "Y" : "X"} in the timeline's direction and the year rolls to plain text`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height));
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 1.85 * innerHeight * 0.8), top);
      await shownIs(page, 1);
      await settled(page);
      const years = await page.evaluate(() => [...document.querySelectorAll(".about-journey__year")].map((year) => year.textContent.trim()));

      await page.keyboard.press("PageDown");
      await shownIs(page, 2);
      await moving(page, 2);
      const [enter, leave] = [await shift(page, 2), await shift(page, 1)];
      assert(enter[axis] > 10 && Math.abs(enter[1 - axis]) < 1, `forward: new text comes from the future side, got ${enter}`);
      assert(leave[axis] < -5 && Math.abs(leave[1 - axis]) < 1, `forward: old text leaves toward the past, got ${leave}`);
      await page.waitForFunction(() => [...document.querySelectorAll(".about-journey__odo-col > span")].some((strip) => getComputedStyle(strip).transform !== "none"));
      const mid = await page.evaluate(() => ({
        layer: !!document.querySelector(".about-journey__odo-layer"),
        moving: [...document.querySelectorAll(".about-journey__odo-col > span")].some((strip) => getComputedStyle(strip).transform !== "none"),
        hidden: getComputedStyle(document.querySelectorAll(".about-journey__year > span")[2]).visibility,
      }));
      assert.deepEqual(mid, { layer: true, moving: true, hidden: "hidden" }, "mid-step the year rolls on its layer over the real year");
      await settled(page);
      const rest = await page.evaluate(() => {
        const year = document.querySelectorAll(".about-journey__year")[2];
        const span = getComputedStyle(year.firstElementChild);
        return { text: year.textContent.trim(), plain: year.firstElementChild.children.length === 0, rolling: year.classList.contains("is-rolling"),
          layer: !!document.querySelector(".about-journey__odo-layer"), seen: span.visibility === "visible" && Number(span.opacity) === 1 };
      });
      assert.deepEqual(rest, { text: years[2], plain: true, rolling: false, layer: false, seen: true }, "the year ends as its plain, visible text");

      await page.keyboard.press("PageUp");
      await shownIs(page, 1);
      await moving(page, 1);
      const [back, gone] = [await shift(page, 1), await shift(page, 2)];
      assert(back[axis] < -10, `back: new text comes from the past side, got ${back}`);
      assert(gone[axis] > 5, `back: old text leaves toward the future, got ${gone}`);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("rapid steps never stack a roll: the year ends right and plain", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(390, 844));
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
    const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
    await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 1.85 * innerHeight * 0.8), top);
    await shownIs(page, 1);
    for (let i = 0; i < 4; i += 1) await page.keyboard.press("PageDown");
    await settled(page);
    const state = await page.evaluate(() => ({
      rolling: document.querySelectorAll(".about-journey__year.is-rolling, .about-journey__odo-layer").length,
      years: [...document.querySelectorAll(".about-journey__year")].map((year) => year.firstElementChild.children.length),
    }));
    assert.equal(state.rolling, 0, "no roll is left behind");
    assert(state.years.every((count) => count === 0), `every year is plain text: ${state.years}`);
  } finally {
    await context.close();
    await browser.close();
  }
});

test("reduced motion: the strip shows every card whole, no text movement", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(390, 844));
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-carousel.is-still", { timeout: 10_000 });
    const moving = await page.evaluate(() => [...document.querySelectorAll(".about-journey__copy, .about-journey__year > span")]
      .filter((el) => { const style = getComputedStyle(el); return style.translate !== "none" || style.animationName !== "none" || Number(style.opacity) < 1; }).length);
    assert.equal(moving, 0);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-14: the first milestone reads "2000" (no "Những năm"), so every dated milestone has four digits, and the
// year uses tabular digits: all ten are equally wide, so the rolling columns stay still.
test("years are four tabular digits, every digit equally wide", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(390, 844));
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const state = await page.evaluate(() => {
      const year = document.querySelector(".about-journey__year");
      const widths = [..."0123456789"].map((digit) => {
        const probe = year.appendChild(document.createElement("span"));
        probe.textContent = digit.repeat(4);
        const width = probe.getBoundingClientRect().width;
        probe.remove();
        return width;
      });
      return { first: year.textContent.trim(), stop: document.querySelector(".about-journey__stop")?.textContent.trim(), widths };
    });
    assert.equal(state.first, "2000");
    assert.equal(state.stop, "2000", "the first mark's accessible name");
    assert(Math.max(...state.widths) - Math.min(...state.widths) < 0.5, `digit widths ${state.widths.map((w) => w.toFixed(2)).join(" ")}`);
  } finally {
    await context.close();
    await browser.close();
  }
});
