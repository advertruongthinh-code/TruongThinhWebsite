// About R9, owner 2026-12-27: on phones and tablets the timeline follows the finger, coasts on when it lets go while moving, and rests
// on the nearest milestone. Half a screen of finger is one milestone.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-touch.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { BASE_URL, launchBrowser, MOTION, openPage, quietFor } from "./harness.mjs";

const ART = ".about-journey__item.is-shown .about-journey__thumb";
const TEXT = ".about-journey__item.is-shown .about-journey__copy";
// A tablet's own user agent: Locomotive leaves the scroll to the browser there.
const TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const onTimeline = async (width, height, run, options = {}) => {
  const browser = await launchBrowser();
  const { context, page } = await openPage(browser, { width, height, isMobile: true, hasTouch: true }, { ...MOTION, ...options });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(`${BASE_URL}/about/`, { waitUntil: "load" });
    await page.waitForSelector(".about-journey.is-pinned");
    await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter"));
    const cdp = await context.newCDPSession(page);
    // The finger's own clock, in seconds: a busy machine sends its moves late, and its speed stays the same.
    let clock = 0;
    const touch = (type, ...touchPoints) => {
      clock = type === "touchStart" ? Date.now() / 1000 : clock + 0.016;
      return cdp.send("Input.dispatchTouchEvent", { type, touchPoints, timestamp: clock });
    };
    // Where the timeline stands, in milestones from 1, read from the track as in stepAt; the browser scrolls here, not Locomotive.
    const place = () => page.evaluate(() => {
      const box = document.querySelector(".about-journey").getBoundingClientRect();
      return 1 + (-box.top / innerHeight - 0.15) * 8 / (box.height / innerHeight - 1.5);
    });
    const shows = (n) => page.waitForFunction((i) => document.querySelectorAll(".about-journey__item")[i].classList.contains("is-shown"), n - 1);
    const start = async (n) => {
      const away = n - await place();
      await page.evaluate((steps) => {
        const track = document.querySelector(".about-journey").getBoundingClientRect().height;
        scrollBy({ top: steps * (track - 1.5 * innerHeight) / 8, behavior: "instant" });
      }, away);
      await shows(n);
      await quietFor(page, 600);
    };
    const restsOn = async (n) => {
      await shows(n);
      await quietFor(page, 1200);
      near(await place(), n, "at rest", 0.02);
    };
    const middle = (selector) => page.evaluate((name) => {
      const box = document.querySelector(name).getBoundingClientRect();
      return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
    }, selector);
    // The finger goes through the points (screens right and down from where it went down), one move every 16ms.
    const drag = async (selector, ...points) => {
      const from = await middle(selector);
      let at = [0, 0];
      await touch("touchStart", from);
      for (const point of points) {
        const [x, y] = at;
        for (let i = 1; i <= 8; i++) {
          at = [x + (point[0] - x) * i / 8, y + (point[1] - y) * i / 8];
          // Not awaited: a reply per move would space them out and the browser would see no fling.
          touch("touchMove", { x: from.x + at[0] * width, y: from.y + at[1] * height }).catch(() => {});
          await quietFor(page, 16);
        }
      }
    };
    const hold = () => {
      clock += 0.25;
      return quietFor(page, 250);
    };
    const letGo = () => touch("touchEnd");
    await run({ page, cdp, touch, start, place, shows, restsOn, middle, drag, hold, letGo });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await browser.close();
  }
};
const near = (value, wanted, what, by = 0.12) => assert(Math.abs(value - wanted) < by, `${what}: at ${value.toFixed(2)}, not ${wanted}`);

test("384x730: the timeline stays under the finger both ways, and rests on the nearest milestone", () => onTimeline(384, 730, async ({ start, place, shows, restsOn, drag, hold, letGo }) => {
  await start(4);
  // The browser keeps the first 15px or so for itself.
  await drag(ART, [0, -0.4]);
  await hold();
  near(await place(), 4.77, "held after 0.4 of a screen");
  await shows(5);
  await letGo();
  await restsOn(5);
  await drag(ART, [0, -0.4], [0, -0.1]);
  await hold();
  near(await place(), 5.17, "back under the finger in the same drag");
  await shows(5);
  await letGo();
  await restsOn(5);
}));

test("384x730: a fling passes several milestones and rests on one; a tap stops it and it rests on the nearest; the drawing gets its layers", () => onTimeline(384, 730, async ({ page, touch, start, place, shows, middle, drag, hold, letGo }) => {
  await start(2);
  await drag(ART, [0, -0.45]);
  await letGo();
  await shows(4);
  await quietFor(page, 2500);
  const rested = await place();
  assert(rested > 3.9 && Math.abs(rested - Math.round(rested)) < 0.02, `coasted to rest on a milestone: ${rested}`);
  await page.waitForFunction(() => document.querySelector(".about-journey__item.is-shown .about-journey__plate"));
  await start(8);
  await drag(ART, [0, 0.35]);
  await letGo();
  await quietFor(page, 200);
  await touch("touchStart", await middle(ART));
  await hold();
  const stopped = await place();
  assert(stopped < 7.6, `the coast went back: ${stopped}`);
  await letGo();
  await quietFor(page, 1500);
  near(await place(), Math.round(stopped), "after the tap", 0.02);
  // A finger takes over from a jump to a mark at once.
  await page.evaluate(() => { /** @type {HTMLElement} */ (document.querySelectorAll(".about-journey__stop")[4]).click(); });
  await quietFor(page, 500);
  await drag(ART, [0, -0.1]);
  await hold();
  await letGo();
  await quietFor(page, 1200);
  near(await place(), 5, "at rest after a small drag during a jump", 0.02);
}));

// Owner 2026-12-27: "quán tính hơi nhạy", a flick of about 2cm went three milestones on.
// Lying down (card #1874, Galaxy A05s): a quick one up went two, a slower one sideways fell back.
for (const [width, height, name, flicks] of /** @type {[number, number, string, [number, number, number, boolean?][]][]} */ ([
  [411, 782, "", [[4, 1, 4], [4, 1, 14], [5, -1, 4]]],
  [838, 331, " lying down, up or sideways", [[4, 1, 5], [5, -1, 5], [4, 1, 18], [4, 1, 5, true], [4, 1, 18, true], [5, -1, 18, true]]],
])) {
  test(`${width}x${height}${name}: a flick of 2cm goes one milestone, on or back, fast or slow`, () => onTimeline(width, height, async ({ page, touch, start, restsOn, middle }) => {
    for (const [from, way, moves, sideways] of flicks) {
      await start(from);
      const at = await middle(ART);
      await touch("touchStart", at);
      for (let i = 1; i <= moves; i++) {
        const gone = way * 118 * i / moves;
        touch("touchMove", { x: at.x - (sideways ? gone : 0), y: at.y - (sideways ? 0 : gone) }).catch(() => {});
        await quietFor(page, 16);
      }
      await touch("touchEnd");
      await restsOn(from + way);
    }
  }));
}

// Card #1874, Galaxy A05s: held 0.7s after it stopped the coast, the finger counted as a long press: Chrome selected the text beside
// it, took the touch away and the page glided on under it.
test("411x782: a finger that stops the coast and stays holds the timeline, no long press", () => onTimeline(411, 782, async ({ page, touch, start, place, middle, drag, hold, letGo }) => {
  await start(3);
  await drag(ART, [0, -0.35]);
  await letGo();
  await quietFor(page, 100);
  await page.evaluate(() => {
    const view = /** @type {any} */ (window);
    view.kept = [];
    // Headless Chrome makes no long press; a cancelled touchstart is what keeps Android from making one.
    window.addEventListener("touchstart", (event) => { view.kept.push(event.defaultPrevented); });
  });
  const kept = () => page.evaluate(() => /** @type {any} */ (window).kept.at(-1));
  const at = await middle(TEXT);
  await touch("touchStart", at);
  await quietFor(page, 100);
  const stopped = await place();
  await quietFor(page, 1200);
  near(await place(), stopped, "under the finger", 0.01);
  assert.equal(await kept(), true);
  await letGo();
  await quietFor(page, 1200);
  // At rest a long press stays the reader's.
  await touch("touchStart", at);
  assert.equal(await kept(), false);
  await letGo();
  // The finger that stopped the page also drags it out past the last milestone.
  await start(8);
  await drag(ART, [0, -0.35]);
  await letGo();
  await quietFor(page, 250);
  await drag(ART, [0, -0.5]);
  await hold();
  assert.equal(await kept(), true);
  assert(await place() > 9.3, `drags on: ${await place()}`);
  await letGo();
}));

test("320x568: a drag begun on the text scrolls the text, then the timeline, and back the same way; a fling on it coasts", () => onTimeline(320, 568, async ({ page, start, place, restsOn, drag, hold, letGo }) => {
  await start(2);
  const room = await page.evaluate((name) => { const copy = document.querySelector(name); return copy.scrollHeight - copy.clientHeight; }, TEXT);
  assert(room > 20, `the 2005 text overflows: ${room}`);
  const text = () => page.evaluate(() => document.querySelectorAll(".about-journey__copy")[1].scrollTop);
  await drag(TEXT, [0, -(room + 60) / 568]);
  await hold();
  near(await text(), room, "the text is at its end", 2);
  assert(await place() > 2.1, `and the timeline goes on: ${await place()}`);
  await letGo();
  await restsOn(2);
  // At its end already: the timeline moves at once.
  await drag(TEXT, [0, -0.35]);
  await letGo();
  await quietFor(page, 2500);
  const rested = await place();
  assert(rested > 2.9 && Math.abs(rested - Math.round(rested)) < 0.02, `coasted to rest on a milestone: ${rested}`);
  await start(2);
  // The drag counts from 15px on.
  await page.evaluate(() => { document.querySelectorAll(".about-journey__copy")[1].scrollTop = 0; });
  await drag(TEXT, [0, -(room + 60) / 568], [0, -15 / 568]);
  await hold();
  near(await place(), 2, "back where the drag began", 0.02);
  near(await text(), 0, "the text too", 2);
  await letGo();
}));

for (const [name, width, height, options] of /** @type {[string, number, number, object][]} */ ([
  ["phone", 844, 390, {}],
  ["tablet", 1180, 820, { userAgent: TABLET }],
])) {
  test(`${width}x${height} ${name} lying down: up and sideways both drag the timeline, half the screen's width is one milestone`, () => onTimeline(width, height, async ({ page, start, place, restsOn, drag, hold, letGo }) => {
    await start(4);
    await drag(ART, [0, -0.4]);
    await hold();
    near(await place(), 4.75, "up");
    await letGo();
    await restsOn(5);
    await drag(ART, [0.36, 0]);
    await hold();
    near(await place(), 4.35, "to the right", 0.15);
    await letGo();
    await restsOn(4);
    // A finger lands slanted; the drag goes where it goes on.
    await drag(ART, [0.02, -0.02], [0.02, -0.4]);
    await hold();
    near(await place(), 4.75, "up after a slanted start", 0.15);
    await letGo();
    await restsOn(5);
    await start(4);
    await drag(ART, [-0.2, 0.01]);
    await letGo();
    await quietFor(page, 2500);
    const rested = await place();
    assert(rested > 4.9 && Math.abs(rested - Math.round(rested)) < 0.02, `a sideways fling coasts to rest on a milestone: ${rested}`);
  }, options));
}

test("384x730: one drag goes out past the last or the first milestone, and the page is not pulled back", () => onTimeline(384, 730, async ({ page, start, place, drag, letGo }) => {
  await start(8);
  await drag(ART, [0, -0.45]);
  await letGo();
  await quietFor(page, 1800);
  assert(await place() > 9.3, `out below: ${await place()}`);
  // From there the browser scrolls the page on.
  await drag(ART, [0, -0.3]);
  await letGo();
  await quietFor(page, 1200);
  const ends = await page.evaluate(() => [".about-journey__list", ".about-journey"].map((name) => document.querySelector(name).getBoundingClientRect().bottom));
  near(ends[0], ends[1], "the stage leaves with its section", 1);
  await start(2);
  await drag(ART, [0, 0.45]);
  await letGo();
  await quietFor(page, 1800);
  assert(await place() < 0.5, `out above: ${await place()}`);
}));

test("384x730: the browser's bar sliding away under a finger leaves the timeline where it is", () => onTimeline(384, 730, async ({ page, start, place, shows, restsOn, drag, hold, letGo }) => {
  await start(8);
  await drag(ART, [0, -0.15]);
  await hold();
  const before = await place();
  // The bar changes innerHeight and nothing that is laid out in svh.
  const bar = (height) => page.evaluate((value) => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value });
    window.dispatchEvent(new Event("resize"));
  }, height);
  await bar(786);
  await hold();
  await bar(730);
  near(await place(), before, "after the bar has gone", 0.01);
  await shows(8);
  await letGo();
  await restsOn(8);
}));

// Owner 2026-12-27: held and dragged in DevTools' phone view, the title, the text and the drawing shook up and down: at 2.625 screen
// pixels to a CSS pixel (DevTools shrinks the phone to fit its window as well) the stage and the scroll rounded apart.
test("412x915 at 2.625x: the milestone does not shake while the page moves under the finger", () => onTimeline(412, 915, async ({ page, cdp, touch, start, restsOn, middle, drag, letGo }) => {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2.625, mobile: true });
  await start(4);
  const from = await middle(ART);
  const item = await page.evaluate(() => {
    const { left, top, width, height } = document.querySelector(".about-journey__item.is-shown").getBoundingClientRect();
    return { left, top, width, height };
  });
  const scrolls = [];
  const looks = new Set();
  await touch("touchStart", from);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", { x: from.x, y: from.y - 15 - i * 3 });
    await quietFor(page, 60);
    scrolls.push(await page.evaluate(() => scrollY));
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    const box = Object.fromEntries(Object.entries(item).map(([side, px]) => [side, Math.floor(px * 2.625)]));
    // The first move may still bring the stage to whole pixels.
    if (i > 1) looks.add((await sharp(Buffer.from(data, "base64")).extract(/** @type {import("sharp").Region} */ (box)).raw().toBuffer()).toString("base64"));
  }
  await touch("touchEnd");
  assert(scrolls.at(-1) > scrolls[1] + 10, `the page moved: ${scrolls}`);
  assert.equal(looks.size, 1, "the milestone looks the same at every scroll position");
  // Each change between the two ways of pinning costs a layout, so a fast swipe near an end makes one at most.
  await restsOn(4);
  await start(1);
  await page.evaluate(() => {
    const view = /** @type {any} */ (window);
    view.pinChanges = 0;
    new MutationObserver((all) => { view.pinChanges += all.length; }).observe(document.querySelector(".about-journey__list"), { attributeFilter: ["class"] });
  });
  await drag(ART, [0, -0.45]);
  await letGo();
  await quietFor(page, 1500);
  const changes = await page.evaluate(() => /** @type {any} */ (window).pinChanges);
  assert(changes <= 1, `pinned one way through the swipe: ${changes} changes`);
}));

// Card #1874, Galaxy A05s: the first swipe after the page opened stood still for 300ms where it brought in a drawing without its
// layers, while the browser read that drawing's hundreds of lines.
test("384x730: the drawings' lines are read before the first swipe, none during it", () => onTimeline(384, 730, async ({ page, drag, hold, letGo, start }) => {
  await page.evaluate(() => {
    const view = /** @type {any} */ (window);
    view.linesRead = new Set();
    const read = SVGGeometryElement.prototype.getTotalLength;
    SVGGeometryElement.prototype.getTotalLength = function () {
      view.linesRead.add(this.closest("svg"));
      view.lastRead = performance.now();
      return read.call(this);
    };
    document.querySelector(".about-journey").scrollIntoView({ behavior: "instant" });
  });
  await page.waitForFunction(() => /** @type {any} */ (window).linesRead.size === document.querySelectorAll(".about-journey__item").length, null, { timeout: 15_000 });
  await start(1);
  const from = await page.evaluate(() => performance.now());
  await drag(ART, [0, -0.45]);
  await hold();
  await letGo();
  assert(await page.evaluate(() => /** @type {any} */ (window).lastRead) < from, "no line is read during the swipe");
}));

// Card #1874, Galaxy A05s: the milestone that came in while the page settled on it showed the vector drawing, 97ms to paint.
test("384x730: a milestone that comes in as the page settles draws its lines, not the vector", () => onTimeline(384, 730, async ({ page, shows, restsOn, drag, hold, letGo, start }) => {
  await page.evaluate(() => {
    const view = /** @type {any} */ (window);
    // As before the layers are drawn.
    HTMLImageElement.prototype.decode = () => new Promise(() => {});
    view.vectors = 0;
    new MutationObserver((all) => all.forEach(({ target }) => {
      const thumb = /** @type {Element} */ (target);
      if (view.watching && thumb.matches(".about-journey__item.is-shown .is-raw")) view.vectors += 1;
    })).observe(document.querySelector(".about-journey__list"), { attributeFilter: ["class"], subtree: true });
  });
  await start(5);
  await drag(ART, [0, -0.3]);
  await hold();
  await shows(5);
  await page.evaluate(() => { /** @type {any} */ (window).watching = true; });
  await letGo();
  await shows(6);
  await page.waitForFunction(() => document.querySelector(".is-shown canvas:not(.about-journey__plate)"));
  await quietFor(page, 500);
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).vectors), 0, "no vector on the milestone coming in");
  await restsOn(6);
}));
