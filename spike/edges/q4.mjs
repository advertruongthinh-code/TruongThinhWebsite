/* global PointerEvent, dock, document, edge, fill, look, rail, sashOf, setEdge */
import { open } from "../run.mjs";
const { browser, page, errors } = await open(import.meta.dirname, "host.tsx");
await page.waitForTimeout(500);
const state = () => page.evaluate(() => JSON.stringify(Object.fromEntries([...["left", "right", "bottom"].map((n) => [n, edge(n).map((g) => g.element.offsetWidth + "x" + g.element.offsetHeight).join()]), ["centre", dock.getPanel("centre").group.element.offsetWidth + "x" + dock.getPanel("centre").group.element.offsetHeight], ["rail", rail.offsetWidth], ["zones", [...document.querySelectorAll(".tt-zone")].map((z) => z.className.slice(8) + z.offsetWidth + "x" + z.offsetHeight).join()], ["armed", !!document.querySelector(".tt-armed")]])));
const say = async (name, extra = "") => console.log(name.padEnd(36), await state(), extra);
await page.evaluate(() => dock.getPanel("l1").api.setActive()); await page.waitForTimeout(100);
await page.evaluate(() => fill("l1"));
await say("open");
await page.evaluate(() => setEdge("left", "off")); await page.waitForTimeout(100); await say("left off");
console.log("hidden panel still takes focus:", await page.evaluate(() => { const i = document.querySelector('[data-panel="l1"] input'); i.focus(); return document.activeElement === i; }));
await page.mouse.click(6, 450); await page.waitForTimeout(100); await say("click in hot zone");
await page.evaluate(() => setEdge("left", "off"));
await page.mouse.move(6, 450); await page.mouse.down(); await page.mouse.move(8, 450); await say("press, moved 2px");
await page.mouse.move(60, 450, { steps: 4 }); await page.waitForTimeout(30); await say("dragged to x 60");
await page.mouse.move(350, 450, { steps: 8 }); await page.waitForTimeout(30); await say("dragged to x 350");
await page.mouse.up(); await page.waitForTimeout(100); await say("released", await page.evaluate(() => JSON.stringify(look("l1"))));
await page.evaluate(() => setEdge("left", "off"));
await page.mouse.move(6, 450); await page.mouse.down(); await page.mouse.move(60, 450, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(250); await say("dragged to 60 and released (armed)");
await page.evaluate(() => setEdge("left", "off"));
await page.mouse.move(6, 450); await page.mouse.down(); await page.mouse.move(150, 450, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300); await say("dragged to 150 and released early");
for (const [side, from, to] of [["right", [1434, 400], [1000, 400]], ["bottom", [700, 895], [700, 600]]]) {
  await page.evaluate((side) => setEdge(side, "off"), side); await page.waitForTimeout(80); await say(`${side} off`);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(100); await say(`${side} dragged to ${to}`);
}
// keys and assistive attributes: Dockview gives the sash none; replaying pointer events resizes the right pair of views
console.log("sash attributes from Dockview:", await page.evaluate(() => JSON.stringify([...sashOf("left").attributes].map((a) => a.name))));
console.log("replayed +40px:", await page.evaluate(() => { const s = sashOf("left"), r = s.getBoundingClientRect(), x = r.x + 2; const f = (t, n, dx) => t.dispatchEvent(new PointerEvent(n, { bubbles: true, clientX: x + dx, clientY: 300 })); const was = edge("left")[0].element.offsetWidth; f(s, "pointerdown", 0); f(document, "pointermove", 40); f(document, "pointerup", 40); return [was, edge("left")[0].element.offsetWidth]; }));
const frame = await page.evaluate(() => { const r = document.querySelector('iframe[title="m1"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 20 }; });
const sx = await page.evaluate(() => sashOf("left").getBoundingClientRect().x + 2);
await page.mouse.move(sx, 450); await page.mouse.down(); await page.mouse.move(frame.x - 60, frame.y, { steps: 8 }); await page.waitForTimeout(30);
await say(`dragging over an iframe, x ${Math.round(frame.x - 60)}`); await page.mouse.move(sx, 450, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(60);
await page.emulateMedia({ reducedMotion: "reduce" });
const x = await page.evaluate(() => sashOf("left").getBoundingClientRect().x + 2);
await page.mouse.move(x, 450); await page.mouse.down(); await page.mouse.move(130, 450, { steps: 4 }); await page.mouse.up();
await say("reduced motion, released at 130");
console.log("errors", errors);
await browser.close();
