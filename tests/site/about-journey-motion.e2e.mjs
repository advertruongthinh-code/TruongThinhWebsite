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

// Owner video 2026-12-14 (staging, phone): the rolling year showed at 16px and off its place, the old and new text showed on
// top of each other, the landscape milestone sat on the year marks with its text gone, and turning the phone lost the
// milestone. Each frame of a step is sampled here.
for (const [width, height] of [[390, 844], [844, 390]]) {
  test(`${width}x${height} phone, mid-step: the year rolls at the title's size and place, one text at a time, all in view`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, { width, height, isMobile: true, hasTouch: true });
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned", { timeout: 10_000 });
      const top = await page.evaluate(() => document.querySelector(".about-journey").getBoundingClientRect().top + scrollY);
      await page.evaluate((y) => scrollTo(0, y - innerHeight * 0.5 + 1.85 * innerHeight * 0.8), top);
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
  const { context, page } = await openPage(browser, { width: 390, height: 844, isMobile: true, hasTouch: true });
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
      return { offset: /** @type {HTMLElement} */ (document.querySelector(".about-journey")).style.getPropertyValue("--about-journey-text-top"),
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
    const { context, page } = await openPage(browser, touch ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height));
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
    const { context, page } = await openPage(browser, touch ? { width, height, isMobile: true, hasTouch: true } : viewportAt(width, height));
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
