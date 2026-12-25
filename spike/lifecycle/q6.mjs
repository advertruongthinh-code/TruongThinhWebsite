/* global dock, document, window */
// Q6: can a tab be dropped into Dockview's own popout group? Synthetic HTML5 drag events, unlocked group as the control. Run: node spike/lifecycle/q6.mjs
import { open } from "../run.mjs";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const rows = {};
await Promise.all(["unlocked (control)", "locked = no-drop-target", "locked = true", "onWillShowOverlay veto"].map(async (mode) => {
  const { browser, context, page, errors } = await open(import.meta.dirname, "app.tsx");
  await wait(400);
  for (const [name, selector, at] of [["content centre", ".dv-content-container", 0.5], ["content left", ".dv-content-container", 0.05], ["tab left half", ".dv-tab", 0.2], ["tab right half", ".dv-tab", 0.8], ["strip space", ".dv-void-container", 0.5]]) {
    await page.reload(); await wait(400);
    const [popup] = await Promise.all([context.waitForEvent("page"), page.evaluate((mode) => {
      if (mode.startsWith("onWill")) dock.onWillShowOverlay((e) => { if (e.group?.api.location.type === "popout") e.preventDefault(); });
      dock.addPopoutGroup(dock.getPanel("P")).then(() => { const { group } = dock.getPopouts()[0]; if (mode.includes("= no")) group.locked = "no-drop-target"; if (mode.includes("= true")) group.locked = true; });
    }, mode)]);
    await wait(500);
    const result = await page.evaluate(async ([selector, at]) => {
      const tab = [...document.querySelectorAll(".dv-tab")].find((n) => n.textContent.trim() === "Q"), win = dock.getPopouts()[0].window;
      const target = win.document.querySelector(selector), box = target.getBoundingClientRect();
      const fire = (node, view, type, x = 0, y = 0) => node.dispatchEvent(new view.DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: new view.DataTransfer() }));
      const x = box.left + box.width * at, y = box.top + box.height / 2, pause = () => new Promise((done) => setTimeout(done, 80));
      fire(tab, window, "dragstart"); await pause();
      fire(target, win, "dragenter", x, y); fire(target, win, "dragover", x, y); await pause(); fire(target, win, "dragover", x, y); await pause();
      const overlay = win.document.querySelectorAll(".dv-drop-target-selection, .dv-drop-target-anchor").length;
      fire(target, win, "drop", x, y); fire(tab, window, "dragend"); await pause();
      return `${dock.getPanel("Q").api.location.type === "popout" ? "DROPPED" : "refused"} overlay=${overlay}`;
    }, [selector, at]);
    (rows[mode] ??= {})[name] = result;
    if (mode.includes("= no") && name === "strip space") rows[mode]["api moveTo"] = await page.evaluate(() => { dock.getPanel("Q").api.moveTo({ group: dock.getPopouts()[0].group }); return dock.getPanel("Q").api.location.type; });
    await popup.close();
  }
  rows[mode].errors = errors.length;
  await browser.close();
}));
console.table(rows);
