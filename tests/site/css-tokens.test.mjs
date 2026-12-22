// Small CSS values with one home (DRY small items, #1677): the soft ink, the light rule, the svg shadow D and the three hover zoom
// scales are :root tokens in style.css; src/site/style.css and detail.css read them with var() and never retype the literal. A scale
// literal with another role (hero entrance, slideshow first frame, icon size) is listed with its reason; the list may only shrink.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const FILES = ["style.css", "detail.css"];
const TOKENS = ["ink-soft", "rule", "shadow-d-filter", "hover-zoom-sm", "hover-zoom-md", "hover-zoom-lg"];
/** @type {[string, RegExp][]} */
const BANNED = [
  ["ink-soft", /#2f2f2f\b/gi],
  ["rule", /#d3d3d3\b/gi],
  ["shadow-d-filter", /drop-shadow\(\s*0 0 2px rgba\(0,\s*0,\s*0,\s*0\.5\)\s*\)\s*drop-shadow\(\s*0 0 12px rgba\(0,\s*0,\s*0,\s*0\.4\)\s*\)/gi],
  ["hover-zoom-*", /scale\(\s*1\.(?:1|15|2)\s*\)/g],
];

const SCALE_EXCEPTIONS = new Map([
  ['style.css: .hero-slide[data-hero-move="zoom-out"] img', "phone slideshow first frame, equal to the motion.js zoom-out tween start"],
  ["style.css: .footer-hotline .footer-icon", "footer hotline icon size, not a zoom"],
  ["detail.css: :root .detail-index-hero [data-motion-hero-wrapper-zoom]", "hero entrance start state"],
  ["detail.css: :root [data-motion-hero-media]", "hero entrance start state"],
  ["detail.css: .hero-photo img", "hero entrance start state"],
  ["detail.css: :root:not(.motion-fallback) .detail-index-hero [data-motion-hero-wrapper-zoom]", "hero entrance start state"],
]);

const dir = new URL("../../src/site/", import.meta.url);
const read = (file) => readFileSync(new URL(file, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const ownDeclaration = new RegExp(`--(?:${TOKENS.join("|")}):[^;]+;`, "g");
// The selector of the rule that holds `index`: the text between the previous block boundary and the rule's `{`.
const selectorAt = (css, index) => {
  const open = css.lastIndexOf("{", index);
  const start = Math.max(css.lastIndexOf("}", open), css.lastIndexOf("{", open - 1), css.lastIndexOf(";", open)) + 1;
  return css.slice(start, open).replace(/\s+/g, " ").trim();
};

const hits = () => {
  const found = [];
  for (const file of FILES) {
    const css = read(file).replace(ownDeclaration, "");
    for (const [token, pattern] of BANNED) {
      for (const match of css.matchAll(pattern)) found.push({ token, at: `${file}: ${selectorAt(css, match.index)}`, literal: match[0] });
    }
  }
  return found;
};

test("CSS reads the token instead of retyping its literal", () => {
  const off = hits().filter((hit) => !(hit.token === "hover-zoom-*" && SCALE_EXCEPTIONS.has(hit.at)));
  assert.deepEqual(off.map((hit) => `${hit.at} -> ${hit.literal} (use var(--${hit.token}))`), []);
});

test("the scale exception list only shrinks: drop entries that no longer exist", () => {
  const found = new Set(hits().map((hit) => hit.at));
  assert.deepEqual([...SCALE_EXCEPTIONS.keys()].filter((entry) => !found.has(entry)), []);
});

test("each token is declared once in :root of style.css and read at least once", () => {
  const all = FILES.map(read).join("\n");
  const style = read("style.css");
  const root = style.slice(style.indexOf(":root {"), style.indexOf("}", style.indexOf(":root {")));
  for (const name of TOKENS) {
    assert.equal(all.match(new RegExp(`(?<![\\w-])--${name}:`, "g"))?.length, 1, `--${name} declared once`);
    assert.match(root, new RegExp(`--${name}:`), `--${name} lives in :root of style.css`);
    assert.match(all, new RegExp(`var\\(--${name}\\)`), `--${name} is read`);
  }
});

test("--shadow-d-filter draws the same layers as --text-shadow-d", () => {
  const style = read("style.css");
  const value = (name) => style.match(new RegExp(`--${name}:\\s*([^;]+);`))[1].trim();
  const layers = value("text-shadow-d").split(/,(?![^(]*\))/).map((layer) => `drop-shadow(${layer.trim()})`).join(" ");
  assert.equal(value("shadow-d-filter"), layers);
});
