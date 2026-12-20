// One breakpoint table for the public site (duplicate audit pattern B, DRY step 4): every width in an `@media` of src/site/*.css comes
// from the table at the top of style.css. The exception list holds widths that predate the table, each with its reason; it may only
// shrink: a new off-table width fails, and a listed one that is gone must be removed from the list.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

// The desktop pair is `not all and (min-width: 981px)` / `min-width: 981px` (head-inline.js), so max-width: 980px is not in the table.
const TABLE = new Set([
  "max-width: 578px", "min-width: 579px",
  "max-width: 750px", "min-width: 751px",
  "max-width: 960px", "min-width: 961px",
  "min-width: 981px",
  "max-width: 1023px", "min-width: 1024px",
  "max-width: 1200px", "min-width: 1201px",
]);

const EXCEPTIONS = new Map([
  ["style.css: max-width: 339px", "header below 340px: the logo and menu button keep 15px sides so they do not touch"],
  ["detail.css: max-width: 599px", "gallery gap matches Swiper spaceBetween, which steps at 600px in the Swiper options"],
  ["detail.css: max-width: 600px", "image viewer docks over the image on a small screen, paired with max-height: 600px for phones on their side"],
  ["style.css: max-width: 680px", "pre-table phone step, waiting for the move to 750px (shifts 681-750px, needs owner review)"],
  ["detail.css: max-width: 680px", "pre-table phone step, waiting for the move to 750px (shifts 681-750px, needs owner review)"],
  ["style.css: min-width: 681px", "pre-table phone step, waiting for the move to 751px (shifts 681-750px, needs owner review)"],
  ["detail.css: min-width: 681px", "pre-table phone step, waiting for the move to 751px (shifts 681-750px, needs owner review)"],
  ["style.css: max-width: 1024px", "pre-table PC step, waiting for the move to 1023px (shifts exactly 1024px, needs owner review)"],
  ["detail.css: max-width: 1024px", "pre-table PC step, waiting for the move to 1023px (shifts exactly 1024px, needs owner review)"],
  ["detail.css: min-width: 1025px", "Advertising search slot, waiting for the move to 1024px (shifts exactly 1024px, needs owner review)"],
  ["style.css: max-width: 1279px", "Giữ nghề heading rows: marks under Ệ, Ạ, Ẩ clear the image from 1280px (measured, VI and EN)"],
  ["style.css: max-width: 1299px", "Giữ nghề heading rows: extra row gap no longer needed from 1300px (measured, VI and EN)"],
  ["style.css: max-width: 1400px", "desktop nav: the four Vietnamese labels need the centered layout up to 1400px (1280/1366 laptops)"],
  ["style.css: min-width: 1440px", "Giữ nghề heading rows: the start row offset is clamped from 1440px"],
]);

const dir = new URL("../../src/site/", import.meta.url);

const mediaWidths = () => {
  const found = new Set();
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".css"))) {
    const css = readFileSync(new URL(file, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [head] of css.matchAll(/@media[^{]*/g)) {
      for (const [width] of head.matchAll(/(?:min|max)-width:\s*[\d.]+px/g)) found.add(`${file}: ${width.replace(/:\s*/, ": ")}`);
    }
  }
  return found;
};

test("every @media width comes from the breakpoint table", () => {
  const off = [...mediaWidths()].filter((entry) => !TABLE.has(entry.split(": ").slice(1).join(": ")) && !EXCEPTIONS.has(entry));
  assert.deepEqual(off, [], "use a width from the table at the top of style.css (or `not all and (min-width: 981px)` for the phone/tablet side of 981px)");
});

test("the exception list only shrinks: drop entries that no longer exist", () => {
  const found = mediaWidths();
  assert.deepEqual([...EXCEPTIONS.keys()].filter((entry) => !found.has(entry)), []);
});

test("table pairs are adjacent, so no integer width falls between a max and its min", () => {
  const max = [...TABLE].filter((w) => w.startsWith("max")).map((w) => Number.parseInt(w.slice(11), 10));
  const min = new Set([...TABLE].filter((w) => w.startsWith("min")).map((w) => Number.parseInt(w.slice(11), 10)));
  for (const value of max) assert.ok(min.has(value + 1), `max-width: ${value}px has no min-width: ${value + 1}px`);
});
