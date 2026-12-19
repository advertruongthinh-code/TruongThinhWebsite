import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { replaceCounted } from "../../scripts/site/lib-pure.mjs";

// Duplicate audit pattern E: a build script patches a page template only through replaceCounted, which stops the build when an
// anchor no longer matches. A bare .replace("<…") or non-global .replace(/<…/) on a template keeps the old markup without a word.
// Scope: literal string or regex anchors that contain "<"; an anchor held in a const or built with new RegExp is not seen.
const dir = new URL("../../scripts/site/", import.meta.url);

// Literal first argument of each .replace( / .replaceAll( call: { kind: "string" | "regex", body, flags }.
const firstArguments = (source) => [...source.matchAll(/\.replace(?:All)?\(\s*/g)].flatMap((match) => {
  const start = match.index + match[0].length;
  const quote = source[start];
  if (quote === '"' || quote === "'" || quote === "`") {
    let end = start + 1;
    while (end < source.length && source[end] !== quote) end += source[end] === "\\" ? 2 : 1;
    return [{ kind: "string", body: source.slice(start + 1, end) }];
  }
  if (quote !== "/") return [];
  let end = start + 1;
  let inClass = false;
  while (end < source.length && (inClass || source[end] !== "/")) {
    if (source[end] === "\\") end += 1;
    else if (source[end] === "[") inClass = true;
    else if (source[end] === "]") inClass = false;
    end += 1;
  }
  return [{ kind: "regex", body: source.slice(start + 1, end), flags: /^[a-z]*/.exec(source.slice(end + 1))[0] }];
});
// An anchor patch: a string with a tag in it, or a one-shot regex with a tag that is not anchored at the start of a single tag (^<a…).
const isAnchorPatch = ({ kind, body, flags }) => body.includes("<") && (kind === "string" || (!flags.includes("g") && !body.startsWith("^")));

// Rewrites that run on every built page, where the marker or tag is optional, so a count would be wrong. The list may only shrink:
// each entry must still match one call.
const ALLOWED = [
  ["hero-slides.mjs", "<!-- hero-order -->", "expandHero runs on every page; only the hero pages carry the marker"],
  ["lib-pure.mjs", "<html\\b[^>]*>", "localeHtml sets lang on the html tag of any page"],
  ["page-finish.mjs", '<meta charset="[^"]*" \\/>|<head\\b[^>]*>', "media preconnect goes after the first head tag of any page"],
  ["page-finish.mjs", "<!-- head-inline -->", "finishPage runs on every page; redirect pages have no head script"],
  ["sync-brand-lockup.mjs", ">[\\s\\S]*<\\/svg>$", "an SVG file body, not a page template"],
  ["sync-site-menu.mjs", '<li><a href="/${section}/"', "the navbar lists 4 groups; a page outside them has no item to mark"],
  ["tie-orphans.mjs", "(<main\\b[^>]*>)([\\s\\S]*?)(<\\/main>)", "redirect pages have no main"],
];

test("scripts/site patches page templates only through replaceCounted", () => {
  const found = readdirSync(dir).filter((name) => name.endsWith(".mjs")).flatMap((file) =>
    firstArguments(readFileSync(new URL(file, dir), "utf8")).filter(isAnchorPatch).map(({ body }) => [file, body]));
  const allowed = new Set(ALLOWED.map(([file, body]) => `${file} ${body}`));
  assert.deepEqual(found.filter(([file, body]) => !allowed.has(`${file} ${body}`)), [], "use replaceCounted from lib-pure.mjs");
  const present = new Set(found.map(([file, body]) => `${file} ${body}`));
  assert.deepEqual(ALLOWED.filter(([file, body]) => !present.has(`${file} ${body}`)), [], "drop allow-list entries that no longer match");
});

test("replaceCounted stops on a missing or repeated anchor and replaces every match", () => {
  assert.throws(() => replaceCounted("<b>", "<i>", "", "italic"), /frame anchor "italic" matched 0 times, expected 1/);
  assert.throws(() => replaceCounted("<i><i>", "<i>", "", "italic"), /matched 2 times/);
  assert.equal(replaceCounted("<i>$<i>", "<i>", "$&", "italic", 2), "$&$$&", "a string anchor is literal on both sides");
  assert.equal(replaceCounted('<p id="a">', /<p id="(\w)">/, "<h1 $1>", "p"), "<h1 a>");
  assert.equal(replaceCounted("x", /<i>/, "", "none", 0), "x");
});
