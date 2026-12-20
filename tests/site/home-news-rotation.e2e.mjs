// Home News rotation (news R4, owner 2026-11-29, motion B 2026-12-01): 3 cells at every width, each turns to the next free post of the shuffled set after 8s
// in a 0.4s wave, no post in two cells, block height steady; a mouse on one post pauses that cell only; reduced motion only shuffles.
import assert from "node:assert/strict";
import { BASE_URL, SOFT, VIEWPORTS, launchBrowser, openPage, trackMotion, viewportAt, MOTION } from "./harness.mjs";

const shown = () => [...document.querySelectorAll(".home-news__cell")]
  .map((cell) => [...cell.querySelectorAll(".home-news__item:not([data-idle])")].map((link) => link.getAttribute("href")));

// Logs each post added to a cell for `ms`, with the block height before and after.
const watch = (ms) => new Promise((resolve) => {
  const t0 = performance.now(), log = [], cells = [...document.querySelectorAll(".home-news__cell")];
  const block = document.querySelector(".home-news");
  const before = block.getBoundingClientRect().height;
  const observer = new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
    if (node.classList?.contains("home-news__item") && cells.includes(record.target)) log.push([cells.indexOf(record.target), performance.now() - t0]);
  })));
  observer.observe(block, { childList: true, subtree: true });
  setTimeout(() => { observer.disconnect(); resolve({ log, before, after: block.getBoundingClientRect().height }); }, ms);
});

const browser = await launchBrowser();
try {
  for (const [name, viewport] of Object.entries({ desktop: VIEWPORTS.desktop, a04s: VIEWPORTS.a04s })) {
    const { context, page } = await openPage(browser, viewport, MOTION);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      const first = await page.evaluate(shown);
      assert.equal(first.length, 3, `${name}: 3 cells`);
      assert.ok(first.every((cell) => cell.length === 1), `${name}: one post per cell at rest`);
      // 11.5s: the third turn (from 8.8s, 1.6s long: 0.9s push, then the text rises) has finished.
      const { log, before, after } = await page.evaluate(watch, 11500);
      assert.deepEqual(log.map(([cell]) => cell), [0, 1, 2], `${name}: wave order ${JSON.stringify(log)}`);
      if (SOFT) {
      assert.ok(log[0][1] > 7500, `${name}: first push after 8s`);
      log.slice(1).forEach(([cell, time], step) => assert.ok(Math.abs(time - log[step][1] - 400) < 200, `${name}: cell ${cell} gap`));
      }
      assert.equal(Math.round(after), Math.round(before), `${name}: block height steady`);
      const next = (await page.evaluate(shown)).flat();
      assert.equal(new Set(next).size, 3, `${name}: no post in two cells`);
      assert.ok(next.every((href) => !first.flat().includes(href)), `${name}: a set of 8 shows 3 new posts`);
    } finally {
      await context.close();
    }
  }

  // The block and its cover frames have their final size from the first frame: without home-news.mjs they match the rotating page,
  // so mounting the rotator moves nothing on a phone (nightly entry and media, owner 2026-12-01).
  for (const width of [320, 390]) {
    const { context, page } = await openPage(browser, viewportAt(width, 844), MOTION);
    try {
      const geometry = () => ({
        block: document.querySelector(".home-news").getBoundingClientRect().height,
        frames: [...document.querySelectorAll(".home-news__media")]
          .filter((frame) => frame.checkVisibility({ visibilityProperty: true }))
          .map((frame) => Math.round(frame.getBoundingClientRect().height * 2) / 2).sort((a, b) => a - b),
      });
      await page.route("**/home-news.mjs*", (route) => route.abort("failed"));
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const before = await page.evaluate(geometry);
      await page.unroute("**/home-news.mjs*");
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.evaluate(() => document.fonts.ready);
      const after = await page.evaluate(geometry);
      assert.ok(Math.abs(after.block - before.block) <= 0.5, `${width}px: block ${before.block} without the rotator, ${after.block} with it`);
      assert.deepEqual(after.frames, before.frames, `${width}px: cover frames keep their size`);
    } finally {
      await context.close();
    }
  }

  // Soft gate (card #1672): the motion B timing and offsets below are owner-approved baselines.
  // Motion B (owner 2026-12-01, upward push 2026-12-13): only the cover pushes up, inside its frame; the old text fades out, then the new group and title rise
  // 60px and fade in after the 0.9s push, the title 0.1s later.
  if (SOFT) {
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      // Whatever post sits last in cell 1 is the shown one at rest and the incoming one during a push.
      const title = ".home-news__cell:first-child > .home-news__item:last-child .home-news__title";
      const incoming = () => page.waitForFunction(() => document.querySelector(".home-news__cell")
        .querySelectorAll(":scope > .home-news__item").length > 1 && document.querySelector(".home-news__cell .home-news__item:last-child")
        .getAnimations({ subtree: true }).length > 0, null, { timeout: 10_000 });
      const sample = page.evaluate(() => new Promise((resolve) => {
        const cell = document.querySelector(".home-news__cell");
        new MutationObserver((records, observer) => {
          const post = records.flatMap((record) => [...record.addedNodes]).find((node) => node.classList?.contains("home-news__item"));
          if (!post) return;
          observer.disconnect();
          const t0 = performance.now(), frame = post.querySelector(".home-news__media").getBoundingClientRect(), log = [];
          const tick = () => {
            const t = performance.now() - t0, image = post.querySelector(".home-news__media img").getBoundingClientRect();
            const heading = post.querySelector(".home-news__title");
            log.push({ t, image: image.top - frame.top, height: frame.height, opacity: Number(getComputedStyle(heading).opacity), y: heading.getBoundingClientRect().top });
            if (t < 2200) requestAnimationFrame(tick); else resolve(log);
          };
          requestAnimationFrame(tick);
        }).observe(cell, { childList: true });
      }));
      const { samples } = await trackMotion(page, title, incoming, 11_000);
      const xs = samples.map(([x]) => x), ys = samples.map(([, y]) => y);
      assert.ok(Math.max(...xs) - Math.min(...xs) <= 1, `the title never slides sideways: x ${Math.min(...xs)}-${Math.max(...xs)}`);
      assert.ok(Math.max(...ys) - Math.min(...ys) >= 50, `the title rises about 60px: y ${Math.min(...ys)}-${Math.max(...ys)}`);
      const log = await sample;
      const early = log.filter(({ t }) => t > 50 && t < 300);
      assert.ok(early.length && early.every(({ image, height }) => image > height * 0.3), `the cover enters from the bottom of its frame: ${JSON.stringify(early[0])}`);
      assert.ok(log.filter(({ t }) => t < 850).every(({ opacity }) => opacity < 0.05), "the new title waits for the push");
      const end = log.at(-1), rest = log.filter(({ t }) => t > 1900);
      assert.ok(rest.every(({ opacity, y }) => opacity > 0.99 && Math.abs(y - end.y) < 0.5) && Math.abs(end.image) < 0.5,
        `the turn has settled by 1.9s: ${JSON.stringify(rest[0])}`);
    } finally {
      await context.close();
    }
  }
  }

  // A whole-block pause in the middle of a turn (hero pause button, menu, tab hidden, block off screen) or a mouse on that cell: the
  // turn jumps to its end so the cell never holds a cover with no text or another post's text ("Read more" shows on hover), and
  // resuming never replays a part that had already finished.
  for (const [pauseAt, check, how] of [[150, "whole turn shown while paused early", "block"], [500, "text shown while paused", "block"],
    [1100, "no replay after resume", "block"], [300, "a mouse mid turn shows the whole post", "hover"]]) {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      const { paused, log } = await page.evaluate(([at, by]) => new Promise((resolve) => {
        const cell = document.querySelector(".home-news__cell");
        new MutationObserver((records, observer) => {
          const post = records.flatMap((record) => [...record.addedNodes]).find((node) => node.classList?.contains("home-news__item"));
          if (!post) return;
          observer.disconnect();
          const frame = post.querySelector(".home-news__media").getBoundingClientRect();
          const read = () => ({
            image: post.querySelector(".home-news__media img").getBoundingClientRect().left - frame.left,
            title: Number(getComputedStyle(post.querySelector(".home-news__title")).opacity),
          });
          const hold = (on) => (by === "hover"
            ? cell.dispatchEvent(new PointerEvent(on ? "pointerenter" : "pointerleave", { pointerType: "mouse" }))
            : document.body.classList.toggle("motion-paused", on));
          setTimeout(() => {
            hold(true);
            setTimeout(() => {
              const paused = read(), log = [], t0 = performance.now();
              hold(false);
              const tick = () => {
                log.push(read());
                if (performance.now() - t0 < 900) requestAnimationFrame(tick); else resolve({ paused, log });
              };
              requestAnimationFrame(tick);
            }, 300);
          }, at);
        }).observe(cell, { childList: true });
      }), [pauseAt, how]);
      assert.ok(paused.title > 0.99, `${check}: paused at ${pauseAt}ms, title opacity ${paused.title}`);
      if (SOFT) {
      // The cell never pairs one post's cover with another post's text: a pause ends the whole turn on the new post.
      assert.ok(Math.abs(paused.image) < 1, `${check}: paused at ${pauseAt}ms, the new cover is in place (offset ${paused.image})`);
      if (pauseAt > 900) {
        assert.ok(log.every(({ image }) => Math.abs(image) < 1), `${check}: the cover stays in place: ${JSON.stringify(log.find(({ image }) => Math.abs(image) >= 1))}`);
      }
      }
      if (Number(pauseAt) > 900) {
        assert.ok(log.every(({ title }) => title > 0.99), `${check}: the title stays shown`);
      }
    } finally {
      await context.close();
    }
  }

  // A turn readied while the block is paused (the hero pause pressed while the next cover decodes) is dropped: the cell keeps its post.
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      // Idle covers are not loaded yet; hold every image request from now on so the next cover is still decoding when we pause.
      await page.route(/\.(avif|webp|jpe?g|png)(\?|$)/, async (route) => { await new Promise((resolve) => setTimeout(resolve, 2500)); await route.continue(); });
      const { before, after, pushed } = await page.evaluate(() => new Promise((resolve) => {
        const grid = document.querySelector(".home-news__grid");
        const shown = () => [...grid.querySelectorAll(".home-news__item:not([data-idle])")].map((post) => post.getAttribute("href"));
        new MutationObserver((records, observer) => {
          if (!records.some((record) => record.target.loading === "eager")) return;
          observer.disconnect();
          document.body.classList.add("motion-paused");
          const before = shown();
          setTimeout(() => {
            // A turn is scripted keyframes; the hold clock has none and CSS animations (hover, sweep) are not turns.
            const pushed = [...grid.querySelectorAll(".home-news__item")].some((post) => post.getAnimations({ subtree: true })
              .some((animation) => !(animation instanceof CSSAnimation) && !(animation instanceof CSSTransition) && animation.effect.getKeyframes().length));
            resolve({ before, after: shown(), pushed });
            document.body.classList.remove("motion-paused");
          }, 4000);
        }).observe(grid, { attributes: true, attributeFilter: ["loading"], subtree: true });
      }));
      assert.deepEqual(after, before, "the hero pause holds every cell, even one whose next cover was decoding");
      assert.ok(!pushed, "no turn runs while the block is paused");
    } finally {
      await context.close();
    }
  }

  // Idle posts are hidden, so their unloaded covers run no loading sweep (it would cost frames nobody sees on a slow phone).
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      const sweeps = await page.evaluate(() => document.getAnimations()
        .filter((animation) => animation.animationName === "media-sweep" && animation.effect?.target?.closest?.("[data-idle]")).length);
      assert.equal(sweeps, 0, "no loading sweep runs on an idle post");
    } finally {
      await context.close();
    }
  }

  // A mouse on the middle post pauses that cell only.
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, MOTION);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      await page.locator(".home-news__cell").nth(1).hover();
      const { log } = await page.evaluate(watch, 9500);
      assert.deepEqual(log.map(([cell]) => cell), [0, 2], `hovered cell holds: ${JSON.stringify(log)}`);
      // Keyboard focus keeps holding cell 2 after the mouse leaves it: one source leaving does not release another.
      await page.keyboard.press("Tab");
      await page.locator(".home-news__cell").nth(1).locator(".home-news__item:not([data-idle])").focus();
      await page.mouse.move(5, 5);
      const focused = await page.evaluate(watch, 9500);
      assert.ok(!focused.log.some(([cell]) => cell === 1), `focused cell holds after the mouse leaves: ${JSON.stringify(focused.log)}`);
    } finally {
      await context.close();
    }
  }

  // Reduced motion: shuffled once, no push.
  {
    const { context, page } = await openPage(browser, VIEWPORTS.desktop, { ...MOTION, reducedMotion: "reduce" });
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await page.waitForSelector(".home-news__grid[data-rotator]");
      await page.locator(".home-news").scrollIntoViewIfNeeded();
      const { log } = await page.evaluate(watch, 9000);
      assert.deepEqual(log, [], "reduced motion keeps the posts");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log("home-news-rotation e2e PASS: wave, no duplicates, steady height, static height without JS, motion B, block pause mid turn, pause while decoding, no idle sweep, per-cell hover pause, reduced motion");
