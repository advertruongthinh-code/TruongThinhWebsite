// The masonry scripts read motion values from masonry/motion-tokens.mjs; each value with a CSS token must equal the :root token in style.css.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { DUR, EASE } from "../../src/site/masonry/motion-tokens.mjs";

const masonryDir = new URL("../../src/site/masonry/", import.meta.url);
const css = readFileSync(new URL("../../src/site/style.css", import.meta.url), "utf8");
const root = css.slice(css.indexOf(":root"), css.indexOf("}", css.indexOf(":root")));
const token = (name) => root.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].replace(/\s+/g, "");

// EASE.push has no CSS token (the horizontal push is only used from script), so it is not compared.
const EASE_TOKENS = { standard: "ease", expoOut: "ease-expo-out", card: "ease-card", viewer: "ease-viewer" };
const DUR_TOKENS = { quick: "dur-quick", base: "dur-base", card: "dur-card", fade: "dur-fade", hover: "dur-hover" };

test("each EASE value equals its CSS token", () => {
  for (const [key, name] of Object.entries(EASE_TOKENS)) {
    assert.ok(token(name), `--${name} exists in :root`);
    assert.equal(EASE[key].replace(/\s+/g, ""), token(name), `EASE.${key} equals --${name}`);
  }
});

test("each DUR value equals its CSS token in milliseconds", () => {
  for (const [key, name] of Object.entries(DUR_TOKENS)) {
    assert.equal(`${DUR[key]}ms`, token(name), `DUR.${key} equals --${name}`);
  }
});

const siteDir = new URL("../../src/site/", import.meta.url);
// The masonry modules import the tokens; motion.js and detail.js read window.TruongThinhTokens (written at build), home-news.mjs imports.
const tokenReaders = [
  ...readdirSync(masonryDir).filter((name) => name.endsWith(".mjs") && name !== "motion-tokens.mjs").map((name) => new URL(name, masonryDir)),
  ...["motion.js", "detail.js", "home-news.mjs"].map((name) => new URL(name, siteDir)),
];

test("scripts do not retype an easing that motion-tokens.mjs owns, as a string or as four numbers", () => {
  for (const url of tokenReaders) {
    const source = readFileSync(url, "utf8").replace(/\s+/g, "");
    const file = url.pathname.split("/src/site/")[1];
    for (const [key, value] of Object.entries(EASE)) {
      const points = value.match(/-?[\d.]+/g).join(",");
      assert.ok(!source.includes(value.replace(/\s+/g, "")), `${file} uses EASE.${key} instead of its literal`);
      assert.ok(!source.includes(`[${points}]`), `${file} uses CURVE.${key} instead of [${points}]`);
    }
  }
});

// The environment (queries, locale, idle wait) is defined once in head-inline.js (TruongThinhEnv); masonry/host.mjs keeps the
// same definitions as its fallback for pages and tests without that script.
test("no script outside head-inline.js redefines an environment query, the locale or the idle wait", () => {
  const files = [];
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);
    if (entry.isDirectory()) walk(url);
    else if (/\.m?js$/.test(entry.name)) files.push(url);
  });
  walk(siteDir);
  for (const url of files) {
    const file = url.pathname.split("/src/site/")[1];
    if (file === "head-inline.js" || file === "masonry/host.mjs") continue;
    const source = readFileSync(url, "utf8");
    assert.ok(!source.includes('matchMedia("(hover: none)') && !source.includes('matchMedia?.("(hover: none)'), `${file} reads TruongThinhEnv.phone`);
    assert.ok(!source.includes("(min-width: 981px)"), `${file} reads TruongThinhEnv.desktop`);
    assert.ok(!source.includes("requestIdleCallback"), `${file} waits through TruongThinhEnv.tick.idle`);
    assert.ok(!/\.lang(\.startsWith\(|\s*[!=]==?\s*)["']en["']|["']en["']\s*[!=]==?\s*[\w.]*\.lang\b/.test(source), `${file} reads TruongThinhEnv.locale()`);
  }
});

// The gallery Swiper keeps its slide gap in detail.js (swiperBase note: CSS holds only the current value); it steps like --gallery-gap.
test("the gallery Swiper gap equals --gallery-gap in detail.css", () => {
  const detailCss = readFileSync(new URL("detail.css", siteDir), "utf8");
  const detailJs = readFileSync(new URL("detail.js", siteDir), "utf8");
  const wide = detailCss.match(/\.detail-gallery \{\s*--gallery-gap: (\d+)px;/)?.[1];
  const narrow = detailCss.match(/@media \(max-width: 599px\) \{\s*\.detail-gallery \{\s*--gallery-gap: (\d+)px;/)?.[1];
  assert.ok(wide && narrow, "--gallery-gap and its max-width: 599px step found in detail.css");
  assert.match(detailJs, new RegExp(`120: \\{ spaceBetween: ${narrow}, pagination: \\{ dynamicBullets: true \\} \\},\\s*600: \\{ spaceBetween: ${wide} \\}`));
});
