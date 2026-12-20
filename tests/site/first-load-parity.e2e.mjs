// progressive-loading R4: the veil waits for fonts, not for the hero image.
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

// Record every frame, once the stylesheet makes the veil full screen, whether the veil takes a click at the screen centre.
const recorder = () => {
  const frames = (window.__heroFrames = []);
  const tick = () => {
    const veil = document.querySelector(".route-veil");
    if (veil && veil.getBoundingClientRect().height >= innerHeight - 1) {
      frames.push({ t: performance.now(), covered: Boolean(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(".route-veil")) });
    }
    if (frames.length < 1200) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

// Veil opens: first frame where the page under it takes the click again, after it covered.
const summarize = (frames) => {
  const covered = frames.findIndex((f) => f.covered);
  return { reveal: covered < 0 ? undefined : frames.find((f, i) => i > covered && !f.covered)?.t };
};
// progressive-loading R4: the veil opens on mount and fonts done, not waiting for the hero image.
const recordDelayed = async (viewport, route, pattern, delay) => {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(recorder);
  await context.route(pattern, async (request) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await request.continue().catch(() => {});
  });
  const page = await context.newPage();
  try {
    await page.goto(`${origin}${route}`, { waitUntil: "commit" });
    await page.waitForFunction(() => window.__heroFrames?.length > 400, null, { timeout: 30_000 });
    return summarize(await page.evaluate(() => window.__heroFrames));
  } finally {
    await context.close();
  }
};

const failures = [];
try {
  const desktop = { width: 1440, height: 900 };
  // The hit-test sees the veil open later than its fade starts, so each delayed run is compared with an undelayed one.
  const base = await recordDelayed(desktop, "/residential/", "**/__no-match__", 0);
  console.log("no delay", JSON.stringify(base));
  const lateFont = await recordDelayed(desktop, "/residential/", "**/*.woff2", 1000);
  console.log("late font", JSON.stringify(lateFont));
  if (!(lateFont.reveal - base.reveal >= 600)) failures.push(`font delayed 1s: veil opened at ${lateFont.reveal}ms, only ${lateFont.reveal - base.reveal}ms after the undelayed ${base.reveal}ms`);
  const lateHero = await recordDelayed(desktop, "/residential/", "**/assets/content/**", 3000);
  console.log("late hero", JSON.stringify(lateHero));
  if (!(lateHero.reveal - base.reveal < 1500)) failures.push(`hero image delayed 3s: veil opened at ${lateHero.reveal}ms, ${lateHero.reveal - base.reveal}ms after the undelayed ${base.reveal}ms, waiting for the image`);
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], `first-load parity failures:\n${failures.join("\n")}`);
console.log("first-load-parity: PASS");
