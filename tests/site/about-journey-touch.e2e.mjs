// About R9, owner 2026-12-27: on phones and tablets the timeline follows the finger, coasts on when it lets go while moving, and rests
// on the nearest milestone. Half a screen of finger is one milestone.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node --test tests/site/about-journey-touch.e2e.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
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
    const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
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
    const hold = () => quietFor(page, 250);
    const letGo = () => touch("touchEnd");
    await run({ page, touch, start, place, shows, restsOn, middle, drag, hold, letGo });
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
  await drag(ART, [0, -0.35]);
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
  assert(await place() > 9.5, `out below: ${await place()}`);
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
