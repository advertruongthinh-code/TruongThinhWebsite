// About timeline halftone (owner 2026-11-29): every drawing but the 2020 sheet has dot bands, each band's pattern lives in its
// own drawing, dots sit under the outline (each band run is followed by the shape's outline redrawn, fill none), and the 2020
// sheet's pen is scaled to the 1000-unit drawings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../../src/site/about/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../../../src/site/detail.css", import.meta.url), "utf8");
const art = (n) => html.match(new RegExp(`<svg class="about-journey__art[^"]*"[^>]*data-journey-art="${n}"[^>]*>([\\s\\S]*?)</svg>\\n`))[1];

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

test("front planes stay lighter than sides, with paper visible even in shadow", () => {
  for (const n of [1, 2, 3, 4, 5, 6, 8, 9]) {
    const dots = [...art(n).matchAll(/<pattern id="ht\d-(face|side)\d+"[^>]*>(?:<rect [^>]*>)?<circle [^>]*r="([\d.]+)"/g)];
    const radii = (kind) => dots.filter((m) => m[1] === kind).map((m) => Number(m[2]));
    const front = radii("face");
    const side = radii("side");
    assert.ok(front[0] < front.at(-1), `front gradient on drawing ${n}`);
    if (side.length) {
      assert.ok(front[0] < side[0] && front.at(-1) < side.at(-1));
      assert.ok(Math.max(...side) < 1.4);
    }
  }
  const sheet = [...art(7).matchAll(/<pattern id="about-journey-dots[^"]*"[^>]*><circle [^>]*r="([\d.]+)"/g)];
  assert.equal(new Set(sheet.map((m) => m[1])).size, 4);
});

test("each plate uses black plus two process accents for screens and outlines", () => {
  const accents = ["cm", "cm", "my", "cm", "cy", "cy", "cy", "cy", "cy"];
  for (let n = 1; n <= 9; n++) {
    const svg = art(n);
    const screens = [...svg.matchAll(/<pattern id="([^"]+)"[^>]*>(?:<rect[^>]*>)?<circle[^>]*fill="var\(--print-(.)\)/g)];
    const styles = n === 7 ? css.slice(css.indexOf(".about-journey__edge {"), css.indexOf(".about-journey__groove {")) : svg;
    const inks = new Set(["k", ...accents[n - 1]]);
    const used = new Set([...styles.matchAll(/var\(--print-(.)\)/g)].map((m) => m[1]));
    assert.deepEqual(used, inks, `plate ${n} palette`);
    assert.deepEqual(new Set(screens.map((m) => m[2])), inks, `plate ${n} dot colors`);
    for (const ink of inks) {
      assert.ok(screens.some(([, id, color]) => color === ink && styles.includes(`url(#${id})`)), `plate ${n} screen ${ink}`);
      const stroke = n === 7 ? "stroke: " : ink === "k" ? "--art-line:" : "stroke:";
      assert.ok(styles.includes(`${stroke}var(--print-${ink})`), `plate ${n} outline ${ink}`);
    }
  }
});

test("the cabinet base bends inward and the final outline follows the same curve", () => {
  const foot = art(9).match(/id="about-art-9-s107"[^>]* d="([^"]+)"/)[1];
  assert.match(foot, /^M130\.1 853\.3V890\.6A36\.3 36\.3 0 0 0 166\.4 926\.9H625A36\.3 36\.3 0 0 0 661\.3 890\.6/);
  assert.equal(art(9).split(`d="${foot}"`).length - 1, 3, "base, dots and outline share one silhouette");
});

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

test("balanced drawings (owner 2026-12-13): one thumb aspect, pen and dot screens the same size on screen", () => {
  const thumbs = [...html.matchAll(/<span class="about-journey__thumb" aria-hidden="true"><svg(?: class="about-journey__sheet-svg"(?: style="[^"]*")?)? viewBox="([-\d. ]+)"/g)]
    .map((m) => m[1].split(" ").map(Number));
  assert.equal(thumbs.length, 9);
  const aspects = thumbs.map(([, , w, h]) => w / h);
  assert.ok(Math.max(...aspects) / Math.min(...aspects) < 1.005, "every thumb viewBox has the same aspect, so one box scales them alike");
  assert.doesNotMatch(html, /about-journey__thumb[^>]*><svg[^>]*preserveAspectRatio="xMin/, "drawings are centred, not left-aligned");
  assert.ok(thumbs.flat().every(Number.isInteger), "whole-unit viewBoxes: a fractional plate size lets the page underneath print a stray band");
  // Pen and the black front screen per viewBox width: on screen both scale by box / viewBox width.
  const pen = []; const cell = [];
  for (const n of [1, 2, 3, 4, 5, 6, 8, 9]) {
    const k = Number(html.match(new RegExp(`<g id="about-art-${n}" style="(?:--art-tone:[\\d.]+;)?--art-k:([\\d.]+);`))[1]);
    const w = thumbs[n - 1][2];
    pen.push(2.4 * k / w);
    cell.push(Number(art(n).match(new RegExp(`<pattern id="ht${n}-face0" width="([\\d.]+)"`))[1]) / w);
  }
  const sheetW = thumbs[6][2];
  pen.push(Number(css.match(/\.about-journey__sheet-svg\) :is\(\.about-journey__part, \.about-journey__edge\) \{ stroke-width: ([\d.]+); \}/)[1]) / sheetW);
  cell.push(Number(html.match(/<pattern id="about-journey-dots" width="([\d.]+)"/)[1]) / sheetW);
  for (const [name, values] of /** @type {[string, number[]][]} */ ([["pen", pen], ["dot cell", cell]])) {
    assert.ok(Math.max(...values) / Math.min(...values) < 1.05, `${name} differs under 5% across the nine drawings: ${values.map((v) => v.toFixed(5))}`);
  }
  assert.match(css, /\.about-journey__ht \{\s*fill-rule: evenodd;\s*stroke: none;/);  // One screen set (owner 2026-12-14): every dot screen sits on the 3.8-unit cell and takes its radius from one ladder,
  // 0.20 to 1.05 in 0.05 steps, both measured in 1000-unit drawing terms (divided by the drawing's pen scale).
  for (const n of [1, 2, 3, 4, 5, 6, 8, 9]) {
    const k = Number(html.match(new RegExp(`<g id="about-art-${n}" style="(?:--art-tone:[\\d.]+;)?--art-k:([\\d.]+);`))[1]);
    for (const [, w, r] of art(n).matchAll(/<pattern id="ht\d-[^"]+" width="([\d.]+)"[^>]*>(?:<rect[^>]*>)?<circle [^>]*r="([\d.]+)"/g)) {
      assert.ok(Math.abs(Number(w) / k - 3.8) < 0.01, `drawing ${n}: cell ${w} is 3.8 x ${k}`);
      const step = Number(r) / k / 0.05;
      assert.ok(Math.abs(step - Math.round(step)) < 0.05 && step > 3.9 && step < 21.1, `drawing ${n}: radius ${r} sits on the ladder`);
    }
  }
});

test("one tram in one place (owner 2026-12-14): one dot size factor and one angle per ink, no shipped print bitmaps", () => {
  assert.match(css, /--tram-scale: [\d.]+;/);
  for (const ink of ["k", "c", "m", "y"]) assert.match(css, new RegExp(`--tram-angle-${ink}: \\d+;`));
  assert.doesNotMatch(html, /data-print=|\/assets\/journey\/[a-z-]+\.webp/);
});
