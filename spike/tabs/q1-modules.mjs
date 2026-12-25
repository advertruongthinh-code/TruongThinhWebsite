/* global MutationObserver, dock, document, log, window */
import { start, show } from "./lib.mjs";
const s = await start({ bare: true, menu: true });
const { page, errors } = s;
const ev = (f, a) => page.evaluate(f, a);
show("edge groups", await ev(() => ["left", "right", "bottom"].map((p) => { const g = dock.getEdgeGroup(p); g.collapse(); const c = g.isCollapsed(); g.expand(); return [p, c, g.isCollapsed()]; })));
show("errors with free options", errors);
// each paid option, one at a time
for (const props of [{ pinnedTabs: { enabled: true } }, { keyboardNavigation: true }, { layoutHistory: { enabled: true } }, { overflow: { mode: "wrap" } }, { overflow: { search: true, mru: true } }, { autoHideEdgeGroups: true }, { dockToEdgeGroups: true }, { dndCompass: true }, { smartGuides: {} }]) {
  errors.length = 0;
  await s.mount({ bare: true, props });
  show(JSON.stringify(props), errors.map((e) => e.split("\n")[0]));
}
errors.length = 0;
await s.mount({ bare: true, menu: true, props: { pinnedTabs: { enabled: true }, keyboardNavigation: true, layoutHistory: { enabled: true } } });
errors.length = 0;
show("paid calls", await ev(() => {
  const tryIt = (f) => { try { return String(f()); } catch (e) { return "THROWS " + e.message.split("\n")[0]; } };
  const p = dock.getPanel("B");
  return { setPinned: tryIt(() => { p.api.setPinned(true); return p.api.isPinned; }), undo: tryIt(() => dock.undo()), canUndo: tryIt(() => dock.canUndo), peek: tryIt(() => { dock.getEdgeGroup("left").collapse(); const g = dock.getEdgeGroup("left"); return g.peek ? g.peek() : "no peek()"; }) };
}));
show("errors from paid calls", errors.map((e) => e.split("\n")[0]));
await page.locator(".dv-tab[data-tab-panel-id=A]").focus();
await page.keyboard.press("Control+]"); show("Ctrl+] active", await ev(() => dock.activePanel.id));
await page.keyboard.press("Control+m"); show("Ctrl+M (docking) DOM narration", await ev(() => [...document.querySelectorAll(".dv-live-region,.dv-live-region-assertive")].map((e) => e.textContent)));
// maximize
await s.mount({ bare: true, menu: true, split: true });
show("maximize", await ev(async () => {
  const w = (id) => Math.round(dock.getPanel(id).group.element.getBoundingClientRect().width);
  const before = [w("A"), w("Z")]; dock.getPanel("Z").api.maximize(); await new Promise((r) => setTimeout(r, 100));
  const during = [w("A"), w("Z")], left = Math.round(dock.getEdgeGroup("left").width), max = dock.hasMaximizedGroup();
  dock.exitMaximizedGroup(); await new Promise((r) => setTimeout(r, 100));
  return { before, during, left, max, after: [w("A"), w("Z")] };
}));
show("live region texts", await ev(async () => { const el = document.querySelector(".dv-live-region"); const out = []; new MutationObserver(() => out.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); dock.addPanel({ id: "N", title: "Mới", component: "body" }); await new Promise((r) => setTimeout(r, 300)); dock.getPanel("N").api.close(); await new Promise((r) => setTimeout(r, 300)); return out; }));
show("live region, Vietnamese", await ev(async () => { dock.updateOptions({ messages: { panelOpened: (t) => `Đã mở ${t}` } }); const el = document.querySelector(".dv-live-region"); dock.addPanel({ id: "M", title: "Mới", component: "body" }); await new Promise((r) => setTimeout(r, 300)); return el.textContent; }));
// context menu
await s.tab("B").click({ button: "right" });
show("context menu (asked close,maximize,pin,popout)", await ev(() => [...document.querySelectorAll(".dv-context-menu [role=menuitem]")].map((e) => [e.textContent, e.tabIndex])));
await page.keyboard.press("ArrowDown"); show("menu keyboard focus", await ev(() => document.activeElement.className));
await page.keyboard.press("Escape");
// popout
const [pop] = await Promise.all([s.context.waitForEvent("page", { timeout: 5000 }).catch(() => null), ev(async () => { window.pop = await dock.addPopoutGroup(dock.getPanel("B")); })]);
await page.waitForTimeout(500);
show("popout", { opened: !!pop, url: pop?.url(), result: await ev(() => window.pop), location: await ev(() => dock.getPanel("B")?.api.location.type) });
// overflow, watermark
await s.mount({ bare: true, tabs: 14 });
show("free overflow button", await ev(() => document.querySelector(".dv-tabs-overflow-dropdown-root")?.textContent));
await page.locator(".dv-tabs-overflow-dropdown-root").first().click();
show("free overflow list rows/search", await ev(() => [document.querySelectorAll(".dv-tabs-overflow-container > .dv-tab").length, document.querySelectorAll(".dv-tabs-overflow-container input").length]));
await s.mount({ empty: true });
show("watermark", await ev(() => document.querySelector(".dock-watermark")?.textContent));
show("errors at end", errors);
// tabAnimation: gap margin while dragging
for (const anim of ["smooth", "default"]) {
  await s.mount({ anim });
  const c = await s.tab("C").boundingBox();
  const seen = await s.drag("A", [c.x + c.width * 0.8, c.y + 15], () => ({ shifting: document.querySelectorAll(".dv-tab--shifting").length, overlay: document.querySelectorAll(".dv-drop-target-dropzone, .dv-drop-target-selection").length, log: log.length }));
  show("tabAnimation " + anim, { seen, order: await s.order(), log: await ev(() => log.slice(0, 4)) });
}
await s.browser.close();
