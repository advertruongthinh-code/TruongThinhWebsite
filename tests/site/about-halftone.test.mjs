// About timeline halftone (owner 2026-11-29): every drawing but the 2020 sheet has dot bands, each band's pattern lives in its
// own drawing, dots sit under the outline (each band run is followed by the shape's outline redrawn, fill none), and the 2020
// sheet's pen is scaled to the 1000-unit drawings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../src/site/about/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/site/detail.css", import.meta.url), "utf8");
const art = (n) => html.match(new RegExp(`<svg class="about-journey__art"[^>]*data-journey-art="${n}"[^>]*>([\\s\\S]*?)</svg>\\n`))[1];

for (const n of [1, 2, 3, 4, 5, 6, 8, 9]) {
  test(`drawing ${n}: halftone bands use their own patterns and sit under the outline`, () => {
    const svg = art(n);
    const els = svg.match(/<path\b[^>]*\/>/g);
    const bands = els.filter((el) => el.includes("about-journey__ht"));
    assert.ok(bands.length > 0, "has halftone bands");
    assert.match(svg, new RegExp(`<clipPath id="htm${n}"><polygon class="about-journey__ht-pass"`), "one print-pass clip per drawing");
    const loose = svg.replace(/<g clip-path="url\(#htm\d\)">(?:<path[^>]*\/>)+<\/g>/g, "");
    assert.ok(!loose.includes("about-journey__ht\""), "every band sits inside a print-pass clip group");
    assert.ok(bands.every((band) => band.includes('class="about-journey__ht"')), "a band has no about-journey__ln class (no per-frame restyle)");
    const ids = new Set([...svg.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]));
    for (const band of bands) {
      const ref = band.match(/fill:url\(#([^)]+)\)/)[1];
      assert.ok(ref.startsWith(`ht${n}-`) && ids.has(ref), `pattern ${ref} is defined in drawing ${n}`);
      assert.doesNotMatch(band, /--[a-z]+:/, "a band has no per-frame custom property (PR #1182 review: per-band calc was too heavy)");
    }
    els.forEach((el, i) => {
      const isBand = el.includes("about-journey__ht");
      const next = els[i + 1];
      if (isBand && next && !next.includes("about-journey__ht")) assert.match(next, /fill:none/, "outline redrawn over its dots");
    });
  });
}

test("dots only (owner 2026-11-30): no flat colour, each area is paper with its own lightest dot screen, the 2020 parts too", () => {
  for (const n of [1, 2, 3, 4, 5, 6, 8, 9]) {
    const style = html.match(new RegExp(`<g id="about-art-${n}" style="([^"]*)"`))[1];
    for (const [, kind, id] of style.matchAll(/--ht-([a-z-]+):url\(#([^)]+)\)/g)) {
      assert.match(art(n), new RegExp(`<pattern id="${id}"[^>]*><rect [^>]*fill="#fff"/><circle`), `drawing ${n} ${kind}: paper plus dots`);
      assert.match(css, new RegExp(`\\.about-journey__ln--${kind} \\{ fill: var\\(--ht-${kind}, var\\(--paper\\)\\); \\}`));
    }
  }
  assert.doesNotMatch(css, /\.about-journey__ln--fc \{ fill: #/, "no flat colour fill");
  assert.match(css, /\.about-journey__part \{\s*fill: url\(#about-journey-dots\);/);
  assert.match(html, /<pattern id="about-journey-dots"[^>]*><circle /);
});

test("the 2020 sheet's pen matches the other drawings (x2.52 for its 2520-unit frame)", () => {
  assert.match(css, /\[data-journey-art="7"\] :is\(\.about-journey__part, \.about-journey__edge\) \{ stroke-width: 6\.05; \}/);
  assert.match(css, /\.about-journey__ht \{\s*fill-rule: evenodd;\s*stroke: none;/);
});
