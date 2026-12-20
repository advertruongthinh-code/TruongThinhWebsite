// docs/hooks.md is the one place that explains every block and reminder a hook writes (owner 2026-12-06):
// each fixed message start exported by a hook script has a row there, each hook code a section, and every rule file an
// agent loads stays under the size Antigravity reads whole.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const scripts = ["pre-tool-guard.mjs", "hooks/ultracode.mjs", "hooks/pre-push.mjs", "hooks/skill-announce.mjs", "hooks/ponytail-ultra.mjs",
  "hooks/handoff.mjs"];
const tables = Object.fromEntries(await Promise.all(scripts.map(async (f) => [f, (await import(`../../scripts/tooling/${f}`)).MESSAGES])));
const doc = readFileSync("docs/hooks.md", "utf8");

test("every fixed block or reminder start of a hook script has its row in hooks.md", () => {
  for (const [file, messages] of Object.entries(tables)) {
    assert.ok(Object.keys(messages ?? {}).length, `${file} exports MESSAGES`);
    for (const [key, text] of Object.entries(messages)) {
      assert.ok(doc.includes(`\`${text}\``), `${file} ${key}: no row in docs/hooks.md for "${text}"`);
    }
  }
});

test("every hook code a message names has a section in hooks.md", () => {
  const codes = new Set(Object.values(tables).flatMap((m) => Object.values(m)).flatMap((text) => text.match(/HK\d+/g) ?? []));
  assert.deepEqual([...codes].sort(), ["HK1", "HK11", "HK16", "HK2", "HK20", "HK21", "HK22", "HK23", "HK3", "HK7"]);
  for (const code of codes) assert.match(doc, new RegExp(`^## ${code}:`, "m"), code);
});

// Trust pyramid (#1671): every HKn AGENTS.md cites has a section here, every section is cited outside hooks.md (and this
// test), and every section opens with the layer that enforces it.
test("hook codes, hooks.md sections and their layers match both ways", () => {
  const sections = [...doc.matchAll(/^## (HK\d+):.*\n\n(.*)/gm)];
  for (const [, code, first] of sections) assert.match(first, /^Tầng: /, `${code}: start the section with "Tầng: <layer>."`);
  // A range `HK19-HK22` cites every code in between.
  const codes = (text) => [...text.matchAll(/HK(\d+)(?:-HK(\d+))?/g)].flatMap(([, a, b = a]) => Array.from({ length: Math.max(0, b - a) + 1 }, (_, i) => `HK${+a + i}`));
  for (const code of new Set(codes(readFileSync("AGENTS.md", "utf8")))) assert.ok(sections.some(([, c]) => c === code), `AGENTS.md cites ${code}, docs/hooks.md has no section`);
  const cited = codes(execFileSync("git", ["grep", "--untracked", "-h", "-o", "-E", "\\bHK[0-9]+(-HK[0-9]+)?\\b", "--", ".", ":!docs/hooks.md", ":!tests/tooling/hooks-doc.test.mjs"], { encoding: "utf8" }));
  assert.deepEqual(codes("HK1-HK3, HK7"), ["HK1", "HK2", "HK3", "HK7"]);
  for (const [, code] of sections) assert.ok(cited.includes(code), `${code} has a section in docs/hooks.md but nothing else cites it`);
});

// PrintWork trap 5: Antigravity cuts a rule file past 24,000 bytes. AGENTS.md has its own lower ceiling in qa:docs.
test("AGENTS.md stays under 24,000 bytes", () => {
  assert.ok(statSync("AGENTS.md").size < 24000, `AGENTS.md: ${statSync("AGENTS.md").size} bytes`);
});
