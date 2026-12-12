// Fails when a CSS selector or JS query in src/site names a class or data-* attribute
// that no markup, generator or script produces. Run: node --test tests/site/orphan-selectors.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { SELECTOR_CALL, isProduced, namesIn, read, siteProducerText } from "./selector-producers.mjs";

const ALLOWED = new Set([
  // Created at runtime by vendor libraries (Locomotive Scroll, Swiper).
  "c-scrollbar", "swiper-initialized",
  // Advertising detail carousel script in detail.js, unused by any page (docs/designs/site/detail-pages.md, Gate).
  "data-masonry-carousel", "data-masonry-carousel-viewport", "data-masonry-carousel-pagination",
]);

const site = read("src/site", /\.(css|html|js|mjs|json)$/);

const uses = site.flatMap(({ file, text }) => file.endsWith(".css")
  ? [...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{/g)]
    .filter((m) => !m[1].trim().startsWith("@"))
    .flatMap((m) => namesIn(m[1]).map((name) => ({ name, file })))
  : [...text.matchAll(SELECTOR_CALL)].flatMap((m) => namesIn(m[2]).map((name) => ({ name, file }))));

const produced = (name) => isProduced(name, siteProducerText());

test("every src/site selector has a producer", () => {
  const orphans = [...new Set(uses
    .filter(({ name }) => !ALLOWED.has(name) && !produced(name))
    .map(({ file, name }) => `${file}: ${name}`))].sort();
  assert.deepEqual(orphans, [], "Selectors with no HTML/JS producer; delete them or, if truly dynamic, add to ALLOWED:\n" + orphans.join("\n"));
});

test("ALLOWED has no stale entries", () => {
  const used = new Set(uses.map(({ name }) => name));
  assert.deepEqual([...ALLOWED].filter((name) => !used.has(name) || produced(name)), []);
});
