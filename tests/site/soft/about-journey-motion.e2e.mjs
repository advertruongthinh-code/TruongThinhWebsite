// About R9 motion (owner 2026-12-14, option A with the rolling year): a step moves along the screen's axis (Y on portrait
// phones, X on landscape phones and desktop) in the timeline's direction: going forward the old text leaves toward the past
// (up or left) and the new text comes from the future (below or right); going back reverses both. The year rolls and ends
// as plain text; reduced motion has no movement.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/soft/about-journey-motion.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, cpuThrottle, launchBrowser, openPage, viewportAt, MOTION } from "../harness.mjs";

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

// Every screen steps along X like the desktop (owner 2026-12-20: "mọi thiết bị trượt ngang như PC").
for (const [width, height, axis] of [[390, 844, 0], [844, 390, 0], [1366, 768, 0]]) {
  test(`${width}x${height}: a step moves along ${axis ? "Y" : "X"} in the timeline's direction and the year rolls to plain text`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => (/** @type {any} */ (window).TruongThinhMotion?.setLogicalScroll?.(y) ? 0 : scrollTo(0, y)), Math.round(top - height * 0.5 + 1.85 * height * 0.8));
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
  const { context, page } = await openPage(browser, viewportAt(390, 844), MOTION);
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
  const { context, page } = await openPage(browser, viewportAt(390, 844), MOTION);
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

// Owner 2026-12-19: the first milestone reads "Những năm 2000" again (a label with words swaps whole, years roll digit by
// digit); the year uses tabular digits: all ten are equally wide, so the rolling columns stay still.
test("the first milestone is the 2000s; years use tabular digits, every digit equally wide", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(390, 844), MOTION);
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
      // The page may glue the words with a no-break space; compare words, not spaces.
      const words = (text) => text?.trim().replace(/\s+/g, " ");
      return { first: words(year.textContent), stop: words(document.querySelector(".about-journey__stop")?.textContent), widths };
    });
    assert.equal(state.first, "Những năm 2000");
    assert.equal(state.stop, "Những năm 2000", "the first mark's accessible name");
    assert(Math.max(...state.widths) - Math.min(...state.widths) < 0.5, `digit widths ${state.widths.map((w) => w.toFixed(2)).join(" ")}`);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-20 (video: the scrollbar dragged through the timeline left the rolling year over other sections and stacked
// texts): a milestone's content moves only when the timeline steps from one milestone to another. The milestone the page
// comes in on shows whole at once, drawing printed, from above or below; a scrollbar drag through the milestones is one
// jump to where it stops; nothing of the timeline stays on screen outside it.
const watchDrag = (page) => page.evaluate(() => {
  const journey = document.querySelector(".about-journey");
  const list = journey.querySelector(".about-journey__list");
  const level = (el) => { let v = 1; for (let n = el; n && n !== journey.parentElement; n = n.parentElement) v *= Number(getComputedStyle(n).opacity); return v; };
  const frames = [];
  const start = performance.now();
  /** @type {any} */ (window).__drag = frames;
  /** @type {any} */ (window).__dragStop = false;
  const frame = () => {
    const layer = document.querySelector(".about-journey__odo-layer")?.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    frames.push({ t: performance.now() - start, seen: box.bottom > 0 && box.top < innerHeight, layers: document.querySelectorAll(".about-journey__odo-layer").length,
      stray: !!layer && (layer.top < box.top - 1 || layer.bottom > box.bottom + 1),
      items: [...journey.querySelectorAll(".about-journey__item")].map((item) => ({ shown: item.classList.contains("is-shown"),
        copy: level(item.querySelector(".about-journey__copy")), year: level(item.querySelector(".about-journey__year > span")),
        masked: !!item.querySelector(".about-journey__thumb canvas:not(.about-journey__plate)") })) });
    if (!(/** @type {any} */ (window).__dragStop)) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
const stopDrag = (page) => page.evaluate(() => { /** @type {any} */ (window).__dragStop = true; return /** @type {any} */ (window).__drag; });
// Native scroll positions, as a scrollbar drag gives them: the milestone at stop i (fractions between).
const stopY = (page, i) => page.evaluate((k) => {
  const top = document.querySelector(".about-journey").getBoundingClientRect().top + scrollY;
  return Math.round(top - innerHeight * 0.5 + (k + 0.85) * innerHeight * 0.8);
}, i);

for (const [width, height] of [[375, 812], [844, 390], [1440, 900]]) {
  const open = (browser) => openPage(browser, width < 981 ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height), MOTION);

  test(`${width}x${height}: coming in from above or below shows the milestone whole at once, no motion`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await open(browser);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const faults = [];
      for (const [from, to, name] of [[-3, 0, "from above"], [14, 8, "from below"]]) {
        await page.evaluate((y) => scrollTo(0, y), await stopY(page, from));
        await page.waitForFunction(() => ![...document.querySelectorAll(".about-journey__item")].some((item) => item.classList.contains("is-shown")));
        await watchDrag(page);
        await page.evaluate((y) => scrollTo(0, y), await stopY(page, to));
        // Watch 1.2s of frames from the one that shows it: a print would be under way by then.
        await page.waitForFunction((i) => {
          const frames = /** @type {any} */ (window).__drag;
          const shown = frames.find((f) => f.items[i].shown);
          return shown && frames.at(-1).t - shown.t > 1200;
        }, to);
        const frames = await stopDrag(page);
        const first = frames.find((f) => f.items[to].shown);
        if (!first) { faults.push(`${name}: milestone ${to} never shows`); continue; }
        const it = first.items[to];
        if (it.copy < 0.99 || it.year < 0.99) faults.push(`${name}: text comes in (copy ${it.copy.toFixed(2)}, year ${it.year.toFixed(2)}) when it should show whole`);
        if (frames.some((f) => f.t >= first.t && f.items[to].masked)) faults.push(`${name}: the drawing prints instead of showing whole`);
      }
      assert.deepEqual(faults, []);
    } finally {
      await context.close();
      await browser.close();
    }
  });

  test(`${width}x${height}: a scrollbar drag through the milestones is one jump, and nothing stays behind when it leaves`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await open(browser);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      await page.evaluate((y) => scrollTo(0, y), await stopY(page, 1));
      await shownIs(page, 1);
      await settled(page);
      await watchDrag(page);
      // Drag from 2005 to 2021 a move every two frames, let it land, then on out below the timeline.
      const drag = (from, to) => page.evaluate(async ([a, b]) => {
        const top = document.querySelector(".about-journey").getBoundingClientRect().top + scrollY;
        for (let k = a; k <= b; k += 0.25) {
          scrollTo(0, Math.round(top - innerHeight * 0.5 + (k + 0.85) * innerHeight * 0.8));
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        }
        /** @type {any} */ (window).__dragEnd = performance.now();
      }, [from, to]);
      const after = (ms) => page.waitForFunction((wait) => performance.now() - /** @type {any} */ (window).__dragEnd > wait, ms);
      await drag(1.25, 7);
      await shownIs(page, 7);
      await settled(page);
      await drag(7.25, 11);
      await after(800);
      const frames = await stopDrag(page);
      const faults = new Set();
      for (const f of frames) {
        const live = f.items.map((it, i) => (it.copy > 0.02 ? i : -1)).filter((i) => i >= 0);
        if (f.seen && live.some((i) => i !== 1 && i !== 7)) faults.add(`a milestone in between shows (${live})`);
        if (f.seen && live.length > 2) faults.add(`${live.length} texts at once`);
        if (f.layers > 1) faults.add(`${f.layers} rolling years at once`);
        if (f.stray) faults.add("the rolling year sits outside the timeline");
      }
      if (!frames.some((f) => f.items[7].shown)) faults.add("the drag never lands on 2021");
      assert.deepEqual([...faults], []);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

// Owner 2026-12-20: the text under the titles takes one size on phones, upright and on their side.
test("phones upright and on their side give the milestone text one size", async () => {
  const browser = await launchBrowser();
  try {
    const sizes = [];
    for (const [width, height] of [[320, 568], [375, 812], [412, 915], [568, 320], [844, 390], [932, 430]]) {
      const { context, page } = await openPage(browser, { width, height, isMobile: true, hasTouch: true }, MOTION);
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      sizes.push(`${width}x${height} ${await page.evaluate(() => [...new Set([...document.querySelectorAll(".about-journey__copy")].map((copy) => getComputedStyle(copy).fontSize))].join("/"))}`);
      await context.close();
    }
    assert.equal(new Set(sizes.map((s) => s.split(" ")[1])).size, 1, sizes.join(", "));
  } finally {
    await browser.close();
  }
});

// Owner 2026-12-20: every milestone title one size and one line ("đừng làm chữ to tới nỗi phải nhảy xuống hàng"), at most the
// year size the page had before (48px on phones, 44px landscape, 92px on desktop).
test("every milestone title takes one size and one line, no larger than the years were", async () => {
  const browser = await launchBrowser();
  try {
    const faults = [];
    for (const [width, height, cap] of [[320, 568, 48], [375, 812, 48], [844, 390, 44], [1280, 800, 81.92], [1440, 900, 92], [1920, 1080, 92]]) {
      const { context, page } = await openPage(browser, width < 981 ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height), MOTION);
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const titles = await page.evaluate(() => [...document.querySelectorAll(".about-journey__year > span")].map((span) => {
        const range = document.createRange();
        range.selectNodeContents(span);
        return { text: span.textContent.trim(), size: parseFloat(getComputedStyle(span).fontSize), lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
          spill: range.getBoundingClientRect().width - span.parentElement.clientWidth };
      }));
      const sizes = new Set(titles.map((t) => t.size));
      if (sizes.size !== 1) faults.push(`${width}x${height}: sizes ${[...sizes]}`);
      if (Math.max(...sizes) > cap + 0.01) faults.push(`${width}x${height}: ${Math.max(...sizes)}px over ${cap}px`);
      for (const t of titles) if (t.lines !== 1 || t.spill > 0.5) faults.push(`${width}x${height}: ${t.text} ${t.lines} lines, ${t.spill.toFixed(1)}px over`);
      await context.close();
    }
    assert.deepEqual(faults, []);
  } finally {
    await browser.close();
  }
});

// Owner video 2026-12-14 (staging, phone): the rolling year showed at 16px and off its place, the old and new text showed on
// top of each other, the landscape milestone sat on the year marks with its text gone, and turning the phone lost the
// milestone. Each frame of a step is sampled here.
for (const [width, height] of [[390, 844], [844, 390]]) {
  test(`${width}x${height} phone, mid-step: the year rolls at the title's size and place, one text at a time, all in view`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, { width, height, isMobile: true, hasTouch: true }, MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => (/** @type {any} */ (window).TruongThinhMotion?.setLogicalScroll?.(y) ? 0 : scrollTo(0, y)), Math.round(top - height * 0.5 + 1.85 * height * 0.8));
      await shownIs(page, 1);
      await settled(page);
      const samples = await page.evaluate(() => new Promise((done) => {
        const out = [];
        const start = performance.now();
        const opacity = (el) => { let value = 1; for (let node = el; node && node !== document.body; node = node.parentElement) value *= Number(getComputedStyle(node).opacity); return value; };
        const frame = () => {
          const layer = document.querySelector(".about-journey__odo-layer");
          const year = document.querySelectorAll(".about-journey__year")[2];
          const strip = document.querySelector(".about-journey__index").getBoundingClientRect();
          const shown = document.querySelector(".about-journey__item.is-shown");
          const view = (el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1; };
          out.push({
            t: Math.round(performance.now() - start),
            layer: layer && { size: getComputedStyle(layer).fontSize, top: Math.round(layer.getBoundingClientRect().top), left: Math.round(layer.getBoundingClientRect().left) },
            year: { size: getComputedStyle(year).fontSize, top: Math.round(year.firstElementChild.getBoundingClientRect().top), left: Math.round(year.firstElementChild.getBoundingClientRect().left) },
            visible: [...document.querySelectorAll(".about-journey__copy")].map((copy, i) => [i, Math.round(opacity(copy) * 100) / 100]).filter(([, o]) => o > 0.3),
            inView: [".about-journey__thumb", ".about-journey__year", ".about-journey__copy"].every((s) => view(shown.querySelector(s))),
            clear: innerWidth < innerHeight || shown.querySelector(".about-journey__copy").getBoundingClientRect().bottom <= strip.top + 1,
          });
          if (performance.now() - start < 1600) requestAnimationFrame(frame);
          else done(out);
        };
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
        requestAnimationFrame(frame);
      }));
      const rolled = samples.filter((s) => s.layer);
      assert(rolled.length > 3, "the year rolls on its layer for a while");
      for (const s of rolled) {
        assert.equal(s.layer.size, s.year.size, `t=${s.t}: the rolling year has the title's size`);
        assert(Math.abs(s.layer.top - s.year.top) <= 2 && Math.abs(s.layer.left - s.year.left) <= 2, `t=${s.t}: the rolling year sits on the title ${JSON.stringify(s)}`);
      }
      assert(samples.every((s) => s.visible.length <= 1), `never two texts above 0.3 opacity: ${JSON.stringify(samples.filter((s) => s.visible.length > 1).map((s) => [s.t, s.visible]).slice(0, 4))}`);
      const last = samples.at(-1);
      assert(last.inView && last.clear, `after the step drawing, year and text are in view, clear of the year marks: ${JSON.stringify(last)}`);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("turning the phone keeps the milestone, and a landscape stage after the static strip keeps its text in view", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { width: 390, height: 844, isMobile: true, hasTouch: true }, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
    const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
    await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 3.85 * innerHeight * 0.8), top);
    await shownIs(page, 3);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForSelector(".about-journey.is-pinned.is-across");
    await shownIs(page, 3);
    // Too short to pin (the strip), then tall enough again: the milestone must not keep the strip's title offset.
    await page.setViewportSize({ width: 844, height: 260 });
    await page.waitForSelector(".about-journey.is-carousel");
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForSelector(".about-journey.is-pinned.is-across");
    await shownIs(page, 3);
    await settled(page);
    const state = await page.evaluate(() => {
      const shown = document.querySelector(".about-journey__item.is-shown");
      const strip = document.querySelector(".about-journey__index").getBoundingClientRect();
      return { offset: /** @type {HTMLElement} */ (document.querySelector(".about-journey__list")).style.getPropertyValue("--about-journey-text-top"),
        copyBottom: shown.querySelector(".about-journey__copy").getBoundingClientRect().bottom, stripTop: strip.top };
    });
    assert.equal(state.offset, "", "pinned phones keep no title offset");
    assert(state.copyBottom <= state.stripTop + 1, `the text stays above the year marks: ${JSON.stringify(state)}`);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-19 (video, portrait phone): the leaving description slid over the year. Every frame of a step forward and
// back, the text keeps its place under its title (its box only moves by its translate) and no visible part of any text
// meets the year. Desktop and landscape phones share the horizontal strip's choreography, the portrait rail its own.
for (const { width, height, touch } of [{ width: 390, height: 844, touch: true }, { width: 844, height: 390, touch: true }, { width: 1440, height: 900, touch: false }]) {
  test(`${width}x${height}: stepping forward and back, no description crosses the year`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, touch ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => (/** @type {any} */ (window).TruongThinhMotion?.setLogicalScroll?.(y) ? 0 : scrollTo(0, y)), Math.round(top - height * 0.5 + 1.85 * height * 0.8));
      await shownIs(page, 1);
      await settled(page);
      for (const key of ["PageDown", "PageUp"]) {
        const faults = await page.evaluate((press) => new Promise((done) => {
          const out = [];
          const start = performance.now();
          const shift = (el) => { const v = getComputedStyle(el).translate; const [x = 0, y = 0] = v === "none" ? [] : v.split(" ").map(parseFloat); return { x, y }; };
          const inset = (el) => { const m = getComputedStyle(el).clipPath.match(/inset\(([^)]*)\)/); const [t = 0, r = t, b = t, l = r] = m ? m[1].split(" ").map(parseFloat) : []; return { t, r, b, l }; };
          const opacity = (el) => { let v = 1; for (let n = el; n && n !== document.body; n = n.parentElement) v *= Number(getComputedStyle(n).opacity); return v; };
          const frame = () => {
            const t = Math.round(performance.now() - start);
            [...document.querySelectorAll(".about-journey__item")].forEach((item, i) => {
              const copy = item.querySelector(".about-journey__copy");
              if (opacity(copy) < 0.02) return;
              const year = item.querySelector(".about-journey__year").getBoundingClientRect();
              const box = copy.getBoundingClientRect();
              const { x, y } = shift(copy);
              const c = inset(copy);
              const seen = { top: box.top + c.t, bottom: box.bottom - c.b, left: box.left + c.l, right: box.right - c.r };
              // Its place under the title, the translate taken out (the year above on the rail, beside the drawing on a strip).
              const gap = box.top - y - year.bottom;
              const meets = seen.top < year.bottom - 1 && seen.bottom > year.top && seen.left < year.right && seen.right > year.left;
              out.push({ t, i, gap: Math.round(gap), meets, x: Math.round(x), shown: item.classList.contains("is-shown"), clip: c });
            });
            // Long enough for the step to finish: the glide starts it, then the text enters 470ms later over 650ms.
            if (performance.now() - start < 2000) requestAnimationFrame(frame);
            else done(out);
          };
          document.dispatchEvent(new KeyboardEvent("keydown", { key: press, bubbles: true }));
          requestAnimationFrame(frame);
        }), key);
        const crossing = faults.filter((f) => f.meets);
        assert.equal(crossing.length, 0, `${key}: a description meets its year: ${JSON.stringify(crossing.slice(0, 3))}`);
        // The entering text shows its leading edge first and is never cut there (owner checks the first line): going forward
        // it comes from the future side, so its past edge (top on the rail, left on a strip) stays whole; going back, the other.
        const vertical = width < height;
        const lead = key === "PageDown" ? (vertical ? "t" : "l") : (vertical ? "b" : "r");
        const entering = faults.filter((f) => f.shown);
        assert(entering.every((f) => f.clip[lead] < 0.5), `${key}: the entering text is cut on its leading edge: ${JSON.stringify(entering.find((f) => f.clip[lead] >= 0.5))}`);
        const last = entering.at(-1);
        assert(last && Object.values(last.clip).every((v) => v < 0.5), `${key}: once in, the text is whole: ${JSON.stringify(last)}`);
        for (const i of new Set(faults.map((f) => f.i))) {
          const gaps = faults.filter((f) => f.i === i).map((f) => f.gap);
          assert(Math.max(...gaps) - Math.min(...gaps) <= 2, `${key}: milestone ${i + 1} text moved off its place under the title: ${[...new Set(gaps)]}`);
        }
        await settled(page);
      }
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

// Owner 2026-12-19 ("các motion vẫn như cũ - vẫn lỗi"): the leaving text and drawing must fade out, not vanish or stand cut,
// and the new text fade in. Sampled every frame at real speed after a step: the old text and drawing pass through
// in-between opacities on the way to 0, never brightening, and the new text rises the same way to 1.
for (const { width, height, touch } of [{ width: 375, height: 812, touch: true }, { width: 844, height: 390, touch: true }, { width: 1440, height: 900, touch: false }]) {
  test(`${width}x${height}: a step fades the old text and drawing out and the new text in`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, touch ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => (/** @type {any} */ (window).TruongThinhMotion?.setLogicalScroll?.(y) ? 0 : scrollTo(0, y)), Math.round(top - height * 0.5 + 1.85 * height * 0.8));
      await shownIs(page, 1);
      await settled(page);
      const series = await page.evaluate(() => new Promise((done) => {
        const items = [...document.querySelectorAll(".about-journey__item")];
        const opacity = (el) => { let v = 1; for (let n = el; n && n !== document.body; n = n.parentElement) v *= Number(getComputedStyle(n).opacity); return v; };
        const out = { oldText: [], oldDrawing: [], newText: [] };
        let started = 0;
        const frame = (now) => {
          if (items[2].classList.contains("is-shown")) {
            started ||= now;
            out.oldText.push(opacity(items[1].querySelector(".about-journey__copy")));
            // The drawing shows only while its print is laid (is-queued hides it).
            const thumb = items[1].querySelector(".about-journey__thumb");
            out.oldDrawing.push(thumb.classList.contains("is-queued") ? 0 : opacity(thumb));
            out.newText.push(opacity(items[2].querySelector(".about-journey__copy")));
          }
          if (!started || now - started < 1600) requestAnimationFrame(frame);
          else done(out);
        };
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
        requestAnimationFrame(frame);
      }));
      const fades = (values, label, rising) => {
        const between = values.filter((v) => v > 0.1 && v < 0.9).length;
        assert(between >= 2, `${label} passes through in-between opacities, got ${values.map((v) => v.toFixed(2)).join(" ")}`);
        assert(values.every((v, i) => i === 0 || (rising ? v >= values[i - 1] - 0.01 : v <= values[i - 1] + 0.01)), `${label} ${rising ? "only rises" : "only falls"}`);
        assert(Math.abs(values.at(-1) - (rising ? 1 : 0)) < 0.02, `${label} ends at ${rising ? 1 : 0}`);
      };
      fades(series.oldText, "the old text", false);
      fades(series.oldDrawing, "the old drawing", false);
      fades(series.newText, "the new text", true);
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

// Frame invariants against the approved demo (owner 2026-12-19, option A; table in docs/designs/site/detail-pages.md R9).
// Every animation frame for 1.5s after a step or a jump of several milestones: one text leaves (fading, never cut while it
// reads) and one comes in; nothing of a milestone in between ever shows; the year rolls once, from the first year to the
// last; the old drawing fades instead of vanishing. Times count from the frame the shown milestone changes.
const recordStep = (page, act) => page.evaluate(([kind, value]) => new Promise((done) => {
  const journey = document.querySelector(".about-journey");
  const level = (el) => {
    let v = 1;
    for (let n = el; n && n !== journey.parentElement; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (style.visibility === "hidden" || style.display === "none") return 0;
      v *= Number(style.opacity);
    }
    return v;
  };
  const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const inset = (el) => { const m = getComputedStyle(el).clipPath.match(/inset\(([^)]*)\)/); const [t = 0, r = t, b = t, l = r] = m ? m[1].split(" ").map(parseFloat) : []; return { t, r, b, l }; };
  // The rolling year as seen: a word swap shows only the visible words, each clipped by its own cell (a build without cells:
  // the word itself, so the recording still ends there).
  const words = (layer) => {
    const cells = [...layer.querySelectorAll(".about-journey__odo-swap > span")];
    // The part of each visible word inside its cell: the cell clips the word as it slides.
    const seen = (cell) => { const a = box(cell); const b = box(cell.firstElementChild ?? cell); return { l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) }; };
    return cells.length ? cells.filter((cell) => level(cell.firstElementChild ?? cell) > 0.02).map(seen).filter((q) => q.b - q.t > 1) : [box(layer)];
  };
  const rolls = [];
  const watch = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((node) => {
    const n = /** @type {Element} */ (node);
    if (n.nodeType === 1 && n.matches(".about-journey__odo-layer")) rolls.push([...n.querySelectorAll(".about-journey__odo-col > span, .about-journey__odo-swap")]
      .map((s) => ({ swap: s.matches(".about-journey__odo-swap"), digits: [...s.children].map((d) => d.textContent) })));
  })));
  watch.observe(document.body, { childList: true });
  const frames = [];
  const start = performance.now();
  const frame = () => {
    const layer = document.querySelector(".about-journey__odo-layer");
    frames.push({ t: performance.now() - start, y: /** @type {any} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY, layer: layer ? words(layer) : null, items: [...journey.querySelectorAll(".about-journey__item")].map((item) => {
      const copy = item.querySelector(".about-journey__copy");
      const year = item.querySelector(".about-journey__year > span");
      const thumb = item.querySelector(".about-journey__thumb");
      return { shown: item.classList.contains("is-shown"), copy: level(copy), year: level(year), text: year.textContent.trim(),
        thumb: level(thumb.querySelector(":scope > .about-journey__plate") ?? thumb.querySelector(":scope > svg") ?? thumb),
        copyBox: box(copy), clip: inset(copy), yearBox: box(year) };
    }) });
    if (performance.now() - start < 1500) requestAnimationFrame(frame);
    else { watch.disconnect(); done({ frames, rolls }); }
  };
  requestAnimationFrame(frame);
  if (kind === "key") document.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true }));
  else if (kind === "stop") /** @type {HTMLElement} */ (document.querySelectorAll(".about-journey__stop")[value]).click();
  // "press": the caller presses a real key once recording runs.
}), act);

const ON = 0.02;
const meets = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
const checkStep = ({ frames, rolls }, from, to) => {
  const faults = [];
  const at = (f) => `${Math.round(f.t)}ms`;
  // Sampling sanity: a missed stretch of frames would pass anything.
  frames.slice(1).forEach((f, k) => { if (f.t - frames[k].t > 150 * cpuThrottle()) faults.push(`no frame for ${Math.round(f.t - frames[k].t)}ms at ${at(f)}`); });
  const first = frames[0].items;
  let leaving = 1;
  for (const f of frames) {
    const live = f.items.map((it, i) => ({ ...it, i })).filter((it) => it.copy > ON);
    if (live.length > 2 || live.some((it) => it.i !== from && it.i !== to)) faults.push(`I1 texts shown ${live.map((it) => it.text)} at ${at(f)}`);
    f.items.forEach((it, i) => {
      if (i !== from && i !== to && (it.copy > ON || it.year > ON || it.thumb > ON)) faults.push(`I4 ${it.text} shows between ${first[from].text} and ${first[to].text} at ${at(f)}`);
      if (it.year > ON && !f.layer && i !== from && i !== to) faults.push(`I5 still year ${it.text} at ${at(f)}`);
    });
    const years = [...(f.layer ?? []), ...f.items.filter((it) => it.year > ON).map((it) => it.yearBox)].filter(Boolean);
    for (const it of live) {
      const seen = { l: it.copyBox.l + it.clip.l, t: it.copyBox.t + it.clip.t, r: it.copyBox.r - it.clip.r, b: it.copyBox.b - it.clip.b };
      if (years.some((y) => meets(seen, y))) faults.push(`I3 ${it.text} text meets the year at ${at(f)}`);
      // E3: the clip cuts only what would cross into the year above, nothing on the other sides.
      const needed = Math.max(0, it.yearBox.b - it.copyBox.t);
      if (it.clip.t > needed + 2 || it.clip.l > 1 || it.clip.r > 1 || it.clip.b > 1) faults.push(`E3 ${it.text} cut ${JSON.stringify(it.clip)} (needs top ${Math.round(needed)}) at ${at(f)}`);
    }
    const out = f.items[from];
    if (!out.shown) {
      if (out.copy > leaving + 0.01) faults.push(`I2 leaving text rose to ${out.copy.toFixed(2)} at ${at(f)}`);
      leaving = Math.min(leaving, out.copy);
    }
  }
  if (frames.at(-1).items[from].copy > ON) faults.push("I2 the leaving text is still there after 1.5s");
  const want = first[from].text !== first[to].text ? 1 : 0;
  if (rolls.length !== want) faults.push(`I5 ${rolls.length} year rolls, ${want} expected`);
  else if (want) {
    // Read at its start and at its end, the roll spells the first year and the last: each digit column passes the digits
    // between (its strip runs backwards going back); a word swaps old for new.
    const forward = to > from;
    const edge = (end) => rolls[0].map(({ swap, digits }) => (swap ? digits[end ? 1 : 0] : digits.at(end === forward ? -1 : 0))).join("");
    if (edge(false) !== first[from].text || edge(true) !== first[to].text) faults.push(`I5 the year rolls ${edge(false)} to ${edge(true)}, not ${first[from].text} to ${first[to].text}`);
  }
  // Envelope against the demo, from the frame the step switches: the old text and drawing ease out over about 380ms
  // (demo: text 0.98/0.81/0.53, drawing 0.86/0.60/0.25 at 100/200/300ms); the new text starts at about 220ms and is in by 700ms.
  const switched = frames.find((f) => !f.items[from].shown);
  if (!switched) return [...faults, "the step never switched"];
  const after = (ms) => frames.find((f) => f.t >= switched.t + ms) ?? frames.at(-1);
  const near = (v, lo, hi, what) => { if (v < lo || v > hi) faults.push(`E1 ${what} ${v.toFixed(2)} outside ${lo}-${hi}`); };
  near(after(100).items[from].copy, 0.7, 1, "old text at +100ms");
  near(after(300).items[from].copy, 0.2, 0.8, "old text at +300ms");
  near(after(100).items[from].thumb, 0.55, 1, "old drawing at +100ms");
  near(after(300).items[from].thumb, 0, 0.6, "old drawing at +300ms");
  const vanished = frames.find((f) => f.t >= switched.t && f.items[from].thumb <= ON);
  if (vanished && vanished.t - switched.t < 200) faults.push(`I6 old drawing gone in ${Math.round(vanished.t - switched.t)}ms`);
  const shows = frames.find((f) => f.t >= switched.t && f.items[to].copy > ON);
  const whole = frames.find((f) => f.t >= switched.t && f.items[to].copy > 0.98);
  // A jump of several milestones waits for the old text to go (J2), so its new text starts later than a step's.
  const jump = Math.abs(to - from) > 1;
  const [early, late, full] = jump ? [300, 560, 1070] : [120, 420, 950];
  if (!shows || shows.t - switched.t < early || shows.t - switched.t > late * Math.max(1, cpuThrottle() / 2)) faults.push(`E2 new text starts at ${shows ? Math.round(shows.t - switched.t) : "never"}ms (demo 220ms)`);
  if (!whole || whole.t - switched.t > full * Math.max(1, cpuThrottle() / 2)) faults.push(`E2 new text whole at ${whole ? Math.round(whole.t - switched.t) : "never"}ms (demo 700ms)`);
  if (jump) {
    // Owner 2026-12-20 ("Rời ngay khi bấm"): on a jump the old text leaves on the click, not when the glide lands. J1: the
    // first frame after the click has switched, and the old text is gone before the scroll stops. J2: the old and new texts
    // never both read above 0.1.
    if (switched !== frames[0]) faults.push(`J1 the old text waits ${Math.round(switched.t - frames[0].t)}ms after the click`);
    const stops = frames.findLast((f, k) => k > 0 && Math.abs(f.y - frames[k - 1].y) > 0.5) ?? frames[0];
    const gone = frames.find((f) => f.items[from].copy <= ON);
    if (!gone || gone.t > stops.t) faults.push(`J1 the old text is gone at ${gone ? Math.round(gone.t) : "never"}ms, the scroll stops at ${Math.round(stops.t)}ms`);
    const both = frames.find((f) => f.items[from].copy > 0.1 && f.items[to].copy > 0.1);
    if (both) faults.push(`J2 old ${both.items[from].copy.toFixed(2)} and new ${both.items[to].copy.toFixed(2)} text at ${at(both)}`);
  }

  return faults;
};

for (const [width, height] of [[375, 812], [844, 390], [1440, 900]]) {
  test(`${width}x${height}: steps and jumps match the approved demo frame by frame`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, width < 981 ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => (/** @type {any} */ (window).TruongThinhMotion?.setLogicalScroll?.(y) ? 0 : scrollTo(0, y)), Math.round(top - height * 0.5 + 6.85 * height * 0.8));
      await shownIs(page, 6);
      const faults = [];
      // 2020 > 2021 > 2020 one step each, then by the year marks 2020 > 2005, 2005 > Today, Today > 2021 and 2021 > the 2000s
      // (owner 2026-12-19: from 2021 the year rolls once to "Những năm 2000" and the text goes there seamlessly), then one step on to 2005:
      // the decade label is as large as the years (owner 2026-12-20) and may take two lines where 2005 takes one.
      /** @type {[[string, string | number], number, number][]} */
      const steps = [[["key", "PageDown"], 6, 7], [["key", "PageUp"], 7, 6], [["stop", 1], 6, 1], [["stop", 8], 1, 8],
        [["stop", 7], 8, 7], [["stop", 0], 7, 0], [["key", "PageDown"], 0, 1]];
      for (const [act, from, to] of steps) {
        await settled(page);
        faults.push(...checkStep(await recordStep(page, act), from, to).map((f) => `${from + 1}>${to + 1}: ${f}`));
        await shownIs(page, to);
      }
      // First frame of each kind of fault, so every broken invariant shows.
      const kinds = new Map(faults.map((f) => /** @type {[string, string]} */ ([f.replace(/ at \d+ms$/, "").replace(/[\d.]+(?=[ ,)}])/g, "#"), f])).reverse());
      assert.deepEqual([...kinds.values()].reverse(), [], "frame invariants");
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

// A real Page Down at 1440x900 (the other steps here dispatch the key): 2021 shows once and the year rolls once. A probe that
// scrolled natively under the smooth scroller saw its glide start ~550ms late and 2020 come back; the hold now waits for the
// scroll to arrive instead of counting updates.
test("1440x900: a real Page Down shows 2021 once even when the glide starts late", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1440, 900), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
    const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
    await page.evaluate((y) => (/** @type {any} */ (window).TruongThinhMotion?.setLogicalScroll?.(y) ? 0 : scrollTo(0, y)), Math.round(top - 450 + 6.85 * 900 * 0.8));
    await shownIs(page, 6);
    await settled(page);
    const recording = recordStep(page, ["press"]);
    await page.waitForFunction(() => true);
    await page.keyboard.press("PageDown");
    const faults = checkStep(await recording, 6, 7);
    assert.deepEqual([...new Set(faults.map((f) => f.replace(/ at \d+ms$/, "")))], [], "frame invariants");
  } finally {
    await context.close();
    await browser.close();
  }
});
