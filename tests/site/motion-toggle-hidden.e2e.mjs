// The hero pause button is hidden from sight on every page and shows only while it has keyboard focus, so motion can still be paused
// (owner 2026-12-13, WCAG 2.2.2; page-home R3).
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/motion-toggle-hidden.e2e.mjs
import assert from "node:assert/strict";
import { BASE_URL, SHOWN, SOFT, isShown, launchBrowser } from "./harness.mjs";

const browser = await launchBrowser();
try {
  for (const route of ["", "residential/"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(SHOWN);
    await page.goto(`${BASE_URL}/${route}`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
    const read = () => page.evaluate(() => {
      const toggle = document.querySelector("[data-motion-toggle]");
      return { opacity: getComputedStyle(toggle).opacity, focused: document.activeElement === toggle, pressed: toggle.getAttribute("aria-pressed") };
    });
    assert.equal(await isShown(page.locator("[data-motion-toggle]")), false, `/${route}: pause button not on screen before focus`);
    if (SOFT) assert.equal((await read()).opacity, "0", `/${route}: pause button hidden before focus`);
    for (let step = 0; step < 80 && !(await read()).focused; step += 1) await page.keyboard.press("Tab");
    const focused = await read();
    assert.ok(focused.focused, `/${route}: Tab reaches the pause button ${JSON.stringify(focused)}`);
    // Hard check: the focused button comes on screen (throws on timeout).
    await page.waitForFunction(() => /** @type {any} */ (window).__isShown(document.querySelector("[data-motion-toggle]")), null, { timeout: 3_000 });
    if (SOFT) assert.ok(focused.focused && focused.opacity === "1", `/${route}: Tab reaches the pause button and shows it ${JSON.stringify(focused)}`);
    await page.keyboard.press("Enter");
    assert.equal((await read()).pressed, "true", `/${route}: Enter pauses motion`);
    console.log(`PASS /${route}: pause button hidden, shown on keyboard focus, pauses motion`);
    await page.close();
  }
} finally {
  await browser.close();
}
