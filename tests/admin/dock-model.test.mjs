// The dock model without a browser (cms-layout R2 to R6, R11, R14, R15): panel table, drop rules, edge states, saved layout, history.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createHistory } from "../../src/admin/dock/history.ts";
import { defaultWorkspace, DOCKVIEW, framed, frameOf, MAX_CHARS, readWorkspace, takeBack, VERSION, writeWorkspace } from "../../src/admin/dock/layout.ts";
import { EDGES, panelOf, PANELS } from "../../src/admin/dock/panels.ts";
import { canClose, canDrop, canSplit, closeEdge, dropAt, fade, isHiding, nextTabGroup, pinnedFirst, slideState, slotAt, stepAt, TAB_COLORS, toggleEdge } from "../../src/admin/dock/rules.ts";

const DOCK = { width: 1388, height: 850 };
const WINDOW = { width: 1440, height: 900 };
const EDGE_IDS = PANELS.filter((panel) => panel.kind === "edge").map((panel) => panel.id);
const read = (value, view = WINDOW) => readWorkspace(value, DOCK, view);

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
  const [left, right] = [outer.grid.root.data.slice(0, 1), outer.grid.root.data.slice(2)].map((nodes) => nodes.flatMap(groupsOf));
  return { left, right, bottom: outer.grid.root.data[1].data.slice(1).flatMap(groupsOf) };
}
const innerOf = (value) => groupsOf(value.layout.inner.grid.root);
const DEFAULT_EDGES = { left: [["content", "media-picker"]], right: [["props", "drafts"]], bottom: [["checks", "status", "log", "trash"]] };

test("panel table: unique ids, a home among the allowed edges, no edge for a main panel (R2, R3)", () => {
  assert.equal(new Set(PANELS.map((panel) => panel.id)).size, PANELS.length);
  for (const panel of PANELS) {
    if (panel.kind === "main") assert.deepEqual([panel.edges, panel.homeEdge], [[], null], panel.id);
    else assert.ok(panel.edges.includes(panel.homeEdge) && !panel.popout, panel.id);
  }
  assert.deepEqual(panelOf("drafts").edges.filter((edge) => edge !== "right"), ["left"]);
  for (const id of ["__proto__", "constructor", null, {}, undefined]) assert.equal(panelOf(id), undefined);
});

test("drops: an edge panel goes only to its edges, a main panel only to the workspace (R4)", () => {
  const taken = (id) => [...EDGES, null].filter((edge) => canDrop(panelOf(id), edge));
  assert.deepEqual(taken("drafts"), ["left", "right"]);
  assert.deepEqual(taken("media-picker"), ["left", "right", "bottom"]);
  assert.deepEqual(taken("record"), [null]);
});

test("halves: left stacks, bottom sits side by side, right never splits, 3 groups and room for two (R15)", () => {
  const room = { width: 340, height: 240 };
  const halves = (id, edge, size = room, groups = 1) => ["top", "bottom", "left", "right"].filter((half) => canSplit(panelOf(id), edge, half, size, groups));
  assert.deepEqual(halves("media-picker", "left"), ["top", "bottom"]);
  assert.deepEqual(halves("media-picker", "bottom"), ["left", "right"]);
  assert.deepEqual(halves("media-picker", "right"), []);
  assert.deepEqual(halves("media-picker", "left", room, 3), []);
  assert.deepEqual(halves("media-picker", "left", { width: 340, height: 239 }), []);
  assert.deepEqual(halves("media-picker", "bottom", { width: 339, height: 240 }), []);
  assert.deepEqual(halves("log", "left"), []);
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

test("a new tab group takes the first free number and colour, and starts over after six (R9)", () => {
  assert.deepEqual(nextTabGroup([]), { label: "Nhóm 1", color: "grey" });
  assert.deepEqual(nextTabGroup([{ label: "Nhóm 2", color: "grey" }]), { label: "Nhóm 3", color: "blue" });
  const all = Object.keys(TAB_COLORS).map((color) => ({ label: color, color }));
  assert.equal(all.length, 6);
  assert.deepEqual(nextTabGroup(all), { label: "Nhóm 7", color: "grey" });
});

test("a dropped tab joins a tab group between two of its tabs or right after its chip, nowhere else (R9)", () => {
  const tabs = [{ id: "a" }, { id: "b", tabGroup: "g" }, { id: "c", tabGroup: "g" }, { id: "d" }];
  const [a, chip, b, c, d] = [{ tab: "a" }, { chip: "g" }, { tab: "b" }, { tab: "c" }, { tab: "d" }];
  const row = [undefined, a, chip, b, c, d, undefined];
  assert.deepEqual(row.slice(1).map((after, index) => dropAt(tabs, row[index], after)), [{ index: 0 }, { index: 1 }, { tabGroup: "g", index: 0 }, { tabGroup: "g", index: 1 }, { index: 3 }, { index: 4 }]);
  assert.deepEqual(dropAt(tabs, chip, d), { index: 3 }, "behind the chip of a folded tab group");
  assert.deepEqual(dropAt([{ id: "a" }], chip, a), { tabGroup: "g", index: 0 }, "the only tab of the tab group stays in it");
});

test("one step left or right: inside a tab group, out of it, past another one as a whole, never across the pinned tabs (R6, R10)", () => {
  const tabs = [{ id: "p", pinned: true }, { id: "a" }, { id: "b", tabGroup: "g" }, { id: "c", tabGroup: "g" }, { id: "d" }];
  const steps = (id) => [stepAt(tabs, id, -1), stepAt(tabs, id, 1)];
  assert.deepEqual(steps("p"), [undefined, undefined]);
  assert.deepEqual(steps("a"), [undefined, { index: 3 }]);
  assert.deepEqual(steps("b"), [{ index: 2 }, { tabGroup: "g", index: 1 }]);
  assert.deepEqual(steps("c"), [{ tabGroup: "g", index: 0 }, { index: 3 }]);
  assert.deepEqual(steps("d"), [{ index: 2 }, undefined]);
});

test("default layout: panels at home, bottom closed, side edges closed too under 1024px (R14)", () => {
  const value = defaultWorkspace(DOCK, WINDOW);
  assert.deepEqual(edgesOf(value), DEFAULT_EDGES);
  assert.deepEqual(innerOf(value), []);
  const [left, middle, right] = value.layout.outer.grid.root.data;
  assert.deepEqual([left.size, middle.size, right.size, left.data.activeView], [280, 728, 380, "content"]);
  assert.deepEqual(EDGES.map((edge) => value.edges[edge]), [{ state: "open", closed: "strip" }, { state: "open", closed: "off" }, { state: "off", closed: "off" }]);
  assert.equal(middle.data[1].visible, false);
  const states = (width) => EDGES.map((edge) => defaultWorkspace(DOCK, { width, height: 900 }).edges[edge].state);
  assert.deepEqual([states(1024), states(1023)], [["open", "open", "off"], ["strip", "off", "off"]]);
});

const LEFT = branch(leaf(["content"]), leaf(["media-picker"]));
const outerWith = (left, bottom, right) => dock(branch(left, branch(leaf(["workspace"]), bottom), right));

test("read keeps the places it was given: split edges, order, shown tab, sizes, edge states, canvas", () => {
  const outer = outerWith({ ...LEFT, size: 333 }, leaf(["trash", "checks", "log", "status"], { activeView: "log" }), leaf(["drafts", "props"]));
  const params = { pinned: true, type: "news" };
  const tabGroups = [{ id: "tg-1", label: "Công trình", color: "blue", collapsed: true, panelIds: ["b"] }];
  const inner = dock(branch(leaf(["a", "b"], { activeView: "b", tabGroups }), branch(leaf(["settings"]), leaf(["c"]))), { ...mains("b", "settings", "c"), a: record("a", params) }, { activeGroup: "c" });
  const edges = { left: { state: "off", closed: "off" }, right: { state: "open", closed: "off" }, bottom: { state: "open", closed: "off" } };
  const value = read(saved({ outer, inner }, { edges, canvas: { news: { zoom: 0.3 } } }));
  assert.deepEqual(edgesOf(value), { left: [["content"], ["media-picker"]], right: [["drafts", "props"]], bottom: [["trash", "checks", "log", "status"]] });
  assert.equal(value.layout.outer.grid.root.data[0].size, 333);
  assert.equal(value.layout.outer.grid.root.data[1].data[1].data.activeView, "log");
  assert.deepEqual([value.edges, value.canvas], [edges, { news: { zoom: 0.3 } }]);
  assert.deepEqual(innerOf(value), [["a", "b"], ["settings"], ["c"]]);
  assert.deepEqual(value.layout.inner.grid.root.data[0].data, { id: "a+b", views: ["a", "b"], activeView: "b", tabGroups });
  assert.deepEqual([value.layout.inner.panels.a.params, value.layout.inner.panels.a.title, value.layout.inner.activeGroup], [params, "Bài a", "c"]);
  assert.deepEqual(read(JSON.parse(JSON.stringify(value))), value, "reading what was read changes nothing");
});

test("read drops unknown and Viewport riêng panels and sends missing edge panels home", () => {
  const outer = outerWith(leaf(["content", "missing"]), leaf(["checks"]), leaf(["accounts"]));
  const inner = dock(branch(leaf(["vp"]), leaf(["a", "gone", "old"])), { a: record("a"), vp: { id: "vp", contentComponent: "viewport" }, old: { id: "old", contentComponent: "preview" } });
  const value = read(saved({ outer, inner }));
  assert.deepEqual(edgesOf(value), DEFAULT_EDGES);
  assert.deepEqual([innerOf(value), Object.keys(value.layout.inner.panels)], [[["a"]], ["a"]]);
});

test("read moves a panel off a place it may not be in: forbidden edge, workspace, main panel on an edge", () => {
  const outer = dock(branch(leaf(["content", "a", "media-manager"]), branch(leaf(["workspace"]), leaf(["drafts", "checks", "status", "log", "trash"])), leaf(["props"])), mains("a", "media-manager"));
  const inner = dock(branch(leaf(["b"]), leaf(["c", "media-picker"])), { ...mains("b", "c"), "media-picker": { id: "media-picker", contentComponent: "media-picker" } }, { activeGroup: "c+media-picker" });
  const value = read(saved({ outer, inner }));
  assert.deepEqual(edgesOf(value), DEFAULT_EDGES);
  assert.deepEqual(innerOf(value), [["b"], ["c", "a", "media-manager"]]);
  assert.deepEqual(innerOf(read(saved({ outer }))), [["a", "media-manager"]], "an empty workspace gets a group for them");
});

test("read merges the groups an edge may not have into the ones before them (R15)", () => {
  const outer = outerWith(branch(...["content", "media-picker", "props", "drafts", "trash"].map((id) => leaf([id]))), leaf(["checks", "status", "log"]), leaf([]));
  assert.deepEqual(edgesOf(read(saved({ outer }))).left, [["content"], ["media-picker"], ["props", "drafts", "trash"]]);
  const right = outerWith(leaf(["content"]), leaf(["status"]), branch(leaf(["props"]), leaf(["drafts"], { activeView: "drafts" }), leaf(["checks"])));
  assert.deepEqual(edgesOf(read(saved({ outer: right }))).right, [["props", "drafts", "checks"]]);
});

test("only the left edge has a strip: a layout saved with the others on theirs has them off (R5)", () => {
  const folded = Object.fromEntries(EDGES.map((edge) => [edge, { state: "strip", closed: "strip" }]));
  assert.deepEqual(read(saved({}, { edges: folded })).edges, { left: folded.left, right: closeEdge("off"), bottom: closeEdge("off") });
});

test("another Dockview resets the layout only; an unknown v or a broken value gives the default", () => {
  const edges = { ...defaultWorkspace(DOCK, WINDOW).edges, left: { state: "off", closed: "off" } };
  const layout = { outer: outerWith(LEFT, leaf(["checks"]), leaf(["props"])), inner: dock(leaf(["a"]), mains("a")) };
  const other = read(saved(layout, { dockview: "8.10", edges, canvas: { news: {} } }));
  assert.deepEqual([edgesOf(other), innerOf(other), other.edges, other.canvas], [DEFAULT_EDGES, [], edges, { news: {} }]);
  const fresh = defaultWorkspace(DOCK, WINDOW);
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
  const value = read(saved({ outer: outerWith(leaf(["content", "content"]), leaf(["content", "checks"]), leaf(["content"])), inner }));
  assert.deepEqual([edgesOf(value), innerOf(value)], [DEFAULT_EDGES, [["a"]]]);
  assert.deepEqual(value.layout.inner.panels, { a: { id: "a", contentComponent: "record", title: "Bài", renderer: "always", params: {}, minimumWidth: 320, minimumHeight: 200 } });
  assert.equal(value.layout.inner.grid.root.data[0].data.tabGroups, undefined);
  assert.equal({}.contentComponent, undefined);
  const long = Array.from({ length: 200_000 }, (_, i) => `n${i}`);
  assert.deepEqual(edgesOf(read(saved({ outer: outerWith(leaf(long), leaf(long), leaf(long)), inner: dock(leaf(long)) }))), DEFAULT_EDGES);
  for (const size of [-1, 0, Infinity, NaN, "9", 1e9]) {
    const width = read(saved({ outer: outerWith({ ...leaf(["content"]), size }, leaf(["checks"]), leaf(["props"])) })).layout.outer.grid.root.data[0].size;
    assert.ok(width >= 200 && width <= 560, `${size}: ${width}`);
  }
});

test("write puts panels of their own windows back and refuses what the server would (R12, R14)", () => {
  const { layout: { outer }, edges, canvas } = defaultWorkspace(DOCK, WINDOW);
  const inner = dock(branch(leaf(["a", "c"]), leaf(["d"])), mains("a", "c", "d"), { activeGroup: "d" });
  const before = structuredClone(inner);
  const popouts = [{ panel: record("b"), group: "a+c", index: 1 }, { panel: record("e"), group: "gone", index: 0 }];
  const value = writeWorkspace({ outer, inner, edges, canvas, popouts });
  assert.deepEqual(innerOf(value), [["a", "b", "c"], ["d", "e"]]);
  assert.deepEqual(inner, before, "the running dock's own value is not changed");
  assert.deepEqual([innerOf(read(value)), value.v, value.dockview], [[["a", "b", "c"], ["d", "e"]], VERSION, DOCKVIEW]);
  const size = JSON.stringify(writeWorkspace({ outer, inner, edges, canvas: { x: "" } })).length;
  assert.ok(writeWorkspace({ outer, inner, edges, canvas: { x: "x".repeat(MAX_CHARS - size) } }));
  assert.equal(writeWorkspace({ outer, inner, edges, canvas: { x: "x".repeat(MAX_CHARS - size + 1) } }), null);
  const limit = /MAX_WORKSPACE = ([\d_]+);/.exec(readFileSync("src/worker/commands/prefs-set.mjs", "utf8"))[1];
  assert.equal(MAX_CHARS, Number(limit.replaceAll("_", "")), "same limit as the server");
  assert.ok(EDGE_IDS.every((id) => Object.hasOwn(value.layout.outer.panels, id)));
});

const written = (value) => writeWorkspace({ ...value.layout, edges: value.edges, canvas: value.canvas });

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
    const { root } = writeWorkspace({ ...defaultWorkspace(DOCK, WINDOW), outer: {}, inner, popouts }).layout.inner.grid;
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
  assert.deepEqual(innerOf(writeWorkspace({ ...defaultWorkspace(DOCK, WINDOW), outer: {}, inner: dock(leaf(["a"]), mains("a")), popouts })), [["a", "x", "y"]]);
});

test("a tab coming back never lands before the pinned ones (R6, R12)", () => {
  const inner = dock(leaf(["p", "q"], { id: "g" }), { ...mains("q"), p: record("p", { pinned: true }) });
  const popouts = [{ panel: record("b"), group: "g", index: 0 }];
  assert.deepEqual(innerOf(writeWorkspace({ ...defaultWorkspace(DOCK, WINDOW), outer: {}, inner, popouts })), [["p", "b", "q"]]);
});

test("read closes the right edge, then the left one, when the workspace would get under 320px (R14)", () => {
  const edges = { left: { state: "open", closed: "off" }, right: { state: "open", closed: "off" }, bottom: { state: "strip", closed: "strip" } };
  const outer = outerWith({ ...leaf(["content", "media-picker"]), size: 500 }, leaf(["checks"]), { ...leaf(["props", "drafts"]), size: 560 });
  const at = (width) => {
    const value = readWorkspace(saved({ outer }, { edges }), { width, height: 850 }, WINDOW);
    const [left, middle, right] = value.layout.outer.grid.root.data;
    return { states: [value.edges.left.state, value.edges.right.state], closed: [value.edges.left.closed, value.edges.right.closed], sizes: [left.size, middle.size, right.size], hidden: [left.visible, right.visible] };
  };
  assert.deepEqual(at(1380), { states: ["open", "open"], closed: ["off", "off"], sizes: [500, 320, 560], hidden: [undefined, undefined] });
  assert.deepEqual(at(1048), { states: ["open", "off"], closed: ["off", "off"], sizes: [500, 548, 560], hidden: [undefined, false] });
  assert.deepEqual(at(819), { states: ["strip", "off"], closed: ["off", "off"], sizes: [500, 819, 560], hidden: [false, false] });
  const narrow = defaultWorkspace({ width: 972, height: 850 }, { width: 1024, height: 900 });
  assert.deepEqual(EDGES.map((edge) => narrow.edges[edge].state), ["open", "off", "off"]);
});

test("reading a written layout again changes nothing", () => {
  const { layout: { outer }, edges } = defaultWorkspace(DOCK, WINDOW);
  const closed = Object.fromEntries(EDGES.map((edge) => [edge, closeEdge("off")]));
  const split = dock(branch(leaf(["a"]), branch(leaf(["b"]), leaf(["c"]))), mains("a", "b", "c"));
  const cases = {
    default: null,
    "one group": saved({ outer, inner: dock(leaf(["a", "b"]), mains("a", "b")) }, { edges }),
    split: saved({ outer: outerWith(LEFT, leaf(["checks"]), leaf(["props"])), inner: split }, { edges }),
    "all edges closed": saved({ outer: outerWith(LEFT, leaf(["checks"]), leaf(["props"])), inner: split }, { edges: closed }),
  };
  for (const [name, value] of Object.entries(cases)) assert.deepEqual(read(written(read(value))), read(value), name);
  // Only a branch that is gone turns the grid: [gone, [b, c]] becomes b above c.
  const { grid } = read(saved({ inner: dock(branch(leaf(["gone"]), branch(leaf(["b"]), leaf(["c"]))), mains("b", "c")) })).layout.inner;
  assert.deepEqual([grid.orientation, groupsOf(grid.root)], ["VERTICAL", [["b"], ["c"]]]);
});

test("a named layout keeps the edges and never the tabs; Mặc định and a frame of another version are the first edges (R14)", () => {
  const { edges } = defaultWorkspace(DOCK, WINDOW);
  const mine = read(saved({ outer: outerWith(leaf(["content"]), leaf(["media-picker", "checks"]), leaf(["props"])), inner: dock(leaf(["a"]), mains("a")) }, { edges: { ...edges, right: closeEdge("off") } }));
  const frame = JSON.parse(JSON.stringify(frameOf({ outer: mine.layout.outer, edges: mine.edges })));
  assert.doesNotMatch(JSON.stringify(frame), /Bài a/);
  const tabs = dock(leaf(["b", "c"]), mains("b", "c"));
  const canvas = { news: { zoom: 1 } };
  const back = read(framed(frame, tabs, canvas));
  assert.deepEqual([edgesOf(back), back.edges, innerOf(back), back.canvas], [edgesOf(mine), mine.edges, [["b", "c"]], canvas]);
  const other = { ...frame, dockview: "1.0" };
  assert.deepEqual(read(framed(other, tabs, canvas)).edges, mine.edges, "the states do not depend on Dockview");
  for (const value of [null, other, { ...frame, v: VERSION + 1 }, "x"]) {
    const first = read(framed(value, tabs, canvas));
    assert.deepEqual([edgesOf(first), innerOf(first), first.canvas], [DEFAULT_EDGES, [["b", "c"]], canvas]);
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

test("history: folding a tab group is no step, its colour is one (R9, R11)", () => {
  const shot = (collapsed, color = "blue") => ({ inner: dock(leaf(["a", "b"], { tabGroups: [{ id: "g", collapsed, color, panelIds: ["a"] }] })) });
  const { history, after } = historyAt(shot(false));
  after(1000, shot(true));
  assert.equal(history.undo(), undefined);
  after(1000, shot(true, "red"));
  assert.deepEqual(history.undo(), shot(true));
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
