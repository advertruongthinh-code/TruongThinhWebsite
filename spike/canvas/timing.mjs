/* global window */
// Question 1: data push (after the debounce) until the main viewport presented the new title.
//   node spike/canvas/timing.mjs <patch|reload> [cpu slowdown=1] [frames=1,2,3,4] [type=news] [runs=30]
import { launch, openCanvas, stats } from "./lib.mjs";
const [mode = "patch", rate = "1", frames = "1,2,3,4", type = "news", runs = "30"] = process.argv.slice(2);
const browser = await launch();
const rows = [];
for (const count of frames.split(",").map(Number)) {
  const { page, context, errors } = await openCanvas(browser, { frames: count, rate: Number(rate), type });
  await page.waitForTimeout(1500);
  for (const order of count === 1 ? ["all"] : ["main", "all"]) {
    const out = [];
    for (let run = 1; run <= Number(runs); run += 1) {
      out.push(await page.evaluate((o) => window.spike.push(o), { mode, order, run: run + (order === "all" ? 500 : 100) }));
      await page.waitForTimeout(mode === "patch" ? 60 : 30);
    }
    const col = (key) => out.map((row) => row[key]);
    const main = stats(col("painted"));
    rows.push({ mode, cpu: `${rate}x`, frames: count, order: count === 1 ? "-" : order, ...main, "under 100": `${col("painted").filter((v) => v !== null && v < 100).length}/${out.length}`,
      render: stats(col("render")).median, "all painted": `${stats(col("allPainted")).median}/${stats(col("allPainted")).p95}`, longtask: Math.round(Math.max(...col("longest"))), missed: col("missed").reduce((a, b) => a + (b ?? 0), 0), bad: out.filter((row) => !row.ok).length + errors.length });
  }
  await context.close();
}
await browser.close();
console.table(rows);
