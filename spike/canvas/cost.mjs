/* global window */
// Question 1, cost of frames: first load, memory, and what an off-screen, tiny or hidden frame still costs while idle and on a push.
//   node spike/canvas/cost.mjs [type=news]
import { execFileSync } from "node:child_process";
import { launch, openCanvas, stats } from "./lib.mjs";
const type = process.argv[2] ?? "news";
const browser = await launch();
const root = await browser.newBrowserCDPSession();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Private bytes of this browser's own processes, by kind (MB).
async function memory() {
  const { processInfo } = await root.send("SystemInfo.getProcessInfo");
  const script = `Get-Process -Id ${processInfo.map((p) => p.id).join(",")} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.PrivateMemorySize64)" }`;
  const bytes = new Map(execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim().split(/\r?\n/).map((line) => line.split(" ").map(Number)));
  const sum = (kind) => Math.round(processInfo.filter((p) => p.type === kind).reduce((all, p) => all + (bytes.get(p.id) ?? 0), 0) / 1048576);
  return { renderer: sum("renderer"), gpu: sum("GPU") };
}
const table = [];
for (const frames of [0, 1, 2, 3, 4]) {
  const { page, context, cdp } = await openCanvas(browser, { frames, type });
  const first = await page.evaluate(() => ({ text: window.spike.firstText, all: window.spike.firstLoad }));
  await wait(2500);
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("Performance.enable");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const metric = (name) => metrics.find((m) => m.name === name).value;
  table.push({ frames, "first text ms": first.text.map(Math.round).join(" "), "all loaded ms": Math.round(first.all), heapMB: Math.round(metric("JSHeapUsedSize") / 1048576), nodes: metric("Nodes"), ...(await memory()) });
  await context.close();
}
console.table(table);

// The three other frames in one state each; the main frame stays as it is.
const states = {
  "no other frames": 1,
  "visible 45%": () => {},
  "tiny 8%": (vp) => { vp.box.style.transform = "scale(0.18)"; },
  "off screen": (vp) => { vp.box.style.left = `${vp.x + 9000}px`; },
  "off screen, visibility hidden": (vp) => { vp.box.style.left = `${vp.x + 9000}px`; vp.iframe.style.visibility = "hidden"; },
  "off screen, display none": (vp) => { vp.box.style.left = `${vp.x + 9000}px`; vp.iframe.style.display = "none"; },
};
const idle = [];
for (const [name, change] of Object.entries(states)) {
  const { page, context, cdp } = await openCanvas(browser, { frames: change === 1 ? 1 : 4, type });
  if (change !== 1) await page.evaluate(`window.spike.vps.slice(1).forEach(${change})`);
  await wait(1500);
  await cdp.send("Performance.enable");
  const read = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const before = await read();
  await wait(2000);
  const after = await read();
  await page.evaluate(() => { window.ticks = window.spike.vps.map(() => 0); window.spike.vps.forEach((vp, i) => { const win = vp.iframe.contentWindow; const tick = () => { window.ticks[i] += 1; win.requestAnimationFrame(tick); }; win.requestAnimationFrame(tick); }); });
  await wait(1000);
  const ticks = await page.evaluate(() => window.ticks);
  const ms = (key) => Math.round((after[key] - before[key]) * 1000 / 2);
  const pushes = [];
  for (let run = 1; run <= 10; run += 1) pushes.push(await page.evaluate((o) => window.spike.push(o), { mode: "patch", order: "all", run: 100 + run }));
  idle.push({ state: name, "rAF per s": ticks.map((n) => Math.round(n)).join(" "), "idle main thread ms/s": ms("TaskDuration"), script: ms("ScriptDuration"), layout: ms("LayoutDuration"), style: ms("RecalcStyleDuration"), "push median": stats(pushes.map((p) => p.painted)).median, missed: pushes.reduce((a, p) => a + p.missed, 0) });
  // Shown again: is the page still the same one, at its scroll position?
  if (name.includes("none") || name.includes("hidden")) console.log(name, "-> shown again:", await page.evaluate(async () => {
    const { iframe } = window.spike.vps[2];
    const show = (on) => { iframe.style.display = iframe.style.visibility = ""; if (!on) iframe.style.display = "none"; return new Promise((resolve) => setTimeout(resolve, 300)); };
    await show(true);
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    win.scrollTo({ top: 400, behavior: "instant" });
    await show(true);
    const y = win.scrollY;
    await show(false);
    await show(true);
    return { sameDocument: iframe.contentDocument === doc, scrollBefore: y, scrollAfter: iframe.contentWindow.scrollY };
  }));
  await context.close();
}
console.table(idle);
await browser.close();
