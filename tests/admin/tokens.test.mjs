import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Contrast (WCAG 2.1) of every pair of text and ground, and of input borders and focus rings, that cms-ui-system R1, R2 allows, in both
// colour schemes, read from the tokens themselves.
const css = readFileSync("src/admin/ui/tokens.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const raw = new Map([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]));

const over = (top, ground) => [0, 1, 2].map((i) => top[i] * top[3] + ground[i] * (1 - top[3])).concat(1);
const parse = (text) => {
  const hex = text.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (hex) return hex.slice(1).map((part) => parseInt(part, 16)).concat(1);
  const rgb = text.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/);
  assert.ok(rgb, `unknown colour ${text}`);
  return rgb.slice(1).map(Number);
};
function color(name, scheme) {
  const value = raw.get(name);
  assert.ok(value, `${name} is not in tokens.css`);
  const mix = value.match(/^color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, var\((--[\w-]+)\)\)$/);
  if (mix) return over([...color(mix[1], scheme).slice(0, 3), Number(mix[2]) / 100], color(mix[3], scheme));
  const both = value.match(/^light-dark\((.+), ([^,]+)\)$/);
  return parse(both ? both[scheme === "light" ? 1 : 2] : value);
}
const luminance = (rgb) => {
  const [r, g, b] = rgb.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(front, grounds, scheme) {
  const ground = grounds.reduce((below, name) => over(color(name, scheme), below), [0, 0, 0, 1]);
  const [light, dark] = [luminance(over(color(front, scheme), ground)), luminance(ground)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const GROUNDS = ["--paper", "--card", "--pop", "--stage"];
const SOLID = GROUNDS.slice(0, 3);
const TEXT = [
  ...GROUNDS.flatMap((ground) => [["--ink", ground], ["--ink", ground, "--hover"], ["--ink", ground, "--selected"], ["--muted", ground]]),
  ...SOLID.map((ground) => ["--muted", ground, "--hover"]),
  // The second line of a selected row, in a panel or in the workspace; a floating layer has no selected row with muted text.
  ["--muted", "--card", "--selected"], ["--muted", "--paper", "--selected"],
  ...["--danger", "--ok-text", "--warn-text", "--en-text"].flatMap((tone) => SOLID.map((ground) => [tone, ground])),
  ["--danger", "--danger-soft"], ["--ok-text", "--ok-soft"], ["--warn-text", "--warn-soft"],
  ["--on-primary", "--primary"], ["--on-danger-fill", "--danger-fill"],
];
const LARGE = [
  ...SOLID.map((ground) => ["--line-strong", ground]),
  ...GROUNDS.map((ground) => ["--accent", ground]),
  ...SOLID.map((ground) => ["--resize", ground]),
  ...SOLID.map((ground) => ["--danger", ground]),
];

for (const scheme of ["light", "dark"]) {
  test(`${scheme}: text has 4.5:1, borders of inputs and focus rings 3:1`, () => {
    // The accent is a text colour on --paper only (R2): on the two other grounds a link is ink with an accent underline.
    const low = [[4.5, [...TEXT, ["--accent", "--paper"]]], [3, LARGE]].flatMap(([least, pairs]) => pairs
      .map(([front, ...grounds]) => ({ pair: `${front} on ${grounds.join(" + ")}`, ratio: contrast(front, grounds, scheme), least }))
      .filter(({ ratio }) => ratio < least));
    assert.deepEqual(low, []);
  });
}

test("the scheme follows data-theme, and system without a choice", () => {
  assert.match(css, /:root \{\s*color-scheme: light dark;/);
  for (const scheme of ["light", "dark"]) assert.match(css, new RegExp(`:root\\[data-theme="${scheme}"\\] \\{ color-scheme: ${scheme}; \\}`));
});
