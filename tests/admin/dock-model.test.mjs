// The dock model without a browser (cms-layout R2 to R6, R11, R14, R15): panel table, drop rules, edge states, saved layout, history.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createHistory } from "../../src/admin/dock/history.ts";
import { defaultWorkspace, DOCKVIEW, framed, frameOf, MAX_CHARS, readWorkspace, takeBack, VERSION, writeWorkspace } from "../../src/admin/dock/layout.ts";
import { panelOf, PANELS } from "../../src/admin/dock/panels.ts";
import { arranged, canClose, canDrop, canSplit, closeEdge, fade, isAmongIts, isHiding, nextColor, pinnedFirst, remembered, slideState, slotAt, stepped, TAB_COLORS, toggleBoth, toggleEdge } from "../../src/admin/dock/rules.ts";

const DOCK = { width: 1388, height: 850 };
const EDGE_IDS = PANELS.filter((panel) => panel.kind === "edge").map((panel) => panel.id);
const read = (value) => readWorkspace(value, DOCK, 1440);

const leaf = (views, extra = {}) => ({ type: "leaf", size: 300, data: { id: views.join("+"), views, activeView: views[0], ...extra } });
const branch = (...data) => ({ type: "branch", size: 300, data });
// Dockview only writes and loads a branch at the root.
const dock = (root, panels = {}, extra = {}) => ({ grid: { root: root.type === "leaf" ? branch(root) : root, width: 1388, height: 850, orientation: "HORIZONTAL" }, panels, ...extra });
const record = (id, params = {}) => ({ id, contentComponent: "record", title: `Bài ${id}`, params });
const mains = (...ids) => Object.fromEntries(ids.map((id) => [id, panelOf(id) ? { id, contentComponent: id } : record(id)]));
const saved = (layout, extra = {}) => ({ v: VERSION, dockview: DOCKVIEW, layout, edges: {}, canvas: {}, ...extra });

// Tab ids of each group, by edge; an unsplit edge has one entry.
const groupsOf = (node) => (node.type === "leaf" ? [node.data.views] : node.data.flatMap(groupsOf));
function edgesOf({ layout: { outer } }) {
  const [left, workspace, right, ...more] = outer.grid.root.data.map(groupsOf);
  assert.deepEqual([workspace, more], [[["workspace"]], []], "an edge on each side of the workspace, none under it");
  return { left, right };
}
const innerOf = (value) => groupsOf(value.layout.inner.grid.root);
const DEFAULT_EDGES = { left: [["content", "media", "drafts", "status", "log", "trash"]], right: [["asset"], ["props", "checks"]] };

test("panel table: unique ids, one edge for an edge panel, none for a main panel (R2, R3)", () => {
  assert.equal(new Set(PANELS.map((panel) => panel.id)).size, PANELS.length);
  for (const panel of PANELS) {
    if (panel.kind === "main") assert.equal(panel.edge, null, panel.id);
    else assert.ok(["left", "right"].includes(panel.edge) && !panel.popout, panel.id);
  }
  for (const id of ["__proto__", "constructor", null, {}, undefined]) assert.equal(panelOf(id), undefined);
});

test("drops: an edge panel goes only to its own edge, a main panel only to the workspace (R4)", () => {
  const taken = (id) => ["left", "right", null].filter((edge) => canDrop(panelOf(id), edge));
  assert.deepEqual(["drafts", "checks", "record"].map(taken), [["left"], ["right"], [null]]);
});

test("halves: the right edge stacks two groups when there is room for them, the left one is one column (R15)", () => {
  const room = { width: 340, height: 240 };
  const halves = (id, edge, size = room, groups = 1) => ["top", "bottom", "left", "right"].filter((half) => canSplit(panelOf(id), edge, half, size, groups));
  assert.deepEqual(halves("checks", "right"), ["top", "bottom"]);
  assert.deepEqual(halves("checks", "right", room, 2), []);
  assert.deepEqual(halves("checks", "right", { width: 340, height: 239 }), []);
  assert.deepEqual([halves("log", "left"), halves("log", "right")], [[], []]);
  assert.deepEqual(halves("record", null).length, 4);
});

test("a dragged tab takes the place of another one past the middle of it, both ways (R4)", () => {
  const at = (...leads) => leads.map((lead) => slotAt(lead, [100, 60], 4));
  assert.deepEqual(at(-20, 0, 49, 50, 133, 134, 500), [0, 0, 0, 1, 1, 2, 2]);
  assert.equal(slotAt(30, [], 4), 0);
});

test("edge states: the key returns to the closed state chosen last (R5)", () => {
  assert.deepEqual([20, 21, 99, 100].map(slideState), ["off", "strip", "strip", "open"], "the left edge under the pointer");
  const off = closeEdge("off");
  const open = toggleEdge(off);
  assert.deepEqual([open.state, toggleEdge(open).state], ["open", "off"]);
  assert.equal(toggleEdge(toggleEdge(closeEdge("strip"))).state, "strip");
  assert.equal(toggleEdge(toggleEdge({ state: "strip", closed: "off" })).state, "off");
});

test("drag to hide: armed from half of the minimum, both ways, content fades to 0.1 (R15)", () => {
  assert.deepEqual([isHiding(100, 200), isHiding(101, 200)], [true, false]);
  assert.deepEqual([fade(300, 200), fade(200, 200), fade(0, 200)], [1, 1, 0.1]);
  assert.ok(Math.abs(fade(100, 200) - 0.45) < 1e-9);
});

test("pinned tabs come first and survive closing all; an edge tab never closes (R6)", () => {
  const tabs = [{ id: "A" }, { id: "B" }, { id: "C", params: { pinned: true } }];
  assert.deepEqual(pinnedFirst(tabs).map((tab) => tab.id), ["C", "A", "B"]);
  assert.deepEqual(tabs.filter((tab) => !canClose(panelOf("record"), tab)).map((tab) => tab.id), ["C"]);
  assert.equal(canClose(panelOf("content"), {}), false);
});

// A row of tabs: "P" is the tab of the page P, "P.a" the tab of its viewport a, "x" any other tab; "!" pins it.
const rowOf = (...names) => names.map((name) => {
  const id = name.replace("!", "");
  const [page, slot] = id.split(".");
  return { id, ...(/^[A-Z]/.test(id) && { page }), ...(slot && { slot }), ...(id !== name && { pinned: true }) };
});
const ids = (tabs) => tabs?.map(({ id }) => id);

test("a page takes the first colour that no open page has, and the first one again after six (R9)", () => {
  const colors = Object.keys(TAB_COLORS);
  assert.equal(colors.length, 6);
  assert.deepEqual([[], ["blue"], ["green", "yellow"], colors].map(nextColor), ["blue", "green", "blue", "blue"]);
});

test("a row: each page in one piece, its tab first, its viewports in the order it remembers (R9)", () => {
  const order = () => ["a", "b", "c"];
  const of = (names, moved) => ids(arranged(rowOf(...names), order, moved));
  assert.deepEqual(of(["x", "P.b", "P", "y", "P.a"]), ["x", "P", "P.a", "P.b", "y"], "where the tab of the page is");
  assert.deepEqual(of(["P", "x", "P.a", "P.b"]), ["P", "P.a", "P.b", "x"], "another tab dropped inside goes after the piece");
  assert.deepEqual(of(["P.a", "x", "P", "P.b"]), ["x", "P", "P.a", "P.b"], "nothing stays before the tab of the page");
  assert.deepEqual(of(["P.b", "x", "P.a"]), ["P.a", "P.b", "x"], "without the tab of the page");
  assert.deepEqual(of(["P.b", "x", "P.a"], "P.b"), ["x", "P.a", "P.b"], "the one that moved goes to the others, not they to it");
  assert.deepEqual(of(["P.new", "P", "P.c", "Q.a", "Q"]), ["P", "P.c", "P.new", "Q", "Q.a"], "one that is not remembered goes last");
  assert.deepEqual(of(["x", "P!", "P.b", "P.a", "Q!", "Q.a", "s!"]), ["P", "P.a", "P.b", "Q", "Q.a", "s", "x"], "a pinned page comes with its viewports");
});

test("one step left or right: a viewport inside its page, any other tab past a whole page, never across the pinned ones (R6, R9, R10)", () => {
  const row = rowOf("p!", "x", "P", "P.a", "P.b", "y");
  const steps = (id, of = row) => [ids(stepped(of, id, -1)), ids(stepped(of, id, 1))];
  assert.deepEqual(steps("p"), [undefined, undefined]);
  assert.deepEqual(steps("x"), [undefined, ["p", "P", "P.a", "P.b", "x", "y"]]);
  assert.deepEqual(steps("P"), [["p", "P", "P.a", "P.b", "x", "y"], ["p", "x", "y", "P", "P.a", "P.b"]]);
  assert.deepEqual(steps("P.a"), [undefined, ["p", "x", "P", "P.b", "P.a", "y"]]);
  assert.deepEqual(steps("P.b"), [["p", "x", "P", "P.b", "P.a", "y"], undefined]);
  assert.deepEqual(steps("P.a", rowOf("x", "P.a")), [["P.a", "x"], undefined], "alone in its row it is as any other tab");
});

test("a viewport dropped among the tabs of its page takes a new place there, also among those that are elsewhere (R9)", () => {
  const among = (...names) => isAmongIts(rowOf(...names), "P.a");
  assert.deepEqual([among("P", "P.a", "x", "P.b"), among("P", "P.b", "P.a"), among("P.a", "P.b")], [true, true, true]);
  assert.deepEqual([among("P.a", "P", "P.b"), among("P", "P.b", "x", "P.a"), among("x", "P.a")], [false, false, false]);
  const after = (order, ...names) => remembered(order, rowOf(...names), "P.a");
  assert.deepEqual(after(["a", "b", "c", "d"], "P", "P.b", "P.a", "P.d"), ["b", "a", "c", "d"]);
  assert.deepEqual(after(["b", "c", "a"], "P", "P.a", "P.c"), ["b", "a", "c"]);
});

test("default layout: panels at home, the left edge on its strip, the right one open, closed under 1024px, only on screen with a record (R5, R14)", () => {
  const value = defaultWorkspace(DOCK, 1440);
  assert.deepEqual(edgesOf(value), DEFAULT_EDGES);
  assert.deepEqual(innerOf(value), []);
  const [left, middle, right] = value.layout.outer.grid.root.data;
  assert.deepEqual([left.size, middle.size, right.size, left.data.activeView, right.data.map(({ data, size }) => [data.activeView, size]), right.visible], [280, 1388, 320, "content", [["asset", 425], ["props", 425]], false]);
  assert.deepEqual(value.edges, { left: { state: "strip", closed: "strip" }, right: { state: "open", closed: "off" } });
  const states = (width) => Object.values(defaultWorkspace(DOCK, width).edges).map(({ state }) => state);
  assert.deepEqual([states(1024), states(1023)], [["strip", "open"], ["strip", "off"]]);
});

const outerWith = (left, right) => dock(branch(left, leaf(["workspace"]), right));

test("read shows the right edge only with a record or a Viewport riêng in front, and its state stays the user's (R5)", () => {
  const rightOf = (inner, state = "open") => {
    const value = read(saved({ inner }, { edges: { right: { state, closed: "off" } } }));
    return [value.layout.outer.grid.root.data[2].visible ?? true, value.edges.right.state];
  };
  assert.deepEqual(rightOf(dock(leaf(["a", "settings"]), mains("a", "settings"))), [true, "open"]);
  assert.deepEqual(rightOf(dock(leaf(["a", "settings"], { activeView: "settings" }), mains("a", "settings"))), [false, "open"]);
  assert.deepEqual(rightOf(dock(branch(leaf(["settings"]), leaf(["a"])), mains("a", "settings"))), [true, "open"], "one of the groups is enough");
  assert.deepEqual(rightOf(dock(leaf(["a"]), mains("a")), "off"), [false, "off"]);
});

test("read brings a layout with three edges, also a named one, to two: panels go to their edge, their order and the tabs stay (R14)", () => {
  const three = dock(branch(branch(leaf(["media-picker"]), leaf(["content"])), branch(leaf(["workspace"]), branch(leaf(["checks", "status"]), leaf(["log", "trash"]))), { ...leaf(["drafts", "props"], { activeView: "props" }), size: 380 }));
  const states = { left: { state: "open", closed: "off" }, right: { state: "off", closed: "off" }, bottom: { state: "open", closed: "off" } };
  const inner = dock(branch(leaf(["a"]), leaf(["settings"])), mains("a", "settings"));
  const value = read(saved({ outer: three, inner }, { edges: states }));
  assert.deepEqual(edgesOf(value), { left: [["media", "content", "drafts", "status", "log", "trash"]], right: [["asset"], ["props", "checks"]] });
  assert.deepEqual([innerOf(value), value.edges], [[["a"], ["settings"]], { left: states.left, right: states.right }]);
  const [left, , right] = value.layout.outer.grid.root.data;
  assert.deepEqual([left.data.activeView, right.data[1].data.activeView, right.size], ["media", "props", 380]);
  const named = read(framed({ v: VERSION, dockview: DOCKVIEW, outer: { grid: three.grid }, edges: states }, inner, { canvas: {}, tree: [] }));
  assert.deepEqual([edgesOf(named), named.edges], [edgesOf(value), value.edges]);
});

test("read keeps the places it was given: a split edge, order, shown tab, sizes, edge states, canvas", () => {
  const outer = outerWith({ ...leaf(["trash", "content", "media", "log", "drafts", "status"], { activeView: "log" }), size: 333 }, branch(leaf(["checks"]), leaf(["props", "asset"])));
  const params = { pinned: true, type: "news" };
  const tabGroups = [{ id: "tg-1", label: "Công trình", color: "blue", collapsed: true, panelIds: ["b"] }];
  const inner = dock(branch(leaf(["a", "b"], { activeView: "b", tabGroups }), branch(leaf(["settings"]), leaf(["c"]))), { ...mains("b", "settings", "c"), a: record("a", params) }, { activeGroup: "c" });
  const edges = { left: { state: "off", closed: "off" }, right: { state: "open", closed: "off" } };
  const value = read(saved({ outer, inner }, { edges, canvas: { news: { zoom: 0.3 } } }));
  assert.deepEqual(edgesOf(value), { left: [["trash", "content", "media", "log", "drafts", "status"]], right: [["checks"], ["props", "asset"]] }, "the user has put Asset elsewhere (R3)");
  assert.equal(value.layout.outer.grid.root.data[0].size, 333);
  assert.equal(value.layout.outer.grid.root.data[0].data.activeView, "log");
  assert.deepEqual([value.edges, value.canvas], [edges, { news: { zoom: 0.3 } }]);
  assert.deepEqual(innerOf(value), [["a", "b"], ["settings"], ["c"]]);
  assert.deepEqual(value.layout.inner.grid.root.data[0].data, { id: "a+b", views: ["a", "b"], activeView: "b" }, "the tabs of a group made by hand stay, the group goes (R9)");
  assert.deepEqual([value.layout.inner.panels.a.params, value.layout.inner.panels.a.title, value.layout.inner.activeGroup], [params, "Bài a", "c"]);
  assert.deepEqual(read(JSON.parse(JSON.stringify(value))), value, "reading what was read changes nothing");
});

test("read keeps the colour, the order and the fold of the pages that are open, and drops what is broken (R9, R14)", () => {
  const at = (id) => record(id, { record: `news:${id}` });
  const inner = dock(leaf(["a", "b", "c", "d"]), { a: at("a"), b: at("b"), c: at("c"), d: at("d") });
  const good = { color: "blue", order: ["laptop", "phone"], folded: true };
  const tabs = (value) => read(saved({ inner }, { tabs: value })).tabs;
  assert.deepEqual(tabs({ "news:a": good, "news:gone": good }), { "news:a": good });
  assert.deepEqual(tabs({ "news:a": { color: "pink", order: ["x"] }, "news:b": { color: "red", order: "x" }, "news:c": { color: "red", order: ["x", 3, "x", null] }, "news:d": null }),
    { "news:b": { color: "red", order: [] }, "news:c": { color: "red", order: ["x"] } });
  for (const value of [undefined, null, 3, "x", [], JSON.parse('{"__proto__":{"color":"red"}}')]) assert.deepEqual(tabs(value), {});
  assert.deepEqual(read(saved({ inner }, { tabs: { "news:a": good }, dockview: "8.10" })).tabs, {}, "no page is open then");
});

test("read drops unknown and Viewport riêng panels and sends missing edge panels home", () => {
  const outer = outerWith(leaf(["content", "missing"]), leaf(["accounts"]));
  const inner = dock(branch(leaf(["vp"]), leaf(["a", "gone", "old"])), { a: record("a"), vp: { id: "vp", contentComponent: "viewport" }, old: { id: "old", contentComponent: "preview" } });
  const value = read(saved({ outer, inner }));
  assert.deepEqual(edgesOf(value), DEFAULT_EDGES);
  assert.deepEqual([innerOf(value), Object.keys(value.layout.inner.panels)], [[["a"]], ["a"]]);
  assert.deepEqual(innerOf(readWorkspace(saved({ outer, inner }), DOCK, 1440, true)), [["vp"], ["a"]], "an undo keeps the one that was open");
});

test("read moves a panel off a place it may not be in: forbidden edge, workspace, main panel on an edge", () => {
  const outer = dock(branch(leaf(["content", "a", "checks", "compare"]), leaf(["workspace"]), leaf(["drafts", "props"])), mains("a", "compare"));
  const inner = dock(branch(leaf(["b"]), leaf(["c", "media"])), { ...mains("b", "c"), "media": { id: "media", contentComponent: "media" } }, { activeGroup: "c+media" });
  const value = read(saved({ outer, inner }));
  assert.deepEqual(edgesOf(value), DEFAULT_EDGES);
  assert.deepEqual(innerOf(value), [["b"], ["c", "a", "compare"]]);
  assert.deepEqual(innerOf(read(saved({ outer }))), [["a", "compare"]], "an empty workspace gets a group for them");
});

test("read merges the groups an edge may not have into the ones before them (R15)", () => {
  const outer = outerWith(branch(...["content", "drafts", "trash", "log", "status", "media"].map((id) => leaf([id]))), branch(leaf(["props"]), leaf(["trash"]), leaf(["checks"])));
  assert.deepEqual(edgesOf(read(saved({ outer }))), { left: [["content", "drafts", "trash", "log", "status", "media"]], right: [["asset", "props"], ["checks"]] });
});

test("a layout from before Asset is split once: over the others, or the first tab of the top group of two (R14)", () => {
  const rightOf = (right) => {
    const value = read(saved({ outer: outerWith(leaf(["content"]), right) }));
    return [edgesOf(value).right, value.layout.outer.grid.root.data[2].data.map(({ data }) => data.activeView), value];
  };
  const one = rightOf({ ...leaf(["checks", "props"], { activeView: "props" }), size: 400 });
  assert.deepEqual(one.slice(0, 2), [[["asset"], ["checks", "props"]], ["asset", "props"]]);
  assert.equal(one[2].layout.outer.grid.root.data[2].size, 400, "the edge keeps its width");
  assert.deepEqual(rightOf(branch(leaf(["props"]), leaf(["checks"]))).slice(0, 2), [[["asset", "props"], ["checks"]], ["asset", "checks"]]);
  const own = branch(leaf(["props", "checks"]), leaf(["asset"]));
  assert.deepEqual(rightOf(own)[0], [["props", "checks"], ["asset"]], "what the user made of it stays");
  const closed = JSON.parse(JSON.stringify(rightOf(leaf(["props", "checks"]))[2]));
  assert.deepEqual(read(closed), closed, "reading it again changes nothing");
});

test("one key hides both edges, then gives each back what it was, also from a saved layout (R5)", () => {
  const edges = { left: closeEdge("strip"), right: { state: "open", closed: "off" } };
  const hidden = toggleBoth(edges, true);
  assert.deepEqual([hidden.left.state, hidden.right.state], ["off", "off"]);
  assert.deepEqual(toggleBoth(hidden, false), edges);
  assert.deepEqual(toggleBoth(read(saved({}, { edges: hidden })).edges, false), edges);
  assert.equal(toggleEdge(hidden.left).before, undefined, "opened by itself, an edge forgets it");
  const off = closeEdge("off");
  assert.deepEqual(toggleBoth(toggleBoth({ left: off, right: edges.right }, true), false), { left: off, right: edges.right }, "one that was closed stays closed");
  assert.equal(toggleBoth({ left: off, right: off }, false).left.state, "open");
  const oneBack = { ...hidden, left: toggleEdge(hidden.left) };
  assert.equal(toggleBoth(toggleBoth(oneBack, true), false).right.state, "open", "an edge this key hid is not one the user closed");
});

test("only the left edge has a strip: a layout saved with the right one on its strip has it off (R5)", () => {
  const strip = { state: "strip", closed: "strip" };
  assert.deepEqual(read(saved({}, { edges: { left: strip, right: strip } })).edges, { left: strip, right: closeEdge("off") });
});

test("another Dockview resets the layout only; an unknown v or a broken value gives the default", () => {
  const edges = { ...defaultWorkspace(DOCK, 1440).edges, left: { state: "off", closed: "off" } };
  const layout = { outer: outerWith(leaf(["trash"]), leaf(["checks"])), inner: dock(leaf(["a"]), mains("a")) };
  const other = read(saved(layout, { dockview: "8.10", edges, canvas: { news: {} } }));
  assert.deepEqual([edgesOf(other), innerOf(other), other.edges, other.canvas], [DEFAULT_EDGES, [], edges, { news: {} }]);
  const fresh = defaultWorkspace(DOCK, 1440);
  for (const value of [undefined, null, 7, "x", [], {}, saved(layout, { v: 2, edges }), saved(layout, { v: "1" }), saved([], { edges: "open", canvas: [] }), saved({ outer: 1, inner: { grid: [] } })]) {
    assert.deepEqual(read(value), fresh);
  }
  const { dockview } = JSON.parse(readFileSync("package.json", "utf8")).dependencies;
  assert.ok(dockview.startsWith(`${DOCKVIEW}.`), "a new Dockview changes DOCKVIEW");
});

test("hostile values: repeated ids, prototype keys, wrong types, very deep and very long input", () => {
  const panels = JSON.parse('{"__proto__":{"id":"__proto__","contentComponent":"record"},"a":{"contentComponent":"record","title":5,"params":[1]},"settings":{"contentComponent":"record"},"x":{"contentComponent":"settings"}}');
  const ids = ["a", "a", "__proto__", "constructor", "settings", "x", 3, null];
  let deep = leaf(["a"]);
  for (let i = 0; i < 50_000; i += 1) deep = branch(deep, leaf(["b"]));
  const inner = dock(branch({ type: "leaf", size: "big", data: { id: 9, views: ids, activeView: "x", tabGroups: [null, { id: 1, panelIds: ["a"] }, { id: "t", panelIds: "a" }] } }, leaf(["a"]), deep), panels, { activeGroup: {} });
  const value = read(saved({ outer: outerWith(leaf(["content", "content"]), leaf(["content", "props"])), inner }));
  assert.deepEqual([edgesOf(value), innerOf(value)], [DEFAULT_EDGES, [["a"]]]);
  assert.deepEqual(value.layout.inner.panels, { a: { id: "a", contentComponent: "record", title: "Trang", renderer: "always", params: {}, minimumWidth: 320, minimumHeight: 200 } });
  assert.equal(value.layout.inner.grid.root.data[0].data.tabGroups, undefined);
  assert.equal({}.contentComponent, undefined);
  const long = Array.from({ length: 200_000 }, (_, i) => `n${i}`);
  assert.deepEqual(edgesOf(read(saved({ outer: outerWith(leaf(long), leaf(long)), inner: dock(leaf(long)) }))), DEFAULT_EDGES);
  for (const size of [-1, 0, Infinity, NaN, "9", 1e9]) {
    const width = read(saved({ outer: outerWith({ ...leaf(["content"]), size }, leaf(["props"])) })).layout.outer.grid.root.data[0].size;
    assert.ok(width >= 200 && width <= 560, `${size}: ${width}`);
  }
});

test("write puts panels of their own windows back and refuses what the server would (R12, R14)", () => {
  const { layout: { outer }, edges, canvas } = defaultWorkspace(DOCK, 1440);
  const inner = dock(branch(leaf(["a", "c"]), leaf(["d"])), mains("a", "c", "d"), { activeGroup: "d" });
  const before = structuredClone(inner);
  const popouts = [{ panel: record("b"), group: "a+c", index: 1 }, { panel: record("e"), group: "gone", index: 0 }];
  const value = writeWorkspace({ outer, inner, edges, canvas, tree: ["news"], popouts });
  assert.deepEqual(innerOf(value), [["a", "b", "c"], ["d", "e"]]);
  assert.deepEqual(inner, before, "the running dock's own value is not changed");
  assert.deepEqual([innerOf(read(value)), value.v, value.dockview], [[["a", "b", "c"], ["d", "e"]], VERSION, DOCKVIEW]);
  assert.deepEqual([read(value).tree, read({ ...value, tree: "news" }).tree, read({ ...value, tree: ["news", 1, null, "x".repeat(101), "cards"] }).tree, read({ ...value, tree: Array(900).fill("a") }).tree.length], [["news"], [], ["news", "cards"], 200]);
  assert.deepEqual([undefined, "x", true, false].map((pageMap) => read({ ...value, pageMap }).pageMap), [true, true, true, false]);
  assert.deepEqual([undefined, "9", 9, 180, 900].map((thumb) => read({ ...value, thumb }).thumb), [120, 120, 72, 180, 240]);
  const size = JSON.stringify(writeWorkspace({ outer, inner, edges, tree: [], canvas: { x: "" } })).length;
  assert.ok(writeWorkspace({ outer, inner, edges, tree: [], canvas: { x: "x".repeat(MAX_CHARS - size) } }));
  assert.equal(writeWorkspace({ outer, inner, edges, tree: [], canvas: { x: "x".repeat(MAX_CHARS - size + 1) } }), null);
  const limit = /MAX_WORKSPACE = ([\d_]+);/.exec(readFileSync("src/worker/commands/prefs-set.ts", "utf8"))[1];
  assert.equal(MAX_CHARS, Number(limit.replaceAll("_", "")), "same limit as the server");
  assert.ok(EDGE_IDS.every((id) => Object.hasOwn(value.layout.outer.panels, id)));
});

const written = (value) => writeWorkspace({ ...value.layout, edges: value.edges, canvas: value.canvas, tree: value.tree });

test("write: tabs of one group come back in their old order, whichever left first; a group left empty keeps its id (R12)", () => {
  const all = ["a", "b", "c"];
  for (const out of [["b", "c"], ["a", "b"], ["c", "a"], ["a", "b", "c"], ["c", "b", "a"], ["b", "a", "c"]]) {
    const views = [...all];
    const popouts = out.map((id) => {
      const index = views.indexOf(id);
      views.splice(index, 1);
      return { panel: record(id), group: "g", index };
    });
    const inner = views.length ? dock(leaf(views, { id: "g" }), mains(...views)) : dock(branch());
    const { root } = writeWorkspace({ ...defaultWorkspace(DOCK, 1440), outer: {}, inner, popouts }).layout.inner.grid;
    assert.deepEqual([groupsOf(root), root.data[0].data.id], [[all], "g"], `out: ${out}`);
    // The windows close one by one, the first one out first or in alphabetical order.
    for (const back of [out, out.toSorted(), out.toReversed()]) {
      const live = [...views];
      let left = popouts;
      for (const id of back) {
        const { index, rest } = takeBack(left, id);
        live.splice(index, 0, id);
        left = rest;
      }
      assert.deepEqual([live, left], [all, []], `out: ${out}, back: ${back}`);
    }
  }
  const popouts = [{ panel: record("x"), group: "gone", index: 0 }, { panel: record("y"), group: "gone", index: 0 }];
  assert.deepEqual(innerOf(writeWorkspace({ ...defaultWorkspace(DOCK, 1440), outer: {}, inner: dock(leaf(["a"]), mains("a")), popouts })), [["a", "x", "y"]]);
});

test("a tab coming back never lands before the pinned ones (R6, R12)", () => {
  const inner = dock(leaf(["p", "q"], { id: "g" }), { ...mains("q"), p: record("p", { pinned: true }) });
  const popouts = [{ panel: record("b"), group: "g", index: 0 }];
  assert.deepEqual(innerOf(writeWorkspace({ ...defaultWorkspace(DOCK, 1440), outer: {}, inner, popouts })), [["p", "b", "q"]]);
});

test("read hides the right edge, then folds the left one, when the workspace would get under 320px; the right one is still chosen (R5, R14)", () => {
  const edges = { left: { state: "open", closed: "off" }, right: { state: "open", closed: "off" } };
  const outer = outerWith({ ...leaf(["content"]), size: 500 }, { ...leaf(["props"]), size: 560 });
  const inner = dock(leaf(["a"]), mains("a"));
  const at = (width) => {
    const value = readWorkspace(saved({ outer, inner }, { edges }), { width, height: 850 }, 1440);
    const [left, middle, right] = value.layout.outer.grid.root.data;
    return { states: [value.edges.left.state, value.edges.right.state], closed: [value.edges.left.closed, value.edges.right.closed], sizes: [left.size, middle.size, right.size], hidden: [left.visible, right.visible] };
  };
  assert.deepEqual(at(1380), { states: ["open", "open"], closed: ["off", "off"], sizes: [500, 320, 560], hidden: [undefined, undefined] });
  assert.deepEqual(at(1048), { states: ["open", "open"], closed: ["off", "off"], sizes: [500, 548, 560], hidden: [undefined, false] });
  assert.deepEqual(at(819), { states: ["strip", "open"], closed: ["off", "off"], sizes: [500, 819, 560], hidden: [false, false] });
});

test("reading a written layout again changes nothing", () => {
  const { layout: { outer }, edges } = defaultWorkspace(DOCK, 1440);
  const closed = { left: closeEdge("off"), right: closeEdge("off") };
  const SPLIT = branch(leaf(["checks"]), leaf(["props"]));
  const split = dock(branch(leaf(["a"]), branch(leaf(["b"]), leaf(["c"]))), mains("a", "b", "c"));
  const cases = {
    default: null,
    "one group": saved({ outer, inner: dock(leaf(["a", "b"]), mains("a", "b")) }, { edges }),
    split: saved({ outer: outerWith(leaf(["log"]), SPLIT), inner: split }, { edges }),
    "no record on screen": saved({ outer: outerWith(leaf(["log"]), SPLIT) }, { edges }),
    "both edges closed": saved({ outer: outerWith(leaf(["log"]), SPLIT), inner: split }, { edges: closed }),
  };
  for (const [name, value] of Object.entries(cases)) assert.deepEqual(read(written(read(value))), read(value), name);
  // Only a branch that is gone turns the grid: [gone, [b, c]] becomes b above c.
  const { grid } = read(saved({ inner: dock(branch(leaf(["gone"]), branch(leaf(["b"]), leaf(["c"]))), mains("b", "c")) })).layout.inner;
  assert.deepEqual([grid.orientation, groupsOf(grid.root)], ["VERTICAL", [["b"], ["c"]]]);
});

test("a named layout keeps the edges and never the tabs; Mặc định and a frame of another version are the first edges (R14)", () => {
  const { edges } = defaultWorkspace(DOCK, 1440);
  const mine = read(saved({ outer: outerWith(leaf(["trash"]), branch(leaf(["checks"]), leaf(["props"]))), inner: dock(leaf(["a"]), mains("a")) }, { edges: { ...edges, right: closeEdge("off") } }));
  const frame = JSON.parse(JSON.stringify(frameOf({ outer: mine.layout.outer, edges: mine.edges })));
  assert.doesNotMatch(JSON.stringify(frame), /Bài a/);
  const tabs = dock(leaf(["b", "c"]), mains("b", "c"));
  const rest = { canvas: { news: { zoom: 1 } }, tree: ["news"], thumb: 200 };
  const back = read(framed(frame, tabs, rest));
  assert.deepEqual([edgesOf(back), back.edges, innerOf(back), { canvas: back.canvas, tree: back.tree, thumb: back.thumb }], [edgesOf(mine), mine.edges, [["b", "c"]], rest]);
  const other = { ...frame, dockview: "1.0" };
  assert.deepEqual(read(framed(other, tabs, rest)).edges, mine.edges, "the states do not depend on Dockview");
  for (const value of [null, other, { ...frame, v: VERSION + 1 }, "x"]) {
    const first = read(framed(value, tabs, rest));
    assert.deepEqual([edgesOf(first), innerOf(first), { canvas: first.canvas, tree: first.tree, thumb: first.thumb }], [DEFAULT_EDGES, [["b", "c"]], rest]);
  }
});

function historyAt(first) {
  const clock = { at: 0 };
  const history = createHistory(first, () => clock.at);
  return { history, after: (ms, snapshot) => { clock.at += ms; history.record(snapshot); } };
}

test("history: undo and redo, changes under 400 ms are one step, a new change drops redo (R11)", () => {
  const { history, after } = historyAt("a");
  after(1000, "b");
  after(399, "c");
  after(399, "d");
  after(400, "e");
  assert.deepEqual([history.canUndo(), history.canRedo()], [true, false]);
  assert.deepEqual([history.undo(), history.undo(), history.undo()], ["d", "a", undefined]);
  assert.deepEqual([history.canUndo(), history.canRedo()], [false, true]);
  assert.deepEqual([history.redo(), history.redo(), history.redo()], ["d", "e", undefined]);
  history.undo();
  after(1, "f"); // right after an undo it is still a step of its own
  assert.deepEqual([history.redo(), history.undo(), history.undo()], [undefined, "d", "a"]);
});

test("history: 25 steps, and moving back inside one step leaves none", () => {
  const { history, after } = historyAt(0);
  for (let i = 1; i <= 30; i += 1) after(1000, i);
  let steps = 0;
  let oldest;
  for (let snapshot = history.undo(); snapshot !== undefined; snapshot = history.undo()) { steps += 1; oldest = snapshot; }
  assert.deepEqual([steps, oldest], [25, 5]);
  const back = historyAt("a");
  back.after(1000, "b");
  back.after(100, "a");
  assert.equal(back.history.undo(), undefined);
  back.after(1000, "b");
  back.after(100, "a");
  back.after(100, "c");
  assert.equal(back.history.undo(), "a");
});

test("history: tab and group choice, maximizing and replaced layouts are no steps (R11)", () => {
  const shot = (view, extra = {}) => ({ inner: { grid: { root: leaf(["a", "b"], { activeView: view }), ...extra }, activeGroup: view }, left: "open" });
  const { history, after } = historyAt(shot("a"));
  after(1000, shot("b"));
  after(1000, shot("b", { maximizedNode: { location: [0] } }));
  assert.equal(history.undo(), undefined);
  after(1000, { ...shot("b"), left: "off" });
  assert.deepEqual(history.undo(), shot("b", { maximizedNode: { location: [0] } }), "the step starts from the latest view");
  history.replace({ width: 1200 });
  after(1000, { width: 1200, left: "off" });
  assert.deepEqual(history.undo(), { width: 1200 });
});

test("history: folding a page and its colour are no steps, the order of its viewports is one (R9, R11)", () => {
  const shot = (order, page = {}) => ({ inner: dock(leaf(["a", "b"])), tabs: { "news:a": { color: "blue", order, ...page } } });
  const { history, after } = historyAt(shot(["x", "y"]));
  after(1000, shot(["x", "y"], { folded: true }));
  after(1000, shot(["x", "y"], { color: "red" }));
  assert.equal(history.undo(), undefined);
  after(1000, shot(["y", "x"], { color: "red" }));
  assert.deepEqual(history.undo(), shot(["x", "y"], { color: "red" }));
});

test("history: a new tab title is no step and keeps redo (R11)", () => {
  const shot = (title, left) => ({ inner: dock(leaf(["a"]), { a: { ...record("a"), title } }), left });
  const { history, after } = historyAt(shot("Bài", "open"));
  after(1000, shot("Bài", "off"));
  history.undo();
  after(1000, shot("Bài mới", "open"));
  assert.deepEqual(history.redo(), shot("Bài", "off"));
  assert.deepEqual(history.undo(), shot("Bài mới", "open"));
  assert.equal(history.undo(), undefined);
});

test("history: later changes to a snapshot do not reach the kept one", () => {
  const first = { left: "open" };
  const { history, after } = historyAt(first);
  first.left = "changed";
  after(1000, { left: "off" });
  const loaded = history.undo();
  assert.deepEqual(loaded, { left: "open" });
  loaded.left = "changed";
  history.redo();
  assert.deepEqual(history.undo(), { left: "open" });
});
