import assert from "node:assert/strict";
import test from "node:test";
import { CANVAS_KEYS, chordOf, handleKey, keymap, ZONES } from "../../src/admin/app/keymap.ts";

// The one shortcut table of the editor (cms-keymap R1, cms-editor R1): first enabled entry wins, IME input runs nothing.
const press = (key, more = {}) => {
  const event = { key, target: null, prevented: false, preventDefault() { this.prevented = true; }, ...more };
  return event;
};
function setup(open = {}) {
  const ran = [];
  const closable = (name) => ({ isOpen: () => Boolean(open[name]), close: () => { open[name] = false; ran.push(`close ${name}`); } });
  const table = keymap({
    dialogOpen: () => Boolean(open.dialog), peek: closable("peek"), maximized: closable("maximized"),
    save: () => ran.push("save"), undo: () => ran.push("undo"), redo: () => ran.push("redo"), undoLayout: () => ran.push("undoLayout"), redoLayout: () => ran.push("redoLayout"), pinTab: () => ran.push("pin"),
    maximize: () => ran.push("maximize"), switchEdge: (edge) => ran.push(edge), switchEdges: () => ran.push("both edges"), openSettings: () => ran.push("settings"),
    findTab: () => ran.push("tabs"), closeTab: () => ran.push("close tab"), showKeys: () => ran.push("keys"), findRecord: () => ran.push("search"), stepArea: (step) => ran.push(`area ${step}`), moveTab: (target, step) => ran.push(`tab ${step}`),
    canvas: { ...Object.fromEntries(Object.keys(CANVAS_KEYS).map((name) => [name, () => ran.push(name)])), picked: () => Boolean(open.picked), shown: () => !open.hidden },
    rowStep: (target) => (["row", "fixed row"].includes(target) ? (step) => ran.push(`go ${step}`) : undefined),
    rowTurn: (target) => (target === "row" ? (into) => ran.push(into ? "into" : "out") : undefined),
    rowMove: (target) => (target === "row" ? (step) => ran.push(`move ${step}`) : undefined),
  });
  return { ran, table, open };
}

test("a keydown without a key, as autofill sends it, runs nothing", () => {
  const { ran, table } = setup({ maximized: true });
  handleKey(table, press(undefined));
  assert.deepEqual(ran, []);
});

test("each id is unique and every entry has a Vietnamese label", () => {
  const { table } = setup();
  assert.equal(new Set(table.map((entry) => entry.id)).size, table.length);
  assert.ok(table.every((entry) => entry.label && (entry.shown ?? entry.keys).length));
});

test("the first zone wins between two rows of one key, and a key without Ctrl or Alt stays out of what is typed (R1)", () => {
  const { table } = setup();
  for (const [index, { id, keys, when }] of table.entries()) {
    assert.ok(ZONES.includes(when), id);
    for (const later of table.slice(index + 1).filter((other) => other.keys.some((key) => keys.includes(key)))) {
      assert.ok(ZONES.indexOf(when) <= ZONES.indexOf(later.when), `${id} before ${later.id}`);
    }
    const plain = keys.filter((key) => !/^(Ctrl|Alt)\+/.test(key) && !["Esc", "F6", "Shift+F6"].includes(key));
    assert.ok(!plain.length || ["canvas", "shown", "tab", "list"].includes(when), id);
  }
});

test("redo, close tab, search, table of shortcuts and the areas (R2); a field keeps its own redo", () => {
  const { ran, table, open } = setup();
  const keys = () => [press("Z", { ctrlKey: true, shiftKey: true }), press("y", { ctrlKey: true }), press("w", { ctrlKey: true, altKey: true }), press("E", { ctrlKey: true, shiftKey: true }),
    press("/", { ctrlKey: true }), press("F6"), press("F6", { shiftKey: true })];
  keys().forEach((event) => handleKey(table, event));
  assert.deepEqual(ran, ["redo", "redo", "close tab", "search", "keys", "area 1", "area -1"]);
  const inField = press("y", { ctrlKey: true, target: { matches: () => true } });
  handleKey(table, inField);
  assert.equal(inField.prevented, false);
  ran.length = 0;
  open.dialog = true;
  keys().slice(2).forEach((event) => handleKey(table, event));
  assert.deepEqual(ran, ["keys"], "behind a dialog only the table of shortcuts, which closes itself");
});

test("the arrows go from row to row, and nowhere outside a list (R1)", () => {
  const { ran, table } = setup();
  handleKey(table, press("ArrowDown", { target: "row" }));
  handleKey(table, press("ArrowUp", { target: "fixed row" }));
  handleKey(table, press("ArrowRight", { target: "row" }));
  handleKey(table, press("ArrowLeft", { target: "row" }));
  handleKey(table, press("Home", { target: "row" }));
  handleKey(table, press("End", { target: "row" }));
  const elsewhere = ["ArrowDown", "ArrowRight", "ArrowLeft"].map((key) => press(key, { target: { matches: () => false } }));
  for (const event of elsewhere) handleKey(table, event);
  assert.deepEqual([ran, elsewhere.map(({ prevented }) => prevented)], [["go 1", "go -1", "into", "out", "go -Infinity", "go Infinity"], [false, false, false]]);
});

test("Esc closes one thing at a time: dialog, maximized group", () => {
  const { ran, table, open } = setup({ dialog: true, maximized: true });
  const first = press("Escape");
  handleKey(table, first);
  assert.deepEqual([ran.length, first.prevented], [0, false], "the browser closes the dialog itself");
  open.dialog = false;
  handleKey(table, press("Escape"));
  assert.deepEqual(ran, ["close maximized"]);
  const last = press("Escape");
  handleKey(table, last);
  assert.equal(last.prevented, false, "nothing open: Esc stays with the browser");
});

test("Esc closes the card of a strip icon before the maximized group, also from a field", () => {
  const { ran, table } = setup({ peek: true, maximized: true });
  handleKey(table, press("Escape", { target: { matches: () => true } }));
  handleKey(table, press("Escape"));
  assert.deepEqual(ran, ["close peek", "close maximized"]);
});

test("undo, layout and pin keys, with Ctrl or Cmd and any letter case", () => {
  const { ran, table } = setup();
  for (const event of [press("z", { ctrlKey: true }), press("Z", { metaKey: true }), press("z", { ctrlKey: true, altKey: true }), press("y", { ctrlKey: true, altKey: true }),
    press("Z", { ctrlKey: true, altKey: true, shiftKey: true }), press("Enter", { ctrlKey: true, shiftKey: true })]) {
    handleKey(table, event);
    assert.equal(event.prevented, true, chordOf(event));
  }
  assert.deepEqual(ran, ["undo", "undo", "undoLayout", "redoLayout", "redoLayout", "pin"]);
  const inField = press("z", { ctrlKey: true, target: { matches: () => true } });
  handleKey(table, inField);
  assert.equal(inField.prevented, false, "Ctrl+Z in a field is the field's own undo");
  assert.equal(ran.length, 6);
});

test("dock keys: the two edges, each and both, Cài đặt, maximize; Esc in a field stays there while a group is maximized", () => {
  const { ran, table, open } = setup({ maximized: true });
  for (const event of [press("b", { ctrlKey: true }), press("b", { ctrlKey: true, altKey: true }), press("\\", { ctrlKey: true }), press("\\", { metaKey: true }), press(",", { ctrlKey: true }), press("m", { ctrlKey: true, altKey: true }),
    press("Escape", { target: { matches: () => true } })]) handleKey(table, event);
  assert.deepEqual([ran, open.maximized], [["left", "right", "both edges", "both edges", "settings", "maximize"], true]);
});

test("Ctrl+S saves, also from a field; behind a dialog it only keeps the browser's Save page away", () => {
  const { ran, table, open } = setup();
  const save = () => press("s", { ctrlKey: true, target: { matches: () => true } });
  handleKey(table, save());
  assert.deepEqual(ran, ["save"]);
  open.dialog = true;
  const behind = save();
  handleKey(table, behind);
  assert.deepEqual([ran, behind.prevented], [["save"], true]);
});

test("row keys run on a focused row; a row that cannot move keeps Alt+arrow for the browser, which also opens the row menu", () => {
  const { ran, table } = setup();
  handleKey(table, press("ArrowUp", { altKey: true, target: "row" }));
  handleKey(table, press("ArrowDown", { altKey: true, target: "row" }));
  handleKey(table, press("ArrowDown", { altKey: true, target: "fixed row" }));
  const menu = [press("ContextMenu", { target: "row" }), press("F10", { shiftKey: true, target: "row" })];
  for (const event of menu) handleKey(table, event);
  assert.deepEqual(ran, ["move -1", "move 1"]);
  assert.ok(menu.every((event) => !event.prevented), "the browser sends contextmenu to the row");
});

test("Ctrl+P finds a tab from anywhere but a dialog; Ctrl+Shift+arrow moves a tab only when the focus is on one (R2)", () => {
  const { ran, table, open } = setup();
  const find = () => press("p", { ctrlKey: true, target: { matches: () => true } });
  handleKey(table, find());
  open.dialog = true;
  const behind = find();
  handleKey(table, behind);
  assert.deepEqual([ran, behind.prevented], [["tabs"], true], "the browser never prints");
  const arrow = (key, tab) => press(key, { ctrlKey: true, shiftKey: true, target: { matches: () => false, closest: () => tab } });
  handleKey(table, arrow("ArrowLeft", {}));
  handleKey(table, arrow("ArrowRight", {}));
  const elsewhere = arrow("ArrowRight", null);
  handleKey(table, elsewhere);
  assert.deepEqual([ran.slice(1), elsewhere.prevented], [["tab -1", "tab 1"], false]);
});

test("no key runs during IME composition", () => {
  const { ran, table } = setup({ maximized: true });
  for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
    handleKey(table, press("Escape", ime));
    handleKey(table, press("z", { ctrlKey: true, ...ime }));
  }
  assert.deepEqual(ran, []);
});

test("the keys of the canvas; Shift with a digit goes by the place of the key", () => {
  const { ran, table, open } = setup({ picked: true, maximized: true });
  const target = { matches: (selector) => selector === ".canvas" };
  for (const event of [press("r"), press("+", { shiftKey: true }), press("="), press("-"), press("!", { shiftKey: true, code: "Digit1" }), press("@", { shiftKey: true, code: "Digit2" }), press("ư", { code: "BracketLeft" }),
    press("H", { shiftKey: true }), press("h"), press("a", { ctrlKey: true }), press("Escape")]) handleKey(table, { ...event, target, preventDefault() {} });
  assert.deepEqual(ran, ["rotate", "zoomIn", "zoomIn", "zoomOut", "fit", "fitPicked", "previous", "rows", "hand", "all", "none"]);
  open.picked = false;
  handleKey(table, { ...press("Escape"), target, preventDefault() {} });
  assert.equal(ran.at(-1), "close maximized", "nothing picked: Esc goes on to the maximized group");
});

test("a letter or a sign of the canvas runs from anywhere but a field; what takes away, opens or picks waits for the canvas (owner 2026-12-28)", () => {
  const { ran, table, open } = setup({ picked: true });
  const at = ({ field = false, inside = false } = {}) => ({ matches: (selector) => field && selector.includes("textarea"), closest: (selector) => (inside && selector.includes("[popover]") ? {} : null) });
  for (const target of [null, at()]) handleKey(table, press("r", { target }));
  // A tick box and a slider take no text: the selector for fields leaves them out.
  for (const type of ["checkbox", "range"]) handleKey(table, press("r", { target: { ...at(), matches: (selector) => selector.startsWith("input") && !selector.includes(`[type=${type}]`) } }));
  assert.deepEqual(ran, ["rotate", "rotate", "rotate", "rotate"]);
  ran.length = 0;
  for (const event of [press("Delete"), press("Enter"), press("Escape"), press("a", { ctrlKey: true })]) {
    handleKey(table, { ...event, target: at() });
    assert.equal(event.prevented, false, event.key);
  }
  handleKey(table, press("r", { target: at({ field: true }) }));
  handleKey(table, press("r", { target: at({ inside: true }) })); // a menu has letters of its own
  open.dialog = true;
  handleKey(table, press("r", { target: at() }));
  Object.assign(open, { dialog: false, hidden: true });
  handleKey(table, press("r", { target: at() }));
  assert.deepEqual(ran, []);
});
