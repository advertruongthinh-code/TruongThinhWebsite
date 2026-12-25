// Floating Zalo button hover (owner 2026-12-14: "chưa mượt"): background and icon colour change together on one site beat, only
// on devices that hover; no unnamed ("all") transition and no second, shorter one on the icon.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../../../src/site/style.css", import.meta.url), "utf8");

test("the floating Zalo button changes colour on one beat, hover devices only", () => {
  const base = css.match(/\n\.floating-cta \{([^}]*)\}/)[1];
  const entries = base.match(/transition:([^;]*);/)[1].split(",").map((entry) => entry.trim());
  assert.deepEqual(entries, [
    "transform 1s var(--ease-float)",
    "background-color var(--dur-hover) var(--ease)",
    "color var(--dur-hover) var(--ease)",
  ]);
  assert.doesNotMatch(css.match(/\n\.floating-cta svg \{([^}]*)\}/)[1], /transition/, "the icon follows the button colour");
  assert.match(css, /@media \(hover: hover\) \{\s*\.floating-cta:hover \{/, "hover colours only where a pointer hovers");
  assert.equal(css.match(/\.floating-cta:hover/g).length, 1, "one hover rule, no touch override needed");
});
