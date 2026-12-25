/* global window */
import { open } from "../run.mjs";
export async function start(flags) {
  const s = await open(import.meta.dirname, "app.tsx");
  s.errors.length = 0;
  s.mount = async (f) => { await s.page.evaluate((x) => window.mount(x), f); await s.page.waitForTimeout(350); };
  s.tab = (id) => s.page.locator(`.dv-tab[data-tab-panel-id="${id}"]`);
  s.order = (id = "A") => s.page.evaluate((x) => window.dock.getPanel(x)?.group.panels.map((p) => p.id).join(""), id);
  // Real mouse drag; to = [x, y]. probe runs before the release.
  s.drag = async (from, to, probe) => {
    const b = typeof from === "string" ? await s.tab(from).boundingBox() : await from.boundingBox();
    await s.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await s.page.mouse.down();
    await s.page.mouse.move(b.x + b.width / 2 + 8, b.y + b.height / 2, { steps: 3 });
    await s.page.waitForTimeout(60);
    await s.page.mouse.move(to[0], to[1], { steps: 8 });
    await s.page.waitForTimeout(250);
    // Chrome repeats dragover while the mouse rests; Playwright does not, and the smooth gap moves the tabs under a resting pointer.
    for (const d of [1, 0, 1, 0]) { await s.page.mouse.move(to[0] + d, to[1]); await s.page.waitForTimeout(90); }
    const seen = probe && (await s.page.evaluate(probe));
    await s.page.mouse.up();
    await s.page.waitForTimeout(400);
    return seen;
  };
  if (flags) await s.mount(flags);
  return s;
}
export const show = (name, value) => console.log(name.padEnd(34), JSON.stringify(value));
