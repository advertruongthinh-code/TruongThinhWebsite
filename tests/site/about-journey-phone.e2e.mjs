// About R9 on phones (owner 2026-12-14): landscape pins like desktop and portrait, with the year strip across the stage
// top; the static strip that reduced motion uses on a portrait phone shows marks only, so its labels never break into
// orphan words or widen the page. Short on purpose: the full journey suite runs longer than red-before's per-file cap.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-phone.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, launchBrowser, openPage, viewportAt } from "./harness.mjs";

test("844x390 landscape: the timeline pins with the year strip across the stage top, between header and buttons", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(844, 390));
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned.is-across", { timeout: 10_000 });
    const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
    await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 1.85 * innerHeight * 0.8), top);
    await page.waitForFunction(() => document.querySelectorAll(".about-journey__item")[1].classList.contains("is-shown"));
    const state = await page.evaluate(() => {
      const list = document.querySelector(".about-journey__list").getBoundingClientRect();
      const strip = document.querySelector(".about-journey__index").getBoundingClientRect();
      const marks = [...document.querySelectorAll(".about-journey__index > li")].map((li) => li.getBoundingClientRect());
      return { listTop: list.top, listBottom: list.bottom, stripTop: strip.top, first: marks[0].left, last: marks.at(-1).right,
        header: document.querySelector(".site-header").getBoundingClientRect().bottom,
        buttons: document.querySelector(".floating-cta")?.getBoundingClientRect().top ?? innerHeight, width: innerWidth,
        sizes: [...new Set([...document.querySelectorAll(".about-journey__stop")].map((stop) => getComputedStyle(stop).fontSize))],
        waiting: getComputedStyle(document.querySelector(".about-journey__item:not(.is-shown) .about-journey__copy")).translate,
        overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert(state.listTop >= state.header - 1 && state.listBottom <= state.buttons + 1, `stage between header and buttons: ${JSON.stringify(state)}`);
    assert(Math.abs(state.stripTop - state.listTop) <= 1, `year strip at the stage top: ${JSON.stringify(state)}`);
    assert(state.first < 24 && state.last > state.width - 24, `year strip spans the width: ${JSON.stringify(state)}`);
    // Owner 2026-12-14: no milestone labels on phones; landscape text enters from the right.
    assert.deepEqual(state.sizes, ["0px"], "landscape marks carry no visible labels");
    assert.equal(state.waiting, "60px", "the next milestone's text waits 60px to the right");
    assert.equal(state.overflow, 0, "the waiting text never widens the page");
  } finally {
    await context.close();
    await browser.close();
  }
});

test("384px portrait with reduced motion: the static strip shows marks only", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(384, 900));
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-carousel", { timeout: 10_000 });
    const sizes = await page.evaluate(() => [...document.querySelectorAll(".about-journey__stop")].map((stop) => getComputedStyle(stop).fontSize));
    assert.deepEqual([...new Set(sizes)], ["0px"], "labels stay as accessible names, not visible words");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  } finally {
    await context.close();
    await browser.close();
  }
});
