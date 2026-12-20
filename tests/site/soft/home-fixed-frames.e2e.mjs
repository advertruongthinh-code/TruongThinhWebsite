// Home frames follow Espacio's fixed heights (owner 2026-12-13, page-home R5, R8, detail-pages 9a): portals, places and the closer are
// 600px above 1200px, 500px to 961px, 400px from 960px; project cards are 200x300 on touch screens and up to 1023px, 300x420 (300x400 to 1200px) on a PC with a mouse like Espacio (owner 2026-12-15); from 960px the three-image
// blocks stack in one column; a short landscape screen gets a one-screen hero; on a phone the four commitments sit in 2 rows of 2
// square cards (owner 2026-12-14); a short landscape screen caps every frame to the room under the touch header (owner 2026-12-14, B5).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/soft/home-fixed-frames.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, launchBrowser } from "../harness.mjs";

/** @type {Array<[number, number, boolean, number, [number, number], boolean]>} */
const CASES = [
  // [width, height, touch, frame height, project card [w, h], stacked]
  [1440, 900, false, 600, [300, 420], false],
  [1280, 800, false, 600, [300, 420], false],
  [1100, 900, false, 500, [300, 400], false],
  [1024, 768, false, 500, [300, 400], false],
  [768, 1024, true, 400, [200, 300], true],
  // Short landscape: 390 - 80 header - 20 breath = 290 room; cards keep 48px for the caption.
  [844, 390, true, 290, [200, 242], true],
  [390, 844, true, 400, [200, 300], true],
  [360, 780, true, 400, [200, 300], true],
];

const browser = await launchBrowser();
try {
  for (const [width, height, touch, frame, card, stacked] of CASES) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
    const s = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top + scrollY), left: Math.round(r.left) }; };
      const header = document.querySelector("[data-site-header]");
      const four = [...document.querySelectorAll(".service-portals--four .service-portal")].map(box);
      return {
        hero: box(document.querySelector(".hero")).h,
        portals: [...document.querySelectorAll("#dich-vu .service-portal")].map(box),
        places: [...document.querySelectorAll(".detail-place__media")].map(box),
        closer: box(document.querySelector(".legacy-closer")).h,
        card: box(document.querySelector(".blk-projects .project-card__media")),
        rail: [document.querySelector(".blk-projects__track"), document.querySelector(".blk-projects__track").parentElement].map((el) => Math.round(el.getBoundingClientRect().width)),
        four,
        fourBlock: box(document.querySelector(".service-portals--four")).h,
        headerHeight: Math.round(header.getBoundingClientRect().height),
        copy: [...document.querySelectorAll(".service-portals--four .service-portal")].map((c) =>
          ["commitment-title", "commitment-lead", "commitment-body"].filter((k) => getComputedStyle(c.querySelector(`.${k}`)).display !== "none").length),
      };
    });
    const label = `${width}x${height}`;
    // A phone on its side puts the three portals and the three places in one row and the four commitments in one row of squares (owner 2026-12-15).
    const sideways = touch && height <= 640 && width > height && width <= 960;
    for (const name of ["portals", "places"]) {
      // A place card keeps 160px under its picture for the caption when the frame is capped to the room.
      const want = name === "places" && frame < 400 ? frame - 160 : frame;
      assert.ok(s[name].every((b) => Math.abs(b.h - want) <= 1), `${label}: ${name} are ${want}px tall ${JSON.stringify(s[name])}`);
      const tops = new Set(s[name].map((b) => b.top));
      const column = stacked && !sideways;
      assert.equal(tops.size === s[name].length, column, `${label}: ${name} ${column ? "stack in one column" : "sit in one row"} ${JSON.stringify(s[name])}`);
    }
    assert.ok(Math.abs(s.closer - frame) <= 1, `${label}: closer is ${frame}px tall (${s.closer})`);
    assert.deepEqual([s.card.w, s.card.h], card, `${label}: project card is ${card.join("x")}`);
    if (sideways) assert.equal(s.rail[0], s.rail[1], `${label}: the project rail runs to the frame edge so the next card peeks ${JSON.stringify(s.rail)}`);
    if (height <= 640 && width > height) assert.equal(s.hero, height, `${label}: short landscape hero is one screen`);
    if (touch && (width <= 578 || (height <= 640 && width > height))) {
      const [rows, columns] = sideways ? [1, 4] : [2, 2];
      assert.equal(new Set(s.four.map((b) => b.top)).size, rows, `${label}: commitments in ${rows} rows ${JSON.stringify(s.four)}`);
      assert.equal(new Set(s.four.map((b) => b.left)).size, columns, `${label}: commitments in ${columns} columns ${JSON.stringify(s.four)}`);
      assert.ok(s.four.every((b) => Math.abs(b.w - b.h) <= 1), `${label}: commitment cards are square ${JSON.stringify(s.four)}`);
      const expected = height <= 640 && !sideways ? 3 : 2;
      assert.ok(s.copy.every((n) => n === expected), `${label}: commitment copy shows ${expected === 3 ? "label, lead and body" : "label and lead"} ${JSON.stringify(s.copy)}`);
    }
    await context.close();
  }
  console.log(`home-fixed-frames e2e PASS: ${CASES.length} sizes`);
} finally {
  await browser.close();
}
