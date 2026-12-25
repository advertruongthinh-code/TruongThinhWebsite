import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

// cms-ui-system R1: only ui/tokens.css names a colour. Not CMS interface, or not in the design system yet:
const EXCEPT = new Set([
  "ui/tokens.css",
  "overlay.css", // drawn on the public page inside the preview
  "records.html", "status.html", // temporary standalone pages with their own <style>, replaced by panels later
]);
// The colour names of CSS. System colours (Canvas, Highlight), transparent and currentcolor belong to the reader's machine or the text.
const NAMES = `
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral
  cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange
  darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey
  dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo
  ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
  lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine
  mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose
  moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff
  peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
  slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen`.trim().split(/\s+/).join("|");
const LITERAL = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi;
const NAMED = new RegExp(`(?<![\\w-])(?:${NAMES})(?![\\w-])`, "gi");
// Where a name is a colour: a declaration's value in a stylesheet, an attribute or style property elsewhere.
const VALUES = { css: /(?<=[{;]\s*[\w-]+\s*):[^;{}]*/g, other: /(?<![\w-])(?:fill|stroke|stop-?color|(?:[\w-]*-)?color|[a-z]+Color|background)\s*[=:]\s*\{?["'`][^"'`]*/g };
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/<!--[\s\S]*?-->/g, "");

// A data: URL writes its # as %23.
function colours(source, css) {
  const text = withoutComments(source).replaceAll("%23", "#");
  return [...(text.match(LITERAL) ?? []), ...(text.match(css ? VALUES.css : VALUES.other) ?? []).flatMap((value) => value.match(NAMED) ?? [])];
}
// `--name:` at the start of a declaration; `.btn--primary:not(` is a class.
const declared = (css) => new Set([...css.matchAll(/(?:^|[{;])\s*(--[\w-]+)\s*:/g)].map(([, name]) => name));

test("the check sees every way to write a colour, and nothing else", () => {
  const found = (source, css = true) => colours(source, css).length;
  for (const css of [`.a { background: url("data:image/svg+xml,%3Csvg stroke='%23636d78'/%3E"); }`, ".a { color: tomato; }", ".a { border: 1px solid rebeccapurple }",
    ".a { color: color(display-p3 1 0 0); }", ".a { margin: 0; color: #abc; }", ".a { color: color-mix(in srgb, white 10%, var(--ink)); }"]) assert.equal(found(css), 1, css);
  for (const jsx of ['<path fill="tomato" />', '<div style={{ backgroundColor: "white" }} />', 'node.style.color = "red"']) assert.equal(found(jsx, false), 1, jsx);
  for (const css of [".a { white-space: nowrap; }", ".red { color: var(--red); }", ".a { color: Highlight; background: transparent; }", "/* white */", ".a { color: color-mix(in srgb, var(--ink) 9%, transparent); }"]) {
    assert.equal(found(css), 0, css);
  }
  assert.deepEqual([...declared(".x { --a: 1; --b: 2 } .btn--primary:not(.y) { color: var(--primary); }")], ["--a", "--b"]);
});

test("no colour literal in src/admin outside ui/tokens.css", () => {
  const files = readdirSync("src/admin", { recursive: true }).map((file) => String(file).replaceAll("\\", "/"))
    .filter((file) => /\.(?:css|html|js|mjs|ts|tsx)$/.test(file) && !EXCEPT.has(file));
  assert.ok(files.includes("editor.css") && files.includes("ui/ui.css"));
  const found = files.flatMap((file) => {
    return colours(readFileSync(path.join("src/admin", file), "utf8"), file.endsWith(".css")).map((hit) => `${file}: ${hit}`);
  });
  assert.deepEqual(found, []);
});

test("every var() in the admin stylesheets has a value", () => {
  const css = ["ui/tokens.css", "ui/ui.css", "ui/dockview-theme.css", "editor.css", "page-editor.css"].map((file) => withoutComments(readFileSync(path.join("src/admin", file), "utf8"))).join("\n");
  const defined = declared(css);
  const missing = [...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name).filter((name) => !defined.has(name));
  assert.deepEqual([...new Set(missing)], []);
});
