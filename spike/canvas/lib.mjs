/* global window */
// `channel: "chromium"` is the full browser in new headless mode, not headless-shell.
// Opens the spike canvas on the local CMS origin (start it first: CMS_PORT=8791 pnpm cms:dev). No Playwright routing on purpose: a route turns
// the HTTP cache off, which would make every iframe reload look slower than it is.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

export const BASE = process.env.CMS_BASE || "http://127.0.0.1:8791";
export const launch = (options = {}) => chromium.launch({ headless: !process.env.HEADED, channel: "chromium", ...options });

// /admin/preview.html without a parent TTPreview is an empty same-origin page: the canvas is injected into it.
export async function openCanvas(browser, { frames = 4, rate = 1, type = "project", config = {}, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${BASE}/admin/preview.html`);
  const cdp = await context.newCDPSession(page);
  await page.evaluate((value) => { window.CONFIG = value; }, { frames, type, ...config });
  await page.addScriptTag({ type: "module", content: readFileSync(new URL("./canvas.js", import.meta.url), "utf8") });
  await page.waitForFunction(() => window.spike);
  if (rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  return { context, page, cdp, errors };
}
export const stats = (values) => {
  const sorted = values.filter((v) => v !== null && v !== undefined).toSorted((a, b) => a - b);
  const at = (q) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]) : null;
  return { n: sorted.length, median: at(0.5), p95: at(0.95), worst: at(1) };
};
