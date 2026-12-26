import { GRAIN_SIZE, grainImages } from "./grain.mjs";
import { env } from "./host.mjs";

// Kính: one glass component shared by every glass surface (docs/designs/site/glass-surface.md).
// The blur steps (increments in detail.css), then a white tint and grain. Levels 16.07, 57.14, 100px (ceiling 100px, owner 06/10); the arc band
// has nine on PC (ARC_DESKTOP_LEVELS, owner 2026-11-01) and none on phone, where the 100px core fades out across the band itself.
// The owner's arc (06/10): radius 3.5 viewport widths, pure white from 0.35 card width inside the batch corners, white tint 0.55 (owner 10/10,
// previously 0.35) so the text sits on it. Heights in shares of the CTA cluster (owner 2026-12-26, frosted to clear in plain sight over clear
// frames): the glass starts `lead` above it, blurs up over `reach`, and the tint is full at `centre`, the top of the heading's first capitals.
const ARC = Object.freeze({ centre: 0.05, radius: 3.5, whiteRamp: 0.35, tint: 0.55, lead: 0.15, reach: 0.7 });
// Phone: core 100px (owner 2026-11-23, like PC so the CTA is not noisy over the batch). PC (owner 2026-11-01): nine blur steps growing geometrically from 4.5px
// up to the 100px ceiling (4.5 x (100 / 4.5)^(i / 8)), running from the outer band edge across the arc boundary and biting into ARC_DESKTOP_BITE of the band width;
// inside the arc, the core blurs uniformly at 100px (CEILING).
const CEILING = 100;
export const ARC_DESKTOP_LEVELS = Object.freeze([4.5, 6.63, 9.77, 14.4, 21.21, 31.26, 46.06, 67.87, 100]);
export const ARC_DESKTOP_BITE = 1 / 3;
// Adjacent steps overlap at their edges (unit: one step) so no boundary or two-layer ghost is visible.
const ARC_DESKTOP_OVERLAP = 0.3;
// The layer count is fixed per device type, no fps measuring (owner 10/10): PC 10 layers (core 100px, 9 bands); phone 1 layer
// (the core; its second 100px layer, the band step, went when the glass grew to cover the page end, 2026-12-25). PC glass on the A04s runs about 19 fps; an inner step (81-88% slow frames, round 26) or a second band
// step (30% slow frames, round 29) both missed the gate on Android phones. Phone is detected like the skeleton (catalog-runtime).
// `bite`: how far inside the arc, in band widths, the blur reaches the ceiling.
const DESKTOP_LAYERS = Object.freeze({ band: ARC_DESKTOP_LEVELS.length, bite: ARC_DESKTOP_BITE });
const PHONE_LAYERS = Object.freeze({ band: 0, bite: 0 });
const arcLayers = () => (globalThis.matchMedia?.("(pointer: coarse)").matches || globalThis.navigator?.maxTouchPoints > 0
  ? PHONE_LAYERS : DESKTOP_LAYERS);
const geometries = new WeakMap();
// PC: inside the arc every band step is fully on, so one full step (the core) replaces them there and the steps
// cover only the band. The core hands over to the steps across FADE px inside the arc, so no seam shows: the core
// fades in over the outer half while the widest step is still on, that step fades out over the inner half, so the unblurred base page
// never shows through the gap where both are only partial. Each box
// extends past the mask by one blur sigma (equal to the core's blur): a wider margin changes no pixel by more than 3/255,
// and every row of the box is one more blurred row per frame, so a narrower step, whose end shows less, ends sooner in proportion.
// No white covers the handover any more (site-shell R14), and over 48px the change from two blurs to one showed as an arc (2026-12-25).
const FADE = 160;
// The mean white the arc's grain adds (opacity 0.12 x mean alpha 0.5, detail.css); the tint carries exactly that much less.
const GRAIN_WHITE = 0.06;
let grain;
const waitingForGrain = [];

// Grain sits on each Kính, not on html, so its late arrival only restyles the glass and not the whole page.
const setGrain = (glass) => {
  glass.style.setProperty("--glass-grain", grain.grey);
  glass.style.setProperty("--glass-grain-white", grain.white);
  glass.style.setProperty("--glass-grain-size", `${GRAIN_SIZE / (window.devicePixelRatio || 1)}px`);
};

const applyGrain = (greyUrl, whiteUrl) => {
  grain = { grey: greyUrl, white: whiteUrl };
  waitingForGrain.splice(0).forEach(setGrain);
};

// Main-thread fallback (no Worker or OffscreenCanvas): one canvas, in an idle task of its own. toBlob copies the bitmap when called, so one
// canvas serves both images.
function makeGrain() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GRAIN_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return;
  const url = (image) => new Promise((resolve) => {
    context.putImageData(image, 0, 0);
    canvas.toBlob((blob) => resolve(blob && `url(${URL.createObjectURL(blob)})`));
  });
  Promise.all(grainImages((width, height) => context.createImageData(width, height)).map(url)).then(([greyUrl, whiteUrl]) => {
    if (greyUrl && whiteUrl) applyGrain(greyUrl, whiteUrl);
  });
}
const makeGrainLater = () => env.tick.idle(makeGrain, 1000);

// The grain is drawn once per page, in a Worker (A04s: 50-60ms of canvas work and garbage on the main thread); the glass shows without grain
// until it arrives.
function startGrain() {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return makeGrainLater();
  let worker;
  try {
    worker = new Worker(new URL("./grain-worker.mjs", import.meta.url), { type: "module" });
  } catch {
    return makeGrainLater();
  }
  const fallback = () => {
    worker.terminate();
    makeGrainLater();
  };
  worker.onerror = fallback;
  worker.onmessage = ({ data }) => {
    if (!data) return fallback();
    worker.terminate();
    applyGrain(...data.map((blob) => `url(${URL.createObjectURL(blob)})`));
  };
  worker.postMessage(null);
}

// A static surface looks the same through one full step or three stacked steps, at lower cost;
// a surface that fades in/out step by step (spec R6) needs all three.
export function createGlassSurface(shape, steps = shape === "arc" ? arcLayers().band : 1) {
  if (grain === undefined) {
    grain = "";
    startGrain();
  }
  const glass = document.createElement("div");
  glass.className = "glass-surface";
  glass.dataset.glassShape = shape;
  glass.setAttribute("aria-hidden", "true");
  if (grain) setGrain(glass);
  else waitingForGrain.push(glass);
  const layers = steps === 1 ? ["glass-surface__step glass-surface__step--full"] : Array(steps).fill("glass-surface__step");
  // The core is drawn first, so the steps blend onto it and never blur it a second time.
  if (shape === "arc") layers.unshift("glass-surface__step glass-surface__step--full");
  glass.append(
    ...layers.map((className) => Object.assign(document.createElement("i"), { className })),
    Object.assign(document.createElement("i"), { className: "glass-surface__tint" }),
    Object.assign(document.createElement("i"), { className: "glass-surface__grain" }),
  );
  return glass;
}

// The blur arc in glass-box coordinates: apex yIn, radius R, band T, center (W / 2, cy). About the upper half of the page end (from `endTop`,
// site-shell R14) stays free of glass, so the Flow frames show there (owner 2026-12-26); the band runs from there into the CTA cluster.
// White follows circles around the same center, by radius: none at `dClear` (the band's outer edge), the tint at `dTint` (the top of the
// heading), pure white at `dFull`, the circle through the two bottom batch corners.
export function arcGlassGeometry({ width, batchBottom, cardWidth, endTop, clusterTop, clusterBottom }) {
  const whiteRamp = ARC.whiteRamp * cardWidth;
  const clusterHeight = clusterBottom - clusterTop;
  const tintTop = Math.min(clusterTop + ARC.centre * clusterHeight, batchBottom - 2 * whiteRamp);
  const { bite } = arcLayers();
  const clearBottom = Math.max(endTop, clusterTop - ARC.lead * clusterHeight);
  const band = Math.max(8, ARC.reach * clusterHeight / (1 + bite));
  const yIn = clearBottom + band;
  const depth = batchBottom - tintTop;
  // The smallest radius keeps both whiteRamp bottom corners inside the tint circle, so they stay pure white.
  const minRadius = (depth * depth - whiteRamp * whiteRamp + width * width / 4) / (2 * (depth - whiteRamp));
  const radius = Math.max(ARC.radius * width, minRadius + tintTop - yIn);
  const cy = yIn + radius;
  return { width, batchBottom, yIn, band, radius, cy, dClear: cy - clearBottom, dTint: cy - tintTop, dFull: Math.hypot(width / 2, cy - batchBottom) };
}

const smooth = (x) => x * x * (3 - 2 * x);
// The mask edge goes from solid (radius `solid`) to transparent (`clear`) by smoothstep rather than a straight segment, so the blur fades in
// and out smoothly, with no line visible where a step starts or reaches full (owner 2026-11-07: the glass transition was too harsh).
const RAMP_STOPS = 6;
const easedEdge = (solid, clear) => Array.from({ length: RAMP_STOPS + 1 }, (_, index) => {
  const x = index / RAMP_STOPS;
  return `rgba(0, 0, 0, ${smooth(1 - x).toFixed(4)}) ${(solid + (clear - solid) * x).toFixed(1)}px`;
}).join(", ");
const setMask = (node, value) => {
  node.style.setProperty("-webkit-mask-image", value);
  node.style.setProperty("mask-image", value);
};

// PC: nine steps by the ARC_DESKTOP_LEVELS levels. The span from the outer band edge to the end of the bite (P) is split into nine equal parts, step i reaches
// its level at the end of part i. Stacked backdrop blurs add in quadrature, so each step carries only the increment sqrt(L_i^2 - L_(i-1)^2).
// `off` is the radius where it starts transparent (outside), `on` is the radius from which inward the step is fully solid.
export function desktopArcSteps({ radius, band }) {
  const count = ARC_DESKTOP_LEVELS.length;
  const reach = band * (1 + ARC_DESKTOP_BITE);
  return ARC_DESKTOP_LEVELS.map((level, index) => {
    const blur = Math.sqrt(level ** 2 - (ARC_DESKTOP_LEVELS[index - 1] ?? 0) ** 2);
    const uOff = Math.max(0, (index - ARC_DESKTOP_OVERLAP) / count);
    const uOn = Math.min(1, (index + 1 + ARC_DESKTOP_OVERLAP) / count);
    return { blur, off: radius + band - uOff * reach, on: radius + band - uOn * reach };
  });
}

export function layoutArcGlass(glass, geometry) {
  const { width, batchBottom, band, radius, cy, dClear, dTint, dFull } = geometry;
  geometries.set(glass, geometry);
  // Two pixels run under the footer so subpixel rounding never exposes the frame edge.
  const place = (node, top, bottom = batchBottom + 2) => Object.assign(node.style, { top: `${top}px`, height: `${bottom - top}px` });
  const circle = (top) => `circle at ${width / 2}px ${cy - top}px`;
  const [coreStep, ...steps] = glass.querySelectorAll(".glass-surface__step");
  // The step count in the DOM decides the branch: PC has nine steps, phone none. Fixed at creation, while arcGlassGeometry reads
  // arcLayers() each time: if the pointer type changes after creation (DevTools emulation), the step count stays until rebuilt.
  const desktop = steps.length > 0;
  // PC: the core steps back inside the arc boundary by exactly the nine steps' bite.
  const edge = desktop ? radius - band * ARC_DESKTOP_BITE : radius;
  const top = cy - radius - band;
  const coreTop = desktop ? Math.max(top, cy - edge - CEILING) : top;
  place(coreStep, coreTop);
  setMask(coreStep, `radial-gradient(${circle(coreTop)}, ${desktop ? `#000 ${edge - FADE / 2}px, transparent ${edge}px` : easedEdge(radius, radius + band)})`);
  const arcSteps = desktopArcSteps({ radius, band });
  steps.forEach((step, index) => {
    const { blur, on, off } = arcSteps[index];
    const inner = edge - FADE * blur / arcSteps.at(-1).blur;
    const stepTop = cy - off;
    step.style.setProperty("--glass-step-blur", `${blur.toFixed(2)}px`);
    // Down to the inner fade circle at both sides of the box.
    place(step, stepTop, Math.min(batchBottom + 2, cy - Math.sqrt(inner * inner - width * width / 4) + Math.ceil(blur)));
    setMask(step, `radial-gradient(${circle(stepTop)}, transparent ${inner}px, #000 ${(edge + inner) / 2}px, ${easedEdge(on, off)})`);
  });
  // White follows the same circles: pure from the corner circle, the tint above the text, none where the band starts.
  // Grain (mask m below) adds on average GRAIN_WHITE * m, so the tint keeps that part back.
  const white = (alpha, m) => Math.max(0, (alpha - GRAIN_WHITE * m) / (1 - GRAIN_WHITE * m)).toFixed(4);
  const stops = [];
  for (let index = 0; index <= 8; index += 1) {
    const x = index / 8;
    stops.push(`rgba(255, 255, 255, ${white(ARC.tint + (1 - ARC.tint) * smooth(1 - x), Math.min(1, 2 * x))}) ${(dFull + (dTint - dFull) * x).toFixed(1)}px`);
  }
  for (let index = 1; index <= 8; index += 1) {
    const x = index / 8;
    stops.push(`rgba(255, 255, 255, ${white(ARC.tint * smooth(1 - x), 1 - x)}) ${(dTint + (dClear - dTint) * x).toFixed(1)}px`);
  }
  const tint = glass.querySelector(".glass-surface__tint");
  const endTop = cy - dClear;
  place(tint, endTop);
  tint.style.background = `radial-gradient(${circle(endTop)}, #fff ${dFull.toFixed(1)}px, ${stops.join(", ")})`;
  const grain = glass.querySelector(".glass-surface__grain");
  place(grain, endTop);
  // Grain fades toward the pure white circle, so pure white has no grain.
  setMask(grain, `radial-gradient(${circle(endTop)}, transparent ${dFull.toFixed(1)}px, #000 ${((dFull + dTint) / 2).toFixed(1)}px, `
    + `#000 ${dTint}px, transparent ${dClear}px)`);
}
