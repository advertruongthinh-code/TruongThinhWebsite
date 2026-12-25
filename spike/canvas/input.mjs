/* global devicePixelRatio, document, innerWidth, requestAnimationFrame, visualViewport, window */
// Scroll is read from the <h1> position: Locomotive moves the page by transform on desktop, so scrollY stays 0.
// Questions 2 and 5: wheel, pinch, pan, click, drag and lasso over real preview frames, with trusted input through CDP.
//   node spike/canvas/input.mjs
import { readFileSync } from "node:fs";
import { launch, openCanvas } from "./lib.mjs";
const browser = await launch();
const source = readFileSync(new URL("./input.js", import.meta.url), "utf8");
const rows = [];
const check = (name, ok, detail) => rows.push({ check: name, result: ok ? "pass" : "FAIL", detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
const near = (a, b, by) => Math.abs(a - b) <= by;
async function start(config = {}, withInput = true, viewport) {
  const opened = await openCanvas(browser, { config, viewport });
  if (withInput) await opened.page.addScriptTag({ type: "module", content: source });
  await opened.page.waitForTimeout(1200);
  return opened;
}
const read = (page) => page.evaluate(() => ({ ...window.spike.view, inside: structuredClone(window.spike.inside), last: window.spike.last, zooms: window.spike.zooms,
  scroll: window.spike.vps.map((vp) => Math.round(-vp.iframe.contentDocument.querySelector("h1").getBoundingClientRect().top)), main: window.spike.vps.findIndex((vp) => vp.box.classList.contains("main")),
  selected: window.spike.vps.flatMap((vp, i) => (vp.box.classList.contains("selected") ? [i] : [])), dpr: devicePixelRatio, scale: visualViewport.scale, width: innerWidth, points: window.spike.lasso?.length }));
const same = (a, b) => near(a.x, b.x, 0.01) && near(a.y, b.y, 0.01) && a.z === b.z;
const P = { x: 330, y: 240 }; // over the main frame
const unzoomed = (s) => s.dpr === 1 && s.scale === 1 && s.width === 1440;
const ctrlWheel = async (page, at, dy, times = 1) => { await page.mouse.move(at.x, at.y); await page.keyboard.down("Control"); for (let i = 0; i < times; i += 1) await page.mouse.wheel(0, dy); await page.keyboard.up("Control"); await page.waitForTimeout(400); };
const pinch = async (cdp, at, scaleFactor) => { await cdp.send("Input.synthesizePinchGesture", { ...at, scaleFactor, relativeSpeed: 800, gestureSourceType: "mouse" }); };

// Control: does the browser really zoom when nothing stops it? Without this the "no page zoom" checks prove nothing. viewport null = no
// device emulation, which would pin devicePixelRatio.
const plain = { width: 0, dpr: 0 };
for (const withInput of [false, true]) {
  const { page, cdp, context } = await start({}, withInput, null);
  Object.assign(plain, { dpr: withInput ? plain.dpr : await page.evaluate(() => devicePixelRatio) });
  const state = () => page.evaluate(() => ({ dpr: devicePixelRatio, scale: visualViewport.scale, width: innerWidth }));
  await ctrlWheel(page, P, -300, 3);
  const wheel = await state();
  await pinch(cdp, P, 2);
  await page.waitForTimeout(400);
  const after = await state();
  const name = withInput ? "with the listener" : "control, no listener";
  // Injected ctrl+wheel never reaches the browser's own zoom here, listener or not: only the pinch control is a real one.
  if (withInput) check("ctrl+wheel: the listener cancels the event (not passive)", (await page.evaluate(() => window.spike.last?.prevented)) === true, {});
  else console.log("info  control, no listener: ctrl+wheel", JSON.stringify(wheel));
  check(`${name}: pinch ${withInput ? "leaves" : "zooms"} the page`, (after.scale === 1) === withInput, after);
  await context.close();
}
const { page, cdp, errors, context } = await start({ spaceInFrame: true });
let a = await read(page);
await page.mouse.move(P.x, P.y);
await page.mouse.wheel(0, 300);
await page.waitForTimeout(900);
let b = await read(page);
check("wheel over the main frame scrolls its page, canvas still", b.scroll[0] - a.scroll[0] > 100 && same(a, b), { scroll: [a.scroll[0], b.scroll[0]], view: [b.x, b.y, b.z] });

for (const dy of [-120, 120]) {
  a = await read(page);
  await ctrlWheel(page, P, dy, 3);
  b = await read(page);
  const drift = Math.hypot((P.x - b.x) / b.z - (P.x - a.x) / a.z, (P.y - b.y) / b.z - (P.y - a.y) / a.z) * b.z;
  check(`ctrl+wheel ${dy} over the main frame zooms the canvas`, b.z !== a.z && drift < 0.5 && unzoomed(b) && b.scroll[0] === a.scroll[0], { z: [a.z, b.z], driftPx: Number(drift.toFixed(3)), pointer: b.last, dpr: b.dpr });
}
a = await read(page);
await pinch(cdp, P, 1.6);
await page.waitForTimeout(400);
b = await read(page);
const drift = Math.hypot((P.x - b.x) / b.z - (P.x - a.x) / a.z, (P.y - b.y) / b.z - (P.y - a.y) / a.z) * b.z;
check("touchpad pinch over the main frame zooms the canvas", b.z > a.z && unzoomed(b) && drift < 1, { z: [a.z, b.z], events: b.zooms - a.zooms, ctrlKey: b.last?.ctrl, driftPx: Number(drift.toFixed(3)), scale: b.scale });
await page.evaluate(() => { Object.assign(window.spike.view, { x: 30, y: 40, z: 0.45 }); window.spike.place(); });

a = await read(page);
await page.mouse.move(900, 200);
await page.mouse.wheel(0, 50);
await page.waitForTimeout(300);
b = await read(page);
check("wheel over another frame pans, its page still", near(b.y, a.y - 50, 0.01) && b.scroll[1] === a.scroll[1] && b.inside[1].wheel === 0, { y: [a.y, b.y] });
await ctrlWheel(page, { x: 900, y: 200 }, -120);
check("ctrl+wheel over another frame zooms", (await read(page)).z > b.z, {});
await page.evaluate(() => { Object.assign(window.spike.view, { x: 30, y: 40, z: 0.45 }); window.spike.place(); });

await page.mouse.click(P.x, P.y);
b = await read(page);
const want = { x: (P.x - 30) / 0.45, y: (P.y - 40) / 0.45 };
check("click in the main frame reaches its page at the right point", b.inside[0].click === 1 && near(b.last.clientX, want.x, 1.2) && near(b.last.clientY, want.y, 1.2), { got: b.last, want });

const dragFrom = (...args) => dragFromOn(page, ...args);
async function dragFromOn(page, from, to, options = {}) { await page.mouse.move(from.x, from.y); await page.mouse.down(options); await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.up(options); await page.waitForTimeout(250); };
// Focus is inside the main frame now (the click above): Space is forwarded by the frame's own listener.
a = await read(page);
await page.keyboard.down("Space");
await dragFrom(P, { x: P.x + 60, y: P.y + 40 });
await page.keyboard.up("Space");
b = await read(page);
check("space+drag over the main frame pans, focus in the frame, key forwarded", near(b.x - a.x, 60, 5) && near(b.y - a.y, 40, 5) && b.scroll[0] === a.scroll[0] && b.inside[0].pointerdown === a.inside[0].pointerdown, { dx: b.x - a.x, dy: b.y - a.y, scroll: [a.scroll[0], b.scroll[0]] });
a = b;
await dragFrom(P, { x: P.x - 60, y: P.y - 40 }, { button: "middle" });
b = await read(page);
check("middle-button drag over the main frame pans", near(b.x - a.x, -60, 5) && near(b.y - a.y, -40, 5), { dx: b.x - a.x, dy: b.y - a.y });
await page.evaluate(() => { Object.assign(window.spike.view, { x: 30, y: 40, z: 0.45 }); window.spike.place(); document.activeElement?.blur(); window.focus(); document.querySelector("#canvas").focus(); });
a = await read(page);
await page.keyboard.down("Space");
await dragFrom(P, { x: P.x + 60, y: P.y + 40 });
await page.keyboard.up("Space");
b = await read(page);
check("space+drag over the main frame pans, focus on the canvas", near(b.x - a.x, 60, 5) && b.inside[0].pointerdown === a.inside[0].pointerdown, { dx: b.x - a.x });
await page.evaluate(() => { Object.assign(window.spike.view, { x: 30, y: 40, z: 0.45 }); window.spike.place(); });

// Question 5
a = await read(page);
await page.mouse.click(900, 200);
b = await read(page);
check("click on another frame selects it, its page gets nothing", b.main === 1 && b.selected.join() === "1" && b.inside[1].pointerdown === 0, { main: b.main });
await page.mouse.click(900, 200);
b = await read(page);
check("the next click goes into the new main frame", b.inside[1].click === 1, b.inside[1]);
await page.mouse.click(330, 240);
await page.mouse.click(1420, 600); // empty canvas
const box = () => page.evaluate(() => window.spike.vps.map(({ x, y }) => [Math.round(x), Math.round(y)]));
const before = await box();
await dragFrom({ x: 900, y: 200 }, { x: 945, y: 245 });
check("drag on another frame moves it by the pointer distance / zoom", near((await box())[1][0] - before[1][0], 100, 1), { from: before[1], to: (await box())[1] });
await page.evaluate(() => { const vp = window.spike.vps[1]; vp.x = 1560; vp.y = 0; vp.box.style.left = "1560px"; vp.box.style.top = "0px"; });

const loop = async (target, points) => { await target.mouse.move(...points[0]); await target.mouse.down(); for (const p of points.slice(1)) await target.mouse.move(...p, { steps: 25 }); const during = await target.evaluate(() => Boolean(document.querySelector("#lasso path").getAttribute("d"))); await target.mouse.up(); await target.waitForTimeout(200); return during; };
const LASSO = [[705, 470], [400, 300], [780, 200], [705, 470]];
a = await read(page);
const drawn = await loop(page, LASSO);
b = await read(page);
check("lasso from empty canvas across the main and another frame", drawn && b.points > 60 && b.selected.join() === "0,1" && b.inside.every((s, i) => s.pointerdown === a.inside[i].pointerdown), { points: b.points, selected: b.selected });
await page.mouse.click(330, 240);
check("the main frame takes clicks again after the lasso", (await read(page)).inside[0].click > b.inside[0].click, {});

const bare = await start({ shield: false });
await loop(bare.page, LASSO);
const c = await read(bare.page);
check("same lasso without the shield, pointer capture only", c.points > 60 && c.selected.join() === "0,1", { points: c.points, selected: c.selected });
// R10 as written: keys inside a frame stay there, so Space is not forwarded once the page inside has focus.
await bare.page.evaluate(() => { Object.assign(window.spike.view, { x: 30, y: 40, z: 0.45 }); window.spike.place(); window.spike.vps[0].box.classList.add("main"); });
await bare.page.mouse.click(P.x, P.y);
const d0 = await read(bare.page);
await bare.page.keyboard.down("Space");
await dragFromOn(bare.page, P, { x: P.x + 60, y: P.y + 40 });
await bare.page.keyboard.up("Space");
const d1 = await read(bare.page);
check("Space not forwarded: space+drag after a click in the main frame does not pan", same(d0, d1), { dx: d1.x - d0.x, scroll: [d0.scroll[0], d1.scroll[0]] });
await bare.context.close();

{ // A frame that reloads has no listener until its load event: ctrl+wheel in that gap.
  const gap = await start();
  await gap.page.mouse.move(P.x, P.y);
  await gap.page.keyboard.down("Control");
  await gap.page.evaluate(() => { window.spike.load(window.spike.vps[0]); });
  for (let i = 0; i < 20; i += 1) await gap.page.mouse.wheel(0, -100);
  await gap.page.keyboard.up("Control");
  await gap.page.waitForTimeout(500);
  const s = await read(gap.page);
  check("ctrl+wheel while the main frame reloads: every event reaches the canvas", s.zooms === 20, { canvasZooms: s.zooms, of: 20 });
  // Cost of a zoom gesture with four frames: time between frames while the zoom changes every frame.
  const gaps = await gap.page.evaluate(async () => { const { view, place } = window.spike; const out = []; let last = performance.now(); for (let i = 0; i < 120; i += 1) { view.z = 0.3 + 0.2 * Math.sin(i / 10); place(); await new Promise(requestAnimationFrame); const now = performance.now(); out.push(now - last); last = now; } return out.toSorted((x, y) => x - y); });
  check("zoom animation, 4 frames: frame time", gaps[114] < 34, { median: Math.round(gaps[60]), p95: Math.round(gaps[114]), worst: Math.round(gaps[119]) });
  await gap.context.close();
}
await context.close();
await browser.close();
for (const row of rows) console.log(`${row.result}  ${row.check}  ${row.detail}`);
console.log("page errors:", errors);
