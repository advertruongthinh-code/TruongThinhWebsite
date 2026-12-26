// Kính contract (docs/designs/site/glass-surface.md R1-R6): CSS steps, arc geometry and reveal curve, no browser needed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { ARC_DESKTOP_BITE, ARC_DESKTOP_LEVELS, arcGlassGeometry, desktopArcSteps } from "../../../src/site/masonry/glass-surface.mjs";
import { GRAIN_SIZE, grainImages } from "../../../src/site/masonry/grain.mjs";

const read = (file) => readFile(new URL(`../../../src/site/${file}`, import.meta.url), "utf8");
const css = (await read("detail.css")) + (await read("style.css"));
const runtime = await read("masonry/runtime.mjs");
const ctaBatch = await read("masonry/cta-batch.mjs");
const glassSource = await read("masonry/glass-surface.mjs");
const grainWorker = await read("masonry/grain-worker.mjs");

// R4: the grain is drawn in a Worker from the shared pixel fill, and the main-thread fallback uses the same fill.
assert.match(glassSource, /new Worker\(new URL\("\.\/grain-worker\.mjs", import\.meta\.url\), \{ type: "module" \}\)/, "R4: grain drawn in a Worker");
assert.match(grainWorker, /grainImages\(/, "R4: the Worker uses the shared grain fill");
assert.match(glassSource, /function makeGrain\(\)[\s\S]*?grainImages\(/, "R4: the fallback uses the shared grain fill");
{
  const [grey, white] = grainImages((width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }));
  assert.equal(grey.data.length, GRAIN_SIZE * GRAIN_SIZE * 4, "R4: one texel per device pixel, 160 square");
  assert.deepEqual([...grey.data.slice(0, 8)], [66, 66, 66, 255, 233, 233, 233, 255], "R4: gray grain is the fixed opaque noise");
  assert.deepEqual([...white.data.slice(0, 8)], [255, 255, 255, 66, 255, 255, 255, 233], "R4: white grain is the same noise as alpha");
}

// R1: only the glass steps and the viewer background own backdrop-filter (the viewer background blurs on every device since owner 2026-10-26).
const owners = [...css.matchAll(/([^{}]+)\{[^{}]*?backdrop-filter:/g)].map(([, selector]) => selector.trim());
assert.deepEqual([...new Set(owners)].sort(),
  [".detail-dialog::backdrop", ".glass-surface__step", ".glass-surface__step--full"],
  "R1: no surface writes its own backdrop-filter");
// A one-step surface blurs through the product of the steps (the tone checks below).
assert.match(css, /\.glass-surface__step--full \{[^}]*backdrop-filter: blur\(var\(--glass-full-blur\)\) saturate\(var\(--glass-saturate\)\) brightness\(var\(--glass-brightness\)\);/,
  "R2, R5: one full step equals the steps");
// R2: one full step is the 100px ceiling, also the arc's core on every device (owner 2026-11-23).
assert.match(css, /^\.glass-surface \{[^}]*--glass-full-blur: 100px;/m, "R2: one full step reaches the 100px ceiling");
assert.match(ctaBatch, /createGlassSurface\("arc"\)/, "R1: the masonry end uses the arc Kính");
assert.match(runtime, /createGlassSurface\("even", 0\)/, "R1: the primary uses the even Kính, tint and grain only");
// The primary photo carries the full step's blur itself: a backdrop-filter there prints a tile seam into Chrome's tab thumbnail.
assert.match(css, /\[data-detail-background\] \{\s*filter: blur\(100px\) saturate\(0\.7\) brightness\(0\.8\);/,
  "R1: the primary photo blurs like one full step, softer and darker than the media (owner 2026-12-24)");

// R2, R5: stacked steps combine by quadrature to their level; saturate and brightness multiply.
const blurLevels = (scope) => {
  let sum = 0;
  return [...css.matchAll(new RegExp(`^${scope}\\.glass-surface__step:nth-last-child\\(\\d\\) \\{ --glass-step-blur: ([\\d.]+)px; \\}`, "gm"))]
    .map(([, value]) => Math.round(Math.sqrt(sum += value * value) * 10) / 10);
};
const tone = (selector) => css.match(new RegExp(`^${selector} \\{\\s*--glass-saturate: ([\\d.]+);\\s*--glass-brightness: ([\\d.]+);`
  + `\\s*--glass-step-saturate: ([\\d.]+);\\s*--glass-step-brightness: ([\\d.]+);`, "m")).slice(1).map(Number);
const arc = '\\.glass-surface\\[data-glass-shape="arc"\\]';
assert.deepEqual(blurLevels(""), [16.1, 57.1, 100], "R2: steps reach the 100px ceiling");
assert.match(glassSource, /const PHONE_LAYERS = Object\.freeze\(\{ band: 0, /, "R2: the phone arc is its 100px core alone");
for (const [selector, count, saturation, light] of [["\\.glass-surface", 3, 1.7, 1.04], [arc, 3, 1, 1]]) {
  const [fullSaturate, fullBrightness, saturate, brightness] = tone(selector);
  assert.deepEqual([fullSaturate, fullBrightness], [saturation, light], `R5: one full step carries ${saturation} and ${light}`);
  assert(Math.abs(saturate ** count - saturation) < 0.005, `R5: saturation ${saturation} across ${count} steps`);
  assert(Math.abs(brightness ** count - light) < 0.001, `R5: brightness ${light} across ${count} steps`);
}
assert.match(css, /\.glass-surface__tint \{\s*background: rgba\(255, 255, 255, 0\.12\);/, "R5: tint alpha 0.12");
// R4: the overlay shifts mid tones by exactly the full noise; opacity 0.06 limits the shift to 3%.
assert.match(css, /\.glass-surface__grain \{[^}]*mix-blend-mode: overlay;[^}]*opacity: 0\.06;/, "R4: grain 3%, overlay");
// R4: the arc's white grain shifts the glass brighter like an overlay, 0.12 x noise x (1 - backdrop); mean 0.06 keeps the tint unchanged.
assert.match(css, new RegExp(`^${arc} > \\.glass-surface__grain \\{\\s*background-image: var\\(--glass-grain-white, none\\);`
  + "\\s*mix-blend-mode: normal;\\s*opacity: 0\\.12;", "m"),
  "R4: arc grain is white noise, normal blend, 0.12");
assert.doesNotMatch(css, /\.glass-surface \{[^}]*(?:opacity|mask|filter)/, "R1: the Kính box has no opacity, mask or filter");

// R2, R3: the owner's numbers and the limits.
const desktop = arcGlassGeometry({ width: 1440, batchBottom: 1165, cardWidth: 320, endTop: 500, clusterTop: 800, clusterBottom: 1100 });
assert.equal(desktop.radius, 3.5 * 1440, "R2: radius 3.5 viewport widths");
assert.equal(desktop.cy, desktop.yIn + desktop.radius, "R2: centre under the batch, middle of the screen");
assert.equal(Math.round(desktop.yIn - desktop.band), 755, "R2: the band starts 15% of the CTA cluster above the heading");
assert.equal(Math.round(desktop.band * (1 + ARC_DESKTOP_BITE)), 210, "R2: frosted to clear runs over 70% of the CTA cluster");
assert.equal(Math.round(desktop.cy - desktop.dClear), 755, "R3: no white above the band");
assert.equal(Math.round(desktop.cy - desktop.dTint), 815, "R3: full tint 5% inside the CTA cluster");
for (let seed = 1; seed < 400; seed += 1) {
  const random = (n) => ((seed * 9301 + n * 49297) % 233280) / 233280;
  const width = 300 + 1700 * random(1);
  const cardWidth = width / (2 + 3 * random(2));
  const batchBottom = 2000;
  const clusterBottom = batchBottom - 40 - 300 * random(3);
  const clusterTop = clusterBottom - 60 - 200 * random(4);
  const endTop = clusterTop + 40 - 400 * random(5);
  const arc = arcGlassGeometry({ width, batchBottom, cardWidth, endTop, clusterTop, clusterBottom });
  assert(arc.dFull <= arc.dTint - 0.35 * cardWidth + 1e-6, `R3: batch corners stay pure white (seed ${seed})`);
  // Site-shell R14: the frames between the navbar and the CTA cluster stay clear of glass, and so do the real photos above the page end.
  assert(arc.yIn - arc.band >= Math.max(endTop, clusterTop - 0.15 * (clusterBottom - clusterTop)) - 1e-6, `R2: glass over the clear frames (seed ${seed})`);
}
// R2: nine steps of the PC arc: level rises from 4.5 to 100px, each step carries only its increment so the quadrature sum is exactly 100px.
assert.equal(ARC_DESKTOP_LEVELS.length, 9, "R2: nine desktop band steps");
assert(ARC_DESKTOP_LEVELS[0] === 4.5 && ARC_DESKTOP_LEVELS.at(-1) === 100
  && ARC_DESKTOP_LEVELS.every((level, index) => !index || level > ARC_DESKTOP_LEVELS[index - 1]), "R2: levels rise from 4.5 to 100px");
for (const [radius, band] of [[5040, 280], [1365, 8], [3.5 * 390, 120]]) {
  const steps = desktopArcSteps({ radius, band });
  assert(Math.abs(Math.sqrt(steps.reduce((sum, { blur }) => sum + blur * blur, 0)) - 100) < 0.01, "R2: stacked blur sums to 100px");
  assert(Math.abs(steps[0].off - (radius + band)) < 1e-9, "R2: the first step starts at the outer band edge");
  assert(Math.abs(steps.at(-1).on - (radius - band * ARC_DESKTOP_BITE)) < 1e-9, "R2: the last step is solid from 1/3 of the band inside the arc");
  assert(steps.every(({ on, off }, index) => on < off && (!index || off < steps[index - 1].off && on < steps[index - 1].on)),
    "R2: steps are ordered outside in and overlap their neighbours");
}
// R6: no surface reveals through Kính any more (owner 2026-11-12): photos reveal through frosted glass on the Flow canvas, batch frames fade.
assert.doesNotMatch(runtime, /glassReveal|playGlassReveal/, "R6: no reveal Kính");
console.log("glass-surface: PASS");
