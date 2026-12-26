// About R9, owner 2026-12-22: a dragged scrollbar, or the line of year marks on a phone, scrubs the timeline like a video; a wheel,
// key or mark plays one milestone (a finger: about-journey-touch). One milestone in every frame either way, and the bar meets its mark. In its own file
// so CI's red-before check, capped at four minutes a file, can see it fail on the code before.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-scrub.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL, frames, launchBrowser, openPage, quietFor, scrollByDistance, viewportAt, MOTION } from "./harness.mjs";
import { SETTLE, logicalScroll, settledOn, shownIs, stepAt } from "./about-journey-helpers.mjs";

// Records every frame: how many milestones can be seen, which one, and how far the bar's tip is from its mark (in marks).
const watchStage = (page) => page.evaluate(() => {
  const w = /** @type {any} */ (window);
  cancelAnimationFrame(w.stageFrame);
  const journey = document.querySelector(".about-journey");
  const items = [...journey.querySelectorAll(".about-journey__item")];
  const stops = [...journey.querySelectorAll(".about-journey__stop")];
  const bar = journey.querySelector(".about-journey__rail-fill");
  const middle = (el) => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; };
  w.stage = [];
  const look = () => {
    const seen = items.map((item, i) => (item.checkVisibility({ opacityProperty: true }) ? i : -1)).filter((i) => i >= 0);
    w.stage.push({ seen, off: (bar.getBoundingClientRect().bottom - middle(stops[seen[0] ?? 0])) / (middle(stops[1]) - middle(stops[0])) });
    w.stageFrame = requestAnimationFrame(look);
  };
  look();
});
// The milestones seen since the last call, in order. Never two in one frame.
const stagePath = async (page, what) => {
  // The frame a wait saw may not be recorded yet.
  await frames(page, 3);
  const stage = await page.evaluate(() => /** @type {any} */ (window).stage.splice(0));
  assert(stage.length > 5 && stage.every((frame) => frame.seen.length === 1), `${what}: one milestone in every frame, got ${JSON.stringify(stage.find((frame) => frame.seen.length !== 1))}`);
  const path = stage.map((frame) => frame.seen[0]).filter((k, i, all) => k !== all[i - 1]);
  // How far the bar is from its mark two frames after a milestone comes on.
  const late = stage.flatMap((frame, i) => (i > 0 && frame.seen[0] !== stage[i - 1].seen[0] ? [Math.abs((stage[i + 2] ?? stage.at(-1)).off)] : []));
  return { path, late };
};

test("1280: wheel, keys and marks play one milestone at a time, the bar meets its mark; a dragged scrollbar scrubs", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1280, 800), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 3, SETTLE));
    await shownIs(page, 2);
    await page.mouse.move(900, 500);
    await watchStage(page);
    for (const [what, act, path] of /** @type {[string, () => Promise<unknown>, number[]][]} */ ([
      ["wheel", () => scrollByDistance(page, 120, { step: 120, maxTurns: 1 }), [2, 3]],
      ["Page Up", () => page.keyboard.press("PageUp"), [3, 2]],
      // A short scroll by key moves on to the next milestone; it is not pulled back.
      ["arrow key", () => page.keyboard.press("ArrowDown"), [2, 3]],
      ["far mark", () => page.locator(".about-journey__stop").nth(7).click(), [3, 7]],
    ])) {
      await act();
      await settledOn(page, path[1] + 1);
      await quietFor(page, 700);
      const seen = await stagePath(page, what);
      assert.deepEqual(seen.path, path, `${what}: only the old and the new milestone show`);
      assert(seen.late.every((off) => off < 0.15), `${what}: the bar is ${seen.late} marks from its mark as the milestone comes on`);
    }
    // The page's own scrollbar, dragged up: the milestones pass in order, stand while it is held, and settle on release.
    const thumb = await page.evaluate(() => { const box = [...document.querySelectorAll(".c-scrollbar_thumb")].at(-1).getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
    await page.mouse.move(thumb.x, thumb.y);
    await page.mouse.down();
    for (let i = 1; i <= 40; i++) {
      await page.mouse.move(thumb.x, thumb.y - i * 3);
      await frames(page, 1);
    }
    await quietFor(page, 1200);
    const held = await page.evaluate(() => /** @type {any} */ (window).stage.at(-1).off);
    await quietFor(page, 600);
    assert(Math.abs(await page.evaluate(() => /** @type {any} */ (window).stage.at(-1).off) - held) < 0.05, "a held scrollbar holds the stage");
    const { path } = await stagePath(page, "scrollbar");
    assert(path.length > 2 && path.every((k, i) => k === 7 - i), `the scrollbar passes the milestones in order: ${path}`);
    await page.mouse.up();
    await settledOn(page, path.at(-1) + 1);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-22 ("khi kéo scrollbar tua kiểu video, thành timeline bị flicking"): the drawing slides in on an opaque canvas
// and passed over the bar beside it, which vanished for a few frames at every change. The DOM was right all along.
for (const width of [412, 700]) {
  test(`${width}px: a drawing sliding in never covers the bar`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, 900), MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned");
      // Hold the scroll as a dragged thumb does, or the page would settle on a milestone.
      await page.evaluate(() => document.documentElement.classList.add("has-scroll-dragging"));
      const covered = [];
      for (let t = 0.6; t < 0.95; t += 0.02) {
        await logicalScroll(page, await stepAt(page, 3, SETTLE + t));
        await frames(page, 2);
        covered.push(await page.evaluate(() => {
          const bar = document.querySelector(".about-journey__rail-fill").getBoundingClientRect();
          const thumb = document.querySelector(".about-journey__item.is-shown .about-journey__thumb").getBoundingClientRect();
          // Beside the drawing, between two marks.
          const [a, b] = [0, 1].map((i) => { const box = document.querySelectorAll(".about-journey__stop")[i].getBoundingClientRect(); return box.top + box.height / 2; });
          const stack = document.elementsFromPoint(bar.left + bar.width / 2, (a + b) / 2);
          const drawing = stack.findIndex((el) => el.closest(".about-journey__thumb"));
          return { over: drawing >= 0 && drawing < stack.findIndex((el) => el.closest(".about-journey__rail")), reaches: thumb.left < bar.right };
        }));
      }
      assert(covered.some((at) => at.reaches), "the drawing passes the bar at this width, or the test checks nothing");
      assert.equal(covered.filter((at) => at.over).length, 0, "places where the drawing lies over the bar");
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("1280: a mark clicked before the stage pins goes straight there; Tab into the text keeps the milestone; quick steps leave no print behind", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1280, 800), MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    // A fifth of a screen above the pinned stretch.
    await logicalScroll(page, await stepAt(page, 1, 0.3));
    await shownIs(page, 0);
    await watchStage(page);
    // A mouse click where it stands: a locator click may first scroll the root under the smooth scroller, which no reader can.
    const at = await page.locator(".about-journey__stop").nth(5).boundingBox();
    // The entry veil covers the page for a moment after the load.
    await page.waitForFunction(() => !document.body.classList.contains("is-transitioning"));
    await page.mouse.click(at.x + at.width - 6, at.y + at.height / 2);
    // The page glides there: measure its place once it stands.
    await quietFor(page, 2000);
    await settledOn(page, 6);
    assert.deepEqual((await stagePath(page, "mark before the pin")).path, [0, 5]);
    await quietFor(page, 1800);
    await page.locator(".about-journey__stop").nth(8).focus();
    await page.locator(".about-journey__stop").nth(5).press("Enter");
    await page.locator(".about-journey__stop").nth(8).focus();
    await page.keyboard.press("Tab");
    await quietFor(page, 1800);
    assert.deepEqual((await stagePath(page, "Tab")).path, [5], "Tab into the shown text stays on its milestone");
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector(".about-journey__item.is-shown .about-journey__copy")), true, "the shown text takes the focus");
    await settledOn(page, 6);
    for (const key of ["PageUp", "PageUp", "PageUp", "PageUp"]) {
      await page.keyboard.press(key);
      await quietFor(page, 600);
    }
    await settledOn(page, 2);
    await page.waitForFunction(() => !document.querySelector(".about-journey__thumb canvas:not(.about-journey__plate)"));
  } finally {
    await context.close();
    await browser.close();
  }
});

test("412px: dragging the line of marks scrubs, a tap on a mark jumps, a finger beside it scrubs too", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { ...viewportAt(412, 915), hasTouch: true, isMobile: true }, MOTION);
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 3, SETTLE));
    await shownIs(page, 2);
    await quietFor(page, 700);
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const mark = (i) => page.evaluate((n) => {
      const [a, b] = [0, 8].map((k) => { const box = document.querySelectorAll(".about-journey__stop")[k].getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
      return { x: a.x, y: a.y + (b.y - a.y) * n / 8 };
    }, i);
    const along = async (from, to, beside = 0) => {
      const [a, b] = [await mark(from), await mark(to)];
      await touch("touchStart", a);
      for (let i = 1; i <= 20; i++) {
        await touch("touchMove", { x: a.x + beside * i / 20, y: a.y + (b.y - a.y) * i / 20 });
        await frames(page, 1);
      }
    };
    await watchStage(page);
    // The finger drifts off the line and the drag holds on to it; between two marks the stage stands until it lets go.
    await along(2, 4.8, 90);
    await quietFor(page, 600);
    const off = await page.evaluate(() => /** @type {any} */ (window).stage.at(-1).off);
    assert(Math.abs(off + 0.2) < 0.05, `the bar stays under the finger while it is held: ${off}`);
    await touch("touchEnd");
    await settledOn(page, 6);
    assert.deepEqual((await stagePath(page, "drag down")).path, [2, 3, 4, 5]);
    // Past the end of the line, and a drag the system takes away.
    await along(5, 9);
    await touch("touchCancel");
    await settledOn(page, 9);
    assert.deepEqual((await stagePath(page, "drag past the end")).path, [5, 6, 7, 8]);
    await quietFor(page, 700);
    await touch("touchStart", await mark(1));
    await touch("touchEnd");
    await settledOn(page, 2);
    assert.deepEqual((await stagePath(page, "tap")).path, [8, 1]);
    await quietFor(page, 700);
    await touch("touchStart", { x: 250, y: 420 });
    for (let i = 1; i <= 8; i++) {
      await touch("touchMove", { x: 250, y: 420 - i * 40 });
      await frames(page, 1);
    }
    await quietFor(page, 200);
    await touch("touchEnd");
    await settledOn(page, 3);
    assert.deepEqual((await stagePath(page, "swipe")).path, [1, 2]);
  } finally {
    await context.close();
    await browser.close();
  }
});

// Owner 2026-12-22 ("đôi lúc title milestone bị trôi theo trang, khó tái hiện"): the rolling year was laid over the page, so when
// the reader scrolled on before it had finished, the stage left with the page and the title stayed behind. Every frame: one
// title, at its place in the stage.
for (const [name, viewport, from, way] of /** @type {[string, any, number, number][]} */ ([
  ["1280 up past the first", viewportAt(1280, 800), 2, -1],
  ["1440 down past the last", viewportAt(1440, 900), 8, 1],
  ["412 up past the first", { ...viewportAt(412, 915), hasTouch: true, isMobile: true }, 2, -1],
])) {
  test(`${name}: the title leaves with its stage while the year still rolls`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewport, MOTION);
    try {
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned");
      await page.waitForFunction(() => !document.body.classList.contains("is-transitioning"));
      let left = 0;
      await logicalScroll(page, await stepAt(page, from, SETTLE));
      for (const wait of [0, 150, 300]) {
        // Back by its mark, as a reader would.
        await page.evaluate((i) => { /** @type {HTMLElement} */ (document.querySelectorAll(".about-journey__stop")[i]).click(); }, from - 1);
        await quietFor(page, 2400);
        await settledOn(page, from);
        await page.evaluate(() => {
          const w = /** @type {any} */ (window);
          const list = document.querySelector(".about-journey__list");
          const spans = [...list.querySelectorAll(".about-journey__year > span")];
          const items = [...list.querySelectorAll(".about-journey__item")];
          w.titles = [];
          const home = list.getBoundingClientRect().top;
          const look = () => {
            const layers = [...document.querySelectorAll(".about-journey__odo-layer")];
            const still = spans.filter((span, i) => items[i].checkVisibility({ opacityProperty: true }) && span.checkVisibility({ visibilityProperty: true }));
            const top = list.getBoundingClientRect().top;
            w.titles.push({ count: layers.length + still.length, rolling: layers.length > 0, moved: Math.abs(top - home),
              place: (layers[0] ?? still[0])?.getBoundingClientRect().top - top });
            w.titleFrame = requestAnimationFrame(look);
          };
          look();
        });
        // The step starts the roll; the page leaves while it runs, by script, so neither the wheel's distance (it differs per
        // platform) nor a slow machine decides whether it is off in time.
        await page.keyboard.press(way > 0 ? "PageDown" : "PageUp");
        await page.evaluate(([ms, dy]) => new Promise((done) => {
          const motion = /** @type {import("./about-journey-helpers.mjs").JourneyWindow} */ (window).TruongThinhMotion;
          let seen = 0;
          const leave = (now) => {
            if (document.querySelector(".about-journey__odo-layer")) seen ||= now;
            if (!seen || now - seen < ms) requestAnimationFrame(leave);
            else done(motion.setLogicalScroll(motion.getLogicalScroll() + dy));
          };
          requestAnimationFrame(leave);
        }), [wait, way * 700]);
        await quietFor(page, 900);
        const titles = await page.evaluate(() => { const w = /** @type {any} */ (window); cancelAnimationFrame(w.titleFrame); w.pushed = undefined; return w.titles; });
        assert.deepEqual([...new Set(titles.map((t) => t.count))], [1], `${wait}ms: one title in every frame`);
        const off = Math.max(...titles.map((t) => Math.abs(t.place - titles[0].place)));
        assert(off <= 1.5, `${wait}ms: the title strays ${Math.round(off)}px from its place in the stage`);
        left += titles.filter((t) => t.rolling && t.moved > 2).length;
      }
      assert(left > 0, "the stage left while the year rolled, or the test checks nothing");
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("1280: a held scrollbar draws no print layer and shows no vector drawing while it moves; the layers come before and after", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1280, 800), MOTION);
  try {
    // Counts the work, not the milliseconds: a layer is drawn in SVG pieces, each one an image painted on a canvas.
    await page.addInitScript(() => {
      const work = /** @type {any} */ (window).work = { pieces: 0, held: 0, vectors: 0, lines: 0 };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = /** @type {any} */ (function drawImage(...args) {
        if (args[0] instanceof HTMLImageElement) work[document.documentElement.classList.contains("has-scroll-dragging") ? "held" : "pieces"] += 1;
        return /** @type {any} */ (draw).apply(this, args);
      });
    });
    const work = () => page.evaluate(() => /** @type {any} */ (window).work);
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    // Grab the thumb at the page top at once, before any layer is drawn, and drag through the nine milestones.
    const thumb = await page.evaluate(() => {
      const box = [...document.querySelectorAll(".c-scrollbar_thumb")].at(-1).getBoundingClientRect();
      const track = [...document.querySelectorAll(".c-scrollbar")].at(-1).getBoundingClientRect().height;
      return { x: box.left + box.width / 2, y: box.top + box.height / 2, share: track / document.querySelector("[data-scroll-container]").scrollHeight };
    });
    const [from, to] = [await stepAt(page, 1, 0), await stepAt(page, 9, SETTLE)].map((y) => thumb.y + y * thumb.share);
    await page.mouse.move(thumb.x, thumb.y);
    await page.mouse.down();
    const moves = 90;
    for (let i = 0; i <= moves; i++) {
      await page.mouse.move(thumb.x, from + ((to - from) * i) / moves);
      await frames(page, 1);
      await page.evaluate(() => {
        const shown = document.querySelector(".about-journey__item.is-shown .about-journey__thumb");
        const box = shown?.getBoundingClientRect();
        if (!box || box.bottom < 0 || box.top > innerHeight || shown.querySelector(".about-journey__plate")) return;
        const count = /** @type {any} */ (window).work;
        if (shown.querySelector(":scope > svg").checkVisibility({ visibilityProperty: true })) count.vectors += 1;
        if (shown.querySelector(":scope > canvas")) count.lines += 1;
      });
    }
    const held = await work();
    assert.equal(held.held, 0, "layer pieces drawn while the scrollbar is held");
    assert.equal(held.vectors, 0, "moves that showed the whole vector drawing");
    assert(held.lines > moves / 2, `the drawing shows its lines meanwhile, on ${held.lines} of ${moves} moves`);
    // Let go: the milestone is whole, then its layer comes.
    await page.mouse.up();
    await page.locator(".about-journey__item.is-shown .about-journey__plate").waitFor({ timeout: 20_000 });
    assert((await work()).pieces > 0);
    // Left alone at the page top the layers get drawn, so a later drag finds them.
    await page.reload({ waitUntil: "load" });
    await page.evaluate(() => /** @type {any} */ (window).TruongThinhMotion.setLogicalScroll(0));
    await page.locator(".about-journey__plate").first().waitFor({ state: "attached", timeout: 20_000 });
  } finally {
    await context.close();
    await browser.close();
  }
});

// Card #1823: on a Galaxy A05s the first drag along the line of marks stood still for 0.4 to 0.8s at a time.
test("412px: a drag along the line of marks draws no print layer and shows no vector drawing on the way, there and back", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { ...viewportAt(412, 915), hasTouch: true, isMobile: true }, MOTION);
  try {
    await page.addInitScript(() => {
      const work = /** @type {any} */ (window).work = { held: false, pieces: 0, gpu: 0, vectors: [], lines: 0 };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = /** @type {any} */ (function drawImage(...args) {
        if (args[0] instanceof HTMLImageElement) {
          if (work.held) work.pieces += 1;
          if (!this.getContextAttributes().willReadFrequently) work.gpu += 1;
        }
        return /** @type {any} */ (draw).apply(this, args);
      });
    });
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 1, SETTLE));
    await shownIs(page, 0);
    const [a, b] = await page.evaluate(() => [0, 8].map((k) => {
      const box = document.querySelectorAll(".about-journey__stop")[k].getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }));
    // Grab the line as soon as the page's opening veil lets a finger through, before the nine are drawn.
    await page.waitForFunction(({ x, y }) => document.elementFromPoint(x, y)?.closest(".about-journey__index"), a);
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", a);
    const moves = 60;
    for (let i = 1; i <= 2 * moves; i++) {
      const part = i <= moves ? i / moves : 2 - i / moves;
      await touch("touchMove", { x: a.x, y: a.y + (b.y - a.y) * part });
      await frames(page, 1);
      // The piece under way as the drag begins is finished, and the milestone at rest leaves as it stands.
      await page.evaluate((n) => {
        const { work } = /** @type {any} */ (window);
        if (n < 10) return;
        work.held = true;
        const shown = document.querySelector(".about-journey__item.is-shown .about-journey__thumb");
        if (shown.querySelector(".about-journey__plate")) return;
        if (shown.querySelector(":scope > svg").checkVisibility({ visibilityProperty: true })) work.vectors.push(n);
        if (shown.querySelector(":scope > canvas")) work.lines += 1;
      }, i);
    }
    const held = await page.evaluate(() => {
      const { work } = /** @type {any} */ (window);
      work.held = false;
      return { ...work };
    });
    assert.equal(held.pieces, 0, "layer pieces drawn while the line is held");
    assert.deepEqual(held.vectors, [], "moves that showed the whole vector drawing");
    assert(held.lines > moves / 2, `the drawing shows its lines meanwhile, on ${held.lines} moves`);
    // Let go: the layers come, and none of their pieces is painted on a GPU canvas.
    await touch("touchEnd");
    await page.locator(".about-journey__item.is-shown .about-journey__plate").waitFor({ timeout: 20_000 });
    assert.equal(await page.evaluate(() => /** @type {any} */ (window).work.gpu), 0, "SVG pieces painted on a GPU canvas");
  } finally {
    await context.close();
    await browser.close();
  }
});

for (const [width, height] of [[1280, 800], [412, 915]]) {
  test(`${width}: a milestone reached without a drag shows its whole drawing when no print layer can be drawn`, async () => {
    const browser = await launchBrowser();
    const { context, page } = await openPage(browser, viewportAt(width, height), MOTION);
    try {
      await page.addInitScript(() => { HTMLImageElement.prototype.decode = () => Promise.reject(new Error("no decode")); });
      await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
      await page.waitForSelector(".about-journey.is-pinned");
      for (const n of [1, 5, 7]) {
        await logicalScroll(page, await stepAt(page, n, SETTLE));
        await shownIs(page, n - 1);
        await page.locator(".about-journey__item.is-shown .about-journey__thumb > svg").waitFor({ timeout: 5000 });
      }
    } finally {
      await context.close();
      await browser.close();
    }
  });
}

test("1280: the print layers are rasterised on the CPU, and a step there before them draws the lines, never the whole vector", async () => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, viewportAt(1280, 800), MOTION);
  try {
    // An SVG piece painted on a GPU canvas holds up every frame on screen while the reader scrolls (card #1729).
    await page.addInitScript(() => {
      const work = /** @type {any} */ (window).work = { cpu: 0, gpu: 0 };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = /** @type {any} */ (function drawImage(...args) {
        if (args[0] instanceof HTMLImageElement) work[this.getContextAttributes().willReadFrequently ? "cpu" : "gpu"] += 1;
        return /** @type {any} */ (draw).apply(this, args);
      });
      // ?wait: the layers never get ready.
      if (location.search === "?wait") HTMLImageElement.prototype.decode = () => new Promise(() => {});
    });
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelectorAll(".about-journey__plate").length === 9, null, { timeout: 60_000 });
    const work = await page.evaluate(() => /** @type {any} */ (window).work);
    assert(work.cpu > 0);
    assert.equal(work.gpu, 0, "SVG pieces painted on a GPU canvas");

    await page.goto(`${BASE_URL}/about/?wait`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await logicalScroll(page, await stepAt(page, 4, SETTLE));
    await shownIs(page, 3);
    await page.evaluate(() => {
      const seen = /** @type {any} */ (window).seen = { lines: 0, vector: 0 };
      const thumb = document.querySelector('[data-journey-step="5"] .about-journey__thumb');
      const look = () => {
        if (thumb.closest(".is-shown")) {
          if (thumb.querySelector(":scope > svg").checkVisibility({ visibilityProperty: true })) seen.vector += 1;
          else if (thumb.querySelector(":scope > canvas")) seen.lines += 1;
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.keyboard.press("PageDown");
    await settledOn(page, 5);
    await quietFor(page, 700);
    const seen = await page.evaluate(() => /** @type {any} */ (window).seen);
    assert(seen.lines > 0);
    assert.equal(seen.vector, 0, "frames that showed the whole vector during the step");
  } finally {
    await context.close();
    await browser.close();
  }
});
